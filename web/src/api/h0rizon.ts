import { ApiError } from '@h0/core/api/client';
import { recordPlayers } from '@h0/core/minecraft/playerHistory';
import { useQuery } from '@tanstack/react-query';

/**
 * Client for the H0rizon Calagopus extension (`extension/com_ofekassiag_h0rizon`). These routes aren't
 * in the stock 1.2.9 spec, so they're called with plain fetch, and every caller must cope with the
 * extension not being installed (route → 404).
 */
async function get<T>(path: string): Promise<{ status: number; body: T | { errors?: string[] } | null }> {
  const r = await globalThis.fetch(
    new Request(new URL(path, globalThis.location?.origin ?? 'http://localhost'), {
      headers: { Accept: 'application/json' },
      credentials: 'same-origin',
    }),
  );
  let body: unknown = null;
  try {
    body = await r.json();
  } catch {
    /* empty or non-JSON (e.g. a plain 404 for an unknown route) */
  }
  return { status: r.status, body: body as T | null };
}
const messages = (b: unknown) => ((b as { errors?: string[] } | null)?.errors ?? []).join(' ');

/** Probe with an invalid name: our route answers 400 without calling Mojang; no extension → 404. */
export function useExtensionAvailable() {
  return useQuery({
    queryKey: ['h0rizon', 'extension'],
    queryFn: async () => (await get('/api/client/h0rizon/minecraft/profiles/_')).status === 400,
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  });
}

export type MinecraftProfile = { uuid: string; name: string };

/** Mojang profile, null if no such account. Throws ApiError on other failures. */
export async function lookupProfile(name: string): Promise<MinecraftProfile | null> {
  const { status, body } = await get<MinecraftProfile>(
    `/api/client/h0rizon/minecraft/profiles/${encodeURIComponent(name)}`,
  );
  if (status === 200 && body && 'uuid' in body) return body;
  if (status === 404 && /no Minecraft account/.test(messages(body))) return null;
  throw new ApiError(status, [
    messages(body) || (status === 404 ? 'The H0rizon extension is not installed.' : 'Lookup failed'),
  ]);
}

export type MinecraftStatus = {
  reachable: boolean;
  error?: string | null;
  motd?: string | null;
  version?: string | null;
  players_online?: number | null;
  players_max?: number | null;
  sample: { name: string; id: string }[];
  latency_ms?: number | null;
};

/** Live game status via Server List Ping; `null` data = extension not installed (or no permission). */
export function mcStatusQuery(serverId: string, enabled: boolean) {
  return {
    queryKey: ['server', serverId, 'h0rizon', 'mc-status'],
    queryFn: async (): Promise<MinecraftStatus | null> => {
      const { status, body } = await get<MinecraftStatus>(
        `/api/client/servers/${serverId}/h0rizon/minecraft/status`,
      );
      if (status === 200 && body && 'reachable' in body) {
        if (body.reachable && body.players_online != null)
          recordPlayers(serverId, body.players_online, body.players_max ?? 0);
        return body;
      }
      return null;
    },
    enabled: enabled && serverId !== '',
    refetchInterval: 15_000,
    retry: false,
  };
}

export function useMinecraftStatus(serverId: string, enabled: boolean) {
  return useQuery(mcStatusQuery(serverId, enabled));
}

export type PlayerHistoryPoint = { start: string; players: number; max_players: number };

/**
 * Server-recorded player counts (extension v0.3, ADR 0008): peak per 5-minute bucket. `null` = extension older
 * than v0.3 (404) or no permission, so the chart falls back to the browser's own recording.
 */
export async function getPlayerHistory(
  serverId: string,
  startMs: number,
  endMs: number,
  points: number,
): Promise<PlayerHistoryPoint[] | null> {
  const q = new URLSearchParams({
    start: new Date(startMs).toISOString(),
    end: new Date(endMs).toISOString(),
    points: String(points),
  });
  const { status, body: raw } = await get<{ points?: PlayerHistoryPoint[] }>(
    `/api/client/servers/${serverId}/h0rizon/minecraft/players/history?${q}`,
  );
  const body = raw as { points?: PlayerHistoryPoint[] } | null;
  if (status !== 200 || !body || !Array.isArray(body.points)) return null;
  return body.points.filter(
    (p) => p && typeof p.start === 'string' && Number.isFinite(p.players) && Number.isFinite(p.max_players),
  );
}

/* ---------- First-run setup of a self-serve server (extension v0.4, ADR 0006) ---------- */

export type SetupState = {
  /** Made by the self-serve route. Anything else gets no setup screen. */
  self_serve: boolean;
  phase: 'installing' | 'install_failed' | 'ready' | 'busy';
  can_retry: boolean;
};

/** `null` = extension older than v0.4, or not the caller's server (404). */
export async function getSetupState(serverId: string): Promise<SetupState | null> {
  const { status, body } = await get<SetupState>(`/api/client/h0rizon/servers/${serverId}/setup`);
  if (status === 200 && body && 'phase' in body && typeof body.self_serve === 'boolean') return body;
  return null;
}

