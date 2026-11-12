import { create } from 'zustand';
import { fileApi } from './api';

/**
 * Upload queue → Wings. Each file gets a fresh panel-signed URL (GET files/upload; Wings limits JWT reuse,
 * api.max_jwt_uses) and is sent as multipart POST `<url>&directory=…&total_size=…` (wings routes/upload/file.rs).
 * Requires https://panel.ofekassiag.com in Wings `allowed_origins` (it is) and CSP connect-src node. (it is).
 */
export interface Upload {
  key: number;
  serverId: string;
  name: string;
  directory: string;
  size: number;
  loaded: number;
  state: 'queued' | 'uploading' | 'done' | 'error' | 'cancelled';
  error?: string;
  xhr?: XMLHttpRequest;
}

const CONCURRENCY = 3;
/**
 * Files from this size on use Wings' resumable upload (same signed URL + `&file=<name>`):
 * `HEAD` → `Upload-Offset` already on disk, then `PATCH` chunks with `Upload-Offset`/`Upload-Length`
 * (`Upload-Complete: ?1` on the last), `409` re-syncs to the returned offset, `DELETE` discards on cancel.
 * Stock uploadManager.ts @550027d; Wings CORS allows PATCH/HEAD/DELETE + Upload-* and exposes Upload-Offset
 * [Verified: preflight against node.ofekassiag.com 2026-11-10]. Smaller files use one multipart POST.
 */
export const RESUMABLE_MIN = 16 * 1024 * 1024;
export const CHUNK = 8 * 1024 * 1024;
const MAX_RETRIES = 6;
/** Wings `api.max_jwt_uses` is 5 here; get a fresh signed URL before a token runs out instead of eating a 401. */
export const URL_USES = 4;

type Resp = { status: number; offset: number | null; text: string };
class Aborted extends Error {}
class NetworkError extends Error {}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const backoff = (n: number) => Math.min(1000 * 2 ** n, 30_000);
const parseOffset = (v: string | null) => {
  const n = v == null ? Number.NaN : Number(v.replace(/^\?/, ''));
  return Number.isFinite(n) && n >= 0 ? n : null;
};
const errText = (r: Resp, fallback: string) => {
  try {
    const b = JSON.parse(r.text) as { error?: string; errors?: string[] };
    return b.error ?? b.errors?.join(' ') ?? fallback;
  } catch {
    return fallback;
  }
};
let seq = 0;

interface UploadState {
  items: Upload[];
  /** Returns the queue keys. `onFail` runs on error or cancel (never both callbacks). */
  add: (
    serverId: string,
    directory: string,
    files: File[],
    onDone: () => void,
    onFail?: (reason: string) => void,
  ) => number[];
  cancel: (key: number) => void;
  clearFinished: () => void;
}

const fileObjs = new Map<number, File>();
const doneCbs = new Map<number, () => void>();
const failCbs = new Map<number, (reason: string) => void>();

