import type { ProviderId } from './market';
import type { CategoryId } from './marketCatalog';

/**
 * Marketplace install engine (MARKETPLACE_PLAN.md §5, §7; extension v0.7). The extension builds a plan from catalog
 * data (never from client URLs or paths), the user confirms it (bound to its sha256), and a durable job runs it with
 * per-op permission checks, a restore point and rollback. Every getter returns `null` on 404 (older extension), so
 * the SPA can fall back to the browser installer.
 */
const srv = (id: string) => `/api/client/servers/${encodeURIComponent(id)}/h0rizon/market`;
const LIB = '/api/client/h0rizon/market/library';

export interface EngineTarget {
  instance: string | null;
  name: string;
  root: string;
  software: string | null;
  version: string | null;
  active: boolean;
}

export interface PlanOp {
  op: string;
  path?: string;
  to?: string;
  url?: string;
  size?: number;
  reason?: string;
  [k: string]: unknown;
}

export interface PlanItem {
  category: CategoryId;
  provider: ProviderId;
  project_id: string;
  version_id: string;
  version_number: string;
  title?: string | null;
  required_by?: string[];
}

export interface Plan {
  sha256: string;
  target: { instance: string | null; root: string; name?: string; profile?: Record<string, unknown> };
  summary: {
    download_bytes: number;
    adds: number;
    replaces: number;
    removes: number;
    needs_restart: boolean;
  };
  restore_point: { kind: 'snapshot' | 'backup' | 'both' | 'none'; paths?: string[]; reason?: string | null };
  ops: PlanOp[];
  items: PlanItem[];
  warnings: { code: string; text: string }[];
  conflicts: { text: string; items?: string[] }[];
  blocked: null | { reason: string };
  /** v0.7 extras */
  kind?: string;
  optional?: { project_id: string; required_by: string[] }[];
  incompatible?: { project_id: string; reasons: string[]; fixes: string[] }[];
}

export type JobState =
  | 'queued'
  | 'waiting_restart'
  | 'running'
  | 'cancelling'
  | 'rolling_back'
  | 'succeeded'
  | 'failed'
  | 'rolled_back'
  | 'cancelled';

export interface Job {
  id: string;
  kind: string;
  state: JobState;
  step: number;
  total: number;
  progress?: { bytes_done?: number | null; current?: string | null } | null;
  items?: PlanItem[];
  error?: { message?: string; rolled_back?: boolean; undo_errors?: string[] } | string | null;
  instance?: string | null;
  on_restart?: boolean;
  rollback_of?: string | null;
  restore_point?: { backup_uuid?: string | null; snapshot_dir?: string | null } | null;
  created_at: string;
  updated_at: string;
  can_cancel: boolean;
  can_rollback: boolean;
  /** added by the SPA, so the tray can link to the server */
  server?: string;
}

export const FINAL: JobState[] = ['succeeded', 'failed', 'rolled_back', 'cancelled'];
export const isFinal = (s: JobState) => FINAL.includes(s);

export interface InstalledItem {
  category: CategoryId;
  provider: ProviderId;
  project_id: string;
  version_id: string;
  version_number: string;
  path: string;
  size: number;
  origin: 'marketplace' | 'preset' | 'adopted';
  pinned?: boolean;
  installed_at?: string;
  title?: string | null;
  icon_url?: string | null;
  latest_version_id?: string | null;
  latest_version_number?: string | null;
  update?: boolean;
  flag?: { level: 'malicious' | 'vulnerable' | 'deprecated'; note: string } | null;
}

export interface Installed {
  channel: 'release' | 'beta';
  items: InstalledItem[];
  unknown: { path: string; size: number }[];
  modpack?: unknown;
}

export interface Finding {
  kind: string;
  text: string;
  path?: string | null;
  project_id?: string | null;
  /** `missing_dependency`: the names the log says are missing (e.g. `Vault`). */
  missing?: string[];
}

export interface LibraryRow extends InstalledItem {
  server: string;
  server_name?: string | null;
  instance: string | null;
}

export interface HistoryRow {
  id: number;
  at: string;
  server_uuid?: string | null;
  instance_slug?: string | null;
  job_id?: string | null;
  action: string;
  subject: Record<string, unknown>;
  outcome: string;
}

export class EngineError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function call(path: string, init: RequestInit = {}) {
  const r = await globalThis.fetch(
    new Request(new URL(path, globalThis.location?.origin ?? 'http://localhost'), {
      credentials: 'same-origin',
      ...init,
      headers: {
        Accept: 'application/json',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init.headers as Record<string, string> | undefined),
      },
    }),
  );
  let body: unknown = null;
  try {
    body = await r.json();
  } catch {
    /* empty */
  }
  return { status: r.status, body };
}
const errText = (b: unknown, fallback: string) =>
  ((b as { errors?: string[] } | null)?.errors ?? []).join(' ') || fallback;

