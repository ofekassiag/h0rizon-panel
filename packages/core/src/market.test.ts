import { afterEach, describe, expect, it, vi } from 'vitest';
import { checksum, getProviders, installableFrom, pageUrl, pickInstallable } from './market';
import type { Version } from './modrinth';

const json = (s: number, b: unknown) => new Response(JSON.stringify(b), { status: s });
afterEach(() => vi.unstubAllGlobals());

const v = (over: Partial<Version> = {}): Version => ({
  id: 'v',
  name: 'v',
  version_number: '1',
  version_type: 'release',
  game_versions: ['1.21.4'],
  loaders: ['paper'],
  files: [
    {
      url: 'https://hangarcdn.papermc.io/plugins/a/b.jar',
      filename: 'b.jar',
      size: 5,
      primary: true,
      hashes: { sha256: 'a'.repeat(64) },
    },
  ],
  ...over,
});

describe('market providers (extension v0.5)', () => {
  it('reads the providers, and is null without v0.5 or on a bad body', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        json(200, {
          providers: [
            { id: 'modrinth', name: 'Modrinth', enabled: true, kinds: ['plugin', 'mod'] },
            { id: 'nope', name: 'X', enabled: true, kinds: [] },
          ],
        }),
      ),
    );
    expect((await getProviders())?.map((p) => p.id)).toEqual(['modrinth']);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json(404, {})),
    );
    expect(await getProviders()).toBeNull();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json(200, { server: {} })),
    );
    expect(await getProviders()).toBeNull();
  });

  it('picks the strongest checksum', () => {
    expect(
      checksum({ url: '', filename: '', size: 1, primary: true, hashes: { sha1: 'b'.repeat(40) } }),
    ).toEqual({ algorithm: 'sha1', value: 'b'.repeat(40) });
    expect(
      checksum({
        url: '',
        filename: '',
        size: 1,
        primary: true,
        hashes: { sha512: 'c'.repeat(128), sha256: 'a'.repeat(64) },
      })?.algorithm,
    ).toBe('sha512');
    expect(
      checksum({ url: '', filename: '', size: 1, primary: true, hashes: { sha256: 'short' } }),
    ).toBeNull();
    // ATLauncher files carry only md5 (Wings fingerprints md5 too); sha1 still wins over it
    expect(
      checksum({ url: '', filename: '', size: 1, primary: true, hashes: { md5: 'd'.repeat(32) } }),
    ).toEqual({ algorithm: 'md5', value: 'd'.repeat(32) });
    expect(
      checksum({
        url: '',
        filename: '',
        size: 1,
        primary: true,
        hashes: { md5: 'd'.repeat(32), sha1: 'b'.repeat(40) },
      })?.algorithm,
    ).toBe('sha1');
  });

  it('checks host per provider, name and checksum', () => {
    expect('file' in installableFrom('hangar', v(), 'Hangar')).toBe(true);
    expect(installableFrom('modrinth', v(), 'Modrinth')).toEqual({
      error: 'The download is not hosted on Modrinth.',
    });
    const port = v();
    (port.files[0] as { url: string }).url = 'https://hangarcdn.papermc.io:444/b.jar';
    expect('error' in installableFrom('hangar', port, 'Hangar')).toBe(true);
    expect(
      installableFrom('hangar', v({ files: [], unavailable: 'Hosted outside Hangar.' }), 'Hangar'),
    ).toEqual({
      error: 'Hosted outside Hangar.',
    });
    const bad = v();
    (bad.files[0] as { filename: string }).filename = '../x.jar';
    expect(installableFrom('hangar', bad, 'Hangar')).toEqual({ error: 'The file name is not safe.' });
  });

  it('prefers an installable release and links the provider page', () => {
    const vs = [v({ id: 'a', files: [] }), v({ id: 'b', version_type: 'beta' }), v({ id: 'c' })];
    expect(pickInstallable(vs)?.id).toBe('c');
    expect(pickInstallable([v({ id: 'a', files: [] })])?.id).toBe('a');
    const hit = { project_id: 'x', slug: 's', title: '', description: '', author: '', downloads: 0 };
    expect(pageUrl({ ...hit, page_url: 'https://hangar.papermc.io/o/s' }, 'plugin')).toBe(
      'https://hangar.papermc.io/o/s',
    );
    expect(pageUrl({ ...hit, page_url: 'javascript:alert(1)' }, 'plugin')).toBe(
      'https://modrinth.com/plugin/s',
    );
  });
});
