import { describe, expect, it } from 'vitest';
import { installable, pickVersion, requiredDeps, searchUrl, type Version, versionsUrl } from './modrinth';

const sha = 'a'.repeat(128);
const ver = (o: Partial<Version> = {}): Version => ({
  id: 'v',
  name: 'v1',
  version_number: '1.0',
  version_type: 'release',
  game_versions: ['1.21.4'],
  loaders: ['paper'],
  files: [
    {
      url: 'https://cdn.modrinth.com/data/x/versions/v/EssentialsX.jar',
      filename: 'EssentialsX.jar',
      size: 10,
      primary: true,
      hashes: { sha512: sha },
    },
  ],
  ...o,
});

describe('modrinth client', () => {
  it('builds search facets: type AND (loaders OR) AND version', () => {
    const u = new URL(searchUrl(' ess ', 'plugin', ['paper', 'spigot'], '1.21.4'));
    expect(JSON.parse(u.searchParams.get('facets') ?? '')).toEqual([
      ['project_type:plugin'],
      ['categories:paper', 'categories:spigot'],
      ['versions:1.21.4'],
    ]);
    expect(u.searchParams.get('query')).toBe('ess');
    expect(new URL(searchUrl('', 'mod', ['fabric'], '')).searchParams.get('index')).toBe('downloads');
  });
  it('filters versions by loader and game version', () => {
    const u = new URL(versionsUrl('AAN', ['fabric'], '1.20.1'));
    expect(u.pathname).toBe('/v2/project/AAN/version');
    expect(u.searchParams.get('loaders')).toBe('["fabric"]');
    expect(u.searchParams.get('game_versions')).toBe('["1.20.1"]');
  });
  it('prefers the newest release over betas', () => {
    expect(pickVersion([ver({ id: 'b', version_type: 'beta' }), ver({ id: 'r' })])?.id).toBe('r');
    expect(pickVersion([ver({ id: 'b', version_type: 'beta' })])?.id).toBe('b');
    expect(pickVersion([])).toBeNull();
  });
  it('only installs Modrinth CDN files with safe names and a sha512', () => {
    expect('file' in installable(ver())).toBe(true);
    const bad = (f: Partial<Version['files'][number]>) =>
      installable(ver({ files: [{ ...ver().files[0], ...f } as Version['files'][number]] }));
    expect(bad({ url: 'https://evil.example/x.jar' })).toEqual({
      error: 'The download is not hosted on Modrinth.',
    });
    expect(bad({ url: 'http://cdn.modrinth.com/x.jar' })).toEqual({
      error: 'The download is not hosted on Modrinth.',
    });
    expect(bad({ filename: '../x.jar' })).toEqual({ error: 'The file name is not safe.' });
    expect(bad({ hashes: {} })).toEqual({ error: 'Modrinth gave no checksum for this file.' });
  });
  it('lists required dependencies once', () => {
    expect(
      requiredDeps(
        ver({
          dependencies: [
            { project_id: 'fabric-api', dependency_type: 'required' },
            { project_id: 'fabric-api', dependency_type: 'required' },
            { project_id: 'modmenu', dependency_type: 'optional' },
            { project_id: null, version_id: 'x', dependency_type: 'required' },
          ],
        }),
      ),
    ).toEqual(['fabric-api']);
  });
});
