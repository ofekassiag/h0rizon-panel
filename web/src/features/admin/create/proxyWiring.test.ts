import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server as msw } from '@/test/msw';
import { type WireStep, wireProxy } from './proxyWiring';

/** An in-memory file tree per server, behind the core files/contents and files/write routes. */
function fakeServers(files: Record<string, Record<string, string>>, running: Set<string>) {
  const writes: { server: string; file: string; body: string }[] = [];
  const power: { server: string; action: string }[] = [];
  const restarting = new Set<string>();
  msw.use(
    http.get('*/api/client/servers/:id/files/contents', ({ params, request }) => {
      const f = new URL(request.url).searchParams.get('file') ?? '';
      if (
        f.endsWith('/broken.yml') ||
        (f === '/instances/main/config/paper-global.yml' && params.id === 'flaky')
      )
        return HttpResponse.json({ errors: ['wings'] }, { status: 502 });
      const t = files[params.id as string]?.[f];
      return t === undefined ? HttpResponse.json({ errors: ['nf'] }, { status: 404 }) : HttpResponse.text(t);
    }),
    http.post('*/api/client/servers/:id/files/write', async ({ params, request }) => {
      const f = new URL(request.url).searchParams.get('file') ?? '';
      const body = await request.text();
      writes.push({ server: params.id as string, file: f, body });
      const id = params.id as string;
      files[id] = { ...files[id], [f]: body };
      return HttpResponse.json({});
    }),
    http.get('*/api/client/servers/:id/resources', ({ params }) => {
      const id = params.id as string;
      // a restart reads as down once, then running again
      const down = restarting.delete(id);
      return HttpResponse.json({ resources: { state: !down && running.has(id) ? 'running' : 'offline' } });
    }),
    http.post('*/api/client/servers/:id/power', async ({ params, request }) => {
      restarting.add(params.id as string);
      power.push({
        server: params.id as string,
        action: ((await request.json()) as { action: string }).action,
      });
      return HttpResponse.json({});
    }),
  );
  return { writes, power };
}

const H0 = 'sh .h0/boot.sh';

describe('wireProxy', () => {
  it('turns forwarding on in each server, writes the proxy config, then restarts the running ones', async () => {
    const files: Record<string, Record<string, string>> = {
      px: { '/.h0/active': 'velocity\n' },
      lobby: {
        '/.h0/active': 'main',
        '/instances/main/.h0/instance.json': JSON.stringify({ software: 'paper' }),
        '/instances/main/config/paper-global.yml':
          "proxies:\n  velocity:\n    enabled: false\n    online-mode: false\n    secret: ''\n",
        '/instances/main/server.properties': 'online-mode=true\n',
      },
      mods: {
        '/.h0/active': 'main',
        '/instances/main/.h0/instance.json': JSON.stringify({ software: 'fabric' }),
      },
    };
    const { writes, power } = fakeServers(files, new Set(['lobby']));
    const steps: WireStep[] = [];
    await wireProxy({
      proxy: { uuid: 'px', name: 'network', startup: H0, port: 25570 },
      kind: 'velocity',
      forwarding: 'modern',
      backends: [
        { uuid: 'lobby', name: 'Lobby', startup: H0, egg: 'H0rizon', address: '10.0.0.1:25565' },
        { uuid: 'mods', name: 'Mods', startup: H0, egg: 'H0rizon', address: '10.0.0.1:25566' },
      ],
      outside: ['mc.friend.net:25565'],
      onStep: (s) => steps.push(s),
      sleep: async () => {},
    });

    const secret = files.px?.['/instances/velocity/forwarding.secret'] ?? '';
    expect(secret).toMatch(/^[A-Za-z0-9]{32}$/);
    expect(files.lobby?.['/instances/main/config/paper-global.yml']).toContain(`secret: '${secret}'`);
    expect(files.lobby?.['/instances/main/config/paper-global.yml']).toContain('enabled: true');
    expect(files.lobby?.['/instances/main/server.properties']).toBe('online-mode=false\n');
    const toml = files.px?.['/instances/velocity/velocity.toml'] ?? '';
    expect(toml).toContain('"lobby" = "10.0.0.1:25565"');
    expect(toml).toContain('"mods" = "10.0.0.1:25566"');
    expect(toml).toContain('"outside-1" = "mc.friend.net:25565"');
    expect(toml).toContain('try = ["lobby"]');
    expect(toml).toContain('bind = "0.0.0.0:25570"');
    // Fabric can't read Velocity forwarding by itself: left alone, reported
    expect(writes.some((w) => w.server === 'mods')).toBe(false);
    expect(steps.findLast((s) => s.name === 'Mods')?.state).toBe('skip');
    // only the running server restarts, after the proxy's config is written
    expect(power).toEqual([{ server: 'lobby', action: 'restart' }]);
    expect(steps.at(-1)).toMatchObject({ name: 'Lobby', state: 'ok' });
  });

  it('leaves a server alone when its config can’t be read, and skips Paper before 1.19', async () => {
    const files: Record<string, Record<string, string>> = {
      px: { '/.h0/active': 'velocity' },
      flaky: {
        '/.h0/active': 'main',
        '/instances/main/.h0/instance.json': JSON.stringify({ software: 'paper', version: '1.21.4' }),
      },
      old: {
        '/.h0/active': 'main',
        '/instances/main/.h0/instance.json': JSON.stringify({ software: 'paper', version: '1.18.2' }),
      },
    };
    const { writes } = fakeServers(files, new Set());
    const steps: WireStep[] = [];
    await wireProxy({
      proxy: { uuid: 'px', name: 'network', startup: H0, port: 25570 },
      kind: 'velocity',
      forwarding: 'modern',
      backends: [
        { uuid: 'flaky', name: 'Flaky', startup: H0, egg: 'H0rizon', address: 'h:1' },
        { uuid: 'old', name: 'Old', startup: H0, egg: 'H0rizon', address: 'h:2' },
      ],
      outside: [],
      onStep: (s) => steps.push(s),
      sleep: async () => {},
    });
    expect(writes.some((w) => w.server === 'flaky' || w.server === 'old')).toBe(false);
    expect(steps.findLast((s) => s.name === 'Flaky')?.state).toBe('bad');
    expect(steps.findLast((s) => s.name === 'Old')).toMatchObject({ state: 'skip' });
  });

  it('never touches the owner’s real server', async () => {
    const { writes } = fakeServers({ px: { '/.h0/active': 'bungeecord' } }, new Set());
    const steps: WireStep[] = [];
    await wireProxy({
      proxy: { uuid: 'px', name: 'network', startup: H0, port: 25577 },
      kind: 'bungeecord',
      forwarding: 'legacy',
      backends: [
        {
          uuid: 'a4ed0a21-0000-0000-0000-000000000000',
          name: 'Halevi',
          startup: null,
          egg: 'Paper',
          address: 'h:1',
        },
      ],
      outside: [],
      onStep: (s) => steps.push(s),
      sleep: async () => {},
    });
    expect(writes.map((w) => w.server)).toEqual(['px']);
    expect(steps[0]).toMatchObject({ name: 'Halevi', state: 'skip' });
  });
});
