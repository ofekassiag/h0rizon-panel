// Instance flows on core Calagopus file, power, startup and install routes (HOW_IT_WORKS §7; ported from v1
// features/instances/api.ts). Files instead of egg variables: writes are on disk at once, while startup changes
// reach Wings in a 5 s batch (`Server::batch_sync`) and a power start doesn't re-sync.
import { api, unwrap } from '@h0/core/api/client';
import {
  ACTIVE_FILE,
  type Instance,
  instanceBackupIgnores,
  javaImage,
  metaPath,
  parseMeta,
  patchMeta,
  QUEUE_FILE,
  ROOT,
  SLUG_RE,
} from '@h0/core/instances';
import { trimLine } from '@h0/core/minecraft/gameRoot';
import { useQuery } from '@tanstack/react-query';
import { files } from '@/features/files/queries';
import { readText, writeText } from '@/features/server/queries';

const P = (id: string) => ({ path: { server: id } });
export const instancesKey = (id: string) => ['server', id, 'instances'] as const;

async function listInstanceDirs(id: string): Promise<string[]> {
  const r = await api.GET('/api/client/servers/{server}/files/list', {
    params: { ...P(id), query: { directory: ROOT, page: 1, per_page: 100 } as never },
  });
  if (!r.response.ok) return [];
  const d = r.data as unknown as { entries: { data: { name: string; directory: boolean }[] } };
  return d.entries.data.filter((e) => e.directory && SLUG_RE.test(e.name)).map((e) => e.name);
}

export interface InstancesData {
  active: string | null;
  queued: string | null;
  items: Instance[];
}

export async function loadInstances(id: string): Promise<InstancesData> {
  const [slugs, active, queued] = await Promise.all([
    listInstanceDirs(id),
    readText(id, ACTIVE_FILE),
    readText(id, QUEUE_FILE),
  ]);
  const metas = await Promise.all(slugs.map((s) => readText(id, metaPath(s)).then(parseMeta)));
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
    retry: false,
    // the files API answers 409 while the server installs; keep the last list and look again
    refetchInterval: installing ? 4000 : false,
  });
}

