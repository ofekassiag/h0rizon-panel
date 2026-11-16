import createClient, { type Middleware } from 'openapi-fetch';
import { platform } from '../platform';
import type { paths } from './schema';

/**
 * Typed Calagopus client. Same-origin only: the session cookie (calagopus_session, HttpOnly, SameSite=Lax)
 * is sent automatically. Never attach API keys here (CLAUDE.md rule 4).
 */
export class ApiError extends Error {
  readonly status: number;
  readonly messages: string[];
  readonly code?: string;

  constructor(status: number, messages: string[], code?: string) {
    super(messages[0] ?? `Request failed (${status})`);
    this.name = 'ApiError';
    this.status = status;
    this.messages = messages;
    this.code = code;
  }

  get retryable(): boolean {
    return this.status === 0 || this.status === 429 || this.status >= 500;
  }

  /** Seconds to wait for a 429 (Calagopus: "you are ratelimited, retry in 42s"), else undefined. */
  retryAfter?: number;
}

const RATE_LIMITED = /retry in (\d+)\s*s/i;

/** Normalises Calagopus `{errors:[…]}` (and extension `{errors, code}`) bodies into ApiError. */
export function toApiError(status: number, body: unknown): ApiError {
  if (body && typeof body === 'object') {
    const b = body as { errors?: unknown; code?: unknown };
    let messages = Array.isArray(b.errors) ? b.errors.map(String) : [];
    let retryAfter: number | undefined;
    if (status === 429) {
      // shared/src/cache.rs ratelimit(): plain-language text instead of the raw backend message
      const m = messages.map((x) => RATE_LIMITED.exec(x)).find(Boolean);
      retryAfter = m ? Number(m[1]) : undefined;
      messages = [
        retryAfter !== undefined
          ? `Too many requests. Try again in ${retryAfter} second${retryAfter === 1 ? '' : 's'}.`
          : 'Too many requests. Try again in a moment.',
      ];
    }
    const err = new ApiError(status, messages, typeof b.code === 'string' ? b.code : undefined);
    err.retryAfter = retryAfter;
    return err;
  }
  return new ApiError(status, typeof body === 'string' && body ? [body] : []);
}

let onUnauthorized: (() => void) | undefined;
export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}

const authMiddleware: Middleware = {
  onRequest({ request }) {
    // web: the session cookie; desktop: a scoped API key (DESKTOP_AND_NODES §2 rule 10)
    const { header } = platform().auth();
    if (header) request.headers.set('Authorization', header);
    return request;
  },
  onResponse({ response, request }) {
    if (response.status === 401 && !new URL(request.url).pathname.startsWith('/api/auth/'))
      onUnauthorized?.();
    return response;
  },
};

export const api = createClient<paths>({
  baseUrl: platform().apiBase(),
  credentials: 'same-origin',
  // resolve fetch per call (testable, and picks up any runtime polyfill)
  fetch: (req) => globalThis.fetch(req),
  headers: { Accept: 'application/json' },
});
api.use(authMiddleware);

/** Unwraps an openapi-fetch result, throwing ApiError on failure. */
export async function unwrap<T>(p: Promise<{ data?: T; error?: unknown; response: Response }>): Promise<T> {
  let res: { data?: T; error?: unknown; response: Response };
  try {
    res = await p;
  } catch {
    throw new ApiError(0, ['Network error — is the panel reachable?']);
  }
  if (res.error !== undefined || !res.response.ok) throw toApiError(res.response.status, res.error);
  return res.data as T;
}
