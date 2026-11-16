// Resumable uploads to Wings, the way the stock panel does them [Verified: stock api/server/files/resumableUpload.ts
// and lib/files/uploadManager.ts, release-1.2.9]: GET /files/upload gives a signed Wings URL for the folder; with
// `&file=<path>` it takes HEAD (current offset in `upload-offset`), PATCH (append a chunk at `Upload-Offset`, with
// `Upload-Length`, and `Upload-Complete: ?1` on the last one; 409 carries the real offset) and DELETE (discard).
// Plain `File`/`Blob` input, so the desktop app's file dialog can feed the same code (DESKTOP_AND_NODES §2 rule 6).
export interface UploadTransport {
  /** A fresh signed URL for `directory` (the panel's GET /files/upload). */
  url(directory: string): Promise<string>;
  head(url: string, signal: AbortSignal): Promise<{ status: number; offset: number | null }>;
  patch(
    url: string,
    body: Blob,
    headers: Record<string, string>,
    signal: AbortSignal,
    onProgress: (sent: number) => void,
  ): Promise<{ status: number; offset: number | null; retryAfter?: number }>;
  remove(url: string): Promise<void>;
}

export interface UploadJob {
  file: Blob;
  /** Folder the file goes into, and its path below that folder (keeps sub-folders of a dropped folder). */
  directory: string;
  path: string;
  onProgress?: (uploaded: number, total: number) => void;
  signal?: AbortSignal;
  chunk?: number;
  /** Requests per signed URL before a fresh one is fetched (default URL_USES). */
  urlUses?: number;
  /** Tests: no real waiting. */
  sleep?: (ms: number) => Promise<void>;
}

export const CHUNK = 8 * 1024 * 1024;
const MAX_STALLS = 5;
/** Wings' `api.max_jwt_uses` is 5 here [Verified: SOURCE_OF_TRUTH]: a signed URL is replaced after 4 requests. */
export const URL_USES = 4;

export class UploadError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export const withFile = (url: string, path: string) =>
  `${url}${url.includes('?') ? '&' : '?'}file=${encodeURIComponent(path)}`;

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Uploads one file, resuming from whatever the node already has. Resolves when the node finalised it. */
export async function uploadFile(t: UploadTransport, job: UploadJob): Promise<void> {
  const total = job.file.size;
  const signal = job.signal ?? new AbortController().signal;
  const sleep = job.sleep ?? wait;
  const size = job.chunk ?? CHUNK;
  let uses = 0;
  const fresh = async () => {
    uses = 0;
    return withFile(await t.url(job.directory), job.path);
  };
  let url = await fresh();
  /** The URL for the next request, replaced before Wings' per-token use limit runs out. */
  const next = async () => {
    if (uses >= (job.urlUses ?? URL_USES)) url = await fresh();
    uses++;
    return url;
  };
  const h = await t.head(await next(), signal);
  let offset = h.status < 300 && h.offset !== null && h.offset <= total ? h.offset : 0;
  job.onProgress?.(offset, total);
  let stalls = 0;
  let refreshed = false;
  for (;;) {
    if (signal.aborted) throw new UploadError('Upload cancelled', 0);
    const end = Math.min(offset + size, total);
    const last = end >= total;
    const start = offset;
    const headers: Record<string, string> = {
      'Content-Type': 'application/offset+octet-stream',
      'Upload-Offset': String(start),
      'Upload-Length': String(total),
      ...(last ? { 'Upload-Complete': '?1' } : {}),
    };
    let r: Awaited<ReturnType<UploadTransport['patch']>>;
    try {
      r = await t.patch(await next(), job.file.slice(start, end), headers, signal, (sent) =>
        job.onProgress?.(Math.min(start + sent, total), total),
      );
    } catch (e) {
      if (signal.aborted) throw new UploadError('Upload cancelled', 0);
      r = { status: 0, offset: null };
      if (stalls >= MAX_STALLS) throw e instanceof Error ? e : new UploadError('Network error', 0);
    }
    if (r.status >= 200 && r.status < 300) {
      offset = r.offset ?? end;
      stalls = 0;
      refreshed = false;
      job.onProgress?.(offset, total);
      if (last && offset >= total) return;
      continue;
    }
    if ((r.status === 401 || r.status === 403) && !refreshed) {
      url = await fresh(); // the signed URL expired
      refreshed = true;
      continue;
    }
    if (r.status === 409 && r.offset !== null) {
      offset = Math.min(r.offset, total); // a torn write: continue from what is on disk
      continue;
    }
    if (r.status === 429 || r.status === 0 || r.status >= 500) {
      if (stalls >= MAX_STALLS) throw new UploadError('The node stopped accepting the upload', r.status);
      await sleep(r.retryAfter ?? Math.min(30_000, 1000 * 2 ** stalls));
      stalls++;
      const again = await t.head(await next(), signal).catch(() => null);
      if (again && again.status < 300 && again.offset !== null && again.offset <= total)
        offset = again.offset;
      continue;
    }
    throw new UploadError(
      r.status === 413 ? 'The file is bigger than this server allows' : `Upload failed (${r.status})`,
      r.status,
    );
  }
}

/** Cancels an upload for good: the node drops its partial file. */
export async function discardUpload(t: UploadTransport, directory: string, path: string): Promise<void> {
  await t.remove(withFile(await t.url(directory), path));
}

/** The browser transport: fetch for HEAD/DELETE, XHR for PATCH (fetch has no upload progress). */
export function xhrTransport(signedUrl: (directory: string) => Promise<string>): UploadTransport {
  const num = (v: string | null) => (v === null || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
  return {
    url: signedUrl,
    async head(url, signal) {
      const r = await fetch(url, { method: 'HEAD', signal });
      return { status: r.status, offset: num(r.headers.get('upload-offset')) };
    },
    patch(url, body, headers, signal, onProgress) {
      return new Promise((resolve, reject) => {
        const x = new XMLHttpRequest();
        x.open('PATCH', url);
        for (const [k, v] of Object.entries(headers)) x.setRequestHeader(k, v);
        x.upload.onprogress = (e) => onProgress(e.loaded);
        x.onload = () =>
          resolve({
            status: x.status,
            offset: num(x.getResponseHeader('upload-offset')),
            retryAfter:
              num(x.getResponseHeader('retry-after')) !== null
                ? Number(x.getResponseHeader('retry-after')) * 1000
                : undefined,
          });
        x.onerror = () => reject(new UploadError('Network error', 0));
        x.onabort = () => reject(new UploadError('Upload cancelled', 0));
        signal.addEventListener('abort', () => x.abort(), { once: true });
        x.send(body);
      });
    },
    async remove(url) {
      await fetch(url, { method: 'DELETE' });
    },
  };
}
