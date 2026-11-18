import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { gunzip, gzip, type NbtDoc, parseNbt, parseNbtDoc, type Tag, writeNbt } from './nbt';
import { withGameRules, worldInfo } from './world';

const comp = (o: Record<string, Tag>): Tag => ({ t: 10, v: new Map(Object.entries(o)) });

/** A level.dat-like document with every tag type. */
function sample(): NbtDoc {
  return {
    name: '',
    root: new Map<string, Tag>([
      [
        'Data',
        comp({
          LevelName: { t: 8, v: 'world' },
          hardcore: { t: 1, v: 0 },
          SpawnY: { t: 2, v: -12 },
          SpawnX: { t: 3, v: 120 },
          RandomSeed: { t: 4, v: -4172144997902289642n },
          BorderSize: { t: 6, v: 59999968 },
          SpawnAngle: { t: 5, v: 0.5 },
          Bytes: { t: 7, v: new Int8Array([1, -2, 3]) },
          Ints: { t: 11, v: new Int32Array([7, -8]) },
          Longs: { t: 12, v: new BigInt64Array([9n, -10n]) },
          Empty: { t: 9, et: 8, v: [] },
          Names: { t: 9, et: 8, v: [{ t: 8, v: 'ä ☃' }] },
          GameRules: comp({
            keepInventory: { t: 8, v: 'false' },
            spawnRadius: { t: 8, v: '10' },
          }),
        }),
      ],
    ]),
  };
}

describe('NBT writer', () => {
  it('round-trips every tag type', () => {
    const bytes = writeNbt(sample());
    const again = writeNbt(parseNbtDoc(bytes));
    expect(again).toEqual(bytes);
    const plain = parseNbt(bytes);
    const d = plain.Data as Record<string, unknown>;
    expect(d.SpawnY).toBe(-12);
    expect(d.RandomSeed).toBe(-4172144997902289642n);
    expect(d.SpawnAngle).toBe(0.5);
    expect(d.Names).toEqual(['ä ☃']);
    expect(Array.from(d.Bytes as Int8Array)).toEqual([1, -2, 3]);
  });

  it('gzips so the game (and gunzip) can read it back', async () => {
    const bytes = writeNbt(sample());
    const gz = await gzip(bytes);
    expect(gz[0]).toBe(0x1f);
    expect(new Uint8Array(gunzipSync(gz))).toEqual(bytes);
    expect(await gunzip(gz)).toEqual(bytes);
  });
});

describe('withGameRules', () => {
  it('changes string rules, adds new ones and leaves the rest untouched', () => {
    const doc = withGameRules(parseNbtDoc(writeNbt(sample())), {
      keepInventory: 'true',
      spawnRadius: '3',
      doInsomnia: 'false',
    });
    const info = worldInfo(parseNbt(writeNbt(doc)));
    expect(info.gameRules).toEqual({ keepInventory: 'true', spawnRadius: '3', doInsomnia: 'false' });
    expect(info.seed).toBe('-4172144997902289642');
  });

  it('keeps a typed rule its type and refuses bad values', () => {
    const doc = sample();
    const data = doc.root.get('Data') as Extract<Tag, { t: 10 }>;
    const gr = data.v.get('GameRules') as Extract<Tag, { t: 10 }>;
    gr.v.set('pvp', { t: 1, v: 1 });
    gr.v.set('max_entity_cramming', { t: 3, v: 24 });
    withGameRules(doc, { pvp: 'false', max_entity_cramming: '8' });
    expect(gr.v.get('pvp')).toEqual({ t: 1, v: 0 });
    expect(gr.v.get('max_entity_cramming')).toEqual({ t: 3, v: 8 });
    expect(() => withGameRules(doc, { max_entity_cramming: 'true' })).toThrow(/can’t be set/);
    expect(() => withGameRules(doc, { keepInventory: 'yes; op me' })).toThrow(/true, false/);
    expect(() => withGameRules(doc, { 'a b': 'true' })).toThrow(/Unknown/);
    expect(() => withGameRules({ name: '', root: new Map() }, { a: 'true' })).toThrow(/Data/);
  });
});
