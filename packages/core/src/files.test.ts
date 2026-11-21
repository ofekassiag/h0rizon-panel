import { describe, expect, it } from 'vitest';
import {
  badge,
  countLine,
  crumbs,
  type Entry,
  filterEntries,
  isSqlite,
  jarCount,
  join,
  nameError,
  norm,
  parent,
  sortEntries,
  storageSplit,
  summary,
} from './files';
import { type UploadTransport, uploadFile, withFile } from './upload';

const e = (name: string, o: Partial<Entry> = {}): Entry => ({
  name,
  mode: '',
  mode_bits: '',
  size: 0,
  size_physical: 0,
  editable: true,
  inner_editable: false,
  directory: false,
  file: true,
  symlink: false,
  virtual: false,
  mime: 'text/plain',
  created: '2026-11-01T00:00:00Z',
  modified: '2026-11-01T00:00:00Z',
  ...o,
});

describe('paths', () => {
  it('normalises and never climbs above root', () => {
    expect(norm('a//b/./c/')).toBe('/a/b/c');
    expect(norm('/../../etc')).toBe('/etc');
    expect(join('/plugins', 'Essentials', '..', 'x.yml')).toBe('/plugins/x.yml');
    expect(parent('/plugins/Essentials')).toBe('/plugins');
    expect(parent('/')).toBe('/');
    expect(crumbs('/plugins/Essentials')).toEqual([
      { label: 'Files', path: '/' },
      { label: 'plugins', path: '/plugins' },
      { label: 'Essentials', path: '/plugins/Essentials' },
    ]);
  });
  it('validates names', () => {
    expect(nameError('')).toBeTruthy();
    expect(nameError('..')).toBeTruthy();
    expect(nameError('a/b')).toBeTruthy();
    expect(nameError('config.yml')).toBeNull();
  });
});

describe('listing', () => {
  const list = [
    e('b.yml', { size: 5 }),
    e('world', { directory: true, file: false }),
    e('file10.txt'),
    e('file2.txt'),
    e('A', { directory: true, file: false }),
  ];
  it('puts folders first and sorts names naturally', () => {
    expect(sortEntries(list).map((x) => x.name)).toEqual(['A', 'world', 'b.yml', 'file2.txt', 'file10.txt']);
    expect(sortEntries(list, 'name', -1).map((x) => x.name)).toEqual([
      'world',
      'A',
      'file10.txt',
      'file2.txt',
      'b.yml',
    ]);
  });
  it('filters by every word and summarises', () => {
    expect(filterEntries(list, 'FILE 1').map((x) => x.name)).toEqual(['file10.txt']);
    expect(summary(list)).toEqual({ folders: 2, files: 3, bytes: 5 });
  });
  it('gives type badges', () => {
    expect(badge(e('config.yml'))).toEqual({ cls: 'yml', letter: 'Y' });
    expect(badge(e('items.csv'))).toEqual({ cls: 'log', letter: 'C' });
    expect(badge(e('server.properties'))).toEqual({ cls: 'prop', letter: 'P' });
    expect(badge(e('paper.jar'))?.cls).toBe('jar');
    expect(badge(e('world', { directory: true }))).toBeNull();
  });
  it('splits storage into the four kinds', () => {
    expect(
      storageSplit(
        [
          { name: 'world', size: 10 },
          { name: 'world_nether', size: 5 },
          { name: 'plugins', size: 3 },
          { name: 'logs', size: 2 },
          { name: 'cache', size: 1 },
        ],
        4,
      ),
    ).toEqual({ worlds: 15, plugins: 3, logs: 2, other: 5 });
  });
});

/** A fake Wings node: keeps partial files, answers HEAD/PATCH like the daemon, and can fail on cue. */
function fakeNode(opts: { failAt?: number[]; expireOnce?: boolean; tornOnce?: boolean } = {}) {
  const disk = new Map<string, Uint8Array>();
  const done = new Set<string>();
  let calls = 0;
  let expired = opts.expireOnce ?? false;
  let torn = opts.tornOnce ?? false;
  let sig = 0;
  const key = (url: string) => new URL(url).searchParams.get('file') ?? '';
  const t: UploadTransport = {
    url: async (dir) => `https://node.test/upload?token=t${++sig}&directory=${encodeURIComponent(dir)}`,
    head: async (url) => ({ status: 200, offset: disk.get(key(url))?.length ?? 0 }),
    patch: async (url, body, h, _s, onProgress) => {
      calls++;
      if (expired) {
        expired = false;
        return { status: 401, offset: null };
      }
      if (opts.failAt?.includes(calls)) throw new Error('connection reset');
      const k = key(url);
      const have = disk.get(k) ?? new Uint8Array();
      if (Number(h['Upload-Offset']) !== have.length) return { status: 409, offset: have.length };
      const bytes = new Uint8Array(await body.arrayBuffer());
      // a torn write: half the chunk lands, then the connection drops
      const take = torn ? Math.floor(bytes.length / 2) : bytes.length;
      const next = new Uint8Array(have.length + take);
      next.set(have);
      next.set(bytes.slice(0, take), have.length);
      disk.set(k, next);
      onProgress(take);
      if (torn) {
        torn = false;
        throw new Error('connection reset');
      }
      if (h['Upload-Complete'] === '?1') {
        if (next.length !== Number(h['Upload-Length'])) return { status: 400, offset: next.length };
        done.add(k);
      }
      return { status: 204, offset: next.length };
    },
    remove: async (url) => {
      disk.delete(key(url));
    },
  };
  return { t, disk, done, calls: () => calls };
}

