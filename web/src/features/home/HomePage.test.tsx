import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http, ws } from 'msw';
import { describe, expect, it } from 'vitest';
import { resources, server, settings, user } from '@/test/fixtures';
import { server as msw } from '@/test/msw';
import { renderApp } from '@/test/render';

function setup(state = 'running', perms = ['*'], announcements: unknown[] = []) {
  const power: unknown[] = [];
  msw.use(
    http.get('*/api/announcements', () => HttpResponse.json({ announcements })),
    http.get('*/api/settings', () => HttpResponse.json(settings)),
    http.get('*/api/client/account', () => HttpResponse.json({ user })),
    http.get('*/api/client/servers', () =>
      HttpResponse.json({
        servers: {
          total: 1,
          per_page: 100,
          page: 1,
          data: [server({ permissions: perms, is_owner: perms[0] === '*' })],
        },
      }),
    ),
    http.get('*/api/client/account/activity', () =>
      HttpResponse.json({ activities: { total: 0, per_page: 4, page: 1, data: [] } }),
    ),
    http.get('*/api/client/servers/:id/resources', () => HttpResponse.json(resources(state))),
    http.post('*/api/client/servers/:id/power', async ({ request, params }) => {
      power.push({ id: params.id, ...((await request.json()) as object) });
      return HttpResponse.json({});
    }),
  );
  return power;
}

