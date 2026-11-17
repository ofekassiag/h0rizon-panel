import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  biomeColour,
  blockColour,
  chunkRefs,
  column,
  coverage,
  packed,
  readChunk,
  regionTile,
  TILE,
} from './region';

/* a tiny NBT writer for fixtures */
type V =
  | { t: 'byte'; v: number }
  | { t: 'int'; v: number }
  | { t: 'str'; v: string }
  | { t: 'longs'; v: bigint[] }
  | { t: 'list'; of: 8 | 10; v: V[] }
  | { t: 'comp'; v: Record<string, V> };
const TAG = { byte: 1, int: 3, str: 8, longs: 12, list: 9, comp: 10 } as const;
function enc(x: V, out: number[]) {
  const u16 = (n: number) => out.push((n >> 8) & 255, n & 255);
  const i32 = (n: number) => out.push((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255);
  const str = (s: string) => {
    const b = new TextEncoder().encode(s);
    u16(b.length);
    out.push(...b);
  };
  switch (x.t) {
    case 'byte':
      out.push(x.v & 255);
      break;
    case 'int':
      i32(x.v);
      break;
    case 'str':
      str(x.v);
      break;
    case 'longs':
      i32(x.v.length);
      for (const l of x.v) {
        const u = BigInt.asUintN(64, l);
        for (let s = 56n; s >= 0n; s -= 8n) out.push(Number((u >> s) & 255n));
      }
      break;
    case 'list':
      out.push(x.of);
      i32(x.v.length);
      for (const e of x.v) enc(e, out);
      break;
    case 'comp':
      for (const [k, v] of Object.entries(x.v)) {
        out.push(TAG[v.t]);
        str(k);
        enc(v, out);
      }
      out.push(0);
      break;
  }
}
const root = (v: Record<string, V>) => {
  const out: number[] = [10, 0, 0];
  enc({ t: 'comp', v }, out);
  return new Uint8Array(out);
};

/** pack values of `bits` each, never spanning longs */
function pack(values: number[], bits: number): bigint[] {
  const per = Math.floor(64 / bits);
  const out: bigint[] = [];
  for (let i = 0; i < values.length; i += per) {
    let w = 0n;
    for (let j = 0; j < per && i + j < values.length; j++)
      w |= BigInt(values[i + j] ?? 0) << BigInt(j * bits);
    out.push(BigInt.asIntN(64, w));
  }
  return out;
}

/** A 1.18+ chunk: flat surface at y=70 (heightmap 70 - (-64) + 1), block and biome palettes in section Y=4. */
function chunk(block: string, biome: string) {
  const heights = pack(Array(256).fill(70 + 64 + 1), 9);
  const blocks = Array(4096).fill(0);
  for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) blocks[(6 * 16 + z) * 16 + x] = 1; // y=70 → ly 6
  return root({
    Status: { t: 'str', v: 'minecraft:full' },
    yPos: { t: 'int', v: -4 },
    Heightmaps: { t: 'comp', v: { WORLD_SURFACE: { t: 'longs', v: heights } } },
    sections: {
      t: 'list',
      of: 10,
      v: [
        { t: 'comp', v: { Y: { t: 'byte', v: -4 } } },
        {
          t: 'comp',
          v: {
            Y: { t: 'byte', v: 4 },
            block_states: {
              t: 'comp',
              v: {
                palette: {
                  t: 'list',
                  of: 10,
                  v: [
                    { t: 'comp', v: { Name: { t: 'str', v: 'minecraft:air' } } },
                    { t: 'comp', v: { Name: { t: 'str', v: block } } },
                  ],
                },
                data: { t: 'longs', v: pack(blocks, 4) },
              },
            },
            biomes: { t: 'comp', v: { palette: { t: 'list', of: 8, v: [{ t: 'str', v: biome }] } } },
          },
        },
      ],
    },
  });
}

function region(chunks: Record<number, Uint8Array>) {
  const bodies: Uint8Array[] = [];
  const header = new Uint8Array(8192);
  let sector = 2;
  for (const [i, nbt] of Object.entries(chunks)) {
    const z = deflateSync(nbt);
    const len = z.length + 1;
    const total = 4 + len;
    const sectors = Math.ceil(total / 4096);
    const buf = new Uint8Array(sectors * 4096);
    new DataView(buf.buffer).setUint32(0, len);
    buf[4] = 2;
    buf.set(z, 5);
    const o = Number(i) * 4;
    header[o] = (sector >> 16) & 255;
    header[o + 1] = (sector >> 8) & 255;
    header[o + 2] = sector & 255;
    header[o + 3] = sectors;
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

describe('region files', () => {
  it('packs and unpacks values', () => {
    const v = [1, 2, 3, 300, 511, 0, 7];
    const p = new BigInt64Array(pack(v, 9));
    expect(v.map((_, i) => packed(p, 9, i))).toEqual(v);
  });

  it('reads chunk locations and NBT', async () => {
    const r = region({
      0: chunk('minecraft:grass_block', 'minecraft:plains'),
      33: chunk('minecraft:water', 'minecraft:ocean'),
    });
    const refs = chunkRefs(r);
    expect(refs.map((x) => x.i)).toEqual([0, 33]);
    const c = await readChunk(r, refs[0] as (typeof refs)[0]);
    expect(c?.Status).toBe('minecraft:full');
    expect(column(c as NonNullable<typeof c>, 8, 8)).toEqual({
      block: 'minecraft:grass_block',
      biome: 'minecraft:plains',
      y: 70,
    });
  });

  it('draws a tile: block colours first, then biomes; missing chunks stay transparent', async () => {
    const r = region({
      0: chunk('minecraft:grass_block', 'minecraft:desert'),
      1: chunk('minecraft:water', 'minecraft:plains'),
    });
    const px = await regionTile(r);
    expect(px.length).toBe(TILE * TILE * 4);
    const at = (x: number, z: number) => Array.from(px.slice((z * TILE + x) * 4, (z * TILE + x) * 4 + 4));
    // chunk 0: grass block has no block colour → desert biome sand; chunk 1: water
    const sand = biomeColour('minecraft:desert');
    expect(at(0, 0)[3]).toBe(255);
    expect(Math.abs((at(0, 0)[0] ?? 0) - sand[0])).toBeLessThan(10);
    const water = blockColour('minecraft:water') as [number, number, number];
    expect(Math.abs((at(4, 0)[2] ?? 0) - water[2])).toBeLessThan(10);
    expect(at(8, 0)[3]).toBe(0);
    expect(coverage(px)).toBeCloseTo(2 / 1024, 5);
  });

  it('ignores broken files', async () => {
    expect(chunkRefs(new Uint8Array(100))).toEqual([]);
    const bad = new Uint8Array(8192 + 4096);
    bad[3] = 1;
    bad[2] = 2;
    new DataView(bad.buffer).setUint32(8192, 50);
    bad[8196] = 2;
    const px = await regionTile(bad);
    expect(coverage(px)).toBe(0);
  });

  it('maps biomes and blocks to the design palette', () => {
    expect(biomeColour('minecraft:deep_ocean')).not.toEqual(biomeColour('minecraft:ocean'));
    expect(biomeColour('minecraft:snowy_plains')).toEqual(blockColour('minecraft:snow_block'));
    expect(biomeColour('mod:unknown')).toEqual(biomeColour('minecraft:plains'));
    expect(blockColour('minecraft:oak_planks')).toBeNull();
  });
});