export const useUploads = create<UploadState>((set, get) => {
  const patch = (key: number, p: Partial<Upload>) =>
    set((s) => ({ items: s.items.map((u) => (u.key === key ? { ...u, ...p } : u)) }));

  const pump = () => {
    const items = get().items;
    let active = items.filter((u) => u.state === 'uploading').length;
    for (const u of items) {
      if (active >= CONCURRENCY) break;
      if (u.state !== 'queued') continue;
      active++;
      void start(u);
    }
  };

  const isCancelled = (key: number) => get().items.find((x) => x.key === key)?.state === 'cancelled';

  /** One XHR (for upload progress + abort), resolved with status and Upload-Offset. */
  const send = (
    key: number,
    method: string,
    url: string,
    body: Blob | FormData | null,
    headers: Record<string, string> = {},
    onProgress?: (loaded: number) => void,
  ) =>
    new Promise<Resp>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      patch(key, { xhr });
      if (onProgress) xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded);
      xhr.onload = () =>
        resolve({
          status: xhr.status,
          offset: parseOffset(xhr.getResponseHeader?.('Upload-Offset') ?? null),
          text: xhr.responseText,
        });
      xhr.onerror = () => reject(new NetworkError());
      xhr.onabort = () => reject(new Aborted());
      xhr.open(method, url);
      for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
      xhr.send(body);
    });

  const finish = (u: Upload, size: number) => {
    fileObjs.delete(u.key);
    if (isCancelled(u.key)) return;
    patch(u.key, { state: 'done', loaded: size, xhr: undefined });
    doneCbs.get(u.key)?.();
    doneCbs.delete(u.key);
    failCbs.delete(u.key);
  };
  const fail = (u: Upload, error: string) => {
    if (isCancelled(u.key)) return;
    patch(u.key, { state: 'error', error, xhr: undefined });
    doneCbs.delete(u.key);
    failCbs.get(u.key)?.(error);
    failCbs.delete(u.key);
  };

  const signed = async (u: Upload) => {
    const url = await fileApi.uploadUrl(u.serverId);
    return `${url}${url.includes('?') ? '&' : '?'}directory=${encodeURIComponent(u.directory)}`;
  };

  const multipart = async (u: Upload, file: File, base: string) => {
    const form = new FormData();
    form.append('files', file, file.name);
    const r = await send(u.key, 'POST', `${base}&total_size=${file.size}`, form, {}, (l) =>
      patch(u.key, { loaded: l }),
    );
    if (r.status >= 200 && r.status < 300) finish(u, file.size);
    else fail(u, errText(r, `Upload failed (${r.status})`));
  };

  /** Returns false when the node has no resumable endpoint (then multipart is used). */
  const resumable = async (u: Upload, file: File, base: string): Promise<boolean> => {
    const withFile = (b: string) => `${b}&file=${encodeURIComponent(file.name)}`;
    let url = withFile(base);
    let uses = 1;
    const fresh = async () => {
      url = withFile(await signed(u));
      uses = 0;
    };
    const head = await send(u.key, 'HEAD', url, null);
    if (head.status === 404 || head.status === 405) return false;
    if (head.status === 401) await fresh();
    else if (head.status >= 400) {
      fail(u, errText(head, `Upload failed (${head.status})`));
      return true;
    }
    let offset = head.offset ?? 0;
    if (offset > file.size) offset = 0;
    // Only resume a partial this browser started for this very file (name + size + modified time);
    // a leftover from another file with the same name would otherwise get our bytes appended.
    const mark = `h0:upload:${u.serverId}:${u.directory}/${file.name}`;
    const me = `${file.size}:${file.lastModified}`;
    let mine = false;
    try {
      mine = sessionStorage.getItem(mark) === me;
      sessionStorage.setItem(mark, me);
    } catch {
      /* storage blocked: treat as not ours */
    }
    if (offset > 0 && !mine) {
      await fetch(url, { method: 'DELETE' }).catch(() => undefined);
      uses++;
      offset = 0;
    }
    patch(u.key, { loaded: offset });
    let tries = 0;
    for (;;) {
      if (isCancelled(u.key)) throw new Aborted();
      const end = Math.min(offset + CHUNK, file.size);
      const last = end >= file.size;
      let r: Resp;
      if (uses >= URL_USES) await fresh();
      if (isCancelled(u.key)) throw new Aborted();
      uses++;
      try {
        r = await send(
          u.key,
          'PATCH',
          url,
          file.slice(offset, end),
          {
            'Content-Type': 'application/offset+octet-stream',
            'Upload-Offset': String(offset),
            'Upload-Length': String(file.size),
            ...(last ? { 'Upload-Complete': '?1' } : {}),
          },
          (l) => patch(u.key, { loaded: Math.min(offset + l, file.size) }),
        );
      } catch (e) {
        if (!(e instanceof NetworkError) || tries >= MAX_RETRIES) throw e;
        patch(u.key, { error: 'Connection lost, resuming…' });
        await sleep(backoff(tries++));
        if (isCancelled(u.key)) throw new Aborted();
        if (uses >= URL_USES) await fresh();
        uses++;
        const h = await send(u.key, 'HEAD', url, null).catch(() => null);
        if (h?.offset != null && h.offset <= file.size) offset = h.offset;
        continue;
      }
      if (r.status >= 200 && r.status < 300) {
        tries = 0;
        patch(u.key, { error: undefined });
        offset = r.offset ?? end;
        if (last) {
          try {
            sessionStorage.removeItem(mark);
          } catch {
            /* ignore */
          }
          finish(u, file.size);
          return true;
        }
        continue;
      }
      if (tries >= MAX_RETRIES) {
        fail(u, errText(r, `Upload failed (${r.status})`));
        return true;
      }
      tries++;
      if (r.status === 401) await fresh();
      else if (r.status === 409) offset = r.offset != null ? Math.min(r.offset, file.size) : offset;
      else if (r.status === 429 || r.status >= 500) await sleep(backoff(tries));
      else {
        fail(u, errText(r, `Upload failed (${r.status})`));
        return true;
      }
    }
  };

  const discard = (u: Upload, name: string) =>
    signed(u)
      .then((b) => fetch(`${b}&file=${encodeURIComponent(name)}`, { method: 'DELETE' }))
      .catch(() => undefined);

  const start = async (u: Upload) => {
    const file = fileObjs.get(u.key);
    if (!file) return;
    patch(u.key, { state: 'uploading' });
    let base: string;
    try {
      base = await signed(u);
    } catch (e) {
      fail(u, (e as Error).message || 'Could not get an upload URL');
      return pump();
    }
    if (isCancelled(u.key)) return pump();
    const big = file.size >= RESUMABLE_MIN;
    try {
      if (!big || !(await resumable(u, file, base))) await multipart(u, file, base);
    } catch (e) {
      if (e instanceof Aborted) {
        patch(u.key, { state: 'cancelled', xhr: undefined });
        if (big) void discard(u, file.name);
      } else fail(u, 'Network error (is node.ofekassiag.com reachable?)');
    }
    fileObjs.delete(u.key);
    pump();
  };

  return {
    items: [],
    add: (serverId, directory, files, onDone, onFail) => {
      const add = files.map((f) => {
        const key = ++seq;
        fileObjs.set(key, f);
        doneCbs.set(key, onDone);
        if (onFail) failCbs.set(key, onFail);
        return { key, serverId, name: f.name, directory, size: f.size, loaded: 0, state: 'queued' as const };
      });
      set((s) => ({ items: [...s.items, ...add] }));
      pump();
      return add.map((u) => u.key);
    },
    cancel: (key) => {
      const u = get().items.find((x) => x.key === key);
      if (!u || (u.state !== 'queued' && u.state !== 'uploading')) return;
      // Mark first: between resumable requests `u.xhr` is the last, already finished request, whose
      // abort() fires no event, so the state is what stops the loop (checked after every await).
      patch(key, { state: 'cancelled' });
      u.xhr?.abort();
      fileObjs.delete(key);
      doneCbs.delete(key);
      failCbs.get(key)?.('Upload cancelled');
      failCbs.delete(key);
    },
    clearFinished: () =>
      set((s) => ({ items: s.items.filter((u) => u.state === 'queued' || u.state === 'uploading') })),
  };
});

/**
 * Discards a partial (resumable) upload Wings is holding for `directory/name` — the same signed
 * `DELETE <upload url>&directory=…&file=…` the queue sends on cancel (files.create). Frees node disk.
 */
export async function discardPartial(serverId: string, directory: string, name: string): Promise<boolean> {
  const url = await fileApi.uploadUrl(serverId);
  const r = await fetch(
    `${url}${url.includes('?') ? '&' : '?'}directory=${encodeURIComponent(directory)}&file=${encodeURIComponent(name)}`,
    { method: 'DELETE' },
  );
  return r.ok || r.status === 404;
}