/** Runs a failed first install again (owner of a self-serve server only). */
export async function retrySetup(serverId: string): Promise<void> {
  const { status, body } = await send('POST', `/api/client/h0rizon/servers/${serverId}/setup/retry`, {});
  if (status === 202 || status === 200) return;
  throw new ApiError(status, [messages(body) || 'Could not start the installation again']);
}

/** Only asked while core reports the server as installing or install_failed. */
export function useSetupState(serverId: string, coreStatus: string | null | undefined) {
  const locked = coreStatus === 'installing' || coreStatus === 'install_failed';
  return useQuery({
    queryKey: ['server', serverId, 'h0rizon', 'setup', coreStatus ?? 'ready'],
    queryFn: () => getSetupState(serverId),
    enabled: locked && serverId !== '',
    staleTime: 30_000,
    retry: false,
  });
}

/* ---------- Self-serve server creation (extension v0.2, ADR 0005) ---------- */

async function send<T>(
  method: 'POST' | 'PUT',
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
): Promise<{ status: number; body: T | { errors?: string[] } | null }> {
  const r = await globalThis.fetch(
    new Request(new URL(path, globalThis.location?.origin ?? 'http://localhost'), {
      method,
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...headers },
      credentials: 'same-origin',
      body: JSON.stringify(body),
    }),
  );
  let parsed: unknown = null;
  try {
    parsed = await r.json();
  } catch {
    /* empty */
  }
  return { status: r.status, body: parsed as T | null };
}

export type SelfServeQuota = {
  enabled: boolean;
  max_servers: number;
  used: number;
  plan: { memory_mb: number; disk_mb: number; cpu_percent: number; backups: number };
};

export const selfServeKey = ['h0rizon', 'selfserve', 'quota'] as const;

/** The signed-in user's self-serve quota; `null` = the extension (v0.2+) isn't installed. */
export function useSelfServeQuota(enabled = true) {
  return useQuery({
    queryKey: selfServeKey,
    queryFn: async () => {
      const { status, body } = await get<SelfServeQuota>('/api/client/h0rizon/servers/quota');
      if (status === 200 && body && 'enabled' in body) return body;
      if (status === 404) return null;
      throw new ApiError(status, [messages(body) || 'Could not load your server quota']);
    },
    enabled,
    staleTime: 30_000,
    retry: false,
  });
}

/** Creates a server for the signed-in user. Reuse `key` when retrying the same request. */
export async function createServer(name: string, key: string): Promise<{ server: string; created: boolean }> {
  const { status, body } = await send<{ server: string; created: boolean }>(
    'POST',
    '/api/client/h0rizon/servers',
    { name },
    { 'Idempotency-Key': key },
  );
  if ((status === 200 || status === 201) && body && 'server' in body) return body;
  throw new ApiError(status, [messages(body) || 'Creating the server failed']);
}

export type SelfServeConfig = {
  enabled: boolean;
  node_uuid: string | null;
  egg_uuid: string | null;
  memory_mb: number;
  disk_mb: number;
  cpu_percent: number;
  port_start: number;
  port_end: number;
  backups: number;
  schedules: number;
};
export type QuotaRow = { user_uuid: string; username: string; max_servers: number; used: number };

export const selfServeAdminKey = ['h0rizon', 'selfserve', 'admin'] as const;

/** Admin settings; `null` = extension v0.2 not installed. */
export async function getSelfServeConfig(): Promise<SelfServeConfig | null> {
  const { status, body } = await get<{ config: SelfServeConfig }>('/api/admin/h0rizon/selfserve');
  if (status === 200 && body && 'config' in body) return body.config;
  if (status === 404) return null;
  throw new ApiError(status, [messages(body) || 'Could not load the self-serve settings']);
}

export async function putSelfServeConfig(config: SelfServeConfig): Promise<SelfServeConfig> {
  const { status, body } = await send<{ config: SelfServeConfig }>(
    'PUT',
    '/api/admin/h0rizon/selfserve',
    config,
  );
  if (status === 200 && body && 'config' in body) return body.config;
  throw new ApiError(status, [messages(body) || 'Saving the self-serve settings failed']);
}

export async function listQuotas(): Promise<QuotaRow[]> {
  const { status, body } = await get<{ quotas: QuotaRow[] }>('/api/admin/h0rizon/quotas');
  if (status === 200 && body && 'quotas' in body) return body.quotas;
  throw new ApiError(status, [messages(body) || 'Could not load quotas']);
}

export async function setQuota(user: string, maxServers: number): Promise<void> {
  const { status, body } = await send('PUT', `/api/admin/h0rizon/quotas/${encodeURIComponent(user)}`, {
    max_servers: maxServers,
  });
  if (status !== 200) throw new ApiError(status, [messages(body) || 'Saving the quota failed']);
}