/** Disk use per instance folder (files/directory-sizes depth 1 under /instances). */
export function useInstanceSizes(id: string, enabled: boolean) {
  return useQuery({
    queryKey: [...instancesKey(id), 'sizes'],
    queryFn: async () => {
      const d = await unwrap(
        api.GET('/api/client/servers/{server}/files/directory-sizes', {
          params: { ...P(id), query: { directory: ROOT, depth: 1 } as never },
        }),
      );
      const out: Record<string, number> = {};
      for (const c of (d as unknown as { directory_sizes: { children?: { name: string; size: number }[] } })
        .directory_sizes.children ?? [])
        out[c.name.split('/').pop() ?? c.name] = c.size;
      return out;
    },
    enabled,
    staleTime: 60_000,
    retry: false,
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function powerState(id: string): Promise<string> {
  const r = await unwrap(api.GET('/api/client/servers/{server}/resources', { params: P(id) }));
  return (r as unknown as { resources: { state: string } }).resources.state;
}

async function power(id: string, action: 'start' | 'stop') {
  await unwrap(api.POST('/api/client/servers/{server}/power', { params: P(id), body: { action } }));
}

export async function waitForState(id: string, want: string, timeoutMs: number, every = 2000) {
  const end = Date.now() + timeoutMs;
  for (;;) {
    if ((await powerState(id)) === want) return;
    if (Date.now() >= end) throw new Error(`The server didn’t reach “${want}” in time. Check the console.`);
    await sleep(every);
  }
}

/** Calagopus pushes startup changes to Wings in a 5 s batch and a start doesn't re-sync: wait a little longer. */
export const SYNC_WAIT_MS = 7000;

export interface Waits {
  stop: number;
  sync: number;
  poll: number;
}
const WAITS: Waits = { stop: 120_000, sync: SYNC_WAIT_MS, poll: 2000 };

/** Stops the server gracefully when it runs (Wings' reinstall would kill it after 30 s, cutting a save short). */
async function stopFirst(id: string, onStep: (s: string) => void, w: Waits) {
  if ((await powerState(id)) === 'offline') return;
  onStep('Stopping the server…');
  await power(id, 'stop');
  await waitForState(id, 'offline', w.stop, w.poll);
}

/** A non-truncating reinstall: never `truncate_directory: true`, it wipes every instance (CLAUDE.md rule 7). */
async function reinstall(id: string, start: boolean) {
  await unwrap(
    api.POST('/api/client/servers/{server}/settings/install', {
      params: P(id),
      body: { truncate_directory: false, start_on_completion: start },
    }),
  );
}

/**
 * Writes the instance description and the install queue, then reinstalls without wiping. The files must be on disk
 * before the installer runs (files/write is immediate and creates parent folders).
 */
export async function installInstance(
  id: string,
  slug: string,
  meta: { name: string; software: string; version: string; created?: string; origin?: string } | null,
  o: {
    makeActive: boolean;
    start: boolean;
    onStep: (s: string) => void;
    /** runs while the server is stopped, after instance.json exists (copies from another instance) */
    prepare?: () => Promise<void>;
    waits?: Waits;
  },
) {
  if (!SLUG_RE.test(slug)) throw new Error('Invalid instance folder.');
  const w = o.waits ?? WAITS;
  await stopFirst(id, o.onStep, w);
  if (meta) await writeText(id, metaPath(slug), `${JSON.stringify(meta, null, 2)}\n`);
  if (o.prepare) await o.prepare();
  o.onStep('Queuing the install…');
  await writeText(id, QUEUE_FILE, `${slug}\n`);
  if (o.makeActive) await writeText(id, ACTIVE_FILE, `${slug}\n`);
  await reinstall(id, o.start);
}

/**
 * Settings › Software on the H0rizon egg: change an instance's software or Minecraft version. Stops the server,
 * updates the instance's description, switches the Java image when the version needs another one, and reinstalls
 * without wiping (rule 7); the installer fetches the newest build of the new choice into the same folder.
 */
export async function changeSoftware(
  id: string,
  o: {
    slug: string;
    software: string;
    version: string;
    java: number;
    currentImage: string;
    images: string[];
    canImage: boolean;
    start: boolean;
    onStep: (s: string) => void;
    waits?: Waits;
  },
) {
  if (!SLUG_RE.test(o.slug)) throw new Error('Invalid instance folder.');
  const w = o.waits ?? WAITS;
  // compare Java versions, not image names: eggs name their images differently (pterodactyl/yolks, ptero-eggs/…)
  const javaOf = (img: string) => Number(/java_?(\d+)/i.exec(img)?.[1] ?? 0);
  const switchJava = javaOf(o.currentImage) !== o.java;
  const want = o.images.find((i) => javaOf(i) === o.java) ?? javaImage(o.java);
  if (switchJava && (!o.canImage || !o.images.includes(want)))
    throw new Error(
      `Minecraft ${o.version} needs Java ${o.java}, which this server can’t switch to. Ask an administrator.`,
    );
  await stopFirst(id, o.onStep, w);
  o.onStep('Saving the new choice…');
  const meta = await readText(id, metaPath(o.slug));
  await writeText(id, metaPath(o.slug), patchMeta(meta, { software: o.software, version: o.version }));
  await writeText(id, QUEUE_FILE, `${o.slug}\n`);
  if (switchJava) {
    o.onStep(`Switching to Java ${o.java}…`);
    await unwrap(
      api.PUT('/api/client/servers/{server}/startup/docker-image', { params: P(id), body: { image: want } }),
    );
    await sleep(w.sync);
  }
  o.onStep('Installing…');
  await reinstall(id, o.start);
}

/** Stop, back up first (optional), point .h0/active at it, switch the Java image when needed, then start. */
export async function activateInstance(
  id: string,
  o: {
    slug: string;
    all: string[];
    current: string | null;
    currentName: string;
    java?: number;
    currentImage: string;
    images: string[];
    canImage: boolean;
    backup: boolean;
    start: boolean;
    onStep: (s: string) => void;
    waits?: Waits;
  },
) {
  if (!SLUG_RE.test(o.slug)) throw new Error('Invalid instance folder.');
  const w = o.waits ?? WAITS;
  const want = o.java ? javaImage(o.java) : null;
  if (want && want !== o.currentImage && (!o.canImage || !o.images.includes(want)))
    throw new Error(
      `This instance needs Java ${o.java}, which this server can’t switch to. Ask an administrator.`,
    );
  await stopFirst(id, o.onStep, w);
  if (o.backup && o.current) {
    o.onStep(`Backing up ${o.currentName}…`);
    await backupInstance(id, o.current, o.all, o.currentName);
  }
  o.onStep('Switching instance…');
  await writeText(id, ACTIVE_FILE, `${o.slug}\n`);
  const meta = await readText(id, metaPath(o.slug));
  if (meta !== null)
    await writeText(id, metaPath(o.slug), patchMeta(meta, { activated: new Date().toISOString() }));
  if (want && want !== o.currentImage) {
    o.onStep(`Switching to Java ${o.java}…`);
    await unwrap(
      api.PUT('/api/client/servers/{server}/startup/docker-image', { params: P(id), body: { image: want } }),
    );
    if (o.start) await sleep(w.sync);
  }
  if (o.start) {
    o.onStep('Starting…');
    await power(id, 'start');
  }
}

/** Moves the instance folder to the trash; a queued (failed or never-run) install of it is dropped first. */
export async function deleteInstance(id: string, slug: string, queued: boolean) {
  if (!SLUG_RE.test(slug)) throw new Error('Invalid instance folder.');
  if (queued) await files.remove(id, '/.h0', ['install']);
  await files.remove(id, ROOT, [slug]);
}

/** A normal Calagopus backup that leaves the other instances (and the markers) out. */
export async function backupInstance(id: string, slug: string, all: string[], label: string) {
  if (!SLUG_RE.test(slug)) throw new Error('Invalid instance folder.');
  const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
  await unwrap(
    api.POST('/api/client/servers/{server}/backups', {
      params: P(id),
      body: {
        name: `${label} (instance) ${stamp}`.slice(0, 255),
        ignored_files: instanceBackupIgnores(slug, all),
      } as never,
    }),
  );
}

/**
 * Copies `instances/<from>` to `instances/<to>` in the foreground (files/copy `foreground: true` answers when the
 * copy is done), then renames the copy. The copy runs as is: `start.sh` has no paths baked in.
 */
export async function duplicateInstance(id: string, from: string, to: string, name: string) {
  if (!SLUG_RE.test(from) || !SLUG_RE.test(to)) throw new Error('Invalid instance folder.');
  await unwrap(
    api.POST('/api/client/servers/{server}/files/copy', {
      params: P(id),
      // destination is a name next to the source [Verified: v1 + wings files/copy.rs]
      body: { path: `${ROOT}/${from}`, destination: to, foreground: true } as never,
    }),
  );
  const text = await readText(id, metaPath(to));
  if (!parseMeta(text)) throw new Error('The copy has no instance.json; check it under Files.');
  await writeText(
    id,
    metaPath(to),
    patchMeta(text, {
      name,
      created: new Date().toISOString(),
      activated: undefined,
      origin: `copy of ${from}`,
    }),
  );
}

/** Changes an instance's display name (re-read first so the installer's fields stay). */
export async function renameInstance(id: string, slug: string, name: string) {
  if (!SLUG_RE.test(slug)) throw new Error('Invalid instance folder.');
  const text = await readText(id, metaPath(slug));
  if (!parseMeta(text)) throw new Error('This instance has no instance.json; check it under Files.');
  await writeText(id, metaPath(slug), patchMeta(text, { name }));
}

/**
 * Copies files of the active instance into a new one, in the foreground. `destination` as an absolute path is what
 * the stock copy dialog sends [Verified: v1 files/api.ts note on stock FileCopyModal]. Missing sources are skipped.
 */
export async function copyInto(id: string, fromRoot: string, toSlug: string, names: string[]) {
  if (!SLUG_RE.test(toSlug)) throw new Error('Invalid instance folder.');
  for (const n of names) {
    const r = await api.POST('/api/client/servers/{server}/files/copy', {
      params: P(id),
      body: {
        path: `${fromRoot.replace(/\/$/, '')}/${n}`,
        destination: `${ROOT}/${toSlug}/${n}`,
        foreground: true,
      } as never,
    });
    if (!r.response.ok && r.response.status !== 404)
      throw new Error(`Couldn’t copy ${n} (HTTP ${r.response.status}).`);
  }
}
