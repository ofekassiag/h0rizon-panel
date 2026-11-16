// Shared queries for a server's pages (layout, overview, pop-out) and Home.
import { api, unwrap } from '@h0/core/api/client';
import type { ApiServer } from '@h0/core/api/types';
import { instanceRoot, isMultiInstance } from '@h0/core/minecraft/gameRoot';
import { useQuery } from '@tanstack/react-query';
import { getPlayerHistory } from '@/api/h0rizon';
import type { HistPoint } from './history';

/** Resource history over the last `seconds`, split into `points` slices [Verified: openapi 1.2.9]. */
export function historyQuery(id: string, seconds: number, points: number, enabled = true) {
  return {
    queryKey: ['server', id, 'resources', 'history', seconds, points],
    queryFn: () => {
      const end = new Date();
      const start = new Date(end.getTime() - seconds * 1000);
      return unwrap(
        api.GET('/api/client/servers/{server}/resources/history', {
          params: {
            path: { server: id },
            query: { start: start.toISOString(), end: end.toISOString(), points },
          },
        }),
      ).then((d) => ({
        start: start.getTime(),
        end: end.getTime(),
        points: d.history.points as HistPoint[],
      }));
    },
    enabled,
    retry: false,
    staleTime: 60_000,
    refetchInterval: Math.max(60_000, (seconds / points) * 1000),
  };
}

/** Server-recorded players (extension v0.3); null data = not available. */
export function playersQuery(id: string, seconds: number, points: number, enabled = true) {
  return {
    queryKey: ['server', id, 'h0rizon', 'players-history', seconds, points],
    queryFn: () => {
      const end = Date.now();
      return getPlayerHistory(id, end - seconds * 1000, end, points);
    },
    enabled,
    retry: false,
    staleTime: 60_000,
  };
}

/** GET /api/client/servers/{server}: answers even while the server is locked (Calagopus IGNORED_STATUS_PATHS). */
export function useServer(id: string) {
  return useQuery({
    queryKey: ['server', id],
    queryFn: () =>
      unwrap(api.GET('/api/client/servers/{server}', { params: { path: { server: id } } })).then(
        (d) => d.server as ApiServer,
      ),
    staleTime: 15_000,
  });
}

/** A file's text, or null when it doesn't exist (404) or can't be read. */
export async function readText(id: string, file: string): Promise<string | null> {
  const r = await api.GET('/api/client/servers/{server}/files/contents', {
    params: { path: { server: id }, query: { file } },
    parseAs: 'text',
  });
  return r.response.ok ? String(r.data ?? '') : null;
}

/** Writes a text file (files/write needs `files.create`, PITFALLS). */
export async function writeText(id: string, file: string, content: string): Promise<void> {
  await unwrap(
    api.POST('/api/client/servers/{server}/files/write', {
      params: { path: { server: id }, query: { file } },
      body: content as never,
      bodySerializer: (b: unknown) => b as string,
      headers: { 'Content-Type': 'text/plain' },
    }),
  );
}

/**
 * Where the game's files live: `/`, or the active instance's folder on H0rizon-egg servers (`.h0/active`). `root`
 * is null while unknown or when no instance is active; game files must be read with `at(root, …)` (PITFALLS).
 */
export function useGameRoot(s: ApiServer | undefined): { root: string | null; multi: boolean } {
  const multi = !!s && isMultiInstance(s);
  const q = useQuery({
    queryKey: ['server', s?.uuid_short ?? '', 'instances', 'active'],
    queryFn: () => readText(s?.uuid_short ?? '', '/.h0/active'),
    enabled: multi && !s?.is_suspended,
    staleTime: 15_000,
    retry: false,
  });
  if (!s) return { root: null, multi: false };
  if (!multi) return { root: '/', multi: false };
  return { root: instanceRoot(q.data), multi: true };
}