async function req<T>(path: string, pick: (b: unknown) => T | undefined, what: string, init?: RequestInit) {
  const { status, body } = await call(path, init);
  // 404 = route missing (older extension) or the thing is gone; callers treat both as "not there"
  if (status === 404) return null;
  const v = status >= 200 && status < 300 ? pick(body) : undefined;
  if (v === undefined) throw new EngineError(errText(body, `${what} failed (${status})`), status);
  return v;
}
const key =
  <T>(k: string) =>
  (b: unknown) =>
    (b as Record<string, T> | null)?.[k] ?? undefined;
const post = (body: unknown, headers?: Record<string, string>): RequestInit => ({
  method: 'POST',
  body: JSON.stringify(body),
  headers,
});
const tq = (target: string | null) => (target ? `?target=${encodeURIComponent(target)}` : '');

/** `null` = this server's extension has no engine (v0.6 or older). */
export const getTargets = (server: string) =>
  req(`${srv(server)}/targets`, key<EngineTarget[]>('targets'), 'Loading targets');

export const planInstall = (
  server: string,
  target: string | null,
  items: { category: CategoryId; provider: ProviderId; project_id: string; version_id?: string | null }[],
  options: { include_optional?: string[]; replace_world?: boolean; world_name?: string } = {},
) => req(`${srv(server)}/plan`, key<Plan>('plan'), 'Planning', post({ target, items, options }));

export const planRemove = (server: string, target: string | null, paths: string[]) =>
  req(`${srv(server)}/plan/remove`, key<Plan>('plan'), 'Planning', post({ target, paths }));

export const planUpdate = (server: string, target: string | null, paths: string[]) =>
  req(
    `${srv(server)}/plan/update`,
    key<Plan>('plan'),
    'Planning',
    post({ target, items: paths.map((path) => ({ path })) }),
  );

export function startJob(
  server: string,
  plan: Plan,
  confirm: { typed?: string; accept_destructive: boolean },
  opts: { on_restart?: boolean } = {},
) {
  const idem = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
  return req(
    `${srv(server)}/jobs`,
    key<Job>('job'),
    'Starting the install',
    post({ plan_sha256: plan.sha256, confirm, on_restart: !!opts.on_restart }, { 'Idempotency-Key': idem }),
  );
}

export const getJob = (server: string, id: string) =>
  req(`${srv(server)}/jobs/${encodeURIComponent(id)}`, key<Job>('job'), 'Loading the job');
export const listJobs = (server: string) =>
  req(`${srv(server)}/jobs?limit=20`, key<Job[]>('jobs'), 'Loading jobs');
export const cancelJob = (server: string, id: string) =>
  req(`${srv(server)}/jobs/${encodeURIComponent(id)}/cancel`, key<Job>('job'), 'Cancelling', post({}));
export const rollbackJob = (server: string, id: string) =>
  req(`${srv(server)}/jobs/${encodeURIComponent(id)}/rollback`, key<Job>('job'), 'Rolling back', post({}));

export const getInstalled = (server: string, target: string | null) =>
  req(
    `${srv(server)}/installed${tq(target)}`,
    (b) => (b && Array.isArray((b as Installed).items) ? (b as Installed) : undefined),
    'Loading installed content',
  );
export const reconcile = (server: string, target: string | null) =>
  req(
    `${srv(server)}/installed/reconcile${tq(target)}`,
    (b) => (b && Array.isArray((b as Installed).items) ? (b as Installed) : undefined),
    'Scanning',
    post({}),
  );
export const checkUpdates = (server: string, target: string | null) =>
  req(
    `${srv(server)}/updates/check${tq(target)}`,
    key<
      { path: string; project_id: string; from: string; to_version_id: string; to_version_number: string }[]
    >('updates'),
    'Checking for updates',
    post({}),
  );
export const putContentSettings = (
  server: string,
  target: string | null,
  s: { channel?: 'release' | 'beta'; pins?: Record<string, boolean> },
) =>
  req(`${srv(server)}/settings${tq(target)}`, (b) => b ?? {}, 'Saving', {
    method: 'PUT',
    body: JSON.stringify(s),
  });
export const diagnose = (server: string, target: string | null) =>
  req(
    `${srv(server)}/diagnose${tq(target)}`,
    (b) =>
      b && Array.isArray((b as { findings?: unknown }).findings)
        ? (b as { findings: Finding[]; rollback_job?: string | null })
        : undefined,
    'Checking for problems',
  );

export const getLibrary = (p: { category?: string; server?: string; has_update?: boolean } = {}) => {
  const u = new URLSearchParams();
  if (p.category) u.set('category', p.category);
  if (p.server) u.set('server', p.server);
  if (p.has_update) u.set('has_update', 'true');
  return req(`${LIB}${u.size ? `?${u}` : ''}`, key<LibraryRow[]>('items'), 'Loading your library');
};
export const getHistory = (before?: number) =>
  req(
    `${LIB}/history?limit=50${before ? `&before=${before}` : ''}`,
    key<HistoryRow[]>('events'),
    'Loading history',
  );

/** Plans with anything other than adds need the explicit "I understand" confirmation. */
export const isDestructive = (p: Plan) => p.summary.replaces > 0 || p.summary.removes > 0;
