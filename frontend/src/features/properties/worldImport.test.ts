import { afterEach, describe, expect, it, vi } from 'vitest';
import { useUploads } from '@/features/files/uploads';
import {
  OperationTimeout,
  reportOperation,
  touchOperation,
  waitForOperation,
} from '@/features/servers/operations';
import { importWorld, isStaleStaging, validateWorldName, worldMoves, worldNameFrom } from './worldImport';

afterEach(() => vi.unstubAllGlobals());

describe('world import helpers', () => {
  it('suggests a safe folder name from the archive', () => {
    expect(worldNameFrom('My World (1).zip')).toBe('My_World_1');
    expect(worldNameFrom('survival.tar.gz')).toBe('survival');
    expect(worldNameFrom('###.zip')).toBe('imported_world');
  });

  it('validates folder names', () => {
    expect(validateWorldName('lobby-2')).toBeNull();
    expect(validateWorldName('../x')).not.toBeNull();
    expect(validateWorldName('.hidden')).not.toBeNull();
    expect(validateWorldName('world_nether')).not.toBeNull();
  });

  it('plans moves for top-level, nested and Paper-style archives', () => {
    expect(worldMoves(true, [], 'w')).toEqual([{ from: '', to: 'w' }]);
    expect(worldMoves(false, ['world', 'world_nether', 'world_the_end'], 'lobby')).toEqual([
      { from: 'world', to: 'lobby' },
      { from: 'world_nether', to: 'lobby_nether' },
      { from: 'world_the_end', to: 'lobby_the_end' },
    ]);
    expect(worldMoves(false, [], 'w')).toMatch(/no level\.dat/);
    expect(worldMoves(false, ['a', 'b'], 'w')).toMatch(/several worlds/);
  });
});

describe('operations', () => {
  it('resolves even when the socket event beats the HTTP response', async () => {
    reportOperation('op-early', { ok: true });
    await expect(waitForOperation('op-early')).resolves.toBeUndefined();
    const late = waitForOperation('op-late');
    reportOperation('op-late', { ok: false, error: 'disk full' });
    await expect(late).rejects.toThrow('disk full');
  });
});

describe('importWorld', () => {
  it('uploads to staging, extracts, moves the nested world and cleans up', async () => {
    const calls: { p: string; b?: unknown }[] = [];
    let staging = '';
    vi.stubGlobal(
      'fetch',
      vi.fn(async (r: Request) => {
        const u = new URL(r.url);
        const p = u.pathname.replace('/api/client/servers/s1/', '');
        const b = r.method === 'GET' ? undefined : JSON.parse((await r.text()) || 'null');
        calls.push({ p, b });
        const json = (s: number, body: unknown) =>
          new Response(JSON.stringify(body), { status: s, headers: { 'Content-Type': 'application/json' } });
        if (p === 'files/list') {
          const dir = u.searchParams.get('directory');
          const names = dir === '/' ? ['plugins'] : ['MyWorld', 'MyWorld_nether', 'readme'];
          return json(200, {
            entries: {
              total: 3,
              per_page: 200,
              page: 1,
              data: names.map((name) => ({ name, directory: name !== 'readme' })),
            },
          });
        }
        if (p === 'files/create-directory') {
          staging = (b as { name: string }).name;
          return json(200, {});
        }
        if (p === 'files/decompress') return json(202, { identifier: 'op1' });
        if (p === 'files/stat') {
          const root = (b as { root: string }).root;
          const hit = root.endsWith('/MyWorld') || root.endsWith('/MyWorld_nether');
          return hit ? json(200, { entries: [{ name: 'level.dat' }] }) : json(404, { errors: ['nf'] });
        }
        return json(200, {});
      }),
    );
    useUploads.setState({
      add: (_s, dir, files, onDone) => {
        expect(dir).toBe(`/${staging}`);
        expect(files[0]?.name).toBe('w.zip');
        queueMicrotask(onDone);
        return [1];
      },
    });
    const steps: string[] = [];
    const run = importWorld('s1', new File([new Uint8Array([1])], 'w.zip'), 'lobby', (s) => {
      steps.push(s);
      if (s === 'extracting') setTimeout(() => reportOperation('op1', { ok: true }), 0);
    });
    await expect(run).resolves.toEqual(['lobby', 'lobby_nether']);
    expect(steps).toEqual(['uploading', 'extracting', 'placing']);
    expect(staging).toMatch(/^\.h0-world-[0-9a-f]+$/);
    const rename = calls.find((c) => c.p === 'files/rename');
    expect(rename?.b).toEqual({
      root: '/',
      files: [
        { from: `${staging}/MyWorld`, to: 'lobby' },
        { from: `${staging}/MyWorld_nether`, to: 'lobby_nether' },
      ],
    });
    const deletes = calls.filter((c) => c.p === 'files/delete').map((c) => c.b);
    expect(deletes).toEqual([
      { root: `/${staging}`, files: ['w.zip'], permanent: true },
      { root: '/', files: [staging], permanent: true },
    ]);
  });

  it('refuses an existing name before uploading', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ entries: [{ name: 'lobby' }] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
      ),
    );
    await expect(importWorld('s1', new File(['x'], 'w.zip'), 'lobby', () => {})).rejects.toThrow(
      /already exists/,
    );
  });
});

