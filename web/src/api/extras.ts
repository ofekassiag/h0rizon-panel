// Client for the extension v1.0 extras (extension/com_ofekassiag_h0rizon/src/routes/extras.rs) [Verified: source,
// not yet installed on the live panel]. Every read answers `null` when the route isn't there (404/405: the
// extension is missing or older than v1.0), so each screen shows its empty state instead of an error.
import { api, unwrap } from '@h0/core/api/client';
import { mutedKinds, NOTIFY_SETTING } from '@h0/core/extras';
import { platform } from '@h0/core/platform';
import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

async function call<T>(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
): Promise<{ status: number; body: T | null; error: string | null }> {
  const auth = platform().auth();
  const r = await globalThis.fetch(
    new Request(new URL(path, platform().apiBase()), {
      method,
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(auth.header ? { Authorization: auth.header } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),
  );
  let data: unknown = null;
  try {
    data = await r.json();
  } catch {
    /* empty or not JSON (a plain 404 for an unknown route) */
  }
  const error = r.ok ? null : ((data as { errors?: string[] } | null)?.errors?.[0] ?? `HTTP ${r.status}`);
  return { status: r.status, body: r.ok ? (data as T) : null, error };
}

/** The route isn't there: extension missing or older than v1.0. */
const missing = (status: number) => status === 404 || status === 405 || status === 501;

export async function read<T>(path: string): Promise<T | null> {
  const r = await call<T>('GET', path);
  if (r.body !== null) return r.body;
  if (missing(r.status)) return null;
  throw new Error(r.error ?? 'Request failed');
}

export async function write<T>(method: 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
  const r = await call<T>(method, path, body);
  if (r.body !== null) return r.body;
  if (missing(r.status)) throw new Error('This needs the H0rizon extension v1.0, which isn’t installed yet.');
  throw new Error(r.error ?? 'Request failed');
}

export const S = (server: string) => `/api/client/servers/${encodeURIComponent(server)}/h0rizon`;

/* ---------------- health ---------------- */

export interface ExtFactor {
  key: string;
  title: string;
  evidence: string;
  points: number;
  tone: 'bad' | 'warn' | 'info';
}
export interface ExtHealth {
  health: {
    score: number;
    band: 'poor' | 'fair' | 'good' | 'excellent';
    factors: ExtFactor[];
    good: { key: string; label: string; value: string }[];
    not_counted: string[];
    calculated_at: string;
  };
  window_hours: number;
  refresh_secs: number;
  trend_7d: number | null;
  history: { at: string; score: number }[];
}

export const healthQuery = (server: string, enabled: boolean) => ({
  queryKey: ['server', server, 'h0rizon', 'health'],
  queryFn: () => read<ExtHealth>(`${S(server)}/health`),
  enabled: enabled && server !== '',
  staleTime: 60_000,
  refetchInterval: 5 * 60_000,
  retry: false,
});
export const useExtHealth = (server: string, enabled: boolean) => useQuery(healthQuery(server, enabled));

/* ---------------- automation ---------------- */

export interface Automation {
  automation: {
    stop_when_empty_minutes: number | null;
    set_by: string | null;
    empty_since: string | null;
    last_stop_at: string | null;
    last_error: string | null;
  };
  set_by_me: boolean;
}
const autoKey = (server: string) => ['server', server, 'h0rizon', 'automation'];
export const useAutomation = (server: string) =>
  useQuery({
    queryKey: autoKey(server),
    queryFn: () => read<Automation>(`${S(server)}/automation`),
    retry: false,
    staleTime: 30_000,
  });
export async function saveAutomation(qc: QueryClient, server: string, minutes: number | null) {
  const r = await write<Automation>('PUT', `${S(server)}/automation`, { stop_when_empty_minutes: minutes });
  qc.setQueryData(autoKey(server), r);
  return r;
}

/* ---------------- schedule runs ---------------- */

export interface ScheduleRuns {
  schedules: Record<string, { runs: { at: string; ok: boolean }[]; total: number; failed: number }>;
  resolution_secs: number;
  keep_days: number;
}
export const useScheduleRuns = (server: string, enabled: boolean) =>
  useQuery({
    queryKey: ['server', server, 'h0rizon', 'schedule-runs'],
    queryFn: () => read<ScheduleRuns>(`${S(server)}/schedules/runs`),
    enabled,
    retry: false,
    staleTime: 60_000,
  });

/* ---------------- notifications ---------------- */

export interface Notification {
  id: number;
  kind: string;
  title: string;
  body: string;
  link: string | null;
  server_uuid: string | null;
  created: string;
  read: boolean;
}
export interface NotificationPage {
  items: Notification[];
  unread: number;
  next: number | null;
}
export const notifKey = ['h0rizon', 'notifications'] as const;
export const useNotifications = (enabled = true) =>
  useQuery({
    queryKey: notifKey,
    queryFn: () => read<NotificationPage>('/api/client/h0rizon/notifications?limit=50'),
    enabled,
    retry: false,
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
export function useMarkRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids: number[] | 'all') =>
      write<{ unread: number }>(
        'POST',
        '/api/client/h0rizon/notifications/read',
        ids === 'all' ? { all: true } : { ids },
      ),
    onMutate: (ids) => {
      // optimistic: reading should feel instant
      qc.setQueryData<NotificationPage | null>(notifKey, (p) => {
        if (!p) return p;
        const items = p.items.map((n) => (ids === 'all' || ids.includes(n.id) ? { ...n, read: true } : n));
        return {
          ...p,
          items,
          unread:
            ids === 'all'
              ? 0
              : Math.max(0, p.unread - p.items.filter((n) => !n.read && ids.includes(n.id)).length),
        };
      });
    },
    onSettled: () => qc.invalidateQueries({ queryKey: notifKey }),
  });
}

