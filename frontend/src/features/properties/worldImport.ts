import { fileApi } from '@/features/files/api';
import { useUploads } from '@/features/files/uploads';
import { at } from '@/features/instances/gameRoot';
import { OperationTimeout, waitForOperation } from '@/features/servers/operations';
import { ApiError, api, unwrap } from '@/lib/api/client';

/**
 * World import: upload an archive into a hidden staging folder, extract it there, find the world
 * (`level.dat` at the top, or one world folder with its Paper `_nether`/`_the_end` siblings), then move
 * it to `/<name>` with `files/rename`. Nothing that exists is ever overwritten: every target name is
 * checked first. The staging folder only holds the uploaded copy and is deleted permanently afterwards.
 * Needs files.create (mkdir, upload), files.archive (decompress), files.update (rename), files.delete.
 */
export const DIM_SUFFIX = /_(nether|the_end)$/;
export const WORLD_ARCHIVES = ['.zip', '.tar.gz', '.tgz', '.tar', '.tar.xz', '.tar.zst', '.7z'];
export type World = { name: string; dims: string[] };

/** Groups level.dat folders into worlds with their separate dimension folders. */
export function groupWorlds(levelDirs: string[]): World[] {
  const set = new Set(levelDirs);
  const worlds: World[] = [];
  for (const d of [...levelDirs].sort()) {
    const base = d.replace(DIM_SUFFIX, '');
    if (base !== d && set.has(base)) continue; // shown under its base world
    worlds.push({
      name: d,
      dims: levelDirs.filter((x) => x !== d && x.replace(DIM_SUFFIX, '') === d).sort(),
    });
  }
  return worlds;
}

export const isWorldArchive = (name: string) => WORLD_ARCHIVES.some((e) => name.toLowerCase().endsWith(e));

/** A folder name suggested from the archive name ("My World (1).zip" → "My_World_1"). */
export function worldNameFrom(file: string): string {
  const lower = file.toLowerCase();
  const ext = WORLD_ARCHIVES.find((e) => lower.endsWith(e)) ?? '';
  const stem = file.slice(0, file.length - ext.length);
  const s = stem
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return s || 'imported_world';
}

/** level-name safe folder name: letters, digits, _ and -, not starting with "." */
export function validateWorldName(v: string): string | null {
  const s = v.trim();
  if (!s) return 'Enter a folder name.';
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(s)) return 'Use 1–64 letters, digits, _ or -.';
  if (DIM_SUFFIX.test(s)) return 'Names ending in _nether or _the_end are used for dimensions.';
  return null;
}

/**
 * Which extracted folders to move where. `rootHasLevel`: level.dat sits at the top of the archive.
 * `levelDirs`: top-level folders of the archive that contain level.dat.
 */
export function worldMoves(
  rootHasLevel: boolean,
  levelDirs: string[],
  name: string,
  allDirs: string[] = levelDirs,
): { from: string; to: string }[] | string {
  if (rootHasLevel) return [{ from: '', to: name }];
  const ws = groupWorlds(levelDirs);
  if (!ws.length) return 'The archive has no level.dat, so it does not look like a Minecraft world.';
  if (ws.length > 1)
    return `The archive holds several worlds (${ws.map((w) => w.name).join(', ')}). Upload them one at a time.`;
  const w = ws[0] as World;
  // Paper dimension folders don't always have their own level.dat: take them by name too
  const dims = [
    ...new Set([...w.dims, ...allDirs.filter((d) => d !== w.name && d.replace(DIM_SUFFIX, '') === w.name)]),
  ].sort();
  return [{ from: w.name, to: name }, ...dims.map((d) => ({ from: d, to: name + d.slice(w.name.length) }))];
}

/** Staging folders older than this are leftovers from a closed tab and get removed. */
export const STALE_STAGING_MS = 24 * 3600_000;
export const isStaleStaging = (e: { name: string; directory: boolean; modified?: string }, now: number) =>
  e.directory &&
  /^\.h0-world-[0-9a-f]+$/.test(e.name) &&
  !!e.modified &&
  now - Date.parse(e.modified) > STALE_STAGING_MS;

const p = (server: string) => ({ path: { server } });

/** Which of `names` exist in `root` (any other error counts as taken, to stay safe). */
async function taken(server: string, names: string[], root = '/') {
  const hits = await Promise.all(
    names.map(async (n) => {
      const r = await api.POST('/api/client/servers/{server}/files/stat', {
        params: p(server),
        body: { root, files: [n] },
      });
      if (r.response.status === 404) return null;
      return !r.response.ok || (r.data?.entries?.length ?? 0) > 0 ? n : null;
    }),
  );
  return hits.filter((x): x is string => !!x);
}

