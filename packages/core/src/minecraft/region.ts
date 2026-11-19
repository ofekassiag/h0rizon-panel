// Terrain tiles from Anvil region files (`region/r.X.Z.mca`, Java edition) for the Worlds map.
// A region holds 32×32 chunks: an 8 KiB header of 4-byte locations (3-byte sector offset, 1-byte sector count),
// then per chunk a 4-byte length, a compression byte (1 gzip, 2 zlib, 3 none, 4 LZ4 from 1.20.5: ./lz4) and the NBT.
// For each chunk we sample 4×4 columns: the surface height from Heightmaps.WORLD_SURFACE, then the block at that
// height (water, lava, snow, sand… get their own colour) or else its biome. The tile is 128×128 RGBA pixels
// (4 per chunk). Chunks before 1.18 (under `Level`, 1.13–1.17 palettes or older numeric ids) go through legacyColumn;
// chunks not fully generated are left transparent. Read-only; pure
// except for the platform DecompressionStream.
import { lz4Stream } from './lz4';
import { type Nbt, parseNbt } from './nbt';

export const TILE = 128;
const PER_CHUNK = 4;

export interface ChunkRef {
  /** chunk index in the region: z * 32 + x */
  i: number;
  offset: number;
  length: number;
}

/** Chunk locations from the 8 KiB header (only chunks that exist and fit in the file). */
export function chunkRefs(region: Uint8Array): ChunkRef[] {
  if (region.length < 8192) return [];
  const out: ChunkRef[] = [];
  for (let i = 0; i < 1024; i++) {
    const o = i * 4;
    const sector = ((region[o] ?? 0) << 16) | ((region[o + 1] ?? 0) << 8) | (region[o + 2] ?? 0);
    const count = region[o + 3] ?? 0;
    if (sector < 2 || count === 0) continue;
    const offset = sector * 4096;
    if (offset + 5 > region.length) continue;
    out.push({ i, offset, length: count * 4096 });
  }
  return out;
}

async function inflate(bytes: Uint8Array, format: 'gzip' | 'deflate'): Promise<Uint8Array> {
  const ds = new DecompressionStream(format);
  const body = new Response(bytes as BodyInit).body;
  if (!body) throw new Error('inflate: no stream');
  return new Uint8Array(await new Response(body.pipeThrough(ds)).arrayBuffer());
}

/** The chunk's NBT, or null when it is missing, LZ4 or broken. */
export async function readChunk(region: Uint8Array, ref: ChunkRef): Promise<{ [k: string]: Nbt } | null> {
  const v = new DataView(region.buffer, region.byteOffset, region.byteLength);
  const len = v.getUint32(ref.offset);
  const kind = region[ref.offset + 4];
  if (len < 2 || ref.offset + 4 + len > region.length) return null;
  const data = region.subarray(ref.offset + 5, ref.offset + 4 + len);
  try {
    const raw =
      kind === 2
        ? await inflate(data, 'deflate')
        : kind === 1
          ? await inflate(data, 'gzip')
          : kind === 3
            ? data
            : kind === 4
              ? lz4Stream(data)
              : null;
    return raw ? parseNbt(raw) : null;
  } catch {
    return null;
  }
}

/** Value `idx` from a packed long array where entries never span two longs (1.16+). */
export function packed(data: BigInt64Array, bits: number, idx: number): number {
  const per = Math.floor(64 / bits);
  const word = data[Math.floor(idx / per)];
  if (word === undefined) return 0;
  const shift = BigInt((idx % per) * bits);
  return Number((BigInt.asUintN(64, word) >> shift) & ((1n << BigInt(bits)) - 1n));
}

const bitsFor = (n: number, min: number) => Math.max(min, Math.ceil(Math.log2(Math.max(2, n))));

type Comp = { [k: string]: Nbt };
const isComp = (x: unknown): x is Comp =>
  !!x && typeof x === 'object' && !Array.isArray(x) && !ArrayBuffer.isView(x);

export interface Column {
  /** surface block id (minecraft:grass_block) or null */
  block: string | null;
  biome: string | null;
  y: number;
}

