/**
 * Wings console WebSocket client.
 *
 * Protocol verified against Calagopus panel release-1.2.9 (frontend/src/plugins/websocket/Websocket.ts,
 * pages/server/WebsocketHandler.tsx) and wings application/src/server/websocket:
 *  - GET /api/client/servers/{s}/websocket → { token, url }   (JWT valid 600 s)
 *  - text frames: {"event": string, "args": unknown[]}; we stay in the default text mode (no msgpack).
 *  - after open: send `auth` [token] → `auth success`.
 *  - `token expiring` → fetch new token, re-send `auth` on the same socket.
 *  - `token expired` / `jwt error` → Wings drops non-auth frames ("auth gap") until a fresh token is accepted.
 *  - close codes 1008 and >= 4000 are deliberate (permission revoked etc.) → do not reconnect.
 *  - structured args (e.g. `stats`) arrive as JSON strings in text mode.
 */

export type SocketState = 'idle' | 'connecting' | 'live' | 'reconnecting' | 'denied' | 'closed';

export interface SocketToken {
  token: string;
  url: string;
}

type Listener = (...args: unknown[]) => void;

export interface ServerSocketOptions {
  fetchToken: () => Promise<SocketToken>;
  /** Injected for tests. */
  createSocket?: (url: string) => WebSocket;
  minBackoffMs?: number;
  maxBackoffMs?: number;
  /** Give up after this many consecutive token refresh failures. */
  maxTokenFailures?: number;
}

export function structuredArg<T = unknown>(arg: unknown): T {
  return (typeof arg === 'string' ? JSON.parse(arg) : arg) as T;
}

export function isDeliberateClose(code: number): boolean {
  return code === 1008 || code >= 4000;
}

export class ServerSocket {
  private ws: WebSocket | null = null;
  private token = '';
  private listeners = new Map<string, Set<Listener>>();
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private attempts = 0;
  private tokenFailures = 0;
  private authGapped = false;
  private stopped = false;
  private gen = 0;
  private refreshing = false;
  private _state: SocketState = 'idle';
  private _nextRetryMs: number | null = null;
  private _error: string | null = null;
  private readonly opts: Required<ServerSocketOptions>;

  constructor(opts: ServerSocketOptions) {
    this.opts = {
      createSocket: (url) => new WebSocket(url),
      minBackoffMs: 1000,
      maxBackoffMs: 30_000,
      maxTokenFailures: 5,
      ...opts,
    };
  }

  get state(): SocketState {
    return this._state;
  }
  get error(): string | null {
    return this._error;
  }
  get nextRetryMs(): number | null {
    return this._nextRetryMs;
  }
  get attempt(): number {
    return this.attempts;
  }

