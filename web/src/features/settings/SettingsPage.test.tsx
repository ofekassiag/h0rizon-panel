import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server, settings, user } from '@/test/fixtures';
import { server as msw } from '@/test/msw';
import { renderApp } from '@/test/render';

const T = { timeout: 5000 };
const srv = (o: Record<string, unknown> = {}) =>
  server({
    startup: 'java -Xms128M -Xmx{{SERVER_MEMORY}}M -jar {{SERVER_JARFILE}} nogui',
    image: 'ghcr.io/pterodactyl/yolks:java_21',
    egg: {
      name: 'Paper',
      docker_images: {
        'Java 17': 'ghcr.io/pterodactyl/yolks:java_17',
        'Java 21': 'ghcr.io/pterodactyl/yolks:java_21',
      },
      startup_commands: { Default: 'java -Xms128M -Xmx{{SERVER_MEMORY}}M -jar {{SERVER_JARFILE}}' },
    },
    feature_limits: { allocations: 3, databases: 2, backups: 3, schedules: 5 },
    auto_kill: { enabled: false, seconds: 30 },
    auto_start_behavior: 'unless_stopped',
    timezone: null,
    trash: { custom: false, defaults: { retention: 7 * 86400, usage_threshold: 90 } },
    sftp_host: 'node1.example.com',
    sftp_port: 2022,
    ...o,
  });
const entry = (name: string, file = true) => ({
  name,
  file,
  directory: !file,
  size: 100,
  mode: '-rw-r--r--',
  mode_bits: '644',
  mime: 'text/plain',
  created: '2026-11-01T00:00:00Z',
  modified: '2026-11-01T00:00:00Z',
  editable: true,
  symlink: false,
});

