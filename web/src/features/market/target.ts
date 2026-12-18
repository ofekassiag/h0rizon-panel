// "Install into": the chosen server (and its instances, from the engine's targets route) for the marketplace.
// Remembered per browser under `h0:market-target` (a convenience; nothing breaks without it).
import type { ApiServer } from '@h0/core/api/types';
import type { MarketTarget } from '@h0/core/marketCompat';
import { getTargets } from '@h0/core/marketEngine';
import { can } from '@h0/core/permissions';
import { storage } from '@h0/core/storage';
import { useQuery } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { useServers } from '@/api/queries';

const KEY = 'h0:market-target';
type Saved = { server: string; instance: string | null };
const subscribers = new Set<() => void>();
let fallback: string | null = null;
const snapshot = () => fallback ?? storage.get(KEY);
function subscribe(listener: () => void) {
  subscribers.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    subscribers.delete(listener);
    window.removeEventListener('storage', listener);
  };
}
function setSelection(selection: Saved) {
  const value = JSON.stringify(selection);
  storage.set(KEY, value);
  fallback = storage.get(KEY) === value ? null : value;
  for (const listener of subscribers) listener();
}
function readSelection(value: string | null): Saved | null {
  try {
    const saved = JSON.parse(value ?? 'null') as Saved | null;
    return saved &&
      typeof saved.server === 'string' &&
      (typeof saved.instance === 'string' || saved.instance === null)
      ? saved
      : null;
  } catch {
    return null;
  }
}

export function useMarketTarget() {
  const servers = useServers();
  const list = (servers.data ?? []).filter(
    (s) => can(s, 'files.create') && can(s, 'files.read') && can(s, 'files.read-content') && !s.is_suspended,
  );
  const saved = readSelection(useSyncExternalStore(subscribe, snapshot, () => null));
  const server: ApiServer | undefined = saved ? list.find((s) => s.uuid_short === saved.server) : list[0];
  const targets = useQuery({
    queryKey: ['market', 'targets', server?.uuid_short],
    queryFn: async () => (await getTargets(server?.uuid_short ?? '')) ?? [],
    enabled: !!server,
    staleTime: 60_000,
    retry: false,
  });
  const all: MarketTarget[] = (targets.data ?? []).map((t) => ({
    ...t,
    server: server?.uuid_short ?? '',
    serverName: server?.name ?? '',
  }));
  const target = saved?.instance
    ? (all.find((t) => t.instance === saved.instance) ?? null)
    : (all.find((t) => t.instance === null) ?? all.find((t) => t.active) ?? all[0] ?? null);
  return {
    servers: list,
    server,
    targets: all,
    target,
    set: setSelection,
    error: servers.error ?? targets.error,
    retry: () => {
      void servers.refetch();
      if (server) void targets.refetch();
    },
    loading: servers.isPending || (!!server && targets.isPending),
  };
}

export const targetLabel = (t: MarketTarget | null) =>
  t
    ? `${t.instance ? `${t.serverName} › ${t.name}` : t.serverName}${t.software ? ` · ${t.software[0]?.toUpperCase()}${t.software.slice(1)}` : ''}${t.version ? ` ${t.version}` : ''}`
    : 'Pick a server';
