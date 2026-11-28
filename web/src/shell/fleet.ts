// Every server's live state for the shell (Variant 9 rail rings, servers fly-out, status bar). Same query key as
// Home's cards (qk.resources), so the requests are shared: Home polls every 10 s, the shell every 30 s.

import { api, unwrap } from '@h0/core/api/client';
import type { ApiServer, ResourceUsage } from '@h0/core/api/types';
import { useQueries } from '@tanstack/react-query';
import { qk } from '@/api/queries';

export type Res = ResourceUsage | undefined;

/** what a server's tile says at a glance; `attn` is memory past 85 % while running */
export type Look = 'running' | 'attn' | 'installing' | 'error' | 'off';

export const memShare = (s: ApiServer, r: Res) => {
  const lim = s.limits.memory * 1024 * 1024 || r?.memory_limit_bytes || 0;
  return r && lim ? r.memory_bytes / lim : 0;
};

export function look(s: ApiServer, r: Res): Look {
  if (s.is_suspended || s.status === 'install_failed') return 'error';
  if (s.status === 'installing' || s.is_transferring) return 'installing';
  if (r?.state === 'running' || r?.state === 'starting') return memShare(s, r) > 0.85 ? 'attn' : 'running';
  return 'off';
}

export const LOOK_LABEL: Record<Look, string> = {
  running: 'Running',
  attn: 'Running',
  installing: 'Installing',
  error: 'Needs you',
  off: 'Offline',
};

export function useFleet(list: ApiServer[]): Map<string, Res> {
  const res = useQueries({
    queries: list.map((s) => ({
      queryKey: qk.resources(s.uuid_short),
      queryFn: () =>
        unwrap(
          api.GET('/api/client/servers/{server}/resources', { params: { path: { server: s.uuid_short } } }),
        ).then((d) => d.resources as ResourceUsage),
      refetchInterval: 30_000,
      refetchIntervalInBackground: false,
      staleTime: 10_000,
      // no retry: the next poll is 30 s away, and a save that refreshes the server (['server', id]) waits for this
      retry: false,
      enabled: !s.is_suspended && s.status !== 'installing',
    })),
  });
  return new Map(list.map((s, i) => [s.uuid, res[i]?.data]));
}

export type NodePing = { uuid: string; name: string; ok: boolean | null; ms: number | null };

/**
 * Each node your servers run on, and how long the panel takes to answer for it: the time of
 * `GET /api/client/servers/nodes/{node}/resources` (the panel asks that node's Wings for its servers' usage), so it
 * is the round trip browser → panel → node. Every 30 s while the tab is visible; `ok: null` before the first answer.
 */
export function useNodePings(list: ApiServer[]): NodePing[] {
  const nodes = [...new Map(list.map((s) => [s.node_uuid, s.node_name])).entries()];
  const res = useQueries({
    queries: nodes.map(([uuid]) => ({
      queryKey: ['node', uuid, 'ping'],
      queryFn: async () => {
        const t = performance.now();
        try {
          await unwrap(
            api.GET('/api/client/servers/nodes/{node}/resources', { params: { path: { node: uuid } } }),
          );
          return { ok: true, ms: Math.round(performance.now() - t) };
        } catch {
          return { ok: false, ms: null };
        }
      },
      refetchInterval: 30_000,
      refetchIntervalInBackground: false,
      retry: false,
    })),
  });
  return nodes.map(([uuid, name], i) => ({
    uuid,
    name,
    ok: res[i]?.data?.ok ?? null,
    ms: res[i]?.data?.ms ?? null,
  }));
}