function setup(o: Record<string, unknown> = {}) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  const rec = async (request: Request) => {
    const u = new URL(request.url);
    let body: unknown = null;
    try {
      body = await request.clone().json();
    } catch {
      body = await request.text();
    }
    calls.push({ method: request.method, path: `${u.pathname}${u.search}`, body });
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
    http.get('*/api/client/servers/:id/startup/variables', () =>
      HttpResponse.json({
        variables: [
          {
            env_variable: 'SERVER_JARFILE',
            name: 'Server jar',
            description: 'The jar to run.',
            value: 'paper.jar',
            is_editable: true,
            is_secret: false,
          },
          {
            env_variable: 'MINECRAFT_VERSION',
            name: 'Version',
            description: 'Used when reinstalling.',
            value: '1.21.4',
            is_editable: true,
            is_secret: false,
          },
        ],
      }),
    ),
    http.get('*/api/client/servers/:id/files/list', ({ request }) => {
      const dir = new URL(request.url).searchParams.get('directory');
      const data =
        dir === '/' ? [entry('server.properties'), entry('paper.jar'), entry('plugins', false)] : [];
      return HttpResponse.json({
        is_filesystem_primary: true,
        is_filesystem_writable: true,
        is_filesystem_fast: true,
        uploads: [],
        entries: { total: data.length, per_page: 500, page: 1, data },
      });
    }),
    http.get('*/api/client/servers/:id/files/contents', ({ request }) => {
      const f = new URL(request.url).searchParams.get('file');
      if (f === '/.h0/active') return HttpResponse.text('survival\n');
      if (f === '/server.properties')
        return HttpResponse.text(
          '#Minecraft\nmotd=§aHello\ndifficulty=normal\nmax-players=20\npvp=true\nwhite-list=false\n',
        );
      return HttpResponse.json({ errors: ['not found'] }, { status: 404 });
    }),
    http.get('*/api/client/servers/:id/databases', () =>
      HttpResponse.json({
        databases: {
          total: 1,
          per_page: 100,
          page: 1,
          data: [
            {
              uuid: 'd-1',
              database_host_uuid: 'h-1',
              type: 'mysql',
              host: 'db1.example.com',
              port: 3306,
              name: 's12_luckperms',
              is_locked: false,
              username: 'u12_x8Kd2',
              password: null,
              created: '2026-11-01T00:00:00Z',
            },
          ],
        },
      }),
    ),
    http.get('*/api/client/servers/:id/databases/:db/size', () => HttpResponse.json({ size: 4_200_000 })),
    http.get('*/api/client/servers/:id/allocations', () =>
      HttpResponse.json({
        allocations: {
          total: 1,
          per_page: 100,
          page: 1,
          data: [
            {
              uuid: 'a-1',
              ip: '10.0.0.1',
              ip_alias: 'play.example.com',
              port: 25565,
              notes: null,
              is_primary: true,
              created: '2026-11-01T00:00:00Z',
            },
          ],
        },
      }),
    ),
    http.get('*/api/client/servers/:id/firewall', () =>
      HttpResponse.json({
        supported: true,
        allocation_ports: [25565],
        rules: [{ action: 'deny', protocols: ['tcp', 'udp'], sources: ['203.0.113.0/24'], ports: null }],
      }),
    ),
    http.get('*/api/client/servers/:id/mounts', () =>
      HttpResponse.json({ mounts: { total: 0, per_page: 100, page: 1, data: [] } }),
    ),
    http.get('*/api/client/servers/:id/devices', () =>
      HttpResponse.json({ devices: { total: 0, per_page: 100, page: 1, data: [] } }),
    ),
    http.get('*/api/client/servers/:id/subusers', () =>
      HttpResponse.json({
        subusers: {
          total: 1,
          per_page: 100,
          page: 1,
          data: [
            {
              user: { uuid: 'u-2', username: 'Alex', email: 'alex@example.com' },
              permissions: ['control.read-console'],
              ignored_files: [],
              created: '2026-03-02T00:00:00Z',
            },
          ],
        },
      }),
    ),
    http.post('*/api/client/servers/:id/settings/rename', ({ request }) => rec(request)),
    http.post('*/api/client/servers/:id/settings/install', ({ request }) => rec(request)),
    http.put('*/api/client/servers/:id/settings/auto-kill', ({ request }) => rec(request)),
    http.put('*/api/client/servers/:id/firewall', ({ request }) => rec(request)),
    http.post('*/api/client/servers/:id/subusers', ({ request }) => rec(request)),
    http.patch('*/api/client/servers/:id/subusers/:u', ({ request }) => rec(request)),
    http.get('*/api/client/permissions', () =>
      HttpResponse.json({
        user_permissions: {},
        admin_permissions: {},
        server_permissions: {
          control: {
            description: 'Console and power',
            permissions: {
              'read-console': 'See the console',
              console: 'Send commands',
              start: 'Start the server',
            },
          },
          files: { description: 'Files', permissions: { read: 'List files', delete: 'Delete files' } },
        },
      }),
    ),
    http.post('*/api/client/servers/:id/files/write', ({ request }) => rec(request)),
  );
  return calls;
}

const open = async (section: RegExp | string) =>
  userEvent.click(await screen.findByRole('tab', { name: section }, T));

