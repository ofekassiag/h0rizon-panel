// Content data and actions. Extension routes (S = /api/client/servers/{server}/h0rizon/market) [Verified: extension
// src/routes/engine.rs]: GET S/installed, POST S/updates/check, POST S/plan/update {target, items:[{path}]},
// POST S/plan/remove {target, paths} → {plan}; POST S/jobs {plan_sha256, confirm} → {job}; GET S/jobs/{id}.
// Turning a jar off is a core files/rename into `<dir>/.disabled/` (the server doesn't load sub-folders).
import type { InstalledView } from '@h0/core/content';
import type { ProviderId } from '@h0/core/market';
import { getDetail } from '@h0/core/marketCatalog';
import type { Finding } from '@h0/core/marketEngine';
import { platform } from '@h0/core/platform';
import { useQueries, useQuery } from '@tanstack/react-query';
import { files, listAll } from '@/features/files/queries';

export const contentKey = (id: string, target: string | null) => ['server', id, 'content', target] as const;

/** The extension's routes aren't in the generated client types; they're plain JSON. */
async function ext<T>(
  id: string,
  method: 'GET' | 'POST',
  path: string,
  target: string | null,
  body?: unknown,
): Promise<T> {
  const q = target ? `?target=${encodeURIComponent(target)}` : '';
  const auth = platform().auth();
  const r = await globalThis.fetch(
    new Request(
      new URL(
        `/api/client/servers/${encodeURIComponent(id)}/h0rizon/market/${path}${q}`,
        platform().apiBase(),
      ),
      {
        method,
        credentials: 'same-origin',
        headers: {
          Accept: 'application/json',
          ...(body ? { 'Content-Type': 'application/json' } : {}),
          ...(auth.header ? { Authorization: auth.header } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      },
    ),
  );
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((data as { errors?: string[] }).errors?.[0] ?? `HTTP ${r.status}`);
  return data as T;
}

/** The extension's installed view for one server (Home's Updates reads every server). */
export const fetchInstalled = (id: string, target: string | null) =>
  ext<InstalledView>(id, 'GET', 'installed', target);

export function useInstalled(id: string, target: string | null, enabled: boolean) {
  return useQuery({
    queryKey: contentKey(id, target),
    queryFn: () => ext<InstalledView>(id, 'GET', 'installed', target),
    enabled,
    retry: false,
    staleTime: 30_000,
  });
}

/** Jars in `<root>/<dir>/.disabled/` (missing folder = none). */
export function useDisabled(id: string, root: string | null, dirs: string[], enabled: boolean) {
  return useQuery({
    queryKey: [...contentKey(id, root), 'disabled', dirs.join(',')],
    queryFn: async () => {
      const out: { path: string; size: number }[] = [];
      for (const d of dirs) {
        let list: { name: string; file: boolean; size: number }[];
        try {
          list = (await listAll(id, `${root === '/' ? '' : root}/${d}/.disabled`)).entries;
        } catch {
          continue; // no .disabled folder
        }
        for (const e of list)
          if (e.file && /\.(jar|zip)$/i.test(e.name))
            out.push({ path: `${d}/.disabled/${e.name}`, size: e.size });
      }
      return out;
    },
    enabled: enabled && root !== null,
    retry: false,
  });
}

/** The crash detective: the end of `logs/latest.log` matched against known failures (GET S/diagnose, needs `files.read-content`). */
export const fetchDiagnosis = (id: string, target: string | null) =>
  ext<{ findings: Finding[]; rollback_job?: string | null }>(id, 'GET', 'diagnose', target);

export const checkUpdates = (id: string, target: string | null) =>
  ext<{ updates: { path: string; from: string; to_version_number: string }[] }>(
    id,
    'POST',
    'updates/check',
    target,
  );

interface Plan {
  sha256: string;
  blocked?: { reason?: string; message?: string } | null;
  warnings?: { message?: string }[];
}
export interface Job {
  id: string;
  state: string;
  error?: { message?: string } | null;
}
const FINAL = ['succeeded', 'failed', 'rolled_back', 'cancelled'];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Plans, starts the job, and waits for it to finish (the engine takes a restore point first). */
async function runPlan(
  id: string,
  target: string | null,
  path: string,
  body: unknown,
  every = 1500,
): Promise<Job> {
  const { plan } = await ext<{ plan: Plan }>(id, 'POST', path, null, { ...(body as object), target });
  if (plan.blocked)
    throw new Error(
      plan.blocked.message ?? plan.blocked.reason ?? 'The marketplace can’t do this right now.',
    );
  let { job } = await ext<{ job: Job }>(id, 'POST', 'jobs', null, {
    plan_sha256: plan.sha256,
    confirm: { accept_destructive: true },
    on_restart: false,
  });
  const end = Date.now() + 10 * 60_000;
  while (!FINAL.includes(job.state) && Date.now() < end) {
    await sleep(every);
    job = (await ext<{ job: Job }>(id, 'GET', `jobs/${encodeURIComponent(job.id)}`, null)).job;
  }
  if (job.state !== 'succeeded')
    throw new Error(job.error?.message ?? `The job ended as ${job.state.replace('_', ' ')}.`);
  return job;
}

export const updateItems = (id: string, target: string | null, paths: string[], every?: number) =>
  runPlan(id, target, 'plan/update', { items: paths.map((path) => ({ path })) }, every);

export const removeItems = (id: string, target: string | null, paths: string[], every?: number) =>
  runPlan(id, target, 'plan/remove', { paths }, every);

/** Installs one exact version of an installed project (row menu > Versions): the engine replaces the old file. */
export const installVersion = (
  id: string,
  target: string | null,
  item: { category: string; provider: string; project_id: string; version_id: string },
  every?: number,
) => runPlan(id, target, 'plan', { items: [item], options: {} }, every);

/**
 * One-line descriptions for installed items, from their marketplace records (GET C/market/{provider}/projects/{id},
 * the same query the item page uses, so it's shared and cached for an hour). At most 60 per page.
 */
export function useDescriptions(items: { provider: string; project_id: string }[]) {
  const list = items.filter((i) => i.provider && i.project_id && i.provider !== 'url').slice(0, 60);
  const qs = useQueries({
    queries: list.map((i) => ({
      queryKey: ['market', 'detail', i.provider, i.project_id],
      queryFn: () => getDetail(i.provider as ProviderId, i.project_id),
      staleTime: 60 * 60_000,
      retry: false,
    })),
  });
  const out = new Map<string, string>();
  list.forEach((i, k) => {
    const d = qs[k]?.data;
    if (d?.description) out.set(`${i.provider}:${i.project_id}`, d.description);
  });
  return out;
}

/** Moves a jar between `<dir>/x.jar` and `<dir>/.disabled/x.jar` (paths relative to the game root). */
export async function moveJar(id: string, root: string, from: string, to: string) {
  const r = root.replace(/\/$/, '');
  if (to.includes('/.disabled/')) {
    const parent = `${r}/${to.split('/.disabled/')[0]}`;
    await files.mkdir(id, parent, '.disabled').catch(() => {}); // already there is fine
  }
  await files.rename(id, r || '/', [{ from, to }]);
}
