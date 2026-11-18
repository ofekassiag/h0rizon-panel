// "Move to H0rizon" (plan §1.3/1.8) against a fake server folder: what moves where, the order (backup before any
// rename, the undo record before the renames, egg switch after), rule 7 (the one reinstall never truncates), and the
// undo putting every file back. Unhandled requests fail the test (test/msw.ts).
import type { AdminServer } from '@h0/core/api/types';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server as msw } from '@/test/msw';
import { type H0Egg, moveBack, moveToH0rizon } from './move';

const W = { stop: 2000, backup: 2000, poll: 1 };
const EGG: H0Egg = {
  uuid: 'h0-egg',
  name: 'H0rizon Minecraft (multi-instance)',
  startup: 'sh .h0/boot.sh',
  images: ['ghcr.io/ptero-eggs/yolks:java_17', 'ghcr.io/ptero-eggs/yolks:java_21'],
};
const admin = (o: Record<string, unknown> = {}) =>
  ({
    uuid: 'b1c2d3e4-0000-0000-0000-000000000000',
    uuid_short: 'b1c2d3e4',
    name: 'Survival',
    status: null,
    is_transferring: false,
    startup: 'java -Xms128M -jar {{SERVER_JARFILE}}',
    image: 'ghcr.io/ptero-eggs/yolks:java_21',
    egg: { uuid: 'paper-egg', name: 'Paper', startup_commands: {}, docker_images: {} },
    ...o,
  }) as unknown as AdminServer;

const ent = (name: string, directory: boolean) => ({
  name,
  directory,
  file: !directory,
  symlink: false,
  size: 0,
  mode: '',
  mime: '',
  created: '',
  modified: '',
  editable: false,
});

function fake(o: { stuck?: string[]; running?: boolean } = {}) {
  // the server folder: top-level names → directory?, plus what was written
  const root = new Map<string, boolean>([
    ['paper-1.21.4-232.jar', false],
    ['world', true],
    ['plugins', true],
    ['server.properties', false],
    ['eula.txt', false],
  ]);
  const inst = new Map<string, boolean>();
  const written = new Map<string, string>();
  const calls: string[] = [];
  const bodies: Record<string, unknown[]> = {};
  let state = o.running ? 'running' : 'offline';
  const log = (k: string, b?: unknown) => {
    calls.push(k);
    bodies[k] = [...(bodies[k] ?? []), b];
  };
  const list = (m: Map<string, boolean>) =>
    HttpResponse.json({
      is_filesystem_writable: true,
      entries: { total: m.size, per_page: 100, page: 1, data: [...m].map(([n, d]) => ent(n, d)) },
    });
  msw.use(
    http.get('*/api/admin/servers/:id/variables', () =>
      HttpResponse.json({
        variables: [
          { env_variable: 'SERVER_JARFILE', value: 'paper-1.21.4-232.jar' },
          { env_variable: 'MINECRAFT_VERSION', value: '1.21.4' },
        ],
      }),
    ),
    http.get('*/api/client/servers/:id/files/list', ({ request }) => {
      const dir = new URL(request.url).searchParams.get('directory');
      return list(dir === '/instances/main' ? inst : root);
    }),
    http.put('*/api/client/servers/:id/files/rename', async ({ request }) => {
      const b = (await request.json()) as { root: string; files: { from: string; to: string }[] };
      log('rename', b);
      let n = 0;
      for (const f of b.files) {
        if (o.stuck?.includes(f.from)) continue;
        const into = f.to.startsWith('instances/main/');
        const [src, dst] = into ? [root, inst] : [inst, root];
        const key = into ? f.from : f.from.replace('instances/main/', '');
        const isDir = src.get(key);
        if (isDir === undefined) continue;
        src.delete(key);
        dst.set(into ? f.to.replace('instances/main/', '') : f.to, isDir);
        n++;
      }
      return HttpResponse.json({ renamed: n });
    }),
    http.post('*/api/client/servers/:id/files/write', async ({ request }) => {
      const file = new URL(request.url).searchParams.get('file') ?? '';
      written.set(file, await request.text());
      log(`write ${file}`);
      if (!file.startsWith('/instances/main/') && file !== '/.h0/active') throw new Error(`wrote ${file}`);
      return HttpResponse.json({});
    }),
    http.get('*/api/client/servers/:id/files/contents', ({ request }) => {
      const t = written.get(new URL(request.url).searchParams.get('file') ?? '');
      return t === undefined ? HttpResponse.json({}, { status: 404 }) : HttpResponse.text(t);
    }),
    http.get('*/api/client/servers/:id/resources', () =>
      HttpResponse.json({ resources: { state, cpu_absolute: 0, memory_bytes: 0, disk_bytes: 0 } }),
    ),
    http.post('*/api/client/servers/:id/power', async ({ request }) => {
      log('power', await request.json());
      state = 'offline';
      return HttpResponse.json({});
    }),
    http.post('*/api/client/servers/:id/backups', async ({ request }) => {
      log('backup', await request.json());
      return HttpResponse.json({ backup: { uuid: 'bk1' } });
    }),
    http.get('*/api/client/servers/:id/backups/bk1', () => {
      log('backup poll');
      const done = calls.filter((c) => c === 'backup poll').length > 1;
      return HttpResponse.json({
        backup: { uuid: 'bk1', completed: done ? '2026-11-18T00:00:00Z' : null, is_successful: done },
      });
    }),
    http.patch('*/api/admin/servers/:id', async ({ request }) => {
      log('patch', await request.json());
      return HttpResponse.json({});
    }),
    http.post('*/api/client/servers/:id/settings/install', async ({ request }) => {
      log('install', await request.json());
      return HttpResponse.json({});
    }),
  );
  return { root, inst, written, calls, bodies };
}

