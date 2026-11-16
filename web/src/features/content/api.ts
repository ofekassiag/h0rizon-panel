// Content data and actions. Extension routes (S = /api/client/servers/{server}/h0rizon/market) [Verified: extension
// src/routes/engine.rs]: GET S/installed, POST S/updates/check, POST S/plan/update {target, items:[{path}]},
// POST S/plan/remove {target, paths} → {plan}; POST S/jobs {plan_sha256, confirm} → {job}; GET S/jobs/{id}.
// Turning a jar off is a core files/rename into `<dir>/.disabled/` (the server doesn't load sub-folders).
import { api } from '@h0/core/api/client';
import type { InstalledView } from '@h0/core/content';
import { platform } from '@h0/core/platform';
import { useQuery } from '@tanstack/react-query';
import { files } from '@/features/files/queries';

const P = (id: string) => ({ path: { server: id } });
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
        const r = await api.GET('/api/client/servers/{server}/files/list', {
          params: {
            ...P(id),
            query: {
              directory: `${root === '/' ? '' : root}/${d}/.disabled`,
              page: 1,
              per_page: 500,
            } as never,
          },
        });
        if (!r.response.ok) continue;
        const list = (
          r.data as unknown as { entries: { data: { name: string; file: boolean; size: number }[] } }
        ).entries.data;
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

/** Moves a jar between `<dir>/x.jar` and `<dir>/.disabled/x.jar` (paths relative to the game root). */
export async function moveJar(id: string, root: string, from: string, to: string) {
  const r = root.replace(/\/$/, '');
  if (to.includes('/.disabled/')) {
    const parent = `${r}/${to.split('/.disabled/')[0]}`;
    await files.mkdir(id, parent, '.disabled').catch(() => {}); // already there is fine
  }
  await files.rename(id, r || '/', [{ from, to }]);
}
