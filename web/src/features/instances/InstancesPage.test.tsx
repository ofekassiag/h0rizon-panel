import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server, settings, user } from '@/test/fixtures';
import { server as msw } from '@/test/msw';
import { renderApp } from '@/test/render';

const T = { timeout: 5000 };
const J21 = 'ghcr.io/ptero-eggs/yolks:java_21';
const srv = (o: Record<string, unknown> = {}) =>
  server({
    startup: 'sh .h0/boot.sh',
    image: J21,
    egg: { name: 'H0rizon Minecraft', docker_images: { 'Java 21': J21 } },
    limits: { cpu: 200, memory: 4096, swap: 0, disk: 10240 },
    ...o,
  });
const dir = (name: string) => ({
  name,
  file: false,
  directory: true,
  size: 0,
  mode: '',
  mime: '',
  created: '',
  modified: '',
  editable: false,
  symlink: false,
});
const file = (name: string) => ({ ...dir(name), file: true, directory: false });
const META: Record<string, string> = {
  '/instances/survival/.h0/instance.json': JSON.stringify({
    name: 'Survival',
    software: 'paper',
    version: '1.21.4',
    build: '232',
    java: 21,
    installed: '2026-10-12T00:00:00Z',
    activated: '2026-10-12T00:00:00Z',
  }),
  '/instances/skyblock/.h0/instance.json': JSON.stringify({
    name: 'Skyblock',
    software: 'purpur',
    version: '1.21.4',
    java: 21,
    installed: '2026-11-01T00:00:00Z',
    extra: 'kept',
  }),
};

function setup(o: Record<string, unknown> = {}) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  const rec = async (request: Request) => {
    const u = new URL(request.url);
    const text = await request.text();
    let body: unknown = text;
    try {
      body = JSON.parse(text);
    } catch {
      // plain text (files/write)
    }
    calls.push({ method: request.method, path: `${u.pathname}${decodeURIComponent(u.search)}`, body });
    return HttpResponse.json({});
  };
  msw.use(
    http.get('*/api/settings', () => HttpResponse.json(settings)),
    http.get('*/api/client/account', () => HttpResponse.json({ user })),
    http.get('*/api/announcements', () => HttpResponse.json({ announcements: [] })),
    http.get('*/api/client/servers', () =>
      HttpResponse.json({ servers: { total: 1, per_page: 100, page: 1, data: [srv(o)] } }),
    ),
    http.get('*/api/client/servers/:id', () => HttpResponse.json({ server: srv(o) })),
    http.get('*/api/client/servers/:id/announcements', () => HttpResponse.json({ announcements: [] })),
    http.get('*/api/client/servers/:id/resources', () =>
      HttpResponse.json({
        resources: {
          state: 'offline',
          cpu_absolute: 0,
          memory_bytes: 0,
          disk_bytes: 0,
          network: {},
          uptime: 0,
        },
      }),
    ),
    http.get('*/api/client/servers/:id/files/list', ({ request }) => {
      const d = new URL(request.url).searchParams.get('directory');
      const data =
        d === '/instances'
          ? [dir('survival'), dir('skyblock')]
          : d === '/instances/survival'
            ? [dir('world'), dir('world_nether'), dir('plugins'), file('server.properties'), file('ops.json')]
            : d === '/instances/survival/plugins'
              ? [file('LuckPerms.jar'), file('EssentialsX.jar')]
              : [];
      return HttpResponse.json({
        is_filesystem_primary: true,
        is_filesystem_writable: true,
        is_filesystem_fast: true,
        uploads: [],
        entries: { total: data.length, per_page: 100, page: 1, data },
      });
    }),
    http.get('*/api/client/servers/:id/files/contents', ({ request }) => {
      const f = new URL(request.url).searchParams.get('file') ?? '';
      if (f === '/.h0/active') return HttpResponse.text('survival\n');
      if (META[f]) return HttpResponse.text(META[f]);
      return HttpResponse.json({ errors: ['not found'] }, { status: 404 });
    }),
    http.get('*/api/client/servers/:id/files/directory-sizes', () =>
      HttpResponse.json({
        directory_sizes: {
          name: '/instances',
          size: 3e9,
          children: [
            { name: 'survival', size: 2.9e9 },
            { name: 'skyblock', size: 4e8 },
          ],
        },
      }),
    ),
    http.get('*/api/client/servers/:id/h0rizon/minecraft/status', () =>
      HttpResponse.json({ errors: ['x'] }, { status: 404 }),
    ),
    http.get('*/api/client/servers/:id/websocket', () =>
      HttpResponse.json({ errors: ['x'] }, { status: 403 }),
    ),
    http.post('*/api/client/servers/:id/files/write', ({ request }) => rec(request)),
    http.post('*/api/client/servers/:id/files/copy', ({ request }) => rec(request)),
    http.post('*/api/client/servers/:id/backups', ({ request }) => rec(request)),
    http.post('*/api/client/servers/:id/power', ({ request }) => rec(request)),
    http.post('*/api/client/servers/:id/settings/install', ({ request }) => rec(request)),
  );
  return calls;
}

