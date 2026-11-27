import { describe, expect, it } from 'vitest';
import { detectPack, readZipNames } from './packZip';

/** A store-only zip (empty files) with the given names, built by hand: local headers, central directory, EOCD. */
function zip(names: string[], comment = ''): Blob {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const n of names) {
    const name = enc.encode(n);
    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(26, name.length, true);
    local.set(name, 30);
    parts.push(local);
    const c = new Uint8Array(46 + name.length);
    const cv = new DataView(c.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    c.set(name, 46);
    central.push(c);
    offset += local.length;
  }
  const cdSize = central.reduce((a, c) => a + c.length, 0);
  const com = enc.encode(comment);
  const end = new Uint8Array(22 + com.length);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, names.length, true);
  ev.setUint16(10, names.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, com.length, true);
  end.set(com, 22);
  return new Blob([...parts, ...central, end] as BlobPart[]);
}

describe('readZipNames', () => {
  it('lists every entry, also behind an archive comment', async () => {
    expect(await readZipNames(zip(['mods/a.jar', 'config/b.toml'], 'made by a launcher'))).toEqual([
      'mods/a.jar',
      'config/b.toml',
    ]);
  });

  it('refuses a file that is not a zip', async () => {
    await expect(readZipNames(new Blob(['hello, not a zip at all']))).rejects.toThrow(/isn’t a zip/);
  });
});

describe('detectPack', () => {
  it('reads Forge and its Minecraft version from the libraries of a server pack in one folder', () => {
    const g = detectPack([
      'All the Mods 9 Server/',
      'All the Mods 9 Server/libraries/net/minecraftforge/forge/1.20.1-47.2.0/forge-1.20.1-47.2.0-server.jar',
      'All the Mods 9 Server/mods/create.jar',
      'All the Mods 9 Server/mods/jei.jar',
      'All the Mods 9 Server/config/x.toml',
    ]);
    expect(g).toMatchObject({ kind: 'server', software: 'forge', version: '1.20.1', mods: 2 });
  });

  it('reads NeoForge 21.1 as Minecraft 1.21.1 and 21.0 as 1.21', () => {
    expect(detectPack(['libraries/net/neoforged/neoforge/21.1.77/x.jar', 'mods/a.jar'])).toMatchObject({
      software: 'neoforge',
      version: '1.21.1',
    });
    expect(detectPack(['neoforge-21.0.167-installer.jar'])).toMatchObject({
      software: 'neoforge',
      version: '1.21',
    });
  });

  it('reads an old Forge jar name at the root', () => {
    expect(detectPack(['forge-1.12.2-14.23.5.2860.jar', 'mods/a.jar'])).toMatchObject({
      software: 'forge',
      version: '1.12.2',
    });
  });

  it('reads Fabric from its launcher and the version from intermediary', () => {
    expect(
      detectPack([
        'fabric-server-launch.jar',
        'libraries/net/fabricmc/intermediary/1.20.4/intermediary-1.20.4.jar',
        'mods/sodium.jar',
      ]),
    ).toMatchObject({ software: 'fabric', version: '1.20.4' });
  });

  it('names exports and Technic client packs', () => {
    expect(detectPack(['manifest.json', 'overrides/config/a.toml']).kind).toBe('curseforge-export');
    expect(detectPack(['modrinth.index.json', 'overrides/mods/a.jar']).kind).toBe('modrinth-export');
    expect(detectPack(['bin/modpack.jar', 'mods/a.jar', 'config/a.cfg']).kind).toBe('technic-client');
  });

  it('leaves the loader and version empty when nothing names them', () => {
    expect(detectPack(['mods/a.jar', 'config/a.toml'])).toMatchObject({
      kind: 'server',
      software: null,
      version: null,
      mods: 1,
    });
  });
});
