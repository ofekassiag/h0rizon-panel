import { ApiError } from './client';

/** Query retry rule: never retry refusals, and give up on rate limits longer than a short wait. */
export function queryRetry(n: number, e: unknown) {
  if (e instanceof ApiError && !e.retryable) return false;
  // rate limited for longer than a short wait: retrying only burns more of the budget
  if (e instanceof ApiError && (e.retryAfter ?? 0) > 30) return false;
  return n < 3;
}

/** Honour the backend's wait on 429, otherwise 1 s, 2 s, 4 s … (max 30 s). */
export function queryRetryDelay(n: number, e: unknown) {
  return e instanceof ApiError && e.retryAfter !== undefined
    ? Math.min(30_000, (e.retryAfter + 1) * 1000)
    : Math.min(30_000, 1000 * 2 ** n);
}
