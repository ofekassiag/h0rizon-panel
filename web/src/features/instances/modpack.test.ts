import type { ListingVersion } from '@h0/core/marketCatalog';
import { pickPackVersion } from './modpack';

const v = (id: string, files: number, loaders = ['forge'], game_versions = ['1.20.1']) =>
  ({
    id,
    version_number: id,
    loaders,
    game_versions,
    files: Array.from({ length: files }, () => ({ url: 'https://cdn.modrinth.com/x.mrpack', filename: 'x' })),
  }) as unknown as ListingVersion;

describe('pickPackVersion', () => {
  it('Modrinth and CurseForge need a file', () => {
    expect(pickPackVersion([v('a', 0), v('b', 1)])?.version_id).toBe('b');
    expect(pickPackVersion([v('a', 0)], 'curseforge')).toBeNull();
  });

  it('FTB and ATLauncher versions are file lists the server resolves: no files needed', () => {
    expect(pickPackVersion([v('a', 0)], 'ftb')).toEqual({
      version_id: 'a',
      version_number: 'a',
      software: 'forge',
      version: '1.20.1',
    });
    expect(pickPackVersion([v('a', 0, ['neoforge'], ['1.21.1'])], 'atlauncher')?.software).toBe('neoforge');
  });

  it('still skips versions without a loader we install or a Minecraft version', () => {
    expect(pickPackVersion([v('a', 0, ['liteloader']), v('b', 0, ['forge'], [])], 'ftb')).toBeNull();
  });
});
