import { useQuery } from '@tanstack/react-query';
import { fileApi } from '@/features/files/api';
import { OperationTimeout, waitForOperation } from '@/features/servers/operations';
import { ApiError, api, unwrap } from '@/lib/api/client';
import {
  ACTIVE_FILE,
  INSTANCE_BACKUP_MARKERS,
  type Instance,
  javaImage,
  metaPath,
  parseMeta,
  QUEUE_FILE,
  ROOT,
  SLUG_RE,
  trimLine,
} from './model';

const p = (id: string) => ({ path: { server: id } });
export const instancesKey = (id: string) => ['server', id, 'instances'] as const;

/** Reads a file, or null when it doesn't exist. */
export async function readOptional(id: string, file: string): Promise<string | null> {
  try {
    return await fileApi.read(id, file);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}

async function listInstanceDirs(id: string): Promise<string[]> {
  try {
    const d = await unwrap(
      api.GET('/api/client/servers/{server}/files/list', {
        params: {
          ...p(id),
          // biome-ignore lint/suspicious/noExplicitAny: spec has `sort` as a dangling ref (unknown), as in files/api.ts
          query: { directory: ROOT, page: 1, per_page: 100, sort: 'name_asc' as any },
        },
      }),
    );
    return d.entries.data.filter((e) => e.directory && SLUG_RE.test(e.name)).map((e) => e.name);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return [];
    throw e;
  }
}

export interface InstancesData {
  active: string | null;
  queued: string | null;
  items: Instance[];
}

export async function loadInstances(id: string): Promise<InstancesData> {
  const [slugs, active, queued] = await Promise.all([
    listInstanceDirs(id),
    readOptional(id, ACTIVE_FILE),
    readOptional(id, QUEUE_FILE),
  ]);
  const metas = await Promise.all(slugs.map((s) => readOptional(id, metaPath(s)).then(parseMeta)));
  return {
    active: trimLine(active),
    queued: trimLine(queued),
    items: slugs
      .map((slug, i) => ({ slug, meta: metas[i] ?? null }))
      .sort((a, b) => a.slug.localeCompare(b.slug)),
  };
}

export function useInstances(id: string, enabled: boolean, installing: boolean) {
  return useQuery({
    queryKey: instancesKey(id),
    queryFn: () => loadInstances(id),
    enabled,
    // the files API answers 409 while the server installs; keep showing the last list
    retry: false,
    refetchInterval: installing ? 4000 : false,
  });
}

const reinstall = (id: string) =>
  unwrap(
    api.POST('/api/client/servers/{server}/settings/install', {
      params: p(id),
      // never true: truncating wipes every instance (CLAUDE.md rule 7)
      body: { truncate_directory: false, start_on_completion: false },
    }),
  );

/**
 * Queues an install of `slug` and starts a non-truncating reinstall. Order matters: the description and the
 * queue file must be on disk before the installer runs (files/write is immediate and creates parent folders,
 * wings files/write.rs @ release-1.2.9).
 *
 * A running server is stopped gracefully first (when allowed): Wings's reinstall stops it itself but kills it
 * after 30 s (`stop_with_kill_timeout(30s)`, wings routes/api/servers/_server_/reinstall.rs @ release-1.2.9),
 * which can cut a world save short.
 */
export async function installInstance(
  id: string,
  slug: string,
  meta: { name: string; software: string; version: string; created?: string } | null,
  makeActive: boolean,
  opts: { canStop: boolean; onStep?: (s: string) => void; stopTimeout?: number } = { canStop: false },
) {
  if (!SLUG_RE.test(slug)) throw new Error('Invalid instance name.');
  if (opts.canStop && (await powerState(id)) !== 'offline') {
    opts.onStep?.('Stopping the server…');
    await power(id, 'stop');
    await waitForState(id, 'offline', opts.stopTimeout ?? 120_000);
  }
  opts.onStep?.('Starting the install…');
  if (meta) await fileApi.write(id, metaPath(slug), `${JSON.stringify(meta, null, 2)}\n`);
  await fileApi.write(id, QUEUE_FILE, `${slug}\n`);
  if (makeActive) await fileApi.write(id, ACTIVE_FILE, `${slug}\n`);
  await reinstall(id);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function powerState(id: string): Promise<string> {
  const r = await unwrap(api.GET('/api/client/servers/{server}/resources', { params: p(id) }));
  return r.resources.state;
}

async function power(id: string, action: 'start' | 'stop') {
  await unwrap(api.POST('/api/client/servers/{server}/power', { params: p(id), body: { action } }));
}

export async function waitForState(id: string, want: string, timeoutMs: number, every = 2000) {
  const end = Date.now() + timeoutMs;
  for (;;) {
    if ((await powerState(id)) === want) return;
    if (Date.now() >= end) throw new Error(`The server didn't reach "${want}" in time. Check the console.`);
    await sleep(every);
  }
}

/** Calagopus pushes startup changes to Wings in a 5 s batch (`Server::batch_sync`) and a start doesn't re-sync: wait. */
export const SYNC_WAIT_MS = 7000;

/**
 * Switches the running instance: stop (if needed), point .h0/active at it, switch the Java image when it
 * differs, then start. The instance's start script also refuses a too-old Java, so a lost race fails loudly.
 */
export async function activateInstance(
  id: string,
  opts: {
    slug: string;
    java?: number;
    currentImage: string;
    images: string[];
    canImage: boolean;
    start: boolean;
  },
  onStep: (s: string) => void,
  wait = { stop: 120_000, sync: SYNC_WAIT_MS },
) {
  if (!SLUG_RE.test(opts.slug)) throw new Error('Invalid instance name.');
  const state = await powerState(id);
  if (state !== 'offline') {
    onStep('Stopping the server…');
    await power(id, 'stop');
    await waitForState(id, 'offline', wait.stop);
  }
  onStep('Switching instance…');
  await fileApi.write(id, ACTIVE_FILE, `${opts.slug}\n`);
  const want = opts.java ? javaImage(opts.java) : null;
  if (want && want !== opts.currentImage) {
    if (!opts.canImage || !opts.images.includes(want))
      throw new Error(
        `This instance needs Java ${opts.java} (${want}), which this server can't switch to. Ask an administrator.`,
      );
    onStep(`Switching to Java ${opts.java}…`);
    await unwrap(
      api.PUT('/api/client/servers/{server}/startup/docker-image', { params: p(id), body: { image: want } }),
    );
    if (opts.start) await sleep(wait.sync);
  }
  if (opts.start) {
    onStep('Starting…');
    await power(id, 'start');
  }
}

/** Moves the instance folder to the trash; a queued (failed or never-run) install of it is dropped first. */
export async function deleteInstance(id: string, slug: string, queued: boolean) {
  if (!SLUG_RE.test(slug)) throw new Error('Invalid instance name.');
  if (queued) await fileApi.remove(id, '/.h0', ['install'], true);
  await fileApi.remove(id, ROOT, [slug], false);
}

/**
 * Patterns (gitignore syntax, anchored at the server root) that leave every other instance out of a backup, plus
 * the active and queue markers: restoring one instance must not switch which one runs or queue an old install.
 */
export function instanceBackupIgnores(slug: string, all: string[]): string[] {
  return [
    ...all.filter((s) => s !== slug && SLUG_RE.test(s)).map((s) => `${ROOT}/${s}/`),
    ...INSTANCE_BACKUP_MARKERS,
  ];
}

/**
 * "Back up this instance" (plan.md §18): a normal Calagopus backup that skips the other instances' folders, so it
 * holds this instance plus the shared `.h0/` files. Restore it without "delete all files", or the others go too.
 */
export async function backupInstance(id: string, slug: string, all: string[], label: string) {
  if (!SLUG_RE.test(slug)) throw new Error('Invalid instance name.');
  const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
  await unwrap(
    api.POST('/api/client/servers/{server}/backups', {
      params: p(id),
      body: {
        name: `${label} (instance) ${stamp}`.slice(0, 255),
        ignored_files: instanceBackupIgnores(slug, all),
      },
    }),
  );
}

/**
 * "Duplicate": copies `instances/<from>` to `instances/<to>` with core `files/copy` (directories are supported;
 * the destination name is resolved next to the source and an existing one gives 409, wings files/copy.rs @
 * release-1.2.9), waits for the background operation, then renames the copy in its instance.json. The copy is
 * ready to run: the installer's `start.sh` has no paths baked in. It never becomes the active instance here.
 */
export async function duplicateInstance(id: string, from: string, to: string, name: string) {
  if (!SLUG_RE.test(from) || !SLUG_RE.test(to)) throw new Error('Invalid instance name.');
  const res = (await unwrap(fileApi.copy(id, `${ROOT}/${from}`, to))) as { identifier?: string } | undefined;
  if (res?.identifier) {
    try {
      await waitForOperation(res.identifier);
    } catch (e) {
      // A failed copy (e.g. disk full) leaves a partial folder that could look like a ready instance. It didn't
      // exist before (an existing name is a 409 above), so it is ours to remove. A timeout may still be copying.
      if (!(e instanceof OperationTimeout)) await fileApi.remove(id, ROOT, [to], true).catch(() => {});
      throw e;
    }
  }
  const meta = parseMeta(await readOptional(id, metaPath(to)));
  if (!meta) throw new Error('The copy has no instance.json; check it under Files.');
  await fileApi.write(
    id,
    metaPath(to),
    `${JSON.stringify({ ...meta, name, created: new Date().toISOString() }, null, 2)}\n`,
  );
}

/**
 * Disk use of each instance folder (core `GET files/directory-sizes`, files.read, depth 1 under /instances).
 * Measuring walks the folders, so it's cached for a minute and failures just leave sizes out.
 */
export function useInstanceSizes(id: string, enabled: boolean) {
  return useQuery({
    queryKey: [...instancesKey(id), 'sizes'],
    queryFn: async () => {
      const d = await unwrap(
        api.GET('/api/client/servers/{server}/files/directory-sizes', {
          params: { ...p(id), query: { directory: ROOT, depth: 1 } },
        }),
      );
      const out: Record<string, number> = {};
      for (const c of d.directory_sizes.children ?? []) out[c.name.split('/').pop() ?? c.name] = c.size;
      return out;
    },
    enabled,
    staleTime: 60_000,
    retry: false,
  });
}

/** Changes an instance's display name in its instance.json (re-read first so installer fields aren't lost). */
export async function renameInstance(id: string, slug: string, name: string) {
  if (!SLUG_RE.test(slug)) throw new Error('Invalid instance name.');
  const meta = parseMeta(await readOptional(id, metaPath(slug)));
  if (!meta) throw new Error('This instance has no instance.json; check it under Files.');
  await fileApi.write(id, metaPath(slug), `${JSON.stringify({ ...meta, name }, null, 2)}\n`);
}
