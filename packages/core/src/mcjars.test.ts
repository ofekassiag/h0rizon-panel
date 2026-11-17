import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fetchVersions,
  parseBuild,
  parseBuilds,
  parseTypes,
  parseVersions,
  safeRel,
  typeIdOf,
} from './mcjars';

afterEach(() => vi.unstubAllGlobals());

const TYPES = {
  success: true,
  types: {
    recommended: {
      VANILLA: {
        name: 'Vanilla',
        icon: 'https://s3.mcjars.app/icons/vanilla.png',
        color: '#3B2A22',
        categories: [],
        deprecated: false,
        experimental: false,
        description: 'The official server.',
        versions: { minecraft: 858, project: 0 },
      },
      PAPER: {
        name: 'Paper',
        icon: 'http://insecure/paper.png',
        color: 'red',
        categories: ['plugins'],
        deprecated: false,
        experimental: false,
        description: 'Fast.',
        versions: { minecraft: 68, project: 0 },
      },
      VELOCITY: {
        name: 'Velocity',
        categories: ['plugins', 'proxy'],
        versions: { minecraft: 0, project: 40 },
      },
    },
    established: { NEOFORGE: { name: 'NeoForge', categories: ['modded'], deprecated: false } },
    experimental: { QUILT: { name: 'Quilt', categories: ['modded'] } },
    limbos: { NANOLIMBO: { name: 'NanoLimbo', categories: ['limbo'] } },
    miscellaneous: { 'bad id': { name: 'x' } },
  },
};

describe('parseTypes', () => {
  it('maps categories to kinds, lowercases the slug and drops limbos and bad ids', () => {
    const t = parseTypes(TYPES);
    expect(t.map((x) => [x.id, x.slug, x.kind])).toEqual([
      ['VANILLA', 'vanilla', 'vanilla'],
      ['PAPER', 'paper', 'plugins'],
      ['VELOCITY', 'velocity', 'proxy'],
      ['NEOFORGE', 'neoforge', 'modded'],
      ['QUILT', 'quilt', 'modded'],
    ]);
    expect(t[0]).toMatchObject({
      icon: 'https://s3.mcjars.app/icons/vanilla.png',
      color: '#3B2A22',
      versions: 858,
    });
    expect(t[1]).toMatchObject({ icon: null, color: null });
    expect(t[2]?.versions).toBe(40);
    expect(t[4]?.experimental).toBe(true);
  });
});

describe('parseVersions', () => {
  it('sorts newest first and marks snapshots', () => {
    const v = parseVersions({
      builds: {
        '1.21.4': {
          type: 'RELEASE',
          supported: true,
          java: 21,
          builds: 232,
          created: '2024-12-03T10:00:00',
          latest: { id: 9 },
        },
        '26.4-snapshot-9': {
          type: 'SNAPSHOT',
          supported: true,
          java: 25,
          builds: 1,
          created: '2026-11-17T12:58:45',
          latest: { id: 10 },
        },
        '../x': { type: 'RELEASE' },
      },
    });
    expect(v.map((x) => [x.id, x.snapshot, x.java, x.latestBuild])).toEqual([
      ['26.4-snapshot-9', true, 25, 10],
      ['1.21.4', false, 21, 9],
    ]);
  });
});

describe('parseBuilds', () => {
  it('drops rows without an id and sorts newest first', () =>
    expect(
      parseBuilds({
        builds: [
          { id: 1, name: '#1', buildNumber: 1, created: '2024-01-01' },
          { name: 'x' },
          { id: 2, name: '#2', buildNumber: 2, created: '2024-02-01', experimental: true },
        ],
      }).map((b) => [b.id, b.experimental]),
    ).toEqual([
      [2, true],
      [1, false],
    ]));
});

describe('safeRel', () => {
  it('accepts plain relative paths and the folder itself', () => {
    expect(safeRel('server.jar')).toBe('server.jar');
    expect(safeRel('./cache/original.jar')).toBe('cache/original.jar');
    expect(safeRel('.')).toBe('.');
  });
  it('refuses escapes and odd paths', () => {
    for (const p of ['/etc/passwd', '../x', 'a/../b', 'a//b', 'a\\b', '', 'a\nb', 5])
      expect(safeRel(p)).toBeNull();
  });
});

describe('parseBuild', () => {
  const forge = {
    build: {
      id: 7,
      name: '47.4.29',
      buildNumber: 1,
      type: 'FORGE',
      versionId: '1.20.1',
      java: 17,
      zipSize: 96,
      created: '2025-01-01',
      installation: [
        [
          {
            type: 'download',
            url: 'https://files.mcjars.app/forge/server.jar.zip',
            file: 'mcvapi.server.jar.zip',
            size: 96,
          },
          { type: 'remove', location: 'libraries' },
        ],
        [{ type: 'unzip', file: 'mcvapi.server.jar.zip', location: '.' }],
        [{ type: 'remove', location: 'mcvapi.server.jar.zip' }],
      ],
    },
  };
  it('keeps the steps in order', () => {
    const b = parseBuild(forge);
    expect(b).toMatchObject({ id: 7, type: 'FORGE', version: '1.20.1', java: 17, size: 96 });
    expect(b.steps.map((g) => g.map((s) => s.type))).toEqual([['download', 'remove'], ['unzip'], ['remove']]);
  });
  it('refuses http downloads, escaping paths, unknown steps and builds with nothing to download', () => {
    const one = (s: unknown) => ({ build: { id: 1, installation: [[s]] } });
    expect(() => parseBuild(one({ type: 'download', url: 'http://x/a.jar', file: 'server.jar' }))).toThrow();
    expect(() =>
      parseBuild(one({ type: 'download', url: 'https://x/a.jar', file: '../server.jar' })),
    ).toThrow();
    expect(() => parseBuild(one({ type: 'remove', location: '.' }))).toThrow();
    expect(() => parseBuild(one({ type: 'exec', cmd: 'rm -rf /' }))).toThrow(/can’t run/);
    expect(() => parseBuild({ build: { id: 1, installation: [] } })).toThrow(/nothing to download/);
  });
});

describe('fetchVersions', () => {
  it('asks for trimmed fields without cookies and reports MCJars errors', async () => {
    const fetch = vi.fn(async () => Response.json({ success: true, builds: {} }));
    vi.stubGlobal('fetch', fetch);
    await fetchVersions('PAPER');
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://mcjars.app/api/v2/builds/PAPER?fields=id');
    expect(init.credentials).toBe('omit');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ success: false, errors: ['Unknown server type'] }, { status: 400 })),
    );
    await expect(fetchVersions('PAPER')).rejects.toThrow('Unknown server type');
    expect(() => fetchVersions('paper; drop')).toThrow();
  });
  it('maps instance software to type ids', () => expect(typeIdOf('velocity_ctd')).toBe('VELOCITY_CTD'));
});
