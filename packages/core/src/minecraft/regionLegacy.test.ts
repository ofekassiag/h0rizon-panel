import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { lz4Block, lz4Stream } from './lz4';
import { type Tag, writeNbt } from './nbt';
import {
  biomeColour,
  blockColour,
  legacyColumn,
  packedSpanning,
  readChunk,
  regionTile,
  TILE,
} from './region';

const comp = (o: Record<string, Tag>): Tag => ({ t: 10, v: new Map(Object.entries(o)) });
const doc = (o: Record<string, Tag>) => writeNbt({ name: '', root: new Map(Object.entries(o)) });

/** Packs values of `bits` each, entries spanning two longs (1.13–1.15). */
function packSpan(values: number[], bits: number): BigInt64Array {
  const out = new BigInt64Array(Math.ceil((values.length * bits) / 64));
  values.forEach((v, i) => {
    const bit = i * bits;
    const w = Math.floor(bit / 64);
    const off = bit % 64;
    out[w] = BigInt.asIntN(64, BigInt.asUintN(64, out[w] ?? 0n) | (BigInt(v) << BigInt(off)));
    if (off + bits > 64)
      out[w + 1] = BigInt.asIntN(64, BigInt.asUintN(64, out[w + 1] ?? 0n) | (BigInt(v) >> BigInt(64 - off)));
  });
  return out;
}
/** Packs values without spanning (1.16+). */
function packFit(values: number[], bits: number): BigInt64Array {
  const per = Math.floor(64 / bits);
  const out = new BigInt64Array(Math.ceil(values.length / per));
  values.forEach((v, i) => {
    const w = Math.floor(i / per);
    out[w] = BigInt.asIntN(64, BigInt.asUintN(64, out[w] ?? 0n) | (BigInt(v) << BigInt((i % per) * bits)));
  });
  return out;
}

/** A 1.13–1.17 chunk: surface at y=63, every surface block from the palette entry `block`. */
function paletteChunk(block: string, biomeId: number, dataVersion: number) {
  const span = dataVersion < 2529;
  const pk = span ? packSpan : packFit;
  const states = Array(4096).fill(0);
  for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) states[(15 * 16 + z) * 16 + x] = 1; // y=63 → ly 15
  return doc({
    DataVersion: { t: 3, v: dataVersion },
    Level: comp({
      Status: { t: 8, v: 'full' },
      Heightmaps: comp({ WORLD_SURFACE: { t: 12, v: pk(Array(256).fill(64), 9) } }),
      Biomes: { t: 11, v: new Int32Array(1024).fill(biomeId) },
      Sections: {
        t: 9,
        et: 10,
        v: [
          comp({
            Y: { t: 1, v: 3 },
            Palette: {
              t: 9,
              et: 10,
              v: [comp({ Name: { t: 8, v: 'minecraft:air' } }), comp({ Name: { t: 8, v: block } })],
            },
            BlockStates: { t: 12, v: pk(states, 4) },
          }),
        ],
      },
    }),
  });
}

/** A pre-1.13 chunk: numeric block ids, HeightMap ints and byte biomes. */
function numericChunk(blockId: number, biomeId: number) {
  const blocks = new Int8Array(4096);
  for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) blocks[(4 * 16 + z) * 16 + x] = blockId; // y=68 → ly 4
  return doc({
    DataVersion: { t: 3, v: 1343 },
    Level: comp({
      TerrainPopulated: { t: 1, v: 1 },
      HeightMap: { t: 11, v: new Int32Array(256).fill(69) },
      Biomes: { t: 7, v: new Int8Array(256).fill(biomeId) },
      Sections: { t: 9, et: 10, v: [comp({ Y: { t: 1, v: 4 }, Blocks: { t: 7, v: blocks } })] },
    }),
  });
}

function region(chunks: { i: number; body: Uint8Array; kind: number }[]) {
  const header = new Uint8Array(8192);
  const bodies: Uint8Array[] = [];
  let sector = 2;
  for (const c of chunks) {
    const len = c.body.length + 1;
    const sectors = Math.ceil((4 + len) / 4096);
    const buf = new Uint8Array(sectors * 4096);
    new DataView(buf.buffer).setUint32(0, len);
    buf[4] = c.kind;
    buf.set(c.body, 5);
    header.set([(sector >> 16) & 255, (sector >> 8) & 255, sector & 255, sectors], c.i * 4);
    sector += sectors;
    bodies.push(buf);
  }
  const all = new Uint8Array(8192 + bodies.reduce((a, b) => a + b.length, 0));
  all.set(header);
  let o = 8192;
  for (const b of bodies) {
    all.set(b, o);
    o += b.length;
  }
  return all;
}

