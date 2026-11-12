/**
 * Background file operations (Wings answers 202 with an `identifier`; the server socket later sends
 * `operation progress` / `operation completed` / `operation error` / `operation aborted` with that uuid as
 * the first argument, per stock useServerFileOperationSocket @ release-1.2.9). `socket.tsx` reports the
 * events here so code can await one operation. Results are remembered briefly because the event can beat
 * the HTTP response. While anything waits, the socket stays open even in a hidden tab (`pendingOperations`),
 * because Wings doesn't replay finished operations after a reconnect.
 */
export type OpResult = { ok: true } | { ok: false; error: string };
export class OperationTimeout extends Error {}

type Waiter = { done: (r: OpResult) => void; touch: () => void };
const waiters = new Map<string, Waiter>();
const recent = new Map<string, { r: OpResult; at: number }>();
const KEEP_MS = 120_000;

export const pendingOperations = () => waiters.size;

export function reportOperation(uuid: string, r: OpResult) {
  const now = Date.now();
  for (const [k, v] of recent) if (now - v.at > KEEP_MS) recent.delete(k);
  const w = waiters.get(uuid);
  if (w) {
    waiters.delete(uuid);
    w.done(r);
  } else recent.set(uuid, { r, at: now });
}

/** `operation progress` for this uuid: the operation is alive, so its idle timer restarts. */
export const touchOperation = (uuid: string) => waiters.get(uuid)?.touch();

/**
 * Resolves when the operation completes; rejects on error or abort, or with `OperationTimeout` after
 * `idleMs` without any progress event.
 */
export function waitForOperation(uuid: string, idleMs = 10 * 60_000): Promise<void> {
  return new Promise((resolve, reject) => {
    const settle = (r: OpResult) => (r.ok ? resolve() : reject(new Error(r.error)));
    const early = recent.get(uuid);
    if (early) {
      recent.delete(uuid);
      return settle(early.r);
    }
    let t: ReturnType<typeof setTimeout>;
    const arm = () => {
      clearTimeout(t);
      t = setTimeout(() => {
        waiters.delete(uuid);
        reject(new OperationTimeout('The operation is taking too long.'));
      }, idleMs);
    };
    arm();
    waiters.set(uuid, {
      touch: arm,
      done: (r) => {
        clearTimeout(t);
        settle(r);
      },
    });
  });
}