describe('resumable upload (fake node)', () => {
  const data = new Uint8Array(2500).map((_, i) => i % 251);
  const file = new Blob([data]);
  const sleep = async () => {};

  it('uploads in chunks and finalises', async () => {
    const n = fakeNode();
    const seen: number[] = [];
    await uploadFile(n.t, {
      file,
      directory: '/plugins',
      path: 'a.bin',
      chunk: 1000,
      sleep,
      onProgress: (u) => seen.push(u),
    });
    expect(n.done.has('a.bin')).toBe(true);
    expect(n.disk.get('a.bin')).toEqual(data);
    expect(n.calls()).toBe(3);
    expect(seen.at(-1)).toBe(2500);
  });
  it('resumes after network errors and a torn write', async () => {
    const n = fakeNode({ failAt: [2], tornOnce: true });
    await uploadFile(n.t, { file, directory: '/', path: 'b.bin', chunk: 1000, sleep });
    expect(n.disk.get('b.bin')).toEqual(data);
  });
  it('continues from what the node already has (after a reload)', async () => {
    const n = fakeNode();
    n.disk.set('c.bin', data.slice(0, 1700));
    await uploadFile(n.t, { file, directory: '/', path: 'c.bin', chunk: 1000, sleep });
    expect(n.disk.get('c.bin')).toEqual(data);
    expect(n.calls()).toBe(1);
  });
  it('refreshes an expired signed URL', async () => {
    const n = fakeNode({ expireOnce: true });
    await uploadFile(n.t, { file, directory: '/', path: 'd.bin', chunk: 4000, sleep });
    expect(n.done.has('d.bin')).toBe(true);
  });
  it("replaces the signed URL before Wings' 5-use limit runs out", async () => {
    const n = fakeNode();
    const urls: string[] = [];
    const t = {
      ...n.t,
      patch: (
        u: string,
        ...rest: Parameters<UploadTransport['patch']> extends [string, ...infer R] ? R : never
      ) => {
        urls.push(u);
        return n.t.patch(u, ...rest);
      },
    };
    await uploadFile(t, { file, directory: '/', path: 'f.bin', chunk: 250, sleep });
    expect(n.disk.get('f.bin')).toEqual(data);
    const perToken = new Map<string, number>();
    for (const u of urls) {
      const tok = new URL(u).searchParams.get('token') ?? '';
      perToken.set(tok, (perToken.get(tok) ?? 0) + 1);
    }
    // the HEAD plus PATCHes: never more than 4 requests on one token
    expect(Math.max(...perToken.values())).toBeLessThanOrEqual(4);
  });
  it('stops on cancel', async () => {
    const n = fakeNode();
    const ac = new AbortController();
    ac.abort();
    await expect(
      uploadFile(n.t, { file, directory: '/', path: 'e.bin', chunk: 1000, sleep, signal: ac.signal }),
    ).rejects.toThrow('cancelled');
  });
  it('adds the file parameter to the signed URL', () => {
    expect(withFile('https://n/upload?token=x', 'a b/c.yml')).toBe(
      'https://n/upload?token=x&file=a%20b%2Fc.yml',
    );
  });
});

import { fileEvent } from './files';

describe('file activity events', () => {
  it('describes Calagopus payloads', () => {
    expect(fileEvent('server:file.write', { file: '/plugins/Essentials/config.yml' })).toEqual({
      verb: 'edited',
      what: 'config.yml',
      where: 'plugins/Essentials',
      wrote: ['/plugins/Essentials/config.yml'],
    });
    expect(
      fileEvent('server:file.rename', { directory: '/', files: [{ from: 'a', to: 'plugins/a' }] })?.wrote,
    ).toEqual(['/plugins/a']);
    expect(fileEvent('server:file.trash', { directory: '/world', files: ['old-spawn'] })).toMatchObject({
      verb: 'deleted',
      what: 'old-spawn',
      where: 'world',
      wrote: [],
    });
    expect(fileEvent('server:file.create-directory', { directory: '/', name: 'backups' })?.what).toBe(
      'backups',
    );
    expect(fileEvent('server:file.delete', { directory: '/', files: ['a', 'b', 'c'] })?.what).toBe('3 files');
    expect(fileEvent('server:power.start', {})).toBeNull();
  });
});

describe('quick access counts', () => {
  it('counts top-level jars only', () => {
    const l = [
      { name: 'Essentials.jar', file: true },
      { name: 'old.jar.disabled', file: true },
      { name: 'Essentials', file: false },
      { name: 'LuckPerms.JAR', file: true },
    ];
    expect(jarCount(l)).toBe(2);
  });
  it('joins count and size', () => {
    expect(countLine(14, 'plugin', 'plugins', '412 MB')).toBe('14 plugins · 412 MB');
    expect(countLine(1, 'mod', 'mods', null)).toBe('1 mod');
    expect(countLine(null, 'mod', 'mods', null)).toBeNull();
  });
});

describe('isSqlite', () => {
  it('knows a SQLite file by mime or name, like the stock frontend', () => {
    expect(isSqlite({ name: 'data', mime: 'application/x-sqlite3', file: true })).toBe(true);
    expect(isSqlite({ name: 'luckperms.db', mime: 'application/octet-stream', file: true })).toBe(true);
    expect(isSqlite({ name: 'coreprotect.sqlite3', mime: '', file: true })).toBe(true);
    expect(isSqlite({ name: 'notes.txt', mime: 'text/plain', file: true })).toBe(false);
    expect(isSqlite({ name: 'backups.db', mime: '', file: false })).toBe(false);
  });
});
