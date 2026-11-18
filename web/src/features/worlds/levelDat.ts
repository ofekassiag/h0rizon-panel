// Binary file reads and writes for the Worlds page: level.dat and playerdata (gzipped NBT) through core
// files/contents and files/write, and game rules written into level.dat while the server is stopped.
import { api, unwrap } from '@h0/core/api/client';
import { gunzip, gzip, parseNbt, parseNbtDoc, writeNbt } from '@h0/core/minecraft/nbt';
import { withGameRules } from '@h0/core/minecraft/world';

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
