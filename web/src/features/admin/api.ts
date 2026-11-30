// Admin data: core `/api/admin/*` routes [Verified: openapi 1.2.9] and the extension's admin routes (v0.9:
// market/queue → {presets, reports}, selfserve, curseforge). Lists are read whole (pages of 100) because the admin
// pages count by state; a panel with thousands of servers would want server-side filters (Calagopus has none).

import { api, unwrap } from '@h0/core/api/client';
import type { AdminNode, AdminServer, AdminUser, ResourceUsage } from '@h0/core/api/types';
import type { Manifest, PresetCard } from '@h0/core/marketPresets';
import { canAdmin } from '@h0/core/permissions';
import { platform } from '@h0/core/platform';
import { useQuery } from '@tanstack/react-query';

type Page<T> = { total: number; per_page: number; page: number; data: T[] };

/** Every page of a paged admin list (stops at 20 pages = 2000 rows). */
export async function all<T>(path: string, key: string, query: Record<string, unknown> = {}): Promise<T[]> {
  const out: T[] = [];
  for (let page = 1; page <= 20; page++) {
    const r = (await unwrap(
      api.GET(path as never, { params: { query: { ...query, page, per_page: 100 } } } as never),
    )) as Record<string, Page<T>>;
    const p = r[key];
    if (!p) break;
    out.push(...p.data);
    if (out.length >= p.total || !p.data.length) break;
  }
  return out;
}

export const adminKey = {
  stats: ['admin', 'stats'] as const,
  backups: ['admin', 'stats', 'backups'] as const,
  servers: ['admin', 'servers'] as const,
  nodes: ['admin', 'nodes'] as const,
  nodeHealth: ['admin', 'nodes', 'health'] as const,
  users: ['admin', 'users'] as const,
  overview: ['admin', 'system'] as const,
  updates: ['admin', 'updates'] as const,
  settings: ['admin', 'settings'] as const,
  queue: ['admin', 'market', 'queue'] as const,
  eggs: ['admin', 'eggs'] as const,
};

export const useAdminStats = () =>
  useQuery({
    queryKey: adminKey.stats,
    queryFn: () => unwrap(api.GET('/api/admin/stats/general')).then((d) => d.stats as Record<string, number>),
    retry: false,
  });

export const useBackupStats = () =>
  useQuery({
    queryKey: adminKey.backups,
    queryFn: () =>
      unwrap(api.GET('/api/admin/stats/backups')) as unknown as Promise<
        Record<'all_time' | 'today' | 'week' | 'month', { total: number; successful: number; failed: number }>
      >,
    retry: false,
  });

export const useAdminServers = () =>
  useQuery({
    queryKey: adminKey.servers,
    queryFn: () => all<AdminServer>('/api/admin/servers', 'servers'),
    retry: false,
    staleTime: 30_000,
  });

export const useAdminUsers = () =>
  useQuery({
    queryKey: adminKey.users,
    queryFn: () => all<AdminUser>('/api/admin/users', 'users'),
    retry: false,
    staleTime: 30_000,
  });

export interface NodeStats {
  cpu: { used: number; threads: number };
  memory: { used: number; total: number };
  disk: { used: number; total: number };
}
export interface NodeLive {
  node: AdminNode;
  /** null when the node didn't answer (unreachable) */
  stats: NodeStats | null;
  /** power state per server uuid */
  resources: Record<string, ResourceUsage>;
}

/** Nodes with their live system stats and server states (one call each; a failure marks the node unreachable). */
export const useNodesLive = () =>
  useQuery({
    queryKey: adminKey.nodeHealth,
    queryFn: async (): Promise<NodeLive[]> => {
      const nodes = await all<AdminNode>('/api/admin/nodes', 'nodes');
      return Promise.all(
        nodes.map(async (node) => {
          const p = { params: { path: { node: node.uuid } } } as never;
          const [st, res] = await Promise.allSettled([
            unwrap(api.GET('/api/admin/nodes/{node}/system/stats', p)),
            unwrap(api.GET('/api/admin/nodes/{node}/servers/resources', p)),
          ]);
          return {
            node,
            stats: st.status === 'fulfilled' ? ((st.value as { stats: NodeStats }).stats ?? null) : null,
            resources:
              res.status === 'fulfilled'
                ? ((res.value as { resources: Record<string, ResourceUsage> }).resources ?? {})
                : {},
          };
        }),
      );
    },
    retry: false,
    staleTime: 30_000,
    refetchInterval: 60_000,
  });

export const useSystem = () =>
  useQuery({
    queryKey: adminKey.overview,
    queryFn: () => unwrap(api.GET('/api/admin/system/overview')) as unknown as Promise<{ version: string }>,
    retry: false,
    staleTime: 300_000,
  });