describe('Home', () => {
  it('shows admin announcements with Markdown and remembers a dismissal', async () => {
    localStorage.clear();
    setup(
      'running',
      ['*'],
      [
        {
          uuid: '7d1a1c56-0000-4000-8000-000000000001',
          type: 'warning',
          dismissible: true,
          dismissible_end: null,
          title: 'Maintenance tonight',
          title_translations: {},
          content: 'Back at **22:00**. [Status](/status)',
          content_translations: {},
        },
      ],
    );
    renderApp('/');
    const title = await screen.findByText('Maintenance tonight', {}, { timeout: 5000 });
    const box = title.closest('.alert') as HTMLElement;
    expect(within(box).getByText('22:00').tagName).toBe('STRONG');
    expect(within(box).getByRole('link', { name: 'Status' })).toHaveAttribute('href', '/status');
    await userEvent.click(within(box).getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText('Maintenance tonight')).not.toBeInTheDocument();
    expect(localStorage.getItem('h0:ann:7d1a1c56-0000-4000-8000-000000000001')).toBe('null');
  });

  it('lists servers with live status and stops one after a confirm', async () => {
    const power = setup('running');
    renderApp('/');
    const card = (await screen.findAllByRole('link', { name: 'survival-smp' }))
      .map((l) => l.closest('article'))
      .find(Boolean) as HTMLElement;
    await waitFor(() => expect(within(card).getByText('Running')).toBeInTheDocument());
    expect(screen.getByText(/1 of 1 servers online/)).toBeInTheDocument();
    await userEvent.click(within(card).getByRole('button', { name: 'Stop' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Stop server' }));
    await waitFor(() => expect(power).toEqual([{ id: 'a4ed0a21', action: 'stop' }]));
  });

  it('offers Start on a stopped server only with control.start', async () => {
    setup('offline', ['control.stop']);
    renderApp('/');
    const card = (await screen.findAllByRole('link', { name: 'survival-smp' }))
      .map((l) => l.closest('article'))
      .find(Boolean) as HTMLElement;
    await waitFor(() => expect(within(card).getByText('Offline')).toBeInTheDocument());
    expect(within(card).queryByRole('button', { name: 'Start' })).toBeNull();
  });

  it('flags a server near its memory limit and lists it under Needs attention', async () => {
    const r = resources('running');
    setup('running');
    msw.use(
      http.get('*/api/client/servers/:id/resources', () =>
        HttpResponse.json({ resources: { ...r.resources, memory_bytes: 0.95 * 4096 * 1024 * 1024 } }),
      ),
    );
    renderApp('/');
    expect(await screen.findByText(/survival-smp is using 95 % of its memory/)).toBeInTheDocument();
    expect(screen.getByText('Memory at 95 %')).toBeInTheDocument();
  });

  it('shows the person’s server groups as sections and creates a new one', async () => {
    setup('running');
    const a = server({ uuid: 'aaaaaaaa-0000-4000-8000-000000000001', uuid_short: 'aaaaaaaa', name: 'lobby' });
    const b = server({
      uuid: 'bbbbbbbb-0000-4000-8000-000000000002',
      uuid_short: 'bbbbbbbb',
      name: 'survival',
    });
    let posted: unknown;
    msw.use(
      http.get('*/api/client/servers', () =>
        HttpResponse.json({ servers: { total: 2, per_page: 100, page: 1, data: [a, b] } }),
      ),
      http.get('*/api/client/servers/groups', () =>
        HttpResponse.json({
          server_groups: [{ uuid: 'g1', name: 'Network', order: 1, server_order: [a.uuid], created: '' }],
        }),
      ),
      http.post('*/api/client/servers/groups', async ({ request }) => {
        posted = await request.json();
        return HttpResponse.json({ server_group: { uuid: 'g2' } });
      }),
    );
    renderApp('/');
    const net = await screen.findByRole('region', { name: 'Network' }, { timeout: 5000 });
    expect(within(net).getAllByRole('link', { name: 'lobby' }).length).toBeGreaterThan(0);
    const rest = screen.getByRole('region', { name: 'Other servers' });
    expect(within(rest).getAllByRole('link', { name: 'survival' }).length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole('button', { name: 'New group' }));
    const d = await screen.findByRole('dialog', { name: 'New group' });
    await userEvent.type(within(d).getByLabelText('Name'), 'Games');
    await userEvent.click(within(d).getByRole('checkbox', { name: 'survival' }));
    await userEvent.click(within(d).getByRole('button', { name: 'Create group' }));
    await waitFor(() => expect(posted).toEqual({ name: 'Games', server_order: [b.uuid] }));
  });

  it('lists waiting updates across servers and links to Content', async () => {
    setup('running');
    msw.use(
      http.get('*/api/client/servers/:id/h0rizon/market/installed', () =>
        HttpResponse.json({
          channel: 'release',
          items: [
            {
              project_id: 'lp',
              title: 'LuckPerms',
              category: 'plugin',
              provider: 'modrinth',
              version_id: 'v1',
              version_number: '5.4.141',
              path: 'plugins/LuckPerms.jar',
              size: 1,
              origin: 'marketplace',
              installed_at: '2026-11-16T10:00:00Z',
              required_by: [],
              update: true,
              latest_version_number: '5.4.145',
              flag: null,
            },
          ],
          unknown: [],
        }),
      ),
    );
    renderApp('/');
    const ups = await screen.findByRole('region', { name: 'Updates' }, { timeout: 5000 });
    expect(within(ups).getByText('LuckPerms 5.4.141 → 5.4.145')).toBeInTheDocument();
    expect(within(ups).getByRole('link', { name: 'Update LuckPerms' })).toHaveAttribute(
      'href',
      '/servers/a4ed0a21/content',
    );
    expect(screen.getAllByRole('link', { name: 'Marketplace' }).length).toBeGreaterThan(1);
  });

  it('picks an add-on, a preset and a modpack for your software and installs in place', async () => {
    setup('running');
    const hit = (o: Record<string, unknown>) => ({
      project_id: 'x',
      slug: 'x',
      title: 'X',
      description: 'Does things.',
      author: 'someone',
      downloads: 1000,
      categories: ['paper'],
      versions: ['1.21.4'],
      provider: 'modrinth',
      ...o,
    });
    const planned: unknown[] = [];
    msw.use(
      http.get('*/api/client/servers/:id/h0rizon/market/targets', () =>
        HttpResponse.json({
          targets: [
            {
              instance: null,
              name: 'survival-smp',
              root: '/',
              software: 'paper',
              version: '1.21.4',
              active: true,
            },
          ],
        }),
      ),
      http.get('*/api/client/h0rizon/market/home', ({ request }) =>
        HttpResponse.json({
          sections: [
            {
              id: 'featured',
              title: 'Popular',
              items:
                new URL(request.url).searchParams.get('category') === 'modpack'
                  ? [hit({ project_id: 'fo', title: 'Fabulously Optimized', categories: ['fabric'] })]
                  : [hit({ project_id: 'wm', title: 'Warp Master' })],
            },
          ],
        }),
      ),
      http.get('*/api/client/h0rizon/market/presets', () =>
        HttpResponse.json({
          presets: [
            {
              id: 'p1',
              slug: 'skyblock-classic',
              name: 'Skyblock Classic',
              summary: 'One island.',
              tags: [],
              kind: 'preset',
              software: 'paper',
              version: '1.21.4',
              publisher: { uuid: 'u', name: 'steve', verified: false },
              downloads: 2100,
              rating: { avg: null, count: 0 },
              health: null,
              verified_build: false,
            },
          ],
        }),
      ),
      http.post('*/api/client/servers/:id/h0rizon/market/plan', async ({ request }) => {
        planned.push(await request.json());
        return HttpResponse.json({ error: 'stop here' }, { status: 409 });
      }),
    );
    renderApp('/');
    const sec = await screen.findByRole('region', { name: 'Picked for your servers' }, { timeout: 5000 });
    await within(sec).findByText('Skyblock Classic');
    expect(within(sec).getByText('Works on Paper 1.21.4')).toBeInTheDocument();
    expect(within(sec).getAllByText('Works on 1.21.4')).toHaveLength(2);
    expect(within(sec).getByText('New Fabric instance')).toBeInTheDocument();
    expect(within(sec).getByRole('link', { name: 'Set up Fabulously Optimized' })).toBeInTheDocument();
    await userEvent.click(within(sec).getByRole('button', { name: 'Install Warp Master' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await waitFor(() => expect(planned.length).toBeGreaterThan(0));
  });

  it('says what a starting server is loading, read from its console', async () => {
    setup('starting');
    const wings = ws.link('wss://wings.test/api/servers/*/ws');
    msw.use(
      http.get('*/api/client/servers/:id/websocket', () =>
        HttpResponse.json({ token: 't', url: 'wss://wings.test/api/servers/a4ed0a21/ws' }),
      ),
      http.get('*/api/client/servers/:id/files/contents', () => HttpResponse.text('max-players=20\n')),
      wings.addEventListener('connection', ({ client }) => {
        client.addEventListener('message', (e) => {
          const f = JSON.parse(String(e.data)) as { event: string };
          if (f.event === 'auth') client.send(JSON.stringify({ event: 'auth success', args: [] }));
          if (f.event === 'send logs')
            for (const l of [
              '[12:00:00] [main/INFO]: Loading Minecraft 1.21.4',
              '[12:00:01] [main/INFO]: Loading 112 mods:',
            ])
              client.send(JSON.stringify({ event: 'console output', args: [l] }));
        });
      }),
    );
    renderApp('/');
    expect(await screen.findByText('Loading 112 mods…', {}, { timeout: 5000 })).toBeInTheDocument();
  });

  it('adds the extension’s plugin errors and crashes to Needs attention', async () => {
    setup('running');
    msw.use(
      http.get('*/api/client/h0rizon/attention', () =>
        HttpResponse.json({
          refresh_secs: 300,
          servers: [
            {
              server_uuid: 'a4ed0a21-0000-0000-0000-000000000000',
              name: 'survival-smp',
              score: 60,
              band: 'fair',
              factors: [
                { key: 'crash', title: 'Crashed twice this week', evidence: 'out of memory', tone: 'warn' },
              ],
              plugin_errors: [{ plugin: 'Shops', kind: 'NullPointerException', count: 12 }],
              calculated_at: '2026-11-18T10:00:00Z',
            },
          ],
        }),
      ),
    );
    renderApp('/');
    expect(await screen.findByText('Plugin error in Shops', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByText('survival-smp · 12 errors · NullPointerException')).toBeInTheDocument();
    expect(screen.getByText('Crashed twice this week')).toBeInTheDocument();
  });

  it('says who shared a server with you', async () => {
    setup('running', ['control.console']);
    msw.use(
      http.get('*/api/client/h0rizon/shared/owners', () =>
        HttpResponse.json({ owners: { 'a4ed0a21-0000-0000-0000-000000000000': { username: 'Alex' } } }),
      ),
    );
    renderApp('/');
    expect(await screen.findByText(/^by Alex · /, {}, { timeout: 5000 })).toBeInTheDocument();
  });

  it('words marketplace installs in Recent activity', async () => {
    setup('running');
    msw.use(
      http.get('*/api/client/servers/:id/activity', () =>
        HttpResponse.json({
          activities: {
            total: 1,
            per_page: 3,
            page: 1,
            data: [
              {
                event: 'h0rizon:market.install',
                data: { title: 'Warp Master', version: '2.4.1', kind: 'plugin', action: 'install' },
                user: { username: 'Alex' },
                impersonator: null,
                is_api: false,
                ip: null,
                created: new Date(Date.now() - 4 * 60_000).toISOString(),
              },
            ],
          },
        }),
      ),
    );
    renderApp('/');
    expect(
      await screen.findByText('Alex installed Warp Master 2.4.1', {}, { timeout: 5000 }),
    ).toBeInTheDocument();
  });

  it('says how many backups a backup schedule keeps in Coming up', async () => {
    setup('running');
    msw.use(
      http.get('*/api/client/servers', () =>
        HttpResponse.json({
          servers: {
            total: 1,
            per_page: 100,
            page: 1,
            data: [server({ feature_limits: { allocations: 1, databases: 0, backups: 3, schedules: 5 } })],
          },
        }),
      ),
      http.get('*/api/client/servers/:id/schedules', () =>
        HttpResponse.json({
          schedules: {
            total: 1,
            per_page: 50,
            page: 1,
            data: [
              {
                uuid: 'nb',
                name: 'Nightly backup',
                enabled: true,
                triggers: [{ type: 'cron', schedule: '0 0 3 * * *' }],
                condition: { type: 'none' },
                last_run: null,
                last_failure: null,
                created: '2026-11-01T00:00:00Z',
              },
            ],
          },
        }),
      ),
      http.get('*/api/client/servers/:id/schedules/:s/steps', () =>
        HttpResponse.json({
          schedule_steps: [
            {
              uuid: 'st1',
              order: 1,
              error: null,
              created: '2026-11-01T00:00:00Z',
              action: { type: 'create_backup', name: 'nightly', foreground: false, ignore_failure: false },
            },
          ],
        }),
      ),
    );
    renderApp('/');
    expect(await screen.findByText(/survival-smp · keeps 3/, {}, { timeout: 5000 })).toBeInTheDocument();
  });

  it('shows the slots of a stopped server from server.properties', async () => {
    setup('offline');
    msw.use(
      http.get('*/api/client/servers/:id/files/contents', ({ request }) =>
        new URL(request.url).searchParams.get('file')?.endsWith('server.properties')
          ? HttpResponse.text('motd=hi\nmax-players=20\n')
          : new HttpResponse(null, { status: 404 }),
      ),
    );
    renderApp('/');
    expect(await screen.findByRole('img', { name: 'Players 0 / 20' }, { timeout: 5000 })).toBeInTheDocument();
  });
});
