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
    // switch history with names (plan §3): who switched, from which instance
    expect((meta.switches as { by: string; from: string }[])[0]).toMatchObject({
      by: 'steve',
      from: 'Survival',
    });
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

  it('creates an instance from MCJars through the wizard, without a reinstall (rule 7)', async () => {
    const calls = setup();
    const rec = async (request: Request) => {
      const u = new URL(request.url);
      calls.push({
        method: request.method,
        path: `${u.pathname}${decodeURIComponent(u.search)}`,
        body: await request.json(),
      });
      return HttpResponse.json({});
    };
    const v = (type: string, created: string, java: number) => ({
      type,
      supported: true,
      java,
      builds: 2,
      created,
      latest: { id: 1 },
    });
    msw.use(
      http.get('https://mcjars.app/api/v2/types', () =>
        HttpResponse.json({
          success: true,
          types: {
            recommended: {
              PAPER: { name: 'Paper', categories: ['plugins'] },
              FABRIC: { name: 'Fabric', categories: ['modded'] },
              FORGE: { name: 'Forge', categories: ['modded'] },
            },
            established: {
              PURPUR: { name: 'Purpur', categories: ['plugins'] },
              WATERFALL: { name: 'Waterfall', categories: ['plugins', 'proxy'], deprecated: true },
            },
          },
        }),
      ),
      http.get('https://mcjars.app/api/v2/builds/PAPER', () =>
        HttpResponse.json({ success: true, builds: { '1.21.4': v('RELEASE', '2024-12-03T00:00:00', 21) } }),
      ),
      http.get('https://mcjars.app/api/v2/builds/FABRIC', () =>
        HttpResponse.json({
          success: true,
          builds: {
            '1.20.1': v('RELEASE', '2023-06-12T00:00:00', 17),
            '1.21.4': v('RELEASE', '2024-12-03T00:00:00', 21),
            '25w46a': v('SNAPSHOT', '2025-11-12T00:00:00', 21),
          },
        }),
      ),
      http.get('https://mcjars.app/api/v2/builds/PAPER/:ver', () =>
        HttpResponse.json({
          success: true,
          builds: [{ id: 5, name: '#5', buildNumber: 5, created: '2024-12-01T00:00:00' }],
        }),
      ),
      http.get('https://mcjars.app/api/v2/builds/FABRIC/:ver', () =>
        HttpResponse.json({
          success: true,
          builds: [{ id: 77, name: '0.16.9', buildNumber: 1, created: '2024-12-01T00:00:00' }],
        }),
      ),
      http.get('https://mcjars.app/api/v1/build/77', () =>
        HttpResponse.json({
          success: true,
          build: {
            id: 77,
            name: '0.16.9',
            type: 'FABRIC',
            versionId: '1.20.1',
            java: 17,
            installation: [
              [
                {
                  type: 'download',
                  url: 'https://meta.fabricmc.net/v2/server.jar',
                  file: 'server.jar',
                  size: 1,
                },
              ],
            ],
          },
        }),
      ),
      http.post('*/api/client/servers/:id/files/pull', ({ request }) => rec(request)),
    );
    renderApp('/servers/a4ed0a21/instances');
    await userEvent.click(
      (await screen.findAllByRole('button', { name: /New instance/ }, T))[0] as HTMLElement,
    );
    const dlg = await screen.findByRole('dialog', { name: 'New instance' });
    await userEvent.click(within(dlg).getByRole('radio', { name: /Modded/ }));
    // everything MCJars has is installable now
    await waitFor(() => expect(within(dlg).getByRole('radio', { name: /^Forge/ })).not.toBeDisabled(), T);
    // the newest release is picked; snapshots sit on their own tab
    await waitFor(
      () =>
        expect(within(dlg).getByRole('option', { name: /^1\.21\.4/ })).toHaveAttribute(
          'aria-selected',
          'true',
        ),
      T,
    );
    expect(within(dlg).queryByRole('option', { name: /25w46a/ })).not.toBeInTheDocument();
    await userEvent.click(within(dlg).getByRole('option', { name: /^1\.20\.1/ }));
    const cont = within(dlg).getByRole('button', { name: 'Continue' });
    await waitFor(() => expect(cont).not.toBeDisabled(), T);
    await userEvent.click(cont);
    await userEvent.type(within(dlg).getByRole('textbox', { name: 'Instance name' }), 'Modded test');
    expect(within(dlg).getByRole('textbox', { name: 'Folder' })).toHaveValue('modded-test');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Continue' }));
    expect(within(dlg).getByText('/instances/modded-test')).toBeInTheDocument();
    await userEvent.click(within(dlg).getByRole('button', { name: 'Create instance' }));

    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/files/pull'))).toBe(true), T);
    expect(calls.find((c) => c.path.endsWith('/files/pull'))?.body).toMatchObject({
      root: '/instances/modded-test',
      name: 'server.jar',
      foreground: true,
    });
    await waitFor(
      () =>
        expect(
          calls.filter((c) => c.path.includes('file=/instances/modded-test/.h0/instance.json')).at(-1)?.body,
        ).toMatchObject({
          name: 'Modded test',
          software: 'fabric',
          version: '1.20.1',
          build: '0.16.9',
          java: 17,
        }),
      T,
    );
    // no reinstall, no install queue, not made active (another instance runs)
    expect(calls.some((c) => c.path.endsWith('/settings/install'))).toBe(false);
    expect(calls.some((c) => c.path.includes('file=/.h0/install'))).toBe(false);
    expect(calls.some((c) => c.path.includes('file=/.h0/active'))).toBe(false);
    // the whitelist/ops lists are copied by default (plugins aren't: Fabric doesn't take them), before the download
    const copies = calls
      .filter((c) => c.path.endsWith('/files/copy'))
      .map((c) => (c.body as { path: string }).path);
    expect(copies).toEqual(['/instances/survival/ops.json']);
    const order = calls
      .map((c) =>
        c.path.endsWith('/files/copy')
          ? 'c'
          : c.path.endsWith('/files/pull')
            ? 'p'
            : c.path.includes('start.sh')
              ? 's'
              : '',
      )
      .join('');
    expect(order).toBe('cps');
  });

  it('lists named switches in Switch history, links Activity, and warns when the plan looks too small', async () => {
    setup({ limits: { cpu: 200, memory: 1024, swap: 0, disk: 10240 } });
    const meta = JSON.parse(META['/instances/survival/.h0/instance.json'] as string);
    msw.use(
      http.get('*/api/client/servers/:id/files/contents', ({ request }) => {
        const f = new URL(request.url).searchParams.get('file') ?? '';
        if (f === '/.h0/active') return HttpResponse.text('survival\n');
        if (f === '/instances/survival/.h0/instance.json')
          return HttpResponse.text(
            JSON.stringify({
              ...meta,
              switches: [{ at: '2026-11-10T00:00:00Z', by: 'alex', from: 'Skyblock' }],
            }),
          );
        if (META[f]) return HttpResponse.text(META[f] as string);
        return HttpResponse.json({ errors: ['not found'] }, { status: 404 });
      }),
    );
    renderApp('/servers/a4ed0a21/instances');
    expect(await screen.findByText('by alex · from Skyblock', {}, T)).toBeInTheDocument();
    const side = screen.getByRole('heading', { name: 'Switch history' }).parentElement as HTMLElement;
    expect(within(side).getByRole('link', { name: 'Activity' })).toHaveAttribute(
      'href',
      '/servers/a4ed0a21/activity',
    );
    // Skyblock: Purpur 1.21.4 with 2 plugins needs about 2 GiB; the plan has 1
    expect(await screen.findByText('Needs 2 GiB, plan has 1', {}, T)).toBeInTheDocument();
  });

  it('imports a folder over SFTP: no zip needed, the new folder is made and the SFTP login shown', async () => {
    const calls = setup({ sftp_host: 'node1.example.com', sftp_port: 2022 });
    msw.use(
      http.get('https://mcjars.app/api/v2/types', () =>
        HttpResponse.json({
          success: true,
          types: { recommended: { PAPER: { name: 'Paper', categories: ['plugins'] } } },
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
              builds: 1,
              created: '2024-12-03',
              latest: { id: 5 },
            },
          },
        }),
      ),
      http.get('https://mcjars.app/api/v2/builds/PAPER/:ver', () =>
        HttpResponse.json({
          success: true,
          builds: [{ id: 5, name: '#5', buildNumber: 5, created: '2024-12-01' }],
        }),
      ),
      http.get('https://mcjars.app/api/v1/build/5', () =>
        HttpResponse.json({
          success: true,
          build: {
            id: 5,
            name: '#5',
            type: 'PAPER',
            versionId: '1.21.4',
            java: 21,
            installation: [
              [{ type: 'download', url: 'https://api.papermc.io/x.jar', file: 'server.jar', size: 1 }],
            ],
          },
        }),
      ),
      http.post('*/api/client/servers/:id/files/pull', () => HttpResponse.json({})),
    );
    renderApp('/servers/a4ed0a21/instances');
    await userEvent.click(
      (await screen.findAllByRole('button', { name: /New instance/ }, T))[0] as HTMLElement,
    );
    const dlg = await screen.findByRole('dialog', { name: 'New instance' });
    await userEvent.click(within(dlg).getByRole('radio', { name: /Import/ }));
    await userEvent.click(await within(dlg).findByRole('radio', { name: 'A folder over SFTP' }, T));
    expect(within(dlg).getByText('steve.a4ed0a21')).toBeInTheDocument();
    expect(within(dlg).getByText('sftp://node1.example.com:2022')).toBeInTheDocument();
    const cont = within(dlg).getByRole('button', { name: 'Continue' });
    await waitFor(() => expect(cont).not.toBeDisabled(), T);
    await userEvent.click(cont);
    await userEvent.type(within(dlg).getByRole('textbox', { name: 'Instance name' }), 'Old world');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Continue' }));
    expect(
      within(dlg).getByText('Then you upload your server folder into /instances/old-world/ over SFTP'),
    ).toBeInTheDocument();
    await userEvent.click(within(dlg).getByRole('button', { name: 'Create instance' }));
    await waitFor(
      () =>
        expect(
          calls.some((c) =>
            decodeURIComponent(c.path).includes('file=/instances/old-world/.h0/instance.json'),
          ),
        ).toBe(true),
      T,
    );
    const meta = calls
      .filter((c) => decodeURIComponent(c.path).includes('file=/instances/old-world/.h0/instance.json'))
      .at(-1)?.body as Record<string, unknown>;
    expect(meta.origin).toBe('imported over SFTP');
    expect(calls.some((c) => c.path.includes('/settings/reinstall'))).toBe(false);
  });

  it('imports a zip: Continue waits for the zip, nothing is copied, and Review says what happens', async () => {
    setup();
    msw.use(
      http.get('https://mcjars.app/api/v2/types', () =>
        HttpResponse.json({
          success: true,
          types: { recommended: { PAPER: { name: 'Paper', categories: ['plugins'] } } },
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
              builds: 1,
              created: '2024-12-03',
              latest: { id: 5 },
            },
          },
        }),
      ),
      http.get('https://mcjars.app/api/v2/builds/PAPER/:ver', () =>
        HttpResponse.json({
          success: true,
          builds: [{ id: 5, name: '#5', buildNumber: 5, created: '2024-12-01' }],
        }),
      ),
    );
    renderApp('/servers/a4ed0a21/instances');
    await userEvent.click(
      (await screen.findAllByRole('button', { name: /New instance/ }, T))[0] as HTMLElement,
    );
    const dlg = await screen.findByRole('dialog', { name: 'New instance' });
    await userEvent.click(within(dlg).getByRole('radio', { name: /Import/ }));
    await waitFor(
      () => expect(within(dlg).getByRole('combobox', { name: 'Build' })).toHaveTextContent('#5'),
      T,
    );
    const cont = within(dlg).getByRole('button', { name: 'Continue' });
    expect(cont).toBeDisabled();
    await userEvent.upload(
      within(dlg).getByLabelText('Zip to import'),
      new File(['PK'], 'my-old-server.zip', { type: 'application/zip' }),
    );
    expect(within(dlg).getByText('my-old-server.zip')).toBeInTheDocument();
    await waitFor(() => expect(cont).not.toBeDisabled(), T);
    await userEvent.click(cont);
    expect(within(dlg).queryByText(/Copy from/)).toBeNull();
    await userEvent.type(within(dlg).getByRole('textbox', { name: 'Instance name' }), 'Old world');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Continue' }));
    expect(within(dlg).getByText(/my-old-server\.zip ·/)).toBeInTheDocument();
    expect(
      within(dlg).getByText('Upload my-old-server.zip and unpack it into the folder'),
    ).toBeInTheDocument();
    expect(within(dlg).getByText('Nothing, the zip brings its own')).toBeInTheDocument();
  });

  it.each([false, true])(
    'starts an instance from a preset (deep link: %s): MCJars software first, then the preset as a job',
    async (deepLink) => {
      const calls = setup();
      const rec = async (request: Request) => {
        const u = new URL(request.url);
        calls.push({ method: request.method, path: u.pathname, body: await request.json() });
        return null;
      };
      const card = {
        id: 'p1',
        slug: 'skyblock-classic',
        name: 'Skyblock Classic',
        summary: 'One island and a shop.',
        tags: [],
        kind: 'preset',
        software: 'paper',
        version: '1.21.4',
        publisher: { uuid: 'u1', name: 'steve', verified: true },
        downloads: 2100,
        rating: { avg: null, count: 0 },
        health: null,
        verified_build: true,
        cover_url: null,
        updated_at: '2026-11-01T00:00:00Z',
      };
      msw.use(
        http.get('https://mcjars.app/api/v2/types', () =>
          HttpResponse.json({
            success: true,
            types: { recommended: { PAPER: { name: 'Paper', categories: ['plugins'] } } },
          }),
        ),
        http.get('https://mcjars.app/api/v2/builds/PAPER', () =>
          HttpResponse.json({
            success: true,
            builds: {
              '1.21.4': { type: 'RELEASE', java: 21, created: '2024-12-03T00:00:00', latest: { id: 9 } },
              '1.21.10': { type: 'RELEASE', java: 21, created: '2025-10-07T00:00:00', latest: { id: 10 } },
            },
          }),
        ),
        http.get('https://mcjars.app/api/v2/builds/PAPER/:ver', ({ params }) =>
          HttpResponse.json({
            success: true,
            builds: [{ id: params.ver === '1.21.4' ? 232 : 50, name: '#232', buildNumber: 232 }],
          }),
        ),
        http.get('https://mcjars.app/api/v1/build/232', () =>
          HttpResponse.json({
            success: true,
            build: {
              id: 232,
              name: '#232',
              versionId: '1.21.4',
              installation: [
                [{ type: 'download', url: 'https://fill-data.papermc.io/p.jar', file: 'server.jar' }],
              ],
            },
          }),
        ),
        http.get('*/api/client/h0rizon/market/presets', () =>
          HttpResponse.json({ presets: deepLink ? [] : [card], total: deepLink ? 0 : 1 }),
        ),
        http.get('*/api/client/h0rizon/market/presets/skyblock-classic', () =>
          HttpResponse.json({ preset: card }),
        ),
        http.post('*/api/client/servers/:id/files/pull', async ({ request }) => {
          await rec(request);
          return HttpResponse.json({});
        }),
        http.post('*/api/client/servers/:id/h0rizon/market/presets/plan', async ({ request }) => {
          await rec(request);
          return HttpResponse.json({
            plan: {
              sha256: 'abc',
              blocked: null,
              items: [],
              ops: [],
              warnings: [],
              conflicts: [],
              summary: { adds: 3 },
            },
            diff: {},
          });
        }),
        http.post('*/api/client/servers/:id/h0rizon/market/jobs', async ({ request }) => {
          await rec(request);
          return HttpResponse.json({ job: { id: 'j1', state: 'succeeded' } });
        }),
      );
      renderApp(
        deepLink ? '/servers/a4ed0a21/instances?preset=skyblock-classic' : '/servers/a4ed0a21/instances',
      );
      if (!deepLink)
        await userEvent.click(
          (await screen.findAllByRole('button', { name: /New instance/ }, T))[0] as HTMLElement,
        );
      const dlg = await screen.findByRole('dialog', { name: 'New instance' });
      if (!deepLink) {
        await userEvent.click(within(dlg).getByRole('radio', { name: /A preset/ }));
        await userEvent.click(await within(dlg).findByRole('radio', { name: /Skyblock Classic/ }, T));
      } else {
        await waitFor(
          () =>
            expect(within(dlg).getByRole('radio', { name: /Skyblock Classic/ })).toHaveAttribute(
              'aria-checked',
              'true',
            ),
          T,
        );
      }
      const cont = within(dlg).getByRole('button', { name: 'Continue' });
      await waitFor(() => expect(cont).not.toBeDisabled(), T);
      await userEvent.click(cont);
      // the preset's name is suggested
      expect(within(dlg).getByRole('textbox', { name: 'Instance name' })).toHaveValue('Skyblock Classic');
      await userEvent.click(within(dlg).getByRole('button', { name: 'Continue' }));
      expect(within(dlg).getByText(/Skyblock Classic · by steve/)).toBeInTheDocument();
      await userEvent.click(within(dlg).getByRole('button', { name: 'Create instance' }));
      await waitFor(() => expect(calls.some((c) => c.path.endsWith('/market/jobs'))).toBe(true), T);
      const order = calls
        .map((c) =>
          c.path.endsWith('/files/pull')
            ? 'p'
            : c.path.endsWith('/presets/plan')
              ? 'l'
              : c.path.endsWith('/jobs')
                ? 'j'
                : '',
        )
        .join('');
      expect(order).toBe('plj');
      // the preset's own version, not the newest
      expect(calls.find((c) => c.path.endsWith('/files/pull'))?.body).toMatchObject({
        root: '/instances/skyblock-classic',
      });
      expect(calls.find((c) => c.path.endsWith('/presets/plan'))?.body).toMatchObject({
        preset: 'skyblock-classic',
        mode: 'replace',
        target: 'skyblock-classic',
      });
      expect(calls.find((c) => c.path.endsWith('/market/jobs'))?.body).toMatchObject({
        plan_sha256: 'abc',
        confirm: { accept_destructive: true, typed: 'Skyblock Classic' },
      });
    },
  );

  it('explains instances on a server without the H0rizon egg', async () => {
    setup({ startup: 'java -jar server.jar' });
    renderApp('/servers/a4ed0a21/instances');
    expect(await screen.findByText('This server runs one setup', {}, T)).toBeInTheDocument();
  });
});