/** An LZ4BlockOutputStream with one stored (method 0x10) block and the end marker. */
function lz4Stored(data: Uint8Array) {
  const head = (clen: number, dlen: number, token: number) => {
    const b = new Uint8Array(21);
    b.set(new TextEncoder().encode('LZ4Block'));
    b[8] = token;
    const v = new DataView(b.buffer);
    v.setInt32(9, clen, true);
    v.setInt32(13, dlen, true);
    return b;
  };
  const out = new Uint8Array(21 + data.length + 21);
  out.set(head(data.length, data.length, 0x10));
  out.set(data, 21);
  out.set(head(0, 0, 0x10), 21 + data.length);
  return out;
}

const px = (tile: Uint8ClampedArray, cx: number, cz: number) => {
  const p = (cz * 4 * TILE + cx * 4) * 4;
  return Array.from(tile.slice(p, p + 4));
};

describe('LZ4', () => {
  it('decodes literals and overlapping matches', () => {
    // "abc", then a match of 9 at offset 3, then the literal "x"
    const src = new Uint8Array([0x35, 97, 98, 99, 3, 0, 0x10, 120]);
    const out = new Uint8Array(13);
    expect(lz4Block(src, out)).toBe(13);
    expect(new TextDecoder().decode(out)).toBe('abcabcabcabcx');
  });
  it('decodes long literal runs and rejects bad offsets', () => {
    const lit = new Uint8Array(20).fill(65);
    const src = new Uint8Array([0xf0, 5, ...lit]);
    const out = new Uint8Array(20);
    expect(lz4Block(src, out)).toBe(20);
    expect(() => lz4Block(new Uint8Array([0x10, 65, 9, 0]), new Uint8Array(30))).toThrow(/offset/);
  });
  it('reads a stream and an LZ4 chunk (compression type 4)', async () => {
    const nbt = paletteChunk('minecraft:sand', 1, 3465);
    expect(lz4Stream(lz4Stored(nbt))).toEqual(nbt);
    const r = region([{ i: 0, body: lz4Stored(nbt), kind: 4 }]);
    const c = await readChunk(r, { i: 0, offset: 8192, length: 4096 });
    expect(c?.DataVersion).toBe(3465);
  });
});

describe('chunks before 1.18', () => {
  it('reads spanning packed values', () => {
    const v = [1, 300, 511, 7, 0, 260, 99, 1, 2];
    const p = packSpan(v, 9);
    expect(v.map((_, i) => packedSpanning(p, 9, i))).toEqual(v);
  });
  it('reads 1.13–1.15 palettes, whose entries span two longs', async () => {
    const r = region([{ i: 0, body: deflateSync(paletteChunk('minecraft:sand', 1, 1976)), kind: 2 }]);
    const c = await readChunk(r, { i: 0, offset: 8192, length: 4096 });
    expect(legacyColumn(c?.Level as never, 3, 3, 1976)).toEqual({
      block: 'minecraft:sand',
      biome: 'plains',
      y: 63,
    });
  });
  it('reads 1.16 palette chunks without spanning', async () => {
    const r = region([{ i: 0, body: deflateSync(paletteChunk('minecraft:water', 24, 2586)), kind: 2 }]);
    const c = await readChunk(r, { i: 0, offset: 8192, length: 4096 });
    expect(legacyColumn(c?.Level as never, 8, 8, 2586)).toEqual({
      block: 'minecraft:water',
      biome: 'deep_ocean',
      y: 63,
    });
  });
  it('reads numeric ids from before 1.13', async () => {
    const r = region([{ i: 0, body: deflateSync(numericChunk(12, 2)), kind: 2 }]);
    const c = await readChunk(r, { i: 0, offset: 8192, length: 4096 });
    expect(legacyColumn(c?.Level as never, 0, 0, 1343)).toEqual({
      block: 'minecraft:sand',
      biome: 'desert',
      y: 68,
    });
  });
  it('draws old chunks into the tile', async () => {
    const r = region([
      { i: 0, body: deflateSync(paletteChunk('minecraft:grass_block', 4, 2586)), kind: 2 },
      { i: 1, body: deflateSync(numericChunk(9, 0)), kind: 2 },
    ]);
    const tile = await regionTile(r);
    expect(px(tile, 0, 0)[3]).toBe(255);
    expect(px(tile, 0, 0).slice(0, 3)).not.toEqual([0, 0, 0]);
    const water = blockColour('minecraft:water');
    expect(water).not.toBeNull();
    expect(px(tile, 1, 0)[3]).toBe(255);
    expect(biomeColour('forest')).toBeTruthy();
  });
});