describe('import safety', () => {
  it('moves dimension folders that have no level.dat of their own', () => {
    expect(worldMoves(false, ['world'], 'lobby', ['world', 'world_nether', 'world_the_end', 'logs'])).toEqual(
      [
        { from: 'world', to: 'lobby' },
        { from: 'world_nether', to: 'lobby_nether' },
        { from: 'world_the_end', to: 'lobby_the_end' },
      ],
    );
  });

  it('only treats old staging folders as stale', () => {
    const now = Date.parse('2026-11-10T12:00:00Z');
    const e = (name: string, modified: string) => ({ name, directory: true, modified });
    expect(isStaleStaging(e('.h0-world-ab12', '2026-11-08T12:00:00Z'), now)).toBe(true);
    expect(isStaleStaging(e('.h0-world-ab12', '2026-11-10T11:00:00Z'), now)).toBe(false);
    expect(isStaleStaging(e('world', '2026-01-01T00:00:00Z'), now)).toBe(false);
  });

  it('times out only after a quiet period, and progress restarts it', async () => {
    vi.useFakeTimers();
    try {
      const w = waitForOperation('op-idle', 1000);
      vi.advanceTimersByTime(800);
      touchOperation('op-idle');
      vi.advanceTimersByTime(800);
      reportOperation('op-idle', { ok: true });
      await expect(w).resolves.toBeUndefined();
      const w2 = waitForOperation('op-dead', 1000);
      vi.advanceTimersByTime(1001);
      await expect(w2).rejects.toBeInstanceOf(OperationTimeout);
    } finally {
      vi.useRealTimers();
    }
  });

  it('sends leftovers to the trash when not every folder could be moved', async () => {
    const deletes: unknown[] = [];
    let staging = '';
    vi.stubGlobal(
      'fetch',
      vi.fn(async (r: Request) => {
        const u = new URL(r.url);
        const p = u.pathname.replace('/api/client/servers/s1/', '');
        const b = r.method === 'GET' ? undefined : JSON.parse((await r.text()) || 'null');
        const json = (s: number, body: unknown) =>
          new Response(JSON.stringify(body), { status: s, headers: { 'Content-Type': 'application/json' } });
        if (p === 'files/list') {
          const root = u.searchParams.get('directory') === '/';
          const names = root ? [] : ['w', 'w_nether'];
          return json(200, {
            entries: {
              total: 2,
              per_page: 200,
              page: 1,
              data: names.map((name) => ({ name, directory: true })),
            },
          });
        }
        if (p === 'files/create-directory') {
          staging = (b as { name: string }).name;
          return json(200, {});
        }
        if (p === 'files/decompress') return json(200, {});
        if (p === 'files/stat') {
          const root = (b as { root: string }).root;
          return root.endsWith('/w') ? json(200, { entries: [{ name: 'level.dat' }] }) : json(404, {});
        }
        if (p === 'files/rename') return json(200, { renamed: 1 });
        if (p === 'files/delete') deletes.push(b);
        return json(200, {});
      }),
    );
    useUploads.setState({
      add: (_s, _d, _f, onDone) => {
        queueMicrotask(onDone);
        return [1];
      },
    });
    await expect(importWorld('s1', new File(['x'], 'a.zip'), 'lobby', () => {})).rejects.toThrow(
      /Only 1 of 2 folders/,
    );
    expect(deletes.at(-1)).toEqual({ root: '/', files: [staging], permanent: false });
  });
});