  on(event: string, fn: Listener): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(fn);
    return () => set?.delete(fn);
  }

  private emit(event: string, ...args: unknown[]) {
    for (const fn of this.listeners.get(event) ?? []) {
      try {
        fn(...args);
      } catch (e) {
        console.error(`[h0 ws] listener for "${event}" failed`, e);
      }
    }
  }

  private setState(s: SocketState, error: string | null = this._error) {
    this._state = s;
    this._error = error;
    this.emit('__state', s);
  }

  async start(): Promise<void> {
    this.stopped = false;
    await this.open();
  }

  /** Intentional close; no reconnect. */
  stop(): void {
    this.stopped = true;
    this.gen++; // invalidates in-flight open()/refresh work
    this.clearTimer();
    this.detach();
    this.setState('closed', null);
  }

  /** Reconnect now (e.g. tab became visible, user pressed Retry). */
  reconnectNow(): void {
    this.stopped = false;
    this.clearTimer();
    this.attempts = 0;
    this.tokenFailures = 0;
    void this.open();
  }

  /** Sends a frame. Returns false when it could not be sent (not live / auth gap). */
  send(event: string, ...args: unknown[]): boolean {
    if (this.ws?.readyState !== 1 || this._state !== 'live') return false;
    if (this.authGapped && event !== 'auth') return false;
    this.ws?.send(JSON.stringify({ event, args }));
    return true;
  }

  private raw(event: string, ...args: unknown[]) {
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify({ event, args }));
  }

  private async open(): Promise<void> {
    // Each open() is a new generation; anything that resolves for an older one is dropped, so two
    // overlapping opens (Retry while reconnecting, stop() mid-fetch) can't leak a socket or revive state.
    const gen = ++this.gen;
    this.detach();
    this.setState(this.attempts === 0 ? 'connecting' : 'reconnecting');
    let t: SocketToken;
    try {
      t = await this.opts.fetchToken();
    } catch (e) {
      if (gen !== this.gen || this.stopped) return;
      const status = (e as { status?: number }).status;
      if (status === 401 || status === 403 || status === 404 || status === 409) {
        // 409: installing/suspended/transferring; 403: no websocket permission. Not retryable by backoff.
        this.setState('denied', (e as Error).message || `Console unavailable (${status})`);
        this.stopped = true;
        return;
      }
      this.setState('reconnecting', (e as Error).message || 'Could not get a console token');
      this.schedule();
      return;
    }
    if (gen !== this.gen || this.stopped) return;
    this.token = t.token;
    let ws: WebSocket;
    try {
      ws = this.opts.createSocket(t.url);
    } catch {
      this.schedule();
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      if (ws !== this.ws) return;
      this.raw('auth', this.token);
    };
    ws.onmessage = (m: MessageEvent) => {
      if (ws !== this.ws || typeof m.data !== 'string') return;
      let frame: { event?: unknown; args?: unknown };
      try {
        frame = JSON.parse(m.data);
      } catch {
        return;
      }
      if (typeof frame.event !== 'string') return;
      this.dispatch(frame.event, Array.isArray(frame.args) ? frame.args : []);
    };
    ws.onclose = (ev: CloseEvent) => {
      if (ws !== this.ws) return;
      this.ws = null;
      if (this.stopped) return;
      if (isDeliberateClose(ev.code)) {
        this.stopped = true;
        this.setState('denied', ev.reason || 'The console connection was closed by the server.');
        return;
      }
      this.schedule();
    };
    ws.onerror = () => {
      /* onclose follows */
    };
  }

  private dispatch(event: string, args: unknown[]) {
    switch (event) {
      case 'auth success':
        this.authGapped = false;
        this.attempts = 0;
        this.tokenFailures = 0;
        this._nextRetryMs = null;
        this.setState('live', null);
        break;
      case 'token expiring':
        void this.refreshToken();
        break;
      case 'token expired':
      case 'jwt error':
        this.authGapped = true;
        void this.refreshToken();
        break;
      default:
        break;
    }
    this.emit(event, ...args);
  }

  private async refreshToken() {
    if (this.refreshing) return;
    const gen = this.gen;
    this.refreshing = true;
    try {
      for (;;) {
        if (gen !== this.gen || this.stopped) return;
        if (this.tokenFailures >= this.opts.maxTokenFailures) {
          // give up on in-place refresh: drop this socket and let the normal backoff reconnect
          // (open() fetches a fresh token); never stop for good from here
          this.tokenFailures = 0;
          this.detach();
          this.schedule();
          return;
        }
        try {
          const t = await this.opts.fetchToken();
          if (gen !== this.gen || this.stopped) return;
          this.token = t.token;
          this.raw('auth', t.token);
          return;
        } catch {
          this.tokenFailures++;
          await new Promise((r) => setTimeout(r, 2000));
        }
      }
    } finally {
      this.refreshing = false;
    }
  }

  private schedule() {
    if (this.stopped) return;
    this.clearTimer();
    const exp = Math.min(this.opts.minBackoffMs * 2 ** this.attempts, this.opts.maxBackoffMs);
    const delay = Math.round(exp * (0.8 + Math.random() * 0.4));
    this.attempts++;
    this._nextRetryMs = delay;
    this.setState('reconnecting');
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.open();
    }, delay);
  }

  private clearTimer() {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
  }

  private detach() {
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null;
      try {
        ws.close(1000);
      } catch {
        /* ignore */
      }
    }
  }
}
