// Binary file reads and writes for the Worlds page: level.dat and playerdata (gzipped NBT) through core
// files/contents and files/write, and game rules written into level.dat while the server is stopped.
import { api, unwrap } from '@h0/core/api/client';
import { at } from '@h0/core/minecraft/gameRoot';
import { gunzip, gzip, parseNbt, parseNbtDoc, writeNbt } from '@h0/core/minecraft/nbt';
import {
  newFolders,
  WORLD_MARKER,
  WORLD_MARKER_DIR,
  withGameRules,
  worldMarker,
} from '@h0/core/minecraft/world';
import { files, listAll } from '@/features/files/queries';
import { writeText } from '@/features/server/queries';

/**
 * After an uploaded archive is unpacked into `home` (in the background, so its folders show up later), writes
 * `<world>/.h0/world.json` with the archive's name into every new folder that holds a world (level.dat or region),
 * so the Worlds page can say "Imported from event_2025.zip". Polls the listing every `every` ms, `tries` times, and
 * resolves with the folders it marked. files/write needs the parent folder, so `.h0` is created first.
 */
export async function markImported(
  id: string,
  home: string,
  before: ReadonlySet<string>,
  source: string,
  { every = 3000, tries = 40 } = {},
): Promise<string[]> {
  for (let i = 0; i < tries; i++) {
    await new Promise((r) => setTimeout(r, every));
    const fresh = newFolders(before, (await listAll(id, home)).entries);
    const marked: string[] = [];
    for (const name of fresh) {
      const inner = (await listAll(id, at(home, name))).entries.map((e) => e.name);
      if (!inner.includes('level.dat') && !inner.includes('region')) continue;
      if (!inner.includes(WORLD_MARKER_DIR)) await files.mkdir(id, at(home, name), WORLD_MARKER_DIR);
      await writeText(id, at(home, `${name}/${WORLD_MARKER}`), worldMarker(source));
      marked.push(name);
    }
    if (marked.length) return marked;
  }
  return [];
}

export async function readBinary(id: string, file: string): Promise<Uint8Array | null> {
  const r = await api.GET('/api/client/servers/{server}/files/contents', {
    params: { path: { server: id }, query: { file } },
    parseAs: 'arrayBuffer',
  });
  return r.response.ok && r.data ? new Uint8Array(r.data as ArrayBuffer) : null;
}
export async function readNbt(id: string, file: string) {
  const b = await readBinary(id, file);
  return b ? parseNbt(await gunzip(b)) : null;
}
/** files/write streams the raw body to Wings, so binary files can be written too [Verified: panel 1.2.9 write.rs]. */
export async function writeBinary(id: string, file: string, bytes: Uint8Array): Promise<void> {
  await unwrap(
    api.POST('/api/client/servers/{server}/files/write', {
      params: { path: { server: id }, query: { file } },
      body: bytes as never,
      bodySerializer: (b: unknown) => b as BodyInit,
      headers: { 'Content-Type': 'application/octet-stream' },
    }),
  );
}
/**
 * Game rules into level.dat while the server is stopped (@h0/core/minecraft/world `withGameRules`). The file as it was
 * is kept as level.dat_old first, the backup Minecraft itself keeps and falls back to.
 */
export async function writeRulesOffline(id: string, file: string, changes: Record<string, string>) {
  const raw = await readBinary(id, file);
  if (!raw) throw new Error('Couldn’t read level.dat.');
  const doc = withGameRules(parseNbtDoc(await gunzip(raw)), changes);
  const out = await gzip(writeNbt(doc));
  await writeBinary(id, `${file}_old`, raw);
  await writeBinary(id, file, out);
}
