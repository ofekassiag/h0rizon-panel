import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('./api', () => ({
  fileApi: { uploadUrl: vi.fn(async () => 'https://node.example/upload/file?token=jwt') },
}));

import { CHUNK, RESUMABLE_MIN, useUploads } from './uploads';

class FakeXHR {
  static last: FakeXHR[] = [];
  upload: { onprogress: ((e: { lengthComputable: boolean; loaded: number }) => void) | null } = {
    onprogress: null,
  };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  status = 0;
  responseText = '';
  method = '';
  url = '';
  body: FormData | Blob | null = null;
  headers: Record<string, string> = {};
  resHeaders: Record<string, string> = {};
  setRequestHeader(k: string, v: string) {
    this.headers[k] = v;
  }
  getResponseHeader(k: string) {
    return this.resHeaders[k] ?? null;
  }
  respond(status: number, h: Record<string, string> = {}, text = '') {
    this.status = status;
    this.resHeaders = h;
    this.responseText = text;
    this.onload?.();
  }
  constructor() {
    FakeXHR.last.push(this);
  }
  open(m: string, u: string) {
    this.method = m;
    this.url = u;
  }
  send(b: FormData | Blob | null) {
    this.body = b;
  }
  abort() {
    this.onabort?.();
  }
}

const tick = () => new Promise((r) => setTimeout(r, 0));

afterEach(() => {
  vi.unstubAllGlobals();
  FakeXHR.last = [];
  useUploads.setState({ items: [] });
});