describe('Server settings', { timeout: 20_000 }, () => {
  it('shows one section at a time and saves fields from several together', async () => {
    const calls = setup();
    renderApp('/servers/a4ed0a21/settings');
    const name = await screen.findByRole('textbox', { name: 'Name' }, T);
    expect(screen.getByRole('tablist', { name: 'Settings sections' })).toBeInTheDocument();
    // only General shows; expert sections sit under "For experts"
    expect(screen.getByRole('heading', { name: 'General' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Databases' })).not.toBeInTheDocument();
    expect(screen.getByText('For experts')).toBeInTheDocument();
    for (const [tab, h] of [
      ['Software', 'Software'],
      ['Startup command', 'Startup command'],
      ['Game settings', 'Game settings'],
      ['Java & image', 'Java & image'],
      [/^Databases/, 'Databases'],
      ['Danger zone', 'Danger zone'],
    ] as const) {
      await open(tab);
      expect(screen.getByRole('heading', { name: h })).toBeInTheDocument();
    }
    await open(/^Databases/);
    expect(await screen.findByText('s12_luckperms', {}, T)).toBeInTheDocument();
    await open(/^Network/);
    expect(await screen.findByText('203.0.113.0/24 → all ports', {}, T)).toBeInTheDocument();
    await open('Storage & trash');
    expect(
      await screen.findByText(`${user.username}.a4ed0a21@node1.example.com:2022`, {}, T),
    ).toBeInTheDocument();

    await open('General');
    await userEvent.clear(name);
    await userEvent.type(name, 'skyblock');
    await open('Game settings');
    const max = await screen.findByRole('textbox', { name: 'Max players' }, T);
    await userEvent.clear(max);
    await userEvent.type(max, '40');
    const bar = await screen.findByRole('region', { name: 'Unsaved changes' }, T);
    expect(bar).toHaveTextContent('Name, Max players');
    await userEvent.click(within(bar).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Unsaved changes' })).not.toBeInTheDocument(),
    );
    expect(calls.find((c) => c.path.endsWith('/settings/rename'))?.body).toMatchObject({ name: 'skyblock' });
    const write = calls.find((c) => c.path.includes('/files/write'));
    expect(write?.path).toContain(encodeURIComponent('/server.properties'));
    expect(String(write?.body)).toContain('max-players=40');
    expect(String(write?.body)).toContain('#Minecraft');
  });

  it('attaches a mount and detaches a device', async () => {
    setup();
    const calls: { method: string; path: string; body: unknown }[] = [];
    const rec = async ({ request }: { request: Request }) => {
      calls.push({
        method: request.method,
        path: new URL(request.url).pathname,
        body: request.method === 'POST' ? await request.json() : null,
      });
      return HttpResponse.json({});
    };
    const page = (key: string, data: unknown[]) => ({
      [key]: { total: data.length, per_page: 100, page: 1, data },
    });
    msw.use(
      http.post('*/api/client/servers/:id/mounts', rec),
      http.delete('*/api/client/servers/:id/devices/:d', rec),
      http.get('*/api/client/servers/:id/mounts', () =>
        HttpResponse.json(
          page('mounts', [
            { uuid: 'm1', name: 'Maps', description: null, target: '/maps', read_only: true, created: null },
          ]),
        ),
      ),
      http.get('*/api/client/servers/:id/devices', () =>
        HttpResponse.json(
          page('devices', [
            {
              uuid: 'd1',
              name: 'GPU',
              description: null,
              target: '/dev/dri',
              permissions: 'rw',
              created: '2026-11-01T00:00:00Z',
            },
          ]),
        ),
      ),
    );
    renderApp('/servers/a4ed0a21/settings');
    await open(/^Mounts/);
    const maps = await screen.findByRole('switch', { name: 'Attach mount Maps' }, T);
    expect(maps).toHaveAttribute('aria-checked', 'false');
    await userEvent.click(maps);
    await waitFor(() =>
      expect(calls).toContainEqual({
        method: 'POST',
        path: '/api/client/servers/a4ed0a21/mounts',
        body: { mount_uuid: 'm1' },
      }),
    );
    await open(/^Devices/);
    expect(screen.getByText('RW')).toBeInTheDocument();
    await userEvent.click(await screen.findByRole('switch', { name: 'Attach device GPU' }, T));
    await waitFor(() =>
      expect(calls).toContainEqual({
        method: 'DELETE',
        path: '/api/client/servers/a4ed0a21/devices/d1',
        body: null,
      }),
    );
  });

  it('lists no Mounts or Devices entry when the server may attach none', async () => {
    setup();
    renderApp('/servers/a4ed0a21/settings');
    await screen.findByRole('textbox', { name: 'Name' }, T);
    expect(screen.queryByRole('tab', { name: /^Mounts/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /^Devices/ })).not.toBeInTheDocument();
  });

  it('invites a user with a preset and deletes a firewall rule', async () => {
    const calls = setup();
    renderApp('/servers/a4ed0a21/settings');
    await open(/^Users/);
    await userEvent.click(await screen.findByRole('button', { name: 'Invite' }, T));
    const dlg = await screen.findByRole('dialog', { name: 'Invite a user' });
    await userEvent.type(within(dlg).getByRole('textbox', { name: 'Email' }), 'mia@example.com');
    await userEvent.click(within(dlg).getByRole('radio', { name: 'Moderator' }));
    await userEvent.click(within(dlg).getByRole('button', { name: 'Send invite' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/subusers'))).toBe(true));
    const inv = calls.find((c) => c.path.endsWith('/subusers'))?.body as {
      email: string;
      permissions: string[];
    };
    expect(inv.email).toBe('mia@example.com');
    expect(inv.permissions).toContain('control.console');

    await open(/^Network/);
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for rule 1' }, T));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete rule' }));
    await waitFor(() => expect(calls.find((c) => c.path.endsWith('/firewall'))?.body).toEqual({ rules: [] }));
  });

  it('sends the panel’s captcha with an invite (Calagopus checks it there too)', async () => {
    const calls = setup();
    msw.use(
      http.get('*/api/settings', () =>
        HttpResponse.json({ ...settings, captcha_provider: { type: 'hcaptcha', site_key: 'site' } }),
      ),
    );
    window.hcaptcha = {
      render: (_el, o) => {
        setTimeout(() => (o.callback as (t: string) => void)('tok-9'), 0);
        return 'w';
      },
      remove: () => undefined,
    };
    try {
      renderApp('/servers/a4ed0a21/settings');
      await open(/^Users/);
      await userEvent.click(await screen.findByRole('button', { name: 'Invite' }, T));
      const dlg = await screen.findByRole('dialog', { name: 'Invite a user' });
      expect(within(dlg).getByRole('group', { name: 'Human check' })).toBeInTheDocument();
      await userEvent.type(within(dlg).getByRole('textbox', { name: 'Email' }), 'mia@example.com');
      await userEvent.click(within(dlg).getByRole('button', { name: 'Send invite' }));
      await waitFor(() => expect(calls.some((c) => c.path.endsWith('/subusers'))).toBe(true));
      expect(calls.find((c) => c.path.endsWith('/subusers'))?.body).toMatchObject({ captcha: 'tok-9' });
    } finally {
      window.hcaptcha = undefined;
    }
  });

  it('never wipes a multi-instance server on reinstall (rule 7)', async () => {
    const calls = setup({ startup: 'sh .h0/boot.sh' });
    renderApp('/servers/a4ed0a21/settings');
    await open('Danger zone');
    await userEvent.click(await screen.findByRole('button', { name: 'Reinstall…' }, T));
    const dlg = await screen.findByRole('dialog');
    expect(within(dlg).queryByRole('checkbox', { name: /Wipe/ })).not.toBeInTheDocument();
    await userEvent.click(within(dlg).getByRole('button', { name: 'Reinstall' }));
    await waitFor(
      () =>
        expect(calls.find((c) => c.path.endsWith('/settings/install'))?.body).toMatchObject({
          truncate_directory: false,
        }),
      T,
    );
    const q = calls.find((c) => c.path.includes('/files/write'));
    expect(decodeURIComponent(q?.path ?? '')).toContain('file=/.h0/install');
    expect(q?.body).toBe('survival\n');
  });

  it('on a server not yet moved to H0rizon, says how to unlock other software, never “egg” (plan 1.5)', async () => {
    setup();
    renderApp('/servers/a4ed0a21/settings');
    await open(/^Software/);
    expect(await screen.findByText('Ask an admin to unlock other software.', {}, T)).toBeInTheDocument();
    expect(screen.queryByText(/Move to H0rizon/)).not.toBeInTheDocument();
    expect(document.body.textContent ?? '').not.toMatch(/\beggs?\b/i);
  });

  it('shows admins “Move to H0rizon to use any software” with a way to the admin page', async () => {
    setup();
    msw.use(http.get('*/api/client/account', () => HttpResponse.json({ user: { ...user, admin: true } })));
    renderApp('/servers/a4ed0a21/settings');
    await open(/^Software/);
    expect(await screen.findByText('Move to H0rizon to use any software', {}, T)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open in Admin' })).toHaveAttribute(
      'href',
      expect.stringContaining('/manage/servers/'),
    );
  });

  it('installs another version from MCJars into the instance, without a reinstall', async () => {
    const calls = setup({ startup: 'sh .h0/boot.sh', image: 'ghcr.io/ptero-eggs/yolks:java_21' });
    const rec = async (request: Request) => {
      const u = new URL(request.url);
      calls.push({ method: request.method, path: `${u.pathname}${u.search}`, body: await request.json() });
      return HttpResponse.json({});
    };
    const ver = (type: string, created: string, java = 21) => ({
      type,
      supported: true,
      java,
      builds: 3,
      created,
      latest: { id: 1 },
    });
    msw.use(
      http.get('https://mcjars.app/api/v2/types', () =>
        HttpResponse.json({
          success: true,
          types: {
            recommended: {
              PAPER: { name: 'Paper', categories: ['plugins'], versions: { minecraft: 68 } },
              FABRIC: { name: 'Fabric', categories: ['modded'], versions: { minecraft: 500 } },
            },
            miscellaneous: { LEAF: { name: 'Leaf', categories: ['plugins'], versions: { minecraft: 9 } } },
          },
        }),
      ),
      http.get('https://mcjars.app/api/v2/builds/PAPER', () =>
        HttpResponse.json({
          success: true,
          builds: {
            '1.20.6': ver('RELEASE', '2024-04-29T00:00:00'),
            '1.21.1': ver('RELEASE', '2024-08-08T00:00:00'),
            '1.21.4': ver('RELEASE', '2024-12-03T00:00:00'),
            '25w46a': ver('SNAPSHOT', '2025-11-12T00:00:00'),
          },
        }),
      ),
      http.get('https://mcjars.app/api/v2/builds/PAPER/1.21.4', () =>
        HttpResponse.json({
          success: true,
          builds: [
            { id: 233, name: '#233', buildNumber: 233, created: '2025-06-01T00:00:00' },
            { id: 232, name: '#232', buildNumber: 232, created: '2025-05-01T00:00:00' },
          ],
        }),
      ),
      http.get('https://mcjars.app/api/v1/build/233', () =>
        HttpResponse.json({
          success: true,
          build: {
            id: 233,
            name: '#233',
            buildNumber: 233,
            type: 'PAPER',
            versionId: '1.21.4',
            java: null,
            installation: [
              [
                {
                  type: 'download',
                  url: 'https://fill-data.papermc.io/paper-1.21.4-233.jar',
                  file: 'server.jar',
                  size: 5,
                },
              ],
            ],
          },
        }),
      ),
      http.get('*/api/client/servers/:id/files/list', ({ request }) => {
        const dir = new URL(request.url).searchParams.get('directory');
        const data = dir === '/instances' ? [{ ...entry('survival', false) }] : [];
        return HttpResponse.json({
          is_filesystem_primary: true,
          is_filesystem_writable: true,
          is_filesystem_fast: true,
          uploads: [],
          entries: { total: data.length, per_page: 100, page: 1, data },
        });
      }),
      http.get('*/api/client/servers/:id/files/contents', ({ request }) => {
        const f = new URL(request.url).searchParams.get('file');
        if (f === '/.h0/active') return HttpResponse.text('survival\n');
        if (f === '/instances/survival/.h0/instance.json')
          return HttpResponse.text(
            '{"name":"Survival","software":"paper","version":"1.21.1","build":"#130"}',
          );
        return HttpResponse.json({ errors: ['not found'] }, { status: 404 });
      }),
      http.get('*/api/client/servers/:id/resources', () =>
        HttpResponse.json({ resources: { state: 'offline' } }),
      ),
      http.post('*/api/client/servers/:id/files/pull', ({ request }) => rec(request)),
    );
    renderApp('/servers/a4ed0a21/settings');
    await open(/^Software/);
    const trigger = await screen.findByRole('button', { name: /Paper 1\.21\.1 · #130/ }, T);
    await waitFor(() => expect(trigger).not.toBeDisabled(), T);
    await userEvent.click(trigger);
    const pop = await screen.findByRole('dialog', { name: 'Choose software' }, T);
    // the well-known software first, the rest behind More software
    expect(within(pop).getByRole('option', { name: /Paper/ })).toBeInTheDocument();
    expect(within(pop).queryByRole('option', { name: /Leaf/ })).not.toBeInTheDocument();
    // versions older than the worlds aren't offered; dates and Latest show
    await within(pop).findByRole('option', { name: /^1\.21\.4/ }, T);
    expect(within(pop).queryByRole('option', { name: /^1\.20\.6/ })).not.toBeInTheDocument();
    expect(within(pop).getByText(/can’t open your worlds, so they’re hidden/)).toBeInTheDocument();
    await userEvent.click(within(pop).getByRole('option', { name: /^1\.21\.4/ }));
    const use = await within(pop).findByRole('button', { name: 'Use Paper 1.21.4' }, T);
    await waitFor(() => expect(use).not.toBeDisabled(), T);
    await userEvent.click(use);
    await waitFor(() => expect(calls.some((c) => c.path.includes('/files/pull'))).toBe(true), T);
    expect(calls.find((c) => c.path.includes('/files/pull'))?.body).toEqual({
      root: '/instances/survival',
      url: 'https://fill-data.papermc.io/paper-1.21.4-233.jar',
      name: 'server.jar',
      foreground: true,
    });
    await waitFor(
      () =>
        expect(
          calls
            .filter((c) => decodeURIComponent(c.path).includes('/instances/survival/.h0/instance.json'))
            .at(-1)?.body,
        ).toMatchObject({ software: 'paper', version: '1.21.4', build: '#233', java: 21 }),
      T,
    );
    const start = calls.find((c) => decodeURIComponent(c.path).includes('/instances/survival/.h0/start.sh'));
    expect(String(start?.body)).toContain('-jar server.jar nogui');
    // no reinstall and no install queue: nothing can wipe the other instances
    expect(calls.some((c) => c.path.endsWith('/settings/install'))).toBe(false);
    expect(calls.some((c) => decodeURIComponent(c.path).includes('file=/.h0/install'))).toBe(false);
  });

  it('saves Stop when empty through the extension (v1.0)', async () => {
    const calls = setup();
    const off = {
      stop_when_empty_minutes: null,
      set_by: null,
      empty_since: null,
      last_stop_at: null,
      last_error: null,
    };
    msw.use(
      http.get('*/api/client/servers/:id/h0rizon/automation', () =>
        HttpResponse.json({ automation: off, set_by_me: false, player_source: 'ping' }),
      ),
      http.put('*/api/client/servers/:id/h0rizon/automation', async ({ request }) => {
        const body = (await request.json()) as { stop_when_empty_minutes: number };
        calls.push({ method: 'PUT', path: new URL(request.url).pathname, body });
        return HttpResponse.json({
          automation: { ...off, stop_when_empty_minutes: body.stop_when_empty_minutes, set_by: user.uuid },
          set_by_me: true,
          player_source: 'ping',
        });
      }),
    );
    renderApp('/servers/a4ed0a21/settings');
    await open('Automation');
    const sw = await screen.findByRole('switch', { name: 'Stop when empty' }, T);
    await waitFor(() => expect(sw).not.toBeDisabled(), T);
    await userEvent.click(sw);
    const mins = screen.getByRole('textbox', { name: 'Minutes empty' });
    await userEvent.clear(mins);
    await userEvent.type(mins, '45');
    const bar = await screen.findByRole('region', { name: 'Unsaved changes' }, T);
    expect(bar).toHaveTextContent('Stop when empty');
    await userEvent.click(within(bar).getByRole('button', { name: 'Save' }));
    await waitFor(
      () =>
        expect(calls.find((c) => c.path.endsWith('/h0rizon/automation'))?.body).toEqual({
          stop_when_empty_minutes: 45,
        }),
      T,
    );
  });

  it('without the extension, Stop when empty is off and says what it needs', async () => {
    setup();
    msw.use(
      http.get('*/api/client/servers/:id/h0rizon/automation', () =>
        HttpResponse.json({ errors: ['x'] }, { status: 404 }),
      ),
    );
    renderApp('/servers/a4ed0a21/settings');
    await open('Automation');
    expect(await screen.findByText(/Needs the H0rizon extension v1\.0/, {}, T)).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Stop when empty' })).toBeDisabled();
  });

  it('shows “Build N is out” when MCJars has a newer build of the installed version', async () => {
    setup({ startup: 'sh .h0/boot.sh' });
    msw.use(
      http.get('https://mcjars.app/api/v2/types', () =>
        HttpResponse.json({
          success: true,
          types: {
            recommended: { PAPER: { name: 'Paper', categories: ['plugins'], versions: { minecraft: 68 } } },
          },
        }),
      ),
      http.get('https://mcjars.app/api/v2/builds/PAPER', () =>
        HttpResponse.json({
          success: true,
          builds: {
            '1.21.4': {
              type: 'RELEASE',
              supported: true,
              java: 21,
              builds: 2,
              created: '2024-12-03T00:00:00',
            },
          },
        }),
      ),
      http.get('https://mcjars.app/api/v2/builds/PAPER/1.21.4', () =>
        HttpResponse.json({
          success: true,
          builds: [
            { id: 234, name: '#234', buildNumber: 234, experimental: true, created: '2025-07-01T00:00:00' },
            { id: 233, name: '#233', buildNumber: 233, created: '2025-06-01T00:00:00' },
            { id: 232, name: '#232', buildNumber: 232, created: '2025-05-01T00:00:00' },
          ],
        }),
      ),
      http.get('*/api/client/servers/:id/files/list', ({ request }) => {
        const dir = new URL(request.url).searchParams.get('directory');
        const data = dir === '/instances' ? [{ ...entry('survival', false) }] : [];
        return HttpResponse.json({
          is_filesystem_primary: true,
          is_filesystem_writable: true,
          is_filesystem_fast: true,
          uploads: [],
          entries: { total: data.length, per_page: 100, page: 1, data },
        });
      }),
      http.get('*/api/client/servers/:id/files/contents', ({ request }) => {
        const f = new URL(request.url).searchParams.get('file');
        if (f === '/.h0/active') return HttpResponse.text('survival\n');
        if (f === '/instances/survival/.h0/instance.json')
          return HttpResponse.text(
            '{"name":"Survival","software":"paper","version":"1.21.4","build":"#232"}',
          );
        return HttpResponse.json({ errors: ['not found'] }, { status: 404 });
      }),
    );
    renderApp('/servers/a4ed0a21/settings');
    await open(/^Software/);
    expect(await screen.findByText('Build 233 is out', {}, T)).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Update' }, T)).toBeInTheDocument();
    // the settings index marks the section (preview: `.wd` "Update available")
    expect(await screen.findByRole('tab', { name: /Software.*Update available/ }, T)).toBeInTheDocument();
  });

  it('shows who may connect to a MySQL database', async () => {
    setup();
    renderApp('/servers/a4ed0a21/settings');
    await open(/^Databases/);
    await userEvent.click(await screen.findByRole('button', { name: 's12_luckperms' }, T));
    expect(await screen.findByText('Connections from', {}, T)).toBeInTheDocument();
    expect(screen.getByText('any address')).toBeInTheDocument();
  });

  it('with extension v1.2, shows when users were last active, invites not joined, and rule notes', async () => {
    const calls = setup();
    msw.use(
      http.get('*/api/client/servers/:id/h0rizon/subusers/activity', () =>
        HttpResponse.json({
          subusers: { 'u-2': { last_active: null, joined: false } },
          source: 'server activity',
        }),
      ),
      http.get('*/api/client/servers/:id/h0rizon/firewall/notes', () =>
        HttpResponse.json({ rules: [{ index: 0, key: 'k', note: 'Bot attack 9 Nov' }] }),
      ),
      http.put('*/api/client/servers/:id/h0rizon/firewall/notes', async ({ request }) => {
        calls.push({ method: 'PUT', path: 'notes', body: await request.json() });
        return HttpResponse.json({ rules: [{ index: 0, key: 'k', note: 'Spam bots' }] });
      }),
    );
    renderApp('/servers/a4ed0a21/settings');
    await open(/^Users/);
    expect(await screen.findByText('Invite sent · not joined yet', {}, T)).toBeInTheDocument();
    await open(/^Network/);
    expect(await screen.findByText('Bot attack 9 Nov', {}, T)).toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for rule 1' }, T));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit note…' }));
    const dlg = await screen.findByRole('dialog', { name: 'Note for rule 1' });
    const box = within(dlg).getByRole('textbox', { name: 'Note' });
    await userEvent.clear(box);
    await userEvent.type(box, 'Spam bots');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Save note' }));
    await waitFor(() =>
      expect(calls.find((c) => c.path === 'notes')?.body).toEqual({ index: 0, note: 'Spam bots' }),
    );
    expect(await screen.findByText('Spam bots', {}, T)).toBeInTheDocument();
  });

  it('without extension v1.2, users show their email and rules have no note menu', async () => {
    setup();
    renderApp('/servers/a4ed0a21/settings');
    await open(/^Users/);
    expect(await screen.findByText('alex@example.com', {}, T)).toBeInTheDocument();
    await open(/^Network/);
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for rule 1' }, T));
    expect(await screen.findByRole('menuitem', { name: 'Edit…' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: /note/i })).toBeNull();
  });

  it('changes a user’s access in the permission matrix', async () => {
    const calls = setup();
    renderApp('/servers/a4ed0a21/settings');
    await open(/^Users/);
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for Alex' }, T));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Change access…' }));
    const dlg = await screen.findByRole('dialog', { name: 'Access for Alex' });
    // Alex's one permission matches no preset, so the matrix is open on Custom
    expect(within(dlg).getByRole('radio', { name: 'Custom' })).toBeChecked();
    expect(await within(dlg).findByText('1 of 5 allowed', { exact: false }, T)).toBeInTheDocument();
    await userEvent.type(within(dlg).getByRole('textbox', { name: 'Filter permissions' }), 'files');
    await userEvent.click(within(dlg).getByRole('checkbox', { name: 'Files group' }));
    expect(within(dlg).getByRole('img', { name: 'Dangerous' })).toBeInTheDocument();
    await userEvent.click(within(dlg).getByRole('button', { name: 'Save access' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/subusers/u-2'))).toBe(true), T);
    const body = calls.find((c) => c.path.endsWith('/subusers/u-2'))?.body as { permissions: string[] };
    expect(body.permissions.sort()).toEqual(['control.read-console', 'files.delete', 'files.read']);
  });
});