export interface Updates {
  panel: { current: string; latest: string | null } | null;
  nodes: { node: AdminNode; current: string; latest: string | null }[];
}
export const useUpdates = () =>
  useQuery({
    queryKey: adminKey.updates,
    queryFn: async (): Promise<Updates> => {
      const [p, n] = await Promise.allSettled([
        unwrap(api.GET('/api/admin/system/updates')),
        unwrap(
          api.GET('/api/admin/system/updates/nodes', {
            params: { query: { page: 1, per_page: 100 } },
          } as never),
        ),
      ]);
      const info =
        p.status === 'fulfilled'
          ? (
              p.value as {
                update_information?: { panel_version: string; latest_panel_version: string } | null;
              }
            ).update_information
          : null;
      const outdated =
        n.status === 'fulfilled'
          ? ((
              n.value as {
                outdated_nodes?: Page<{
                  node: AdminNode;
                  current_version: string;
                  latest_version?: string | null;
                }>;
              }
            ).outdated_nodes?.data ?? [])
          : [];
      return {
        panel: info ? { current: info.panel_version, latest: info.latest_panel_version || null } : null,
        nodes: outdated.map((o) => ({
          node: o.node,
          current: o.current_version,
          latest: o.latest_version ?? null,
        })),
      };
    },
    retry: false,
    staleTime: 600_000,
  });

export const recheckUpdates = () => unwrap(api.POST('/api/admin/system/updates/recheck'));

export const useAdminSettings = () =>
  useQuery({
    queryKey: adminKey.settings,
    queryFn: () =>
      unwrap(api.GET('/api/admin/settings')).then((d) => d.settings as unknown as Record<string, unknown>),
    retry: false,
    staleTime: 60_000,
  });

/** Marketplace items waiting for review (extension v0.9); null when the extension doesn't answer. */
export interface QueueItem {
  preset: PresetCard;
  version: string;
  version_id?: string;
  changelog: string;
  manifest: Manifest;
  submitted_at: string;
}
export interface MarketReport {
  id: string;
  target_kind: 'listing' | 'review' | 'preset' | 'publisher';
  target_ref: string;
  reason: string;
  body: string;
  reporter_name: string;
  created_at: string;
  /** Phase 3 (D-046): what a reported review says; null when it's gone, missing on older extensions. */
  review?: {
    provider: string;
    project_id: string | null;
    rating: number | null;
    body: string | null;
    user_name: string | null;
    hidden: boolean;
  } | null;
}
export interface MarketQueue {
  presets: QueueItem[];
  reports: MarketReport[];
}

/** Extension admin routes (A = /api/admin/h0rizon/market) aren't in the generated client; plain JSON
 * [Verified: extension src/routes/presets.rs `admin::queue`, `admin::moderate`; src/routes/community.rs]. */
export const marketAdmin = <T>(method: 'GET' | 'POST', path: string, body?: unknown) =>
  h0json<T>(method, `/api/admin/h0rizon/market/${path}`, body);

/** An extension call that failed: the message from core's `{errors}`, and the HTTP status. */
export class H0Error extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** A JSON call to an extension route, with core's `{errors}` turned into an H0Error. */
export async function h0json<T>(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  url: string,
  body?: unknown,
): Promise<T> {
  const auth = platform().auth();
  const r = await globalThis.fetch(
    new Request(new URL(url, platform().apiBase()), {
      method,
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(auth.header ? { Authorization: auth.header } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    }),
  );
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new H0Error((data as { errors?: string[] }).errors?.[0] ?? `HTTP ${r.status}`, r.status);
  return data as T;
}

export const queueQuery = {
  queryKey: adminKey.queue,
  // null = the extension (or the permission) isn't there
  queryFn: () => marketAdmin<MarketQueue>('GET', 'queue').catch(() => null),
  retry: false,
  staleTime: 60_000,
} as const;
/** The whole queue (moderation page). */
export const useMarketQueueData = () => useQuery(queueQuery);
/** Just the counts (overview, alerts, sidebar). */
export const useMarketQueue = () =>
  useQuery({
    ...queueQuery,
    select: (q: MarketQueue | null) => (q ? { presets: q.presets.length, reports: q.reports.length } : null),
  });

export const useEggNames = () =>
  useQuery({
    queryKey: adminKey.eggs,
    queryFn: async () => {
      const nests = await all<{ uuid: string; name: string }>('/api/admin/nests', 'nests');
      const eggs = await Promise.all(
        nests.map((n) =>
          all<{ uuid: string; name: string; startup_commands?: Record<string, string> }>(
            `/api/admin/nests/${n.uuid}/eggs`,
            'eggs',
          )
            .then((l) => l.map((e) => ({ ...e, nest: n.uuid, nestName: n.name })))
            .catch(() => []),
        ),
      );
      return { nests: nests.length, eggs: eggs.flat() };
    },
    retry: false,
    staleTime: 600_000,
  });

/** The installed H0rizon extension's version, for the sidebar header ("H0rizon 0.9.4"); null without extensions.read. */
export const useH0Version = () =>
  useQuery({
    queryKey: ['admin', 'extensions'],
    enabled: canAdmin('extensions.read'),
    queryFn: () =>
      unwrap(api.GET('/api/admin/extensions')) as unknown as Promise<{
        extensions: { package_name: string; version: string }[];
      }>,
    select: (d) => d.extensions.find((e) => e.package_name === 'com.ofekassiag.h0rizon')?.version ?? null,
    retry: false,
    staleTime: 600_000,
  }).data ?? null;