describe('upload queue', () => {
  it('posts multipart to the signed Wings URL with directory and size, reports progress and completion', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXHR);
    const done = vi.fn();
    const f = new File(['hello'], 'a.txt');
    useUploads.getState().add('srv', '/plugins', [f], done);
    await tick();
    const x = FakeXHR.last[0];
    expect(x?.method).toBe('POST');
    expect(x?.url).toBe('https://node.example/upload/file?token=jwt&directory=%2Fplugins&total_size=5');
    const file = (x?.body as FormData | undefined)?.get('files') as File | undefined;
    expect(file?.name).toBe('a.txt');
    x?.upload.onprogress?.({ lengthComputable: true, loaded: 3 });
    expect(useUploads.getState().items[0]?.loaded).toBe(3);
    if (x) x.status = 200;
    x?.onload?.();
    await tick();
    expect(useUploads.getState().items[0]?.state).toBe('done');
    expect(done).toHaveBeenCalledOnce();
  });

  it('surfaces Wings error messages and supports cancel', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXHR);
    useUploads.getState().add('srv', '/', [new File(['x'], 'big.bin'), new File(['y'], 'c.bin')], () => {});
    await tick();
    const [a, b] = FakeXHR.last;
    if (a) {
      a.status = 413;
      a.responseText = '{"error":"file is too large"}';
    }
    a?.onload?.();
    await tick();
    expect(useUploads.getState().items[0]).toMatchObject({ state: 'error', error: 'file is too large' });
    useUploads.getState().cancel(useUploads.getState().items[1]?.key ?? -1);
    await tick();
    expect(b).toBeDefined();
    expect(useUploads.getState().items[1]?.state).toBe('cancelled');
  });

  it('uploads big files in resumable chunks, continuing from the offset Wings already has', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXHR);
    const size = RESUMABLE_MIN + CHUNK / 2;
    const f = new File([new Uint8Array(size)], 'world.zip');
    sessionStorage.setItem('h0:upload:srv://world.zip', `${size}:${f.lastModified}`); // our own partial
    const done = vi.fn();
    useUploads.getState().add('srv', '/', [f], done);
    await tick();
    const head = FakeXHR.last[0];
    expect(head?.method).toBe('HEAD');
    expect(head?.url).toBe('https://node.example/upload/file?token=jwt&directory=%2F&file=world.zip');
    head?.respond(200, { 'Upload-Offset': String(CHUNK) }); // resume after one chunk
    await tick();
    const p1 = FakeXHR.last[1];
    expect(p1?.method).toBe('PATCH');
    expect(p1?.headers).toMatchObject({ 'Upload-Offset': String(CHUNK), 'Upload-Length': String(size) });
    expect((p1?.body as Blob | undefined)?.size).toBe(CHUNK);
    p1?.respond(409, { 'Upload-Offset': String(CHUNK * 2) }); // node is further than we thought
    await tick();
    const p2 = FakeXHR.last[2];
    expect(p2?.headers['Upload-Offset']).toBe(String(CHUNK * 2));
    expect(p2?.headers['Upload-Complete']).toBe('?1');
    expect((p2?.body as Blob | undefined)?.size).toBe(size - CHUNK * 2);
    p2?.respond(204, { 'Upload-Offset': String(size) });
    await tick();
    expect(useUploads.getState().items[0]).toMatchObject({ state: 'done', loaded: size });
    expect(done).toHaveBeenCalledOnce();
  });

  it('falls back to multipart when the node has no resumable endpoint', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXHR);
    useUploads.getState().add('srv', '/', [new File([new Uint8Array(RESUMABLE_MIN)], 'big.bin')], () => {});
    await tick();
    FakeXHR.last[0]?.respond(405);
    await tick();
    expect(FakeXHR.last[1]?.method).toBe('POST');
    expect(FakeXHR.last[1]?.url).toContain('&total_size=');
  });

  it('discards the partial file when a resumable upload is cancelled', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXHR);
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);
    useUploads.getState().add('srv', '/', [new File([new Uint8Array(RESUMABLE_MIN)], 'big.bin')], () => {});
    await tick();
    FakeXHR.last[0]?.respond(200, { 'Upload-Offset': '0' });
    await tick();
    useUploads.getState().cancel(useUploads.getState().items[0]?.key ?? -1);
    await tick();
    await tick();
    expect(useUploads.getState().items[0]?.state).toBe('cancelled');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://node.example/upload/file?token=jwt&directory=%2F&file=big.bin',
      { method: 'DELETE' },
    );
  });

  it('fetches a fresh signed URL before the token runs out of uses', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXHR);
    const { fileApi } = await import('./api');
    const calls = vi.mocked(fileApi.uploadUrl);
    calls.mockClear();
    const size = CHUNK * 6;
    useUploads.getState().add('srv', '/', [new File([new Uint8Array(size)], 'w.zip')], () => {});
    await tick();
    FakeXHR.last[0]?.respond(200, { 'Upload-Offset': '0' });
    for (let i = 1; i <= 6; i++) {
      await tick();
      await tick();
      FakeXHR.last[i]?.respond(204, { 'Upload-Offset': String(CHUNK * i) });
    }
    await tick();
    expect(useUploads.getState().items[0]?.state).toBe('done');
    // 1 HEAD + 6 PATCH = 7 uses; a fresh URL after every 4 → 2 signed URLs in total
    expect(calls).toHaveBeenCalledTimes(2);
  });

  it('stops a resumable upload cancelled while it waits to retry', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXHR);
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);
    useUploads.getState().add('srv', '/', [new File([new Uint8Array(RESUMABLE_MIN)], 'big.bin')], () => {});
    await tick();
    FakeXHR.last[0]?.respond(200, { 'Upload-Offset': '0' });
    await tick();
    FakeXHR.last[1]?.onerror?.(); // connection drop → backoff sleep (1 s)
    await tick();
    useUploads.getState().cancel(useUploads.getState().items[0]?.key ?? -1);
    expect(useUploads.getState().items[0]?.state).toBe('cancelled');
    await new Promise((r) => setTimeout(r, 1200));
    expect(FakeXHR.last).toHaveLength(2); // no further HEAD/PATCH after the backoff
    expect(useUploads.getState().items[0]?.state).toBe('cancelled');
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('&file=big.bin'), { method: 'DELETE' });
  });

  it("restarts from zero (and discards) a partial this browser didn't start", async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXHR);
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);
    sessionStorage.clear();
    useUploads.getState().add('srv', '/', [new File([new Uint8Array(RESUMABLE_MIN)], 'other.zip')], () => {});
    await tick();
    FakeXHR.last[0]?.respond(200, { 'Upload-Offset': String(CHUNK) });
    await tick();
    await tick();
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('&file=other.zip'), { method: 'DELETE' });
    expect(FakeXHR.last[1]?.headers['Upload-Offset']).toBe('0');
    useUploads.getState().cancel(useUploads.getState().items[0]?.key ?? -1);
  });
});
