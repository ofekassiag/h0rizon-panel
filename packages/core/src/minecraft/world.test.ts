import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { gunzip, parseNbt } from './nbt';
import { dimensionDirs, hasBorder, mapFrame, regionsOf, worldInfo } from './world';

/** Minimal NBT writer for tests. */
function nbt(root: Record<string, unknown>): Uint8Array {
  const out: number[] = [];
  const u16 = (n: number) => out.push((n >> 8) & 255, n & 255);
  const i32 = (n: number) => out.push((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255);
  const str = (s: string) => {
    const b = new TextEncoder().encode(s);
    u16(b.length);
    out.push(...b);
  };
  const typeOf = (v: unknown) =>
    typeof v === 'bigint' ? 4 : typeof v === 'number' ? 3 : typeof v === 'string' ? 8 : 10;
  const val = (v: unknown) => {
    if (typeof v === 'bigint') {
      const dv = new DataView(new ArrayBuffer(8));
      dv.setBigInt64(0, v);
      out.push(...new Uint8Array(dv.buffer));
    } else if (typeof v === 'number') i32(v);
    else if (typeof v === 'string') str(v);
    else comp(v as Record<string, unknown>);
  };
  const comp = (o: Record<string, unknown>) => {
    for (const [k, v] of Object.entries(o)) {
      out.push(typeOf(v));
      str(k);
      val(v);
    }
    out.push(0);
  };
  out.push(10);
  str('');
  comp(root);
  return new Uint8Array(out);
}

describe('level.dat', () => {
  it('reads gzipped NBT into world facts', async () => {
    const raw = nbt({
      Data: {
        LevelName: 'world',
        SpawnX: 12,
        SpawnZ: -40,
        Difficulty: 2,
        GameType: 0,
        Version: { Name: '1.21.4' },
        WorldGenSettings: {
          seed: -4172140000000000000n,
          dimensions: {
            'minecraft:overworld': {
              generator: { type: 'minecraft:noise', settings: 'minecraft:overworld' },
            },
          },
        },
        GameRules: { keepInventory: 'false', doDaylightCycle: 'true' },
      },
    });
    const parsed = parseNbt(await gunzip(new Uint8Array(gzipSync(raw))));
    const w = worldInfo(parsed);
    expect(w).toMatchObject({
      name: 'world',
      seed: '-4172140000000000000',
      spawn: { x: 12, z: -40 },
      difficulty: 'Normal',
      gameMode: 'Survival',
      version: '1.21.4',
      type: 'Default',
      gameRules: { keepInventory: 'false', doDaylightCycle: 'true' },
    });
  });
  it('rejects garbage', () => {
    expect(() => parseNbt(new Uint8Array([1, 2, 3]))).toThrow();
  });
});

describe('map helpers', () => {
  it('reads region names and frames the map', () => {
    const r = regionsOf(['r.0.0.mca', 'r.-1.2.mca', 'level.dat']);
    expect(r).toEqual([
      { x: 0, z: 0 },
      { x: -1, z: 2 },
    ]);
    const f = mapFrame(r, null, { x: 0, z: 0 });
    expect(f.size).toBeGreaterThan(1536);
    expect(hasBorder({ size: 59_999_968, x: 0, z: 0 })).toBe(false);
    expect(hasBorder({ size: 10_000, x: 0, z: 0 })).toBe(true);
  });
  it('finds dimension folders for Paper and vanilla', () => {
    expect(dimensionDirs('world', new Set(['world', 'world_nether', 'world_the_end']))).toEqual({
      overworld: 'world',
      nether: 'world_nether/DIM-1',
      end: 'world_the_end/DIM1',
    });
    expect(dimensionDirs('world', new Set(['world'])).nether).toBe('world/DIM-1');
  });
});