describe('Move to H0rizon', () => {
  it('backs up, moves the root into instances/main, switches the egg and reinstalls without truncating', async () => {
    const fs = fake({ running: true });
    const steps: string[] = [];
    const r = await moveToH0rizon(admin(), EGG, { onStep: (t) => steps.push(t), waits: W });
    expect(r).toEqual({ software: 'paper', version: '1.21.4', java: 21, moved: 5 });
    // every file moved, the jar became server.jar, nothing is left at the root but the H0rizon markers
    expect([...fs.root.keys()]).toEqual([]);
    expect([...fs.inst.keys()].sort()).toEqual(
      ['eula.txt', 'plugins', 'server.jar', 'server.properties', 'world'].sort(),
    );
    // order: stop → backup (waited for) → undo record → renames → instance files → egg switch → one reinstall
    const order = fs.calls.filter((c) => !c.startsWith('backup poll'));
    expect(order).toEqual([
      'power',
      'backup',
      'write /instances/main/.h0/moved.json',
      'rename',
      'write /instances/main/.h0/instance.json',
      'write /instances/main/.h0/start.sh',
      'write /.h0/active',
      'patch',
      'install',
    ]);
    expect(fs.calls.filter((c) => c === 'backup poll').length).toBe(2);
    expect(fs.bodies.backup?.[0]).toMatchObject({ ignored_files: [] });
    expect(fs.bodies.patch?.[0]).toEqual({
      egg_uuid: 'h0-egg',
      startup: 'sh .h0/boot.sh',
      image: 'ghcr.io/ptero-eggs/yolks:java_21',
    });
    // rule 7: the only reinstall never truncates; it was running, so it starts again
    expect(fs.bodies.install).toEqual([{ truncate_directory: false, start_on_completion: true }]);
    expect(fs.written.get('/.h0/active')).toBe('main\n');
    expect(JSON.parse(fs.written.get('/instances/main/.h0/instance.json') ?? '')).toMatchObject({
      software: 'paper',
      version: '1.21.4',
      java: 21,
      origin: 'moved',
    });
    expect(fs.written.get('/instances/main/.h0/start.sh')).toContain('-jar server.jar');
    expect(steps[0]).toBe('Checking its files…');
  });

  it('refuses Halevi and servers already on H0rizon without touching anything', async () => {
    const fs = fake();
    await expect(
      moveToH0rizon(admin({ uuid: 'a4ed0a21-1111-2222-3333-444444444444' }), EGG, {
        onStep: () => {},
        waits: W,
      }),
    ).rejects.toThrow(/owner moves this server by hand/);
    await expect(
      moveToH0rizon(admin({ startup: 'sh .h0/boot.sh' }), EGG, { onStep: () => {}, waits: W }),
    ).rejects.toThrow(/already runs any software/);
    expect(fs.calls).toEqual([]);
  });

  it('stops before switching anything when a file doesn’t move, and Move back puts the rest back', async () => {
    const fs = fake({ stuck: ['world'] });
    await expect(moveToH0rizon(admin(), EGG, { onStep: () => {}, waits: W })).rejects.toThrow(
      /didn’t move \(world\)/,
    );
    expect(fs.calls).not.toContain('patch');
    expect(fs.calls).not.toContain('install');
    expect(fs.root.has('world')).toBe(true);
    const r = await moveBack(admin(), { onStep: () => {}, waits: W });
    expect(r.restored).toBe(4);
    // the egg was never switched, so it isn't switched back
    expect(fs.calls.filter((c) => c === 'patch')).toEqual([]);
    expect([...fs.root.keys()].sort()).toEqual(
      ['eula.txt', 'paper-1.21.4-232.jar', 'plugins', 'server.properties', 'world'].sort(),
    );
    expect(JSON.parse(fs.written.get('/instances/main/.h0/moved.json') ?? '').undone).toBeTruthy();
  });

  it('Move back switches the old egg, startup and image back and renames every file back; deletes nothing', async () => {
    const fs = fake();
    const before = admin();
    await moveToH0rizon(before, EGG, { onStep: () => {}, waits: W });
    const moved = admin({ egg: { uuid: 'h0-egg', name: EGG.name }, startup: 'sh .h0/boot.sh' });
    const installs = fs.bodies.install?.length;
    const r = await moveBack(moved, { onStep: () => {}, waits: W });
    expect(r.restored).toBe(5);
    expect(fs.bodies.patch?.[1]).toEqual({
      egg_uuid: 'paper-egg',
      startup: before.startup,
      image: before.image,
    });
    expect([...fs.root.keys()].sort()).toEqual(
      ['eula.txt', 'paper-1.21.4-232.jar', 'plugins', 'server.properties', 'world'].sort(),
    );
    // no reinstall on the way back, and no delete route is ever called (an unhandled one would fail the test)
    expect(fs.bodies.install?.length).toBe(installs);
    await expect(moveBack(moved, { onStep: () => {}, waits: W })).rejects.toThrow(/no move to undo/);
  });
});