/** Which notification kinds you muted (the bell's gear), from the Calagopus account settings blob. */
const mutedKey = ['account', 'settings', NOTIFY_SETTING] as const;
export const useMutedKinds = (enabled = true) =>
  useQuery({
    queryKey: mutedKey,
    queryFn: async () =>
      mutedKinds((await unwrap(api.GET('/api/client/account/settings'))).settings as Record<string, unknown>),
    enabled,
    retry: false,
    staleTime: 5 * 60_000,
  });
export function useSetMutedKinds() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (kinds: string[]) =>
      unwrap(
        api.PATCH('/api/client/account/settings', {
          body: { settings: { [NOTIFY_SETTING]: kinds.length ? kinds : null } },
        }),
      ),
    onMutate: (kinds) => qc.setQueryData(mutedKey, new Set(kinds)),
    onSettled: () => qc.invalidateQueries({ queryKey: mutedKey }),
  });
}

/* ---------------- follow ---------------- */

export interface FollowState {
  following: boolean;
  followers: number;
}
const followKey = (provider: string, author: string) => ['h0rizon', 'follow', provider, author];
const followPath = (provider: string, author: string) =>
  `/api/client/h0rizon/market/${encodeURIComponent(provider)}/authors/${encodeURIComponent(author)}/follow`;
export const useFollow = (provider: string, author: string, enabled: boolean) =>
  useQuery({
    queryKey: followKey(provider, author),
    queryFn: () => read<FollowState>(followPath(provider, author)),
    enabled: enabled && !!author,
    retry: false,
    staleTime: 60_000,
  });
export function useSetFollow(provider: string, author: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (on: boolean) => write<FollowState>(on ? 'PUT' : 'DELETE', followPath(provider, author)),
    onSuccess: (s) => qc.setQueryData(followKey(provider, author), s),
  });
}

// ---- extension v1.2 (brief F; routes/v12.rs) [Verified: source; not installed yet, so these answer null] ----

/** Home "Needs attention": each server's latest health result with its bad/warn factors and plugin errors. */
export interface ExtAttention {
  servers: {
    server_uuid: string;
    name: string;
    score: number;
    band: string;
    factors: { key: string; title: string; evidence?: string; tone: 'bad' | 'warn' }[];
    plugin_errors: { plugin: string; kind: string | null; count: number }[];
    calculated_at: string;
  }[];
  refresh_secs: number;
}
export const useAttention = (enabled: boolean) =>
  useQuery({
    queryKey: ['h0rizon', 'attention'],
    queryFn: () => read<ExtAttention>('/api/client/h0rizon/attention'),
    enabled,
    staleTime: 5 * 60_000,
    retry: false,
  });

/** Who owns each server shared with you ("by Alex"), keyed by server uuid. */
export const useSharedOwners = (enabled: boolean) =>
  useQuery({
    queryKey: ['h0rizon', 'shared', 'owners'],
    queryFn: () =>
      read<{ owners: Record<string, { username: string }> }>('/api/client/h0rizon/shared/owners').then(
        (d) => d?.owners ?? null,
      ),
    enabled,
    staleTime: 10 * 60_000,
    retry: false,
  });

/** Public count of nodes answering (sign-in page "· 3 nodes online"); null without the extension. */
export const useNodesOnline = () =>
  useQuery({
    queryKey: ['h0rizon', 'nodes', 'online'],
    queryFn: () => read<{ online: number }>('/api/auth/h0rizon/nodes/online').then((d) => d?.online ?? null),
    staleTime: 60_000,
    retry: false,
  });