/** Surface block and biome at local (x, z) of a 1.18+ chunk; null when the chunk has no usable data. */
export function column(chunk: Comp, x: number, z: number): Column | null {
  const sections = chunk.sections;
  const hm = isComp(chunk.Heightmaps) ? chunk.Heightmaps : null;
  const surface = hm?.WORLD_SURFACE ?? hm?.MOTION_BLOCKING;
  if (!Array.isArray(sections) || !(surface instanceof BigInt64Array) || surface.length === 0) return null;
  const secs = sections.filter(isComp);
  const ys = secs.map((s) => Number(s.Y)).filter(Number.isFinite);
  if (!ys.length) return null;
  const minY = typeof chunk.yPos === 'number' ? chunk.yPos * 16 : Math.min(...ys) * 16;
  const hBits = Math.floor(64 / Math.ceil(256 / surface.length));
  const h = packed(surface, hBits, z * 16 + x);
  if (h === 0) return null;
  const y = minY + h - 1;
  const sy = Math.floor(y / 16);
  const sec = secs.find((s) => Number(s.Y) === sy);
  if (!sec) return { block: null, biome: null, y };
  const ly = y - sy * 16;
  let block: string | null = null;
  const bs = isComp(sec.block_states) ? sec.block_states : null;
  const bp = Array.isArray(bs?.palette) ? bs.palette : [];
  if (bp.length === 1) block = isComp(bp[0]) ? String(bp[0].Name ?? '') : null;
  else if (bp.length > 1 && bs?.data instanceof BigInt64Array) {
    const e = bp[packed(bs.data, bitsFor(bp.length, 4), (ly * 16 + z) * 16 + x)];
    block = isComp(e) ? String(e.Name ?? '') : null;
  }
  let biome: string | null = null;
  const bi = isComp(sec.biomes) ? sec.biomes : null;
  const pp = Array.isArray(bi?.palette) ? bi.palette : [];
  if (pp.length === 1) biome = String(pp[0]);
  else if (pp.length > 1 && bi?.data instanceof BigInt64Array) {
    const e = pp[packed(bi.data, bitsFor(pp.length, 1), ((ly >> 2) * 4 + (z >> 2)) * 4 + (x >> 2))];
    biome = e === undefined ? null : String(e);
  }
  return { block, biome, y };
}

/* ---------------- chunks before 1.18 (everything under `Level`, the world starts at y 0) ---------------- */

/** Value `idx` from a packed long array where entries may span two longs (1.13 to 1.15). */
export function packedSpanning(data: BigInt64Array, bits: number, idx: number): number {
  const bit = idx * bits;
  const w = Math.floor(bit / 64);
  const off = bit % 64;
  const mask = (1n << BigInt(bits)) - 1n;
  const lo = data[w];
  if (lo === undefined) return 0;
  let v = BigInt.asUintN(64, lo) >> BigInt(off);
  if (off + bits > 64) {
    const hi = data[w + 1];
    if (hi !== undefined) v |= BigInt.asUintN(64, hi) << BigInt(64 - off);
  }
  return Number(v & mask);
}

/** Numeric biome ids (up to 1.17) to names biomeColour understands. Unknown ids fall back to plains colours. */
const LEGACY_BIOMES: Record<number, string> = {
  0: 'ocean',
  1: 'plains',
  2: 'desert',
  3: 'windswept_hills',
  4: 'forest',
  5: 'taiga',
  6: 'swamp',
  7: 'river',
  8: 'nether_wastes',
  9: 'the_end',
  10: 'frozen_ocean',
  11: 'frozen_river',
  12: 'snowy_plains',
  13: 'snowy_mountains',
  14: 'mushroom_fields',
  15: 'mushroom_fields',
  16: 'beach',
  17: 'desert',
  18: 'forest',
  19: 'taiga',
  20: 'windswept_hills',
  21: 'jungle',
  22: 'jungle',
  23: 'jungle',
  24: 'deep_ocean',
  25: 'stony_shore',
  26: 'snowy_beach',
  27: 'birch_forest',
  28: 'birch_forest',
  29: 'dark_forest',
  30: 'snowy_taiga',
  31: 'snowy_taiga',
  32: 'taiga',
  33: 'taiga',
  34: 'windswept_forest',
  35: 'savanna',
  36: 'savanna',
  37: 'badlands',
  38: 'badlands',
  39: 'badlands',
  40: 'small_end_islands',
  41: 'end_midlands',
  42: 'end_highlands',
  43: 'end_barrens',
  44: 'warm_ocean',
  45: 'lukewarm_ocean',
  46: 'cold_ocean',
  47: 'deep_warm_ocean',
  48: 'deep_lukewarm_ocean',
  49: 'deep_cold_ocean',
  50: 'deep_frozen_ocean',
  129: 'plains',
  130: 'desert',
  131: 'windswept_hills',
  132: 'forest',
  133: 'taiga',
  134: 'swamp',
  140: 'ice_spikes',
  149: 'jungle',
  151: 'jungle',
  155: 'birch_forest',
  156: 'birch_forest',
  157: 'dark_forest',
  158: 'snowy_taiga',
  160: 'taiga',
  161: 'taiga',
  162: 'windswept_hills',
  163: 'savanna',
  164: 'savanna',
  165: 'badlands',
  166: 'badlands',
  167: 'badlands',
  168: 'jungle',
  169: 'jungle',
  170: 'soul_sand_valley',
  171: 'crimson_forest',
  172: 'warped_forest',
  173: 'basalt_deltas',
};

