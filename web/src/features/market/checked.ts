// What real install checks found (owner 2026-11-17: cards said "Should work" on things that didn't). The install
// dialog records the engine's plan verdict, and a failed install job records "no"; cards pass it to quickCompat.
// Kept per browser (localStorage `h0:compat`, at most 400 entries); it's a hint, the engine still decides.
import type { CategoryId, Listing } from '@h0/core/marketCatalog';
import { quickCompat } from '@h0/core/marketCompat';
import type { EngineTarget } from '@h0/core/marketEngine';
import { useSyncExternalStore } from 'react';

type Verdict = 'ok' | 'no';
const KEY = 'h0:compat';
const MAX = 400;
let map: Map<string, Verdict> | null = null;
let tick = 0;
const subs = new Set<() => void>();

function load(): Map<string, Verdict> {
  if (map) return map;
  map = new Map();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]') as [string, Verdict][];
    for (const [k, v] of raw) if (v === 'ok' || v === 'no') map.set(k, v);
  } catch {
    /* private mode or bad data: start empty */
  }
  return map;
}

/** One item on one kind of target (software + Minecraft version); the platform is left out so merged rows match. */
export function checkKey(id: string, t: EngineTarget | null): string | null {
  if (!t) return null;
  return [id, t.software ?? '', t.version ?? ''].join('|');
}

/** quickCompat with what a real check found for this item. */
export function compat(l: Listing, c: CategoryId, t: EngineTarget | null) {
  return quickCompat(l, c, t, checked(checkKey(l.project_id, t)));
}

export function rememberCheck(key: string | null, v: Verdict) {
  if (!key) return;
  const m = load();
  if (m.get(key) === v) return;
  m.delete(key);
  m.set(key, v);
  while (m.size > MAX) m.delete(m.keys().next().value as string);
  try {
    localStorage.setItem(KEY, JSON.stringify([...m]));
  } catch {
    /* storage full or blocked: keep it for this tab */
  }
  tick++;
  for (const f of subs) f();
}

export function checked(key: string | null): Verdict | null {
  return key ? (load().get(key) ?? null) : null;
}

/** Re-render when a check is recorded (call once per page that draws cards). */
export function useChecks(): number {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => tick,
  );
}
