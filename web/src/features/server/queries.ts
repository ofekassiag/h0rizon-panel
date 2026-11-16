// Shared queries for server history (ServerOverview and Home).
import { api, unwrap } from '@h0/core/api/client';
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