/** Numeric block ids (before 1.13) that get their own colour, as the names blockColour understands. */
const LEGACY_BLOCKS: Record<number, string> = {
  1: 'stone',
  4: 'stone',
  7: 'stone',
  8: 'water',
  9: 'water',
  10: 'lava',
  11: 'lava',
  12: 'sand',
  13: 'gravel',
  18: 'oak_leaves',
  24: 'sandstone',
  78: 'snow',
  79: 'ice',
  80: 'snow_block',
  87: 'netherrack',
  88: 'soul_sand',
  121: 'end_stone',
  159: 'terracotta',
  161: 'acacia_leaves',
  172: 'terracotta',
  174: 'packed_ice',
  212: 'frosted_ice',
};

const nums = (x: unknown): ArrayLike<number> | null =>
  x instanceof Int32Array || x instanceof Int8Array ? x : null;

/** Surface block and biome at local (x, z) of a pre-1.18 chunk's `Level` compound (1.13–1.17 or older). */
export function legacyColumn(level: Comp, x: number, z: number, dataVersion = 0): Column | null {
  const sections = Array.isArray(level.Sections) ? level.Sections.filter(isComp) : [];
  const hm = isComp(level.Heightmaps) ? level.Heightmaps : null;
  const surface = hm?.WORLD_SURFACE ?? hm?.MOTION_BLOCKING;
  // 20w17a (DataVersion 2529) stopped packed entries spanning two longs
  const span = dataVersion < 2529;
  let h = 0;
  if (surface instanceof BigInt64Array && surface.length) {
    h = span ? packedSpanning(surface, 9, z * 16 + x) : packed(surface, 9, z * 16 + x);
  } else {
    const old = nums(level.HeightMap);
    h = old ? Number(old[z * 16 + x] ?? 0) : 0;
  }
  if (h <= 0) return null;
  const y = h - 1;
  const sy = y >> 4;
  const ly = y & 15;
  const sec = sections.find((s) => Number(s.Y) === sy);
  let block: string | null = null;
  if (sec) {
    const pal = Array.isArray(sec.Palette) ? sec.Palette : null;
    if (pal && sec.BlockStates instanceof BigInt64Array) {
      const bits = bitsFor(pal.length, 4);
      const i = (ly * 16 + z) * 16 + x;
      const e = pal[span ? packedSpanning(sec.BlockStates, bits, i) : packed(sec.BlockStates, bits, i)];
      block = isComp(e) ? String(e.Name ?? '') : null;
    } else if (sec.Blocks instanceof Int8Array) {
      const id = (sec.Blocks[(ly * 16 + z) * 16 + x] ?? 0) & 0xff;
      block = LEGACY_BLOCKS[id] ? `minecraft:${LEGACY_BLOCKS[id]}` : null;
    }
  }
  let biome: string | null = null;
  const b = nums(level.Biomes);
  if (b) {
    // 1.15+ stores 4×4×4 cells (1024 ints), older versions one per column (256)
    const id = b.length >= 1024 ? b[Math.min(63, y >> 2) * 16 + (z >> 2) * 4 + (x >> 2)] : b[z * 16 + x];
    if (id !== undefined) biome = LEGACY_BIOMES[Number(id) & 0xff] ?? null;
  }
  return { block, biome, y };
}

type RGB = [number, number, number];
const hex = (h: string): RGB => [
  Number.parseInt(h.slice(1, 3), 16),
  Number.parseInt(h.slice(3, 5), 16),
  Number.parseInt(h.slice(5, 7), 16),
];

/** Map colours (map content, like player heads: not UI tokens). The same palette the design's Worlds map uses. */
const C = {
  deep: hex('#2f5f9e'),
  water: hex('#3b72b4'),
  sand: hex('#d8cc8a'),
  grass: hex('#5e9c39'),
  forest: hex('#2f6d2a'),
  savanna: hex('#a8a54a'),
  stone: hex('#8a8f93'),
  snow: hex('#eef2f4'),
  swamp: hex('#4c6a3a'),
  badlands: hex('#b0603a'),
  mushroom: hex('#8a6f8f'),
  lava: hex('#e0702a'),
  nether: hex('#7a2b25'),
  crimson: hex('#8f2a2a'),
  warped: hex('#2b6f6a'),
  soul: hex('#5a4a3a'),
  basalt: hex('#4a4a4a'),
  end: hex('#d9d6a0'),
} satisfies Record<string, RGB>;

