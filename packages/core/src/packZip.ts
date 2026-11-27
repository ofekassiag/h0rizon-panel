// A modpack zip the owner uploads in Create server (Technic packs, or any pack's server files, owner 2026-11-27).
// The browser reads only the zip's central directory (the names, never the contents) to guess the loader and the
// Minecraft version, so the wizard can preselect them; the owner can change both. The zip itself is unpacked by
// Wings (core files/decompress, whose `resolve_entry_path` keeps entries inside the folder).
// Zip layout [Verified: PKWARE APPNOTE 6.3.10 §4.3.12, 4.3.14-16]: end of central directory 0x06054b50 within the
// last 65,557 bytes; ZIP64 locator 0x07064b50 right before it; central headers 0x02014b50 (name length at +28,
// extra at +30, comment at +32, name at +46).

const EOCD = 0x06054b50;
const LOC64 = 0x07064b50;
const EOCD64 = 0x06064b50;
const CEN = 0x02014b50;
const MAX_TAIL = 22 + 0xffff;
/** Same entry cap as the marketplace engine's archive check (archive.rs MAX_ENTRIES). */
export const MAX_ENTRIES = 20_000;
const MAX_DIR = 16 * 1024 * 1024;

const notZip = () => new Error('This file isn’t a zip the panel can read.');
const bytes = async (b: Blob, from: number, to: number) =>
  new DataView(await b.slice(from, to).arrayBuffer());

/** Every entry name in the zip, in central-directory order. */
export async function readZipNames(file: Blob): Promise<string[]> {
  const tailStart = Math.max(0, file.size - MAX_TAIL);
  const tail = await bytes(file, tailStart, file.size);
  let at = -1;
  for (let i = tail.byteLength - 22; i >= 0; i--)
    if (tail.getUint32(i, true) === EOCD) {
      at = i;
      break;
    }
  if (at < 0) throw notZip();
  let count = tail.getUint16(at + 10, true);
  let size = tail.getUint32(at + 12, true);
  let offset = tail.getUint32(at + 16, true);
  if (count === 0xffff || size === 0xffffffff || offset === 0xffffffff) {
    if (at < 20 || tail.getUint32(at - 20, true) !== LOC64) throw notZip();
    const e64 = Number(tail.getBigUint64(at - 12, true));
    const z = await bytes(file, e64, e64 + 56);
    if (z.byteLength < 56 || z.getUint32(0, true) !== EOCD64) throw notZip();
    count = Number(z.getBigUint64(32, true));
    size = Number(z.getBigUint64(40, true));
    offset = Number(z.getBigUint64(48, true));
  }
  if (count > MAX_ENTRIES) throw new Error(`This zip has more than ${MAX_ENTRIES} files.`);
  if (size > MAX_DIR || offset + size > file.size) throw notZip();
  const dir = await bytes(file, offset, offset + size);
  const dec = new TextDecoder();
  const names: string[] = [];
  let p = 0;
  for (let n = 0; n < count; n++) {
    if (p + 46 > dir.byteLength || dir.getUint32(p, true) !== CEN) throw notZip();
    const nl = dir.getUint16(p + 28, true);
    const xl = dir.getUint16(p + 30, true);
    const cl = dir.getUint16(p + 32, true);
    if (p + 46 + nl > dir.byteLength) throw notZip();
    names.push(dec.decode(new Uint8Array(dir.buffer, dir.byteOffset + p + 46, nl)));
    p += 46 + nl + xl + cl;
  }
  return names;
}

export type PackKind = 'server' | 'technic-client' | 'curseforge-export' | 'modrinth-export';
export interface PackGuess {
  kind: PackKind;
  /** MCJars software slug (forge, neoforge, fabric, quilt), when the names give it away */
  software: string | null;
  /** Minecraft version, when the names give it away */
  version: string | null;
  /** jars in `mods/` */
  mods: number;
}

const MC = String.raw`(1\.\d{1,2}(?:\.\d{1,2})?)`;
/** NeoForge numbers its releases after Minecraft: 21.1.x is 1.21.1, 21.0.x is 1.21, 20.4.x is 1.20.4. */
const fromNeo = (v: string) => {
  const m = /^(\d{2})\.(\d{1,2})\./.exec(v);
  if (!m) return null;
  return m[2] === '0' ? `1.${m[1]}` : `1.${m[1]}.${m[2]}`;
};

/** What the zip looks like, from its names alone. A pack zipped as one folder is read inside that folder. */
export function detectPack(all: string[]): PackGuess {
  const files = all.map((n) => n.replace(/\\/g, '/').replace(/^\.?\//, '')).filter(Boolean);
  const tops = new Set(files.map((n) => n.split('/')[0]));
  const only = tops.size === 1 && files.some((n) => n.includes('/')) ? `${[...tops][0]}/` : '';
  const names = only ? files.map((n) => n.slice(only.length)).filter(Boolean) : files;
  const has = (re: RegExp) => names.find((n) => re.test(n));
  const mods = names.filter((n) => /^mods\/[^/]+\.jar$/i.test(n)).length;
  const kind: PackKind = names.includes('modrinth.index.json')
    ? 'modrinth-export'
    : names.includes('manifest.json') && names.some((n) => n.startsWith('overrides/'))
      ? 'curseforge-export'
      : names.includes('bin/modpack.jar')
        ? 'technic-client'
        : 'server';
  const cap = (re: RegExp) => {
    const n = has(re);
    return n ? (re.exec(n)?.[1] ?? null) : null;
  };
  let software: string | null = null;
  let version: string | null = null;
  const neo =
    cap(/^libraries\/net\/neoforged\/neoforge\/([\d.]+[^/]*)\//) ?? cap(/^neoforge-([\d.]+)[^/]*\.jar$/i);
  const neoOld = cap(new RegExp(`^libraries/net/neoforged/forge/${MC}-`));
  const forge =
    cap(new RegExp(`^libraries/net/minecraftforge/forge/${MC}-`)) ??
    cap(new RegExp(`^(?:minecraft)?forge-(?:universal-)?${MC}-[^/]*\\.jar$`, 'i'));
  const quilt = has(/^(quilt-server-launch\.jar|libraries\/org\/quiltmc\/quilt-loader\/)/);
  const fabric = has(
    /^(fabric-server-launch(er)?\.jar|\.fabric\/|libraries\/net\/fabricmc\/fabric-loader\/)/,
  );
  if (neo) {
    software = 'neoforge';
    version = fromNeo(neo);
  } else if (neoOld) {
    software = 'neoforge';
    version = neoOld;
  } else if (forge) {
    software = 'forge';
    version = forge;
  } else if (quilt || fabric) software = quilt ? 'quilt' : 'fabric';
  version ??=
    cap(new RegExp(`^libraries/net/fabricmc/intermediary/${MC}/`)) ??
    cap(new RegExp(`^libraries/net/minecraft/server/${MC}/`)) ??
    cap(new RegExp(`^minecraft_server\\.${MC}\\.jar$`)) ??
    cap(new RegExp(`^versions/${MC}/`));
  return { kind, software, version, mods };
}
