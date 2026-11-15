import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isDeliberateClose, ServerSocket, structuredArg } from './ServerSocket';

class FakeWS {
  static all: FakeWS[] = [];
  readyState = 0;
  sent: { event: string; args: unknown[] }[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((m: { data: string }) => void) | null = null;
  onclose: ((e: { code: number; reason: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(public url: string) {
    FakeWS.all.push(this);
  }
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close() {
    this.readyState = 3;
  }
  // helpers
  open() {
    this.readyState = 1;
    this.onopen?.();
  }
  recv(event: string, ...args: unknown[]) {
    this.onmessage?.({ data: JSON.stringify({ event, args }) });
  }
  drop(code = 1006, reason = '') {
    this.readyState = 3;
    this.onclose?.({ code, reason });
  }
}

const flush = () => new Promise((r) => setTimeout(r, 0));

function make(fetchToken = vi.fn(async () => ({ token: 't1', url: 'wss://node/ws' }))) {
  const sock = new ServerSocket({
    fetchToken,
    createSocket: (url) => new FakeWS(url) as unknown as WebSocket,
    minBackoffMs: 10,
    maxBackoffMs: 40,
  });
  return { sock, fetchToken };
}

beforeEach(() => {
  FakeWS.all = [];
});
afterEach(() => vi.useRealTimers());

describe('ServerSocket', () => {
  it('authenticates on open and goes live on auth success', async () => {
    const { sock } = make();
    const states: string[] = [];
    sock.on('__state', (s) => states.push(String(s)));
    await sock.start();
    const ws = FakeWS.all[0];
    expect(ws?.url).toBe('wss://node/ws');
    ws?.open();
    expect(ws?.sent[0]).toEqual({ event: 'auth', args: ['t1'] });
    expect(sock.send('send logs')).toBe(false); // not live yet
    ws?.recv('auth success');
    expect(sock.state).toBe('live');
    expect(sock.send('send command', 'list')).toBe(true);
    expect(ws?.sent.at(-1)).toEqual({ event: 'send command', args: ['list'] });
    expect(states).toEqual(['connecting', 'live']);
  });

  it('dispatches events to listeners and parses structured args', async () => {
    const { sock } = make();
    const out: unknown[] = [];
    sock.on('console output', (l) => out.push(l));
    await sock.start();
    FakeWS.all[0]?.open();
    FakeWS.all[0]?.recv('console output', '[INFO] Done');
    expect(out).toEqual(['[INFO] Done']);
    expect(structuredArg('{"state":"running"}')).toEqual({ state: 'running' });
    expect(structuredArg({ a: 1 })).toEqual({ a: 1 });
  });

  it('refreshes the token on "token expiring" without reconnecting', async () => {
    const fetchToken = vi
      .fn()
      .mockResolvedValueOnce({ token: 't1', url: 'wss://node/ws' })
      .mockResolvedValueOnce({ token: 't2', url: 'wss://node/ws' });
    const { sock } = make(fetchToken);
    await sock.start();
    const ws = FakeWS.all[0];
    ws?.open();
    ws?.recv('auth success');
    ws?.recv('token expiring');
    await flush();
    expect(ws?.sent.at(-1)).toEqual({ event: 'auth', args: ['t2'] });
    expect(FakeWS.all).toHaveLength(1);
  });

  it('holds frames during an auth gap after "token expired"', async () => {
    const { sock } = make();
    await sock.start();
    const ws = FakeWS.all[0];
    ws?.open();
    ws?.recv('auth success');
    ws?.recv('token expired');
    expect(sock.send('send command', 'x')).toBe(false);
    await flush();
    ws?.recv('auth success');
    expect(sock.send('send command', 'x')).toBe(true);
  });

  it('reconnects with backoff after an unexpected close', async () => {
    const { sock, fetchToken } = make();
    await sock.start();
    FakeWS.all[0]?.open();
    FakeWS.all[0]?.recv('auth success');
    FakeWS.all[0]?.drop(1006);
    expect(sock.state).toBe('reconnecting');
    await new Promise((r) => setTimeout(r, 30));
    expect(fetchToken).toHaveBeenCalledTimes(2);
    expect(FakeWS.all).toHaveLength(2);
    sock.stop();
  });

  it('does not reconnect after a deliberate close (permission revoked)', async () => {
    const { sock, fetchToken } = make();
    await sock.start();
    FakeWS.all[0]?.open();
    FakeWS.all[0]?.drop(4004, 'permission denied');
    expect(sock.state).toBe('denied');
    expect(sock.error).toBe('permission denied');
    await new Promise((r) => setTimeout(r, 30));
    expect(fetchToken).toHaveBeenCalledTimes(1);
    expect(isDeliberateClose(1008)).toBe(true);
    expect(isDeliberateClose(1006)).toBe(false);
  });

  it('is denied (no retry loop) when the token endpoint returns 409/403', async () => {
    const err = Object.assign(new Error('server is installing'), { status: 409 });
    const { sock, fetchToken } = make(vi.fn().mockRejectedValue(err));
    await sock.start();
    expect(sock.state).toBe('denied');
    expect(sock.error).toBe('server is installing');
    await new Promise((r) => setTimeout(r, 30));
    expect(fetchToken).toHaveBeenCalledTimes(1);
  });

  it('stop() closes and ignores late events', async () => {
    const { sock } = make();
    await sock.start();
    const ws = FakeWS.all[0];
    ws?.open();
    sock.stop();
    expect(sock.state).toBe('closed');
    ws?.recv('auth success');
    expect(sock.state).toBe('closed');
  });

  it('overlapping opens (Retry while reconnecting) leave exactly one live socket', async () => {
    let release: (v: { token: string; url: string }) => void = () => {};
    const fetchToken = vi
      .fn()
      .mockImplementationOnce(() => new Promise((r) => (release = r)))
      .mockResolvedValue({ token: 't2', url: 'wss://node/ws2' });
    const { sock } = make(fetchToken);
    void sock.start(); // first open waits on the token
    sock.reconnectNow(); // second open overtakes it
    await flush();
    release({ token: 't1', url: 'wss://node/ws1' }); // stale result arrives late
    await flush();
    expect(FakeWS.all.map((w) => w.url)).toEqual(['wss://node/ws2']);
  });

  it('a stop() during a token fetch is not undone by the failing fetch', async () => {
    let fail: (e: unknown) => void = () => {};
    const fetchToken = vi.fn().mockImplementationOnce(() => new Promise((_, rej) => (fail = rej)));
    const { sock } = make(fetchToken);
    void sock.start();
    sock.stop();
    fail(new Error('network'));
    await flush();
    expect(sock.state).toBe('closed');
  });

  it('falls back to reconnecting (not "denied") when in-place token refresh keeps failing', async () => {
    vi.useFakeTimers();
    const fetchToken = vi
      .fn()
      .mockResolvedValueOnce({ token: 't1', url: 'wss://node/ws' })
      .mockRejectedValueOnce(new Error('x'))
      .mockRejectedValueOnce(new Error('x'))
      .mockRejectedValueOnce(new Error('x'))
      .mockRejectedValueOnce(new Error('x'))
      .mockRejectedValueOnce(new Error('x'))
      .mockResolvedValue({ token: 't9', url: 'wss://node/ws' });
    const { sock } = make(fetchToken);
    await sock.start();
    FakeWS.all[0]?.open();
    FakeWS.all[0]?.recv('auth success');
    FakeWS.all[0]?.recv('token expiring');
    await vi.advanceTimersByTimeAsync(15_000);
    expect(sock.state).not.toBe('denied');
    expect(FakeWS.all.length).toBeGreaterThan(1); // reconnected with a fresh token
  });
});