export function blockColour(id: string | null): RGB | null {
  if (!id) return null;
  const n = id.replace(/^minecraft:/, '');
  if (n === 'water' || n === 'bubble_column' || n === 'kelp' || n === 'seagrass' || n === 'tall_seagrass')
    return C.water;
  if (n === 'lava' || n === 'magma_block') return C.lava;
  if (n.includes('snow') || n.includes('ice')) return C.snow;
  if (n === 'sand' || n === 'sandstone' || n === 'suspicious_sand') return C.sand;
  if (n.includes('terracotta') || n === 'red_sand') return C.badlands;
  if (
    n === 'stone' ||
    n === 'andesite' ||
    n === 'gravel' ||
    n === 'deepslate' ||
    n === 'tuff' ||
    n === 'calcite'
  )
    return C.stone;
  if (n.endsWith('_leaves')) return C.forest;
  if (n === 'netherrack' || n === 'nether_wart_block') return C.nether;
  if (n === 'crimson_nylium') return C.crimson;
  if (n === 'warped_nylium' || n === 'warped_wart_block') return C.warped;
  if (n === 'soul_sand' || n === 'soul_soil') return C.soul;
  if (n === 'basalt' || n === 'blackstone') return C.basalt;
  if (n === 'end_stone') return C.end;
  return null;
}

export function biomeColour(id: string | null): RGB {
  const n = (id ?? '').replace(/^minecraft:/, '');
  if (n.startsWith('deep_')) return C.deep;
  if (
    n.includes('frozen') ||
    n.includes('snowy') ||
    n.includes('ice') ||
    n === 'grove' ||
    n === 'jagged_peaks'
  )
    return C.snow;
  if (n.includes('ocean') || n === 'river') return C.water;
  if (n.includes('beach') || n === 'desert') return C.sand;
  if (n.includes('badlands')) return C.badlands;
  if (n.includes('swamp')) return C.swamp;
  if (n.includes('savanna')) return C.savanna;
  if (n.includes('forest') || n.includes('taiga') || n.includes('jungle') || n === 'cherry_grove')
    return C.forest;
  if (n.includes('peaks') || n.includes('windswept') || n === 'stony_shore') return C.stone;
  if (n === 'mushroom_fields') return C.mushroom;
  if (n === 'nether_wastes') return C.nether;
  if (n === 'crimson_forest') return C.crimson;
  if (n === 'warped_forest') return C.warped;
  if (n === 'soul_sand_valley') return C.soul;
  if (n === 'basalt_deltas') return C.basalt;
  if (n.startsWith('end') || n === 'the_end' || n === 'small_end_islands') return C.end;
  return C.grass;
}

/** Slightly darker when lower, lighter when higher (a hint of relief). */
function shade(c: RGB, y: number): RGB {
  const k = Math.max(0.8, Math.min(1.15, 1 + (y - 64) / 400));
  return [
    Math.min(255, Math.round(c[0] * k)),
    Math.min(255, Math.round(c[1] * k)),
    Math.min(255, Math.round(c[2] * k)),
  ];
}

/** 128×128 RGBA pixels for a region file (row-major, z down). Transparent where nothing could be read. */
export async function regionTile(region: Uint8Array): Promise<Uint8ClampedArray> {
  const px = new Uint8ClampedArray(TILE * TILE * 4);
  for (const ref of chunkRefs(region)) {
    const chunk = await readChunk(region, ref);
    if (!chunk) continue;
    // before 1.18 everything sits under Level; pre-1.13 chunks have no Status (TerrainPopulated instead)
    const level = isComp(chunk.Level) ? chunk.Level : null;
    if (level && 'TerrainPopulated' in level && Number(level.TerrainPopulated) !== 1) continue;
    const dv = typeof chunk.DataVersion === 'number' ? chunk.DataVersion : 0;
    const status = String((level ?? chunk).Status ?? '').replace(/^minecraft:/, '');
    if (
      status &&
      status !== 'full' &&
      status !== 'spawn' &&
      status !== 'postprocessed' &&
      status !== 'heightmaps'
    )
      continue;
    const cx = ref.i % 32;
    const cz = Math.floor(ref.i / 32);
    for (let sz = 0; sz < PER_CHUNK; sz++)
      for (let sx = 0; sx < PER_CHUNK; sx++) {
        const col = level
          ? legacyColumn(level, sx * 4 + 2, sz * 4 + 2, dv)
          : column(chunk, sx * 4 + 2, sz * 4 + 2);
        if (!col) continue;
        const c = shade(blockColour(col.block) ?? biomeColour(col.biome), col.y);
        const p = ((cz * PER_CHUNK + sz) * TILE + cx * PER_CHUNK + sx) * 4;
        px[p] = c[0];
        px[p + 1] = c[1];
        px[p + 2] = c[2];
        px[p + 3] = 255;
      }
  }
  return px;
}

/** Share of pixels drawn (0..1), to tell "nothing readable" (old format) from a real tile. */
export function coverage(px: Uint8ClampedArray): number {
  let n = 0;
  for (let i = 3; i < px.length; i += 4) if (px[i]) n++;
  return n / (px.length / 4);
}
