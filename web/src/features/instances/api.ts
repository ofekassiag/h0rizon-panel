// Instance flows on core Calagopus file, power, startup and install routes (HOW_IT_WORKS §7; ported from v1
// features/instances/api.ts). Files instead of egg variables: writes are on disk at once, while startup changes
// reach Wings in a 5 s batch (`Server::batch_sync`) and a power start doesn't re-sync.
import { api, unwrap } from '@h0/core/api/client';
import {
  ACTIVE_FILE,
  addSwitch,
  type Instance,
  instanceBackupIgnores,
  javaFor,
  javaImage,
  javaOfImage,
  metaPath,
  parseMeta,
  patchMeta,
  QUEUE_FILE,
  ROOT,
  SLUG_RE,
} from '@h0/core/instances';
import { getJob, isFinal, startJob } from '@h0/core/marketEngine';
import { planPreset } from '@h0/core/marketPresets';
import { fetchBuild, fetchBuilds, fetchVersions, type McBuild, typeIdOf } from '@h0/core/mcjars';
import { trimLine } from '@h0/core/minecraft/gameRoot';
import { uploadFile } from '@h0/core/upload';
import { useQuery } from '@tanstack/react-query';
import { files, listAll, uploadTransport } from '@/features/files/queries';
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
  const javaOf = javaOfImage;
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
    /** who switched (username), kept in the instance's switch history */
    by?: string;
  },
) {
  if (!SLUG_RE.test(o.slug)) throw new Error('Invalid instance folder.');
  const w = o.waits ?? WAITS;
  // compare Java versions, not image names (eggs name their images differently); 16 runs on 17
  const javaOf = javaOfImage;
  const wantJava = o.java === 16 ? 17 : o.java;
  const want =
    wantJava && javaOf(o.currentImage) !== wantJava
      ? (o.images.find((i) => javaOf(i) === wantJava) ?? javaImage(wantJava))
      : null;
  if (want && (!o.canImage || !o.images.includes(want)))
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
  if (meta !== null) {
    const at = new Date().toISOString();
    const switches = addSwitch(parseMeta(meta), {
      at,
      by: o.by,
      from: o.current ? o.currentName : undefined,
    });
    await writeText(id, metaPath(o.slug), patchMeta(meta, { activated: at, switches }));
  }
  if (want) {
    o.onStep(`Switching to Java ${wantJava}…`);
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

/**
 * Import (InstanceWizard): uploads a zip of a server folder into the new instance's folder, unpacks it in the
 * foreground and deletes the zip. A zip that holds one folder (the usual "zip the folder" result) is lifted out of it,
 * so `server.properties` and the worlds sit at the instance's root. Runs as `installFromMcjars`' `prepare`, after the
 * description is written; the chosen software's jar is then downloaded over whatever jar the zip had.
 */
export async function importZip(
  id: string,
  slug: string,
  zip: File,
  onStep: (s: string) => void,
  onProgress?: (sent: number, total: number) => void,
) {
  if (!SLUG_RE.test(slug)) throw new Error('Invalid instance folder.');
  const dir = `${ROOT}/${slug}`;
  const name = `h0-import-${Date.now()}.zip`;
  onStep(`Uploading ${zip.name}…`);
  await uploadFile(uploadTransport(id), { file: zip, directory: dir, path: name, onProgress });
  onStep('Unpacking…');
  await unwrap(
    api.POST('/api/client/servers/{server}/files/decompress', {
      params: P(id),
      body: { root: dir, file: name, foreground: true } as never,
    }),
  );
  await files.remove(id, dir, [name]);
  const top = (await listAll(id, dir)).entries.filter((e) => e.name !== '.h0' && e.name !== name);
  const only = top.length === 1 && !top[0]?.file ? top[0]?.name : null;
  if (only) {
    const inner = (await listAll(id, `${dir}/${only}`)).entries.filter((e) => e.name !== '.h0');
    if (inner.length)
      await files.rename(
        id,
        dir,
        inner.map((e) => ({ from: `${only}/${e.name}`, to: e.name })),
      );
    await files.remove(id, dir, [only]);
  }
}

/**
 * The instance's `.h0/start.sh`, the same launcher the egg installer writes (deploy/eggs/h0rizon-minecraft/
 * install.sh): refuses a too-old Java with a plain message, then runs `server.jar`.
 */
export function startScript(software: string, version: string, java: number): string {
  const label = `${software} ${version}`.replace(/[^\w .+-]/g, '');
  const j = Math.max(8, Math.min(99, Math.trunc(java) || 21));
  return `#!/bin/sh
# Written by H0rizon (MCJars install) for ${label}; needs Java ${j}.
HAVE=$(java -version 2>&1 | sed -n 's/.*version "\\([0-9]*\\)\\.\\{0,1\\}\\([0-9]*\\).*/\\1 \\2/p' | head -n1)
MAJOR=\${HAVE%% *}
[ "$MAJOR" = 1 ] && MAJOR=\${HAVE##* }
if [ -n "$MAJOR" ] && [ "$MAJOR" -lt ${j} ]; then
  echo "[H0rizon] This instance needs Java ${j} but the server image has Java $MAJOR. Activate it again under Instances (it picks the right image), then start."
  exit 1
fi
exec java -Xms128M -XX:MaxRAMPercentage=95.0 -Dterminal.jline=false -Dterminal.ansi=true -jar server.jar nogui
`;
}

const parent = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
const base = (p: string) => p.slice(p.lastIndexOf('/') + 1);
const join = (dir: string, rel: string) => (rel === '.' || !rel ? dir : `${dir.replace(/\/$/, '')}/${rel}`);

/**
 * Runs an MCJars build's steps inside `dir` with core file routes: download → files/pull (Wings fetches it, in the
 * foreground), unzip → files/decompress, remove → files/delete (permanently for what this run downloaded, to the
 * trash otherwise; a missing path is fine). Steps were checked by `parseBuild` (https, no `..`).
 */
export async function runBuildSteps(id: string, dir: string, build: McBuild, onStep: (s: string) => void) {
  const fetched = new Set<string>();
  const total = build.steps.flat().filter((s) => s.type === 'download').length;
  let n = 0;
  for (const group of build.steps)
    for (const s of group) {
      if (s.type === 'download') {
        n++;
        onStep(
          total > 1 ? `Downloading ${base(s.file)} (${n} of ${total})…` : `Downloading ${base(s.file)}…`,
        );
        const sub = parent(s.file);
        if (sub) await files.mkdir(id, dir, sub).catch(() => undefined);
        await unwrap(
          api.POST('/api/client/servers/{server}/files/pull', {
            params: P(id),
            body: { root: join(dir, sub), url: s.url, name: base(s.file), foreground: true },
          }),
        );
        fetched.add(s.file);
      } else if (s.type === 'unzip') {
        onStep('Unpacking…');
        let root = dir;
        let file = s.file;
        if (s.location !== '.') {
          if (!s.file.startsWith(`${s.location}/`))
            throw new Error('This build unpacks somewhere the panel can’t.');
          root = join(dir, s.location);
          file = s.file.slice(s.location.length + 1);
        }
        await unwrap(
          api.POST('/api/client/servers/{server}/files/decompress', {
            params: P(id),
            body: { root, file, foreground: true } as never,
          }),
        );
      } else {
        const r = await api.POST('/api/client/servers/{server}/files/delete', {
          params: P(id),
          body: {
            root: join(dir, parent(s.location)),
            files: [base(s.location)],
            permanent: fetched.has(s.location),
          },
        });
        if (!r.response.ok && r.response.status !== 404)
          throw new Error(`Couldn’t clear ${s.location} (HTTP ${r.response.status}).`);
      }
    }
}

/**
 * Installs software from MCJars into an instance folder, without the egg installer and without a reinstall:
 * stops the server when this is the running instance, runs the build's steps, writes `.h0/start.sh` and the
 * instance description, and switches the Java image when it's the active instance and needs another one.
 * `build` is a chosen build id, or the version's newest one.
 */
export async function installFromMcjars(
  id: string,
  o: {
    slug: string;
    /** a new instance's description (name, created, origin); existing ones are patched */
    meta?: { name: string; created?: string; origin?: string };
    type: string;
    software: string;
    version: string;
    build: number;
    /** the version's Java when MCJars knows it */
    java: number | null;
    active: boolean;
    makeActive?: boolean;
    /** stop the server first even when it isn't this instance (copying worlds from the running one) */
    stop?: boolean;
    currentImage: string;
    images: string[];
    canImage: boolean;
    start: boolean;
    onStep: (s: string) => void;
    /** runs after the description is written and before the download (copies from another instance) */
    prepare?: () => Promise<void>;
    waits?: Waits;
  },
) {
  if (!SLUG_RE.test(o.slug)) throw new Error('Invalid instance folder.');
  const w = o.waits ?? WAITS;
  o.onStep('Looking up the build…');
  const build = await fetchBuild(o.build);
  const java = build.java ?? o.java ?? javaFor(o.version);
  const runs = o.active || !!o.makeActive;
  const stops = runs || !!o.stop;
  const javaOf = javaOfImage;
  // Java 16 runs on the 17 image (the egg has no 16)
  const wantJava = java === 16 ? 17 : java;
  const switchJava = runs && javaOf(o.currentImage) !== wantJava;
  const want = o.images.find((i) => javaOf(i) === wantJava) ?? javaImage(wantJava);
  if (switchJava && (!o.canImage || !o.images.includes(want)))
    throw new Error(
      `This version needs Java ${java}, which this server can’t switch to. Ask an administrator.`,
    );
  if (stops) await stopFirst(id, o.onStep, w);
  const dir = `${ROOT}/${o.slug}`;
  const now = new Date().toISOString();
  const old = await readText(id, metaPath(o.slug));
  const metaText = o.meta
    ? `${JSON.stringify({ ...o.meta, software: o.software, version: o.version }, null, 2)}\n`
    : patchMeta(old, { software: o.software, version: o.version });
  await writeText(id, metaPath(o.slug), patchMeta(metaText, { installed: undefined }));
  if (o.prepare) await o.prepare();
  await runBuildSteps(id, dir, build, o.onStep);
  o.onStep('Finishing…');
  await writeText(id, `${dir}/.h0/start.sh`, startScript(o.software, o.version, java));
  await writeText(
    id,
    metaPath(o.slug),
    patchMeta(metaText, { build: build.name || String(build.number ?? build.id), java, installed: now }),
  );
  if (o.makeActive) await writeText(id, ACTIVE_FILE, `${o.slug}\n`);
  if (switchJava) {
    o.onStep(`Switching to Java ${wantJava}…`);
    await unwrap(
      api.PUT('/api/client/servers/{server}/startup/docker-image', { params: P(id), body: { image: want } }),
    );
    if (o.start) await sleep(w.sync);
  }
  if (o.start && stops) {
    o.onStep('Starting…');
    await power(id, 'start');
  }
}

/**
 * Adds a preset's add-ons, files and world to a freshly installed instance: the extension plans it (mode replace on
 * that target, the software already matches) and runs it as a job with its restore point [Verified:
 * docs/marketplace-api-presets-community.md, extension presets/service.rs, engine/service.rs confirm_gate].
 */
export async function applyPreset(
  id: string,
  preset: string,
  slug: string,
  name: string,
  onStep: (s: string) => void,
) {
  onStep('Adding the preset’s add-ons and settings…');
  const r = await planPreset(id, {
    preset,
    mode: 'replace',
    target: slug,
    optional: [],
    replace_world: true,
  });
  if (!r) throw new Error('This panel’s marketplace can’t apply presets yet.');
  if (r.plan.blocked) throw new Error(`The preset can’t be applied: ${r.plan.blocked.reason}`);
  let job = await startJob(id, r.plan, { accept_destructive: true, typed: name || slug });
  if (!job) throw new Error('This server’s marketplace engine is missing.');
  const end = Date.now() + 10 * 60_000;
  while (!isFinal(job.state) && Date.now() < end) {
    await new Promise((res) => setTimeout(res, 1500));
    job = (await getJob(id, job.id)) ?? job;
  }
  if (job.state !== 'succeeded')
    throw new Error(
      `The software is installed, but adding the preset failed: ${
        typeof job.error === 'string' ? job.error : (job.error?.message ?? job.state)
      }`,
    );
}

/** Instances › Reinstall software: the newest MCJars build of the version the instance already runs. */
export async function reinstallInstance(
  id: string,
  o: {
    slug: string;
    software: string;
    version: string;
    active: boolean;
    start: boolean;
    currentImage: string;
    images: string[];
    canImage: boolean;
    onStep: (s: string) => void;
  },
) {
  const type = typeIdOf(o.software);
  o.onStep('Looking up the newest build…');
  const v = (await fetchVersions(type)).find((x) => x.id === o.version);
  if (!v) throw new Error(`MCJars has no ${o.software} ${o.version}.`);
  const b = (await fetchBuilds(type, o.version))[0];
  if (!b) throw new Error(`MCJars has no build of ${o.software} ${o.version}.`);
  await installFromMcjars(id, { ...o, type, build: b.id, java: v.java });
}
