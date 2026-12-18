// Short-lived, target-specific results from the engine's compatibility plan.
import type { CategoryId, Listing, SourceId } from '@h0/core/marketCatalog';
import { type MarketTarget, quickCompat } from '@h0/core/marketCompat';
import type { Plan } from '@h0/core/marketEngine';
import { storage } from '@h0/core/storage';
import { useSyncExternalStore } from 'react';

type Verdict = 'ok' | 'no';
type Entry = { verdict: Verdict; expires: number };
const KEY = 'h0:compat:v2';
const TTL = 5 * 60_000;
const MAX = 400;
const map = new Map<string, Entry>();
let tick = 0;
let loaded = false;
const subs = new Set<() => void>();

function load() {
  if (!loaded) {
    loaded = true;
    const entries = storage.json<[string, Entry][]>(KEY, []);
    for (const row of Array.isArray(entries) ? entries : []) {
      if (!Array.isArray(row)) continue;
      const [key, entry] = row;
      if (entry?.expires > Date.now() && ['ok', 'no'].includes(entry.verdict)) map.set(key, entry);
    }
  }
  return map;
}

/** Provider, project, category and exact target are all part of a compatibility result. */
export function checkKey(
  provider: SourceId,
  id: string,
  category: CategoryId,
  t: MarketTarget | null,
): string | null {
  if (!t) return null;
  return JSON.stringify([provider, id, category, t.server, t.instance, t.software, t.version]);
}

export function compat(l: Listing, c: CategoryId, t: MarketTarget | null) {
  return quickCompat(l, c, t, checked(checkKey(l.provider ?? 'modrinth', l.project_id, c, t)));
}

/** Only a fresh plan for the default version establishes listing compatibility. */
export function rememberPlan(key: string | null, plan: Plan, project: string, explicitVersion: boolean) {
  if (!key || explicitVersion) return;
  const incompatible = plan.incompatible?.some((i) => i.project_id === project);
  const verdict = incompatible ? 'no' : plan.blocked || plan.incompatible?.length ? null : 'ok';
  const entries = load();
  if (!verdict && !entries.has(key)) return;
  entries.delete(key);
  if (verdict) entries.set(key, { verdict, expires: Date.now() + TTL });
  for (const [id, entry] of entries) if (entry.expires <= Date.now()) entries.delete(id);
  while (entries.size > MAX) entries.delete(entries.keys().next().value as string);
  storage.setJson(KEY, [...entries]);
  tick++;
  for (const listener of subs) listener();
}

export function checked(key: string | null): Verdict | null {
  const entry = key ? load().get(key) : undefined;
  return entry && entry.expires > Date.now() ? entry.verdict : null;
}

export function useChecks(): number {
  return useSyncExternalStore(
    (listener) => {
      subs.add(listener);
      return () => subs.delete(listener);
    },
    () => tick,
  );
}
