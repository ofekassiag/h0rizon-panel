// Admin › All servers ("Focus" view): the data the page adds on top of serverFleet.tsx.
// - Fleet status and icons: extension 1.4 `GET /api/admin/h0rizon/servers/status` and `/servers/{uuid}/icon`.
// - Saved views: extension 1.4 `/api/admin/h0rizon/views` (GET, POST, PATCH /{id}, DELETE /{id}).
// - Samples: core `GET /api/client/servers/{server}/resources` for the server open in the sheet (admins may call
//   client routes for any server: upstream shared/src/models/server/mod.rs:642-666).
// - Software: the active instance's `.h0/` meta (multi-instance servers) and MCJars builds.
// Before the extension is deployed (404) or for an admin without the permission (403), every extension part is
// simply empty: players read —, logos are monograms, Views are hidden.
import { api, unwrap } from '@h0/core/api/client';
import type { ResourceUsage } from '@h0/core/api/types';
import { newerBuild } from '@h0/core/extras';
import { isMultiInstance } from '@h0/core/minecraft/gameRoot';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { instancesKey, loadInstances } from '@/features/instances/api';
import { swName, useMcBuilds, useMcTypes } from '@/features/instances/mcjarsQueries';
import { H0Error, h0json } from '../api';
import { type ViewQuery, validateQuery } from './fleetView';

export interface FleetStatus {
  uuid: string;
  reachable: boolean;
  players_online: number | null;
  players_max: number | null;
  version: string | null;
  has_icon: boolean;
  checked_at: number;
}

const gone = (e: unknown) => e instanceof H0Error && (e.status === 404 || e.status === 403);

export const fleetKey = ['admin', 'servers', 'status'] as const;

/** uuid → players, version and icon flag; an empty map when the extension can't answer. */
export function useFleetStatus(): Map<string, FleetStatus> {
  const q = useQuery({
    queryKey: fleetKey,
    queryFn: async () => {
      try {
        return (await h0json<{ servers: FleetStatus[] }>('GET', '/api/admin/h0rizon/servers/status')).servers;
      } catch (e) {
        if (gone(e)) return [];
        throw e;
      }
    },
    refetchInterval: 30_000,
    retry: false,
  });
  const [map, setMap] = useState(() => new Map<string, FleetStatus>());
  useEffect(() => setMap(new Map((q.data ?? []).map((s) => [s.uuid, s]))), [q.data]);
  return map;
}

export const iconUrl = (uuid: string) => `/api/admin/h0rizon/servers/${uuid}/icon`;

export interface SavedView {
  id: string;
  name: string;
  query: ViewQuery;
  shared: boolean;
  mine: boolean;
  owner_username: string;
}
type RawView = Omit<SavedView, 'query'> & { query: unknown };

export const viewsKey = ['admin', 'servers', 'views'] as const;
const VIEWS = '/api/admin/h0rizon/views';

export function useSavedViews() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: viewsKey,
    queryFn: async () => {
      try {
        const r = await h0json<{ views: RawView[] }>('GET', VIEWS);
        return { available: true, views: r.views };
      } catch (e) {
        if (gone(e)) return { available: false, views: [] as RawView[] };
        throw e;
      }
    },
    retry: false,
  });
  const views: SavedView[] = [];
  for (const v of q.data?.views ?? []) {
    const query = validateQuery(v.query);
    if (query) views.push({ ...v, query });
  }
  const after = () => qc.invalidateQueries({ queryKey: viewsKey });
  return {
    ready: q.isFetched,
    available: q.data?.available ?? false,
    views,
    create: (name: string, query: ViewQuery, shared: boolean) =>
      h0json('POST', VIEWS, { name, query, shared }).then(after),
    rename: (id: string, name: string) => h0json('PATCH', `${VIEWS}/${id}`, { name }).then(after),
    share: (id: string, on: boolean) => h0json('PATCH', `${VIEWS}/${id}`, { shared: on }).then(after),
    remove: (id: string) => h0json('DELETE', `${VIEWS}/${id}`).then(after),
  };
}

export const MAX_SAMPLES = 60;

