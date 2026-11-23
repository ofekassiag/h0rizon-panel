// Instant power feedback (owner pick 4, 2026-11-23): after Start/Restart/Stop/Kill the status badge says
// "Starting…/Restarting…/Stopping…/Killing…" at once, until the server's live state changes, the call fails, or a
// minute passes. Also reports which rows just changed state, so the table can flash them.
import type { AdminServer } from '@h0/core/api/types';
import { useCallback, useEffect, useRef, useState } from 'react';
import { type Power, power, type Row } from '../serverFleet';

export type PendingPower = Map<string, Power>;
const GIVE_UP_MS = 60_000;

export function usePendingPower(rows: Row[]) {
  const [pending, setPending] = useState<PendingPower>(() => new Map());
  // the state key each pending server had when the action started
  const from = useRef(new Map<string, { key: string; at: number }>());

  const drop = useCallback((ids: string[]) => {
    for (const id of ids) from.current.delete(id);
    setPending((p) => {
      if (!ids.some((id) => p.has(id))) return p;
      const n = new Map(p);
      for (const id of ids) n.delete(id);
      return n;
    });
  }, []);

  const keyOf = useRef(new Map<string, string>());
  keyOf.current = new Map(rows.map((r) => [r.s.uuid, r.st.key]));

  const run = useCallback(
    async (list: AdminServer[], action: Power) => {
      const ids = list.map((s) => s.uuid);
      for (const id of ids) from.current.set(id, { key: keyOf.current.get(id) ?? '', at: Date.now() });
      setPending((p) => {
        const n = new Map(p);
        for (const id of ids) n.set(id, action);
        return n;
      });
      try {
        return await power(list, action);
      } catch (e) {
        drop(ids);
        throw e;
      }
    },
    [drop],
  );

  // settle: the live state moved on, or we waited long enough
  useEffect(() => {
    const done: string[] = [];
    for (const [id, f] of from.current) {
      const now = keyOf.current.get(id);
      if ((now !== undefined && now !== f.key) || Date.now() - f.at > GIVE_UP_MS) done.push(id);
    }
    if (done.length) drop(done);
  });
  useEffect(() => {
    if (!pending.size) return;
    const t = setInterval(() => {
      const late = [...from.current].filter(([, f]) => Date.now() - f.at > GIVE_UP_MS).map(([id]) => id);
      if (late.length) drop(late);
    }, 5_000);
    return () => clearInterval(t);
  }, [pending.size, drop]);

  return { pending, run };
}

/** uuids whose state key changed since the previous render (for a short row flash). */
export function useChangedRows(rows: Row[]): Set<string> {
  const prev = useRef<Map<string, string> | null>(null);
  const [changed, setChanged] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    const now = new Map(rows.map((r) => [r.s.uuid, r.st.key]));
    const before = prev.current;
    prev.current = now;
    if (!before) return;
    const diff = new Set(
      [...now].filter(([id, k]) => before.has(id) && before.get(id) !== k).map(([id]) => id),
    );
    if (!diff.size) return;
    setChanged(diff);
    const t = setTimeout(() => setChanged(new Set()), 600);
    return () => clearTimeout(t);
  }, [rows]);
  return changed;
}