describe('Instances', { timeout: 20_000 }, () => {
  it('shows the active instance and switches to another with a backup first', async () => {
    const calls = setup();
    renderApp('/servers/a4ed0a21/instances');
    expect(await screen.findByRole('heading', { name: /Survival/ }, T)).toBeInTheDocument();
    expect((await screen.findAllByText('Skyblock', {}, T)).length).toBeGreaterThan(0);
    expect((await screen.findAllByText('2', {}, T)).length).toBe(2); // two worlds, two plugins

    await userEvent.click(screen.getByRole('button', { name: 'Switch to' }));
    const dlg = await screen.findByRole('dialog', { name: 'Switch to Skyblock?' });
    expect(within(dlg).getByRole('checkbox', { name: /Back up Survival first/ })).toBeChecked();
    await userEvent.click(within(dlg).getByRole('button', { name: 'Switch instance' }));

    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/power'))).toBe(true), T);
    const backup = calls.find((c) => c.path.endsWith('/backups'))?.body as { ignored_files: string[] };
    expect(backup.ignored_files).toEqual(['/instances/skyblock/', '/.h0/active', '/.h0/install']);
    const active = calls.find((c) => c.path.includes('file=/.h0/active'));
    expect(active?.body).toBe('skyblock\n');
    const meta = calls.find((c) => c.path.includes('file=/instances/skyblock/.h0/instance.json'))
      ?.body as Record<string, unknown>;
    expect(meta.extra).toBe('kept');
    expect(typeof meta.activated).toBe('string');
    expect(calls.find((c) => c.path.endsWith('/power'))?.body).toEqual({ action: 'start' });
    // order: backup before the switch, start last
    const order = calls
      .map((c) =>
        c.path.endsWith('/backups')
          ? 'b'
          : c.path.includes('/.h0/active')
            ? 'a'
            : c.path.endsWith('/power')
              ? 'p'
              : '',
      )
      .join('');
    expect(order.replace(/[^bap]/g, '')).toBe('bap');
  });

  it('creates an instance through the wizard without wiping (rule 7)', async () => {
    const calls = setup();
    renderApp('/servers/a4ed0a21/instances');
    await userEvent.click(
      (await screen.findAllByRole('button', { name: /New instance/ }, T))[0] as HTMLElement,
    );
    const dlg = await screen.findByRole('dialog', { name: 'New instance' });
    await userEvent.click(within(dlg).getByRole('radio', { name: /Modded/ }));
    expect(within(dlg).getByRole('radio', { name: /^Forge.*Not on this server/ })).toBeDisabled();
    await userEvent.click(within(dlg).getByRole('option', { name: /1\.20\.1/ }));
    await userEvent.click(within(dlg).getByRole('button', { name: 'Continue' }));
    await userEvent.type(within(dlg).getByRole('textbox', { name: 'Instance name' }), 'Modded test');
    expect(within(dlg).getByRole('textbox', { name: 'Folder' })).toHaveValue('modded-test');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Continue' }));
    expect(within(dlg).getByText('/instances/modded-test')).toBeInTheDocument();
    await userEvent.click(within(dlg).getByRole('button', { name: 'Create instance' }));

    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/settings/install'))).toBe(true), T);
    expect(calls.find((c) => c.path.endsWith('/settings/install'))?.body).toMatchObject({
      truncate_directory: false,
    });
    const meta = calls.find((c) => c.path.includes('file=/instances/modded-test/.h0/instance.json'))?.body;
    expect(meta).toMatchObject({ name: 'Modded test', software: 'fabric', version: '1.20.1' });
    expect(calls.find((c) => c.path.includes('file=/.h0/install'))?.body).toBe('modded-test\n');
    expect(calls.some((c) => c.path.includes('file=/.h0/active'))).toBe(false);
    // the whitelist/ops lists are copied by default (plugins aren't: Fabric doesn't take them)
    const copies = calls
      .filter((c) => c.path.endsWith('/files/copy'))
      .map((c) => (c.body as { path: string }).path);
    expect(copies).toEqual(['/instances/survival/ops.json']);
    const order = calls
      .map((c) =>
        c.path.endsWith('/files/copy')
          ? 'c'
          : c.path.includes('/.h0/install')
            ? 'q'
            : c.path.endsWith('/settings/install')
              ? 'i'
              : '',
      )
      .join('');
    expect(order).toBe('cqi');
  });

  it('explains instances on a server without the H0rizon egg', async () => {
    setup({ startup: 'java -jar server.jar' });
    renderApp('/servers/a4ed0a21/instances');
    expect(await screen.findByText('This server runs one setup', {}, T)).toBeInTheDocument();
  });
});
