// "Install into": the chosen server (and its instances, from the engine's targets route) for the marketplace.
// Remembered per browser under `h0:market-target` (a convenience; nothing breaks without it).
import type { ApiServer } from '@h0/core/api/types';
import type { MarketTarget } from '@h0/core/marketCompat';
import { getTargets } from '@h0/core/marketEngine';
import { can } from '@h0/core/permissions';
import { storage } from '@h0/core/storage';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useServers } from '@/api/queries';

const KEY = 'h0:market-target';
type Saved = { server: string; instance: string | null };

export function useMarketTarget() {
  const servers = useServers();
  const list = (servers.data ?? []).filter((s) => can(s, 'files.create') && !s.is_suspended);
  const [saved, setSaved] = useState<Saved | null>(() => storage.json<Saved | null>(KEY, null));
  const server: ApiServer | undefined = list.find((s) => s.uuid_short === saved?.server) ?? list[0];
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
  const target =
    all.find((t) => t.instance === (saved?.server === server?.uuid_short ? saved?.instance : undefined)) ??
    all.find((t) => t.active) ??
    all[0] ??
    null;
  const set = (s: Saved) => {
    setSaved(s);
    storage.setJson(KEY, s);
  };
  return {
    servers: list,
    server,
    targets: all,
    target,
    set,
    loading: servers.isPending || (!!server && targets.isPending),
  };
}

export const targetLabel = (t: MarketTarget | null) =>
  t
    ? `${t.instance ? `${t.serverName} › ${t.name}` : t.serverName}${t.software ? ` · ${t.software[0]?.toUpperCase()}${t.software.slice(1)}` : ''}${t.version ? ` ${t.version}` : ''}`
    : 'Pick a server';