/** The open server's CPU (%) and memory (bytes) every 10 s, newest last, at most 10 minutes. */
export function useSamples(uuidShort: string | null): {
  cpu: number[];
  mem: number[];
  last: ResourceUsage | null;
} {
  const buf = useRef<{ id: string | null; cpu: number[]; mem: number[]; at: number }>({
    id: null,
    cpu: [],
    mem: [],
    at: 0,
  });
  const q = useQuery({
    queryKey: ['admin', 'servers', 'samples', uuidShort],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/resources', { params: { path: { server: uuidShort ?? '' } } }),
      ).then((d) => d.resources as ResourceUsage),
    enabled: !!uuidShort,
    refetchInterval: 10_000,
    retry: false,
    gcTime: 0,
  });
  // the panel's stored history fills the graphs the moment the sheet opens, instead of "collecting…" for 20 s
  const hist = useQuery({
    queryKey: ['admin', 'servers', 'samples-history', uuidShort],
    queryFn: () => {
      const end = new Date();
      const start = new Date(end.getTime() - MAX_SAMPLES * 10_000);
      return unwrap(
        api.GET('/api/client/servers/{server}/resources/history', {
          params: {
            path: { server: uuidShort ?? '' },
            query: { start: start.toISOString(), end: end.toISOString(), points: MAX_SAMPLES },
          },
        }),
      ).then((d) => historySamples(d.history.points as HistorySample[]));
    },
    enabled: !!uuidShort,
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
    gcTime: 0,
  });
  const b = buf.current;
  if (b.id !== uuidShort) buf.current = { id: uuidShort, cpu: [], mem: [], at: 0 };
  const cur = buf.current;
  if (q.data && q.dataUpdatedAt !== cur.at) {
    cur.at = q.dataUpdatedAt;
    cur.cpu = [...cur.cpu, q.data.cpu_absolute].slice(-MAX_SAMPLES);
    cur.mem = [...cur.mem, q.data.memory_bytes].slice(-MAX_SAMPLES);
  }
  const h = hist.data ?? { cpu: [], mem: [] };
  return {
    cpu: [...h.cpu, ...cur.cpu].slice(-MAX_SAMPLES),
    mem: [...h.mem, ...cur.mem].slice(-MAX_SAMPLES),
    last: q.data ?? null,
  };
}

interface HistorySample {
  start: string;
  cpu_average?: number | null;
  memory_average_bytes?: number | null;
}
/** History points with both averages (empty buckets, where the server was off, are skipped), oldest first. */
export function historySamples(points: HistorySample[]): { cpu: number[]; mem: number[] } {
  const cpu: number[] = [];
  const mem: number[] = [];
  for (const p of [...points].sort((a, b) => Date.parse(a.start) - Date.parse(b.start)))
    if (p.cpu_average != null && p.memory_average_bytes != null) {
      cpu.push(p.cpu_average);
      mem.push(p.memory_average_bytes);
    }
  return { cpu, mem };
}

/** "Paper 1.21.4" and "Build 233" for a multi-instance server's active instance; nulls otherwise. */
export function useServerSoftware(
  uuidShort: string,
  startup: string | null | undefined,
  enabled: boolean,
): {
  label: string | null;
  update: string | null;
  instances: number | null;
  /** what Update installs: the newest stable build of the active instance's software and version */
  next: SoftwareNext | null;
} {
  const multi = enabled && isMultiInstance({ startup });
  const inst = useQuery({
    queryKey: instancesKey(uuidShort),
    queryFn: () => loadInstances(uuidShort),
    enabled: multi,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const meta = inst.data?.items.find((x) => x.slug === inst.data?.active)?.meta ?? null;
  const types = useMcTypes(multi && !!meta);
  const type = types.data?.find((t) => t.slug === meta?.software) ?? null;
  const builds = useMcBuilds(type && meta?.build ? type.id : null, meta?.version ?? null);
  const newer = builds.data && meta?.build ? newerBuild(builds.data, meta.build) : null;
  return {
    label: meta ? `${swName(types.data, meta.software)} ${meta.version}`.trim() : null,
    update: newer?.number != null ? `Build ${newer.number}` : null,
    instances: multi && inst.data ? inst.data.items.length : null,
    next:
      newer?.number != null && type && meta && inst.data?.active
        ? {
            slug: inst.data.active,
            type: type.id,
            software: type.slug,
            version: meta.version,
            build: newer.id,
            number: newer.number,
          }
        : null,
  };
}

export interface SoftwareNext {
  /** the active instance's folder */
  slug: string;
  type: string;
  software: string;
  version: string;
  /** MCJars build id (what installFromMcjars fetches) and its public number */
  build: number;
  number: number;
}