async function hasLevelDat(server: string, dir: string) {
  const r = await api.POST('/api/client/servers/{server}/files/stat', {
    params: p(server),
    body: { root: dir, files: ['level.dat'] },
  });
  if (r.response.status === 404) return false;
  if (!r.response.ok) throw new Error(`Could not inspect ${dir} (HTTP ${r.response.status}).`);
  return (r.data?.entries?.length ?? 0) > 0;
}

/** Names in `dir` (first 200 entries) as {name, directory}. */
async function listDir(server: string, dir: string) {
  const list = await unwrap(
    api.GET('/api/client/servers/{server}/files/list', {
      params: { path: { server }, query: { directory: dir, page: 1, per_page: 200 } as never },
    }),
  );
  return list.entries.data as { name: string; directory: boolean; modified?: string }[];
}

function upload(server: string, dir: string, file: File): Promise<void> {
  return new Promise((resolve, reject) => {
    useUploads.getState().add(server, dir, [file], resolve, (why) => reject(new Error(why)));
  });
}

export type ImportStep = 'uploading' | 'extracting' | 'placing';

export async function importWorld(
  server: string,
  file: File,
  name: string,
  onStep: (s: ImportStep, stagingDir: string) => void,
  /** game root: `/`, or the active instance's folder (features/instances/gameRoot.tsx) */
  root = '/',
): Promise<string[]> {
  if ((await taken(server, [name], root)).length)
    throw new Error(`${at(root, name)} already exists. Pick another name.`);
  const stale = (await listDir(server, root).catch(() => []))
    .filter((e) => isStaleStaging(e, Date.now()))
    .map((e) => e.name);
  if (stale.length) await fileApi.remove(server, root, stale, true).catch(() => {});
  const staging = `.h0-world-${(crypto.getRandomValues(new Uint32Array(1))[0] ?? Date.now()).toString(16)}`;
  await fileApi.mkdir(server, root, staging);
  const dir = at(root, staging);
  /** permanent: only the uploaded copy is in there; 'trash': something may be worth keeping */
  let cleanup: 'permanent' | 'trash' | 'none' = 'permanent';
  try {
    onStep('uploading', dir);
    await upload(server, dir, file);
    onStep('extracting', dir);
    const r = await fileApi.decompressTo(server, dir, `${dir}/${file.name}`);
    if (!r.response.ok)
      throw new ApiError(r.response.status, (r.error as { errors?: string[] })?.errors ?? []);
    const opId = (r.data as { identifier?: string } | undefined)?.identifier;
    if (r.response.status === 202 && opId) {
      try {
        await waitForOperation(opId);
      } catch (e) {
        if (e instanceof OperationTimeout) {
          // stop Wings writing into the folder we are about to delete
          const stop = await api
            .DELETE('/api/client/servers/{server}/files/operations/{operation}', {
              params: { path: { server, operation: opId } },
            })
            .catch(() => null);
          if (!(stop as { response?: Response } | null)?.response?.ok) cleanup = 'none';
          throw new Error(
            cleanup === 'none'
              ? `Extraction is still running after 10 minutes without progress. It was left in ${dir}; delete that folder in Files once it finishes.`
              : 'Extraction made no progress for 10 minutes and was cancelled.',
          );
        }
        throw e;
      }
    }
    onStep('placing', dir);
    await fileApi.remove(server, dir, [file.name], true);
    const rootLevel = await hasLevelDat(server, dir);
    let levelDirs: string[] = [];
    let allDirs: string[] = [];
    if (!rootLevel) {
      allDirs = (await listDir(server, dir)).filter((e) => e.directory).map((e) => e.name);
      const hits = await Promise.all(
        allDirs.slice(0, 60).map(async (d) => ((await hasLevelDat(server, `${dir}/${d}`)) ? d : null)),
      );
      levelDirs = hits.filter((x): x is string => !!x);
    }
    const moves = worldMoves(rootLevel, levelDirs, name, allDirs);
    if (typeof moves === 'string') throw new Error(moves);
    const [clash] = await taken(
      server,
      moves.map((m) => m.to),
      root,
    );
    if (clash) throw new Error(`${at(root, clash)} already exists. Pick another name.`);
    cleanup = 'trash'; // from here on, a partial move must not destroy what's left
    const res = (await fileApi.rename(
      server,
      root,
      moves.map((m) => ({ from: m.from ? `${staging}/${m.from}` : staging, to: m.to })),
    )) as { renamed?: number } | undefined;
    const renamed = res?.renamed ?? moves.length;
    if (renamed < moves.length)
      throw new Error(
        `Only ${renamed} of ${moves.length} folders could be moved into place (your access may hide some names). The rest went to the trash.`,
      );
    cleanup = 'permanent';
    return moves.map((m) => m.to);
  } finally {
    const mode = cleanup as 'permanent' | 'trash' | 'none'; // TS narrows `let` wrongly inside finally
    if (mode !== 'none')
      await fileApi.remove(server, root, [staging], mode === 'permanent').catch(() => {
        /* best effort; already moved away, or a leftover cleaned up by the next import */
      });
  }
}
