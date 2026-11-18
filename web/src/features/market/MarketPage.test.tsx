import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server, settings, user } from '@/test/fixtures';
import { server as msw } from '@/test/msw';
import { renderApp } from '@/test/render';

const T = { timeout: 5000 };
const hit = (o: Record<string, unknown>) => ({
  project_id: 'x',
  slug: 'x',
  title: 'X',
  description: 'Does things.',
  author: 'someone',
  downloads: 1000,
  categories: ['paper', 'utility'],
  versions: ['1.21.4'],
  provider: 'modrinth',
  ...o,
});

function setup() {
  const calls: { method: string; path: string; body: unknown }[] = [];
  const rec =
    (resp: Record<string, unknown>) =>
    async ({ request }: { request: Request }) => {
      const u = new URL(request.url);
      const text = await request.text();
      calls.push({
        method: request.method,
        path: `${u.pathname}${u.search}`,
        body: text ? JSON.parse(text) : null,
      });
      return HttpResponse.json(resp);
    };
  msw.use(
    http.get('*/api/settings', () => HttpResponse.json(settings)),
    http.get('*/api/client/account', () => HttpResponse.json({ user })),
    http.get('*/api/announcements', () => HttpResponse.json({ announcements: [] })),
    http.get('*/api/client/servers', () =>
      HttpResponse.json({ servers: { total: 1, per_page: 100, page: 1, data: [server()] } }),
    ),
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
    http.get('*/api/client/h0rizon/market/home', () =>
      HttpResponse.json({
        sections: [
          {
            id: 'featured',
            title: 'Popular for Paper',
            items: [
              hit({ project_id: 'ess', slug: 'essentialsx', title: 'EssentialsX' }),
              hit({ project_id: 'sod', title: 'Sodium', categories: ['fabric'] }),
            ],
          },
        ],
      }),
    ),
    http.get('*/api/client/h0rizon/market/modrinth/search', ({ request }) => {
      const q = new URL(request.url).searchParams;
      return HttpResponse.json({
        hits: [hit({ project_id: 'lp', slug: 'luckperms', title: `LuckPerms ${q.get('q') ?? ''}`.trim() })],
        total_hits: 1,
        offset: 0,
      });
    }),
    http.post(
      '*/api/client/servers/:id/h0rizon/market/plan',
      rec({
        plan: {
          sha256: 'p1',
          target: { instance: null, root: '/' },
          summary: { download_bytes: 1, adds: 2, replaces: 0, removes: 0, needs_restart: true },
          restore_point: { kind: 'snapshot' },
          ops: [],
          items: [
            {
              category: 'plugin',
              provider: 'modrinth',
              project_id: 'ess',
              version_id: 'v',
              version_number: '2.21.0',
              title: 'EssentialsX',
              required_by: [],
            },
            {
              category: 'plugin',
              provider: 'modrinth',
              project_id: 'vault',
              version_id: 'v2',
              version_number: '1.7.3',
              title: 'Vault',
              required_by: ['ess'],
            },
          ],
          warnings: [],
          conflicts: [],
          blocked: null,
        },
      }),
    ),
    http.post(
      '*/api/client/servers/:id/h0rizon/market/jobs',
      rec({
        job: {
          id: 'j',
          state: 'succeeded',
          step: 1,
          total: 1,
          created_at: '',
          updated_at: '',
          can_cancel: false,
          can_rollback: true,
        },
      }),
    ),
  );
  return calls;
}

describe('Marketplace', { timeout: 20_000 }, () => {
  it('shows the featured shelf with verdicts and browses with filters for the target', async () => {
    setup();
    renderApp('/market');
    expect(await screen.findByRole('heading', { name: 'Popular for Paper' }, T)).toBeInTheDocument();
    expect(await screen.findByText('Fabric only', {}, T)).toBeInTheDocument();
    expect(screen.getAllByText('Works on 1.21.4').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /Install into survival-smp/ })).toBeInTheDocument();
    expect(await screen.findByText('LuckPerms', {}, T)).toBeInTheDocument();
  });

  it('installs with its dependency through a plan and a job', async () => {
    const calls = setup();
    renderApp('/market');
    await userEvent.click(await screen.findByRole('button', { name: 'Install EssentialsX' }, T));
    const dlg = await screen.findByRole('dialog', { name: 'Install EssentialsX' });
    expect(await within(dlg).findByText('Needs 1 dependency', {}, T)).toBeInTheDocument();
    expect(within(dlg).getByText('Vault')).toBeInTheDocument();
    await userEvent.click(within(dlg).getByRole('button', { name: 'Install 2 items' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/market/jobs'))).toBe(true), T);
    expect(calls.find((c) => c.path.endsWith('/market/plan'))?.body).toMatchObject({
      target: null,
      items: [{ category: 'plugin', provider: 'modrinth', project_id: 'ess' }],
    });
    expect(calls.find((c) => c.path.endsWith('/market/jobs'))?.body).toMatchObject({ plan_sha256: 'p1' });
  });
  it('merges a plugin across Modrinth, Hangar and SpigotMC and installs a SpigotMC-only one directly', async () => {
    const calls = setup();
    msw.use(
      http.get('*/api/client/h0rizon/market/hangar/search', () =>
        HttpResponse.json({
          hits: [
            hit({
              project_id: 'h-lp',
              slug: 'LuckPerms',
              title: 'LuckPerms',
              author: 'Someone',
              downloads: 500,
            }),
          ],
          total_hits: 1,
        }),
      ),
      http.get('https://api.spiget.org/v2/resources', () =>
        HttpResponse.json(
          [
            {
              id: 28140,
              name: 'LuckPerms',
              tag: 'Perms',
              downloads: 2000,
              testedVersions: ['1.21'],
              author: { id: 1 },
            },
            {
              id: 81534,
              name: 'Chunky',
              tag: 'Pre-generates chunks',
              downloads: 650,
              testedVersions: ['1.21'],
              author: { id: 2 },
            },
          ],
          { headers: { 'x-page-count': '1' } },
        ),
      ),
      http.get('https://api.spiget.org/v2/authors/2', () => HttpResponse.json({ name: 'pop4959' })),
      http.get('https://api.spiget.org/v2/authors/1', () => HttpResponse.json({ name: 'Luck' })),
      http.post('*/api/client/servers/:id/files/create-directory', () => HttpResponse.json({})),
      http.post('*/api/client/servers/:id/files/pull', async ({ request }) => {
        calls.push({ method: 'POST', path: '/files/pull', body: await request.json() });
        return HttpResponse.json({});
      }),
    );
    renderApp('/market?category=plugin');
    // LuckPerms shows once, with the three places it's on
    // the platforms row carries each platform's logo, so its text is split across spans
    const rows = await screen.findAllByTitle('Where it’s published', {}, T);
    expect(rows.map((r) => r.textContent)).toContain('Modrinth · Hangar · SpigotMC');
    expect(screen.getAllByRole('link', { name: 'LuckPerms' })).toHaveLength(1);
    expect(await screen.findByText('by pop4959', {}, T)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Install Chunky' }));
    const dlg = await screen.findByRole('dialog', { name: 'Install Chunky' });
    expect(within(dlg).getByText('plugins/Chunky.jar')).toBeInTheDocument();
    await userEvent.click(within(dlg).getByRole('button', { name: 'Install' }));
    await waitFor(() => expect(calls.some((c) => c.path === '/files/pull')).toBe(true), T);
    expect(calls.find((c) => c.path === '/files/pull')?.body).toEqual({
      root: '/plugins',
      url: 'https://api.spiget.org/v2/resources/81534/download',
      name: 'Chunky.jar',
      foreground: true,
    });
  });

  it('uses one search box and filters by loader and platform', async () => {
    const calls = setup();
    let spiget = 0;
    msw.use(
      http.get('*/api/client/h0rizon/market/modrinth/search', ({ request }) => {
        calls.push({ method: 'GET', path: new URL(request.url).search, body: null });
        return HttpResponse.json({ hits: [hit({ title: 'LuckPerms' })], total_hits: 1, offset: 0 });
      }),
      http.get('https://api.spiget.org/v2/resources', () => {
        spiget++;
        return HttpResponse.json([]);
      }),
    );
    renderApp('/market?category=plugin');
    expect(await screen.findByText('LuckPerms', {}, T)).toBeInTheDocument();
    expect(
      screen.queryAllByRole('textbox').filter((x) => /search/i.test(x.getAttribute('aria-label') ?? '')),
    ).toHaveLength(1);
    // the server runs Paper: its loaders are ticked
    await waitFor(
      () => expect(screen.getByRole('checkbox', { name: 'Paper' })).toHaveAttribute('aria-checked', 'true'),
      T,
    );
    await userEvent.click(screen.getByRole('checkbox', { name: 'Spigot' }));
    await waitFor(() => expect(calls.at(-1)?.path).toContain('loaders=paper%2Cbukkit'), T);
    const before = spiget;
    await userEvent.click(screen.getByRole('checkbox', { name: 'SpigotMC' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Search the marketplace' }), 'perms');
    await waitFor(() => expect(calls.at(-1)?.path).toContain('q=perms'), T);
    expect(spiget).toBe(before);
  });

  it('opens a mod-and-plugin project as a plugin: Paper versions, every platform, named dependencies', async () => {
    const calls = setup();
    msw.use(
      http.get('*/api/client/h0rizon/market/modrinth/projects/svc', () =>
        HttpResponse.json({
          project_id: 'svc',
          slug: 'svc',
          title: 'Simple Voice Chat',
          description: 'Voice chat',
          body: '[Modrinth](https://m)\n|\n[Discord](https://d)\n\n# Simple Voice Chat\n\nTalk to people.\n\n## Downloads\n\n- [Fabric](https://f)',
          body_format: 'markdown',
          authors: [{ id: 'a', name: 'henkelmax' }],
          downloads: 10,
          loaders: ['fabric', 'paper', 'bukkit'],
          categories: ['social'],
          game_versions: ['1.21.4'],
          gallery: [],
          links: {},
          category: 'mod',
        }),
      ),
      http.get('*/api/client/h0rizon/market/modrinth/projects/svc/versions', ({ request }) => {
        calls.push({ method: 'GET', path: new URL(request.url).search, body: null });
        return HttpResponse.json({
          versions: [
            {
              id: 'v1',
              name: 'v1',
              version_number: 'bukkit-2.6.6',
              version_type: 'release',
              game_versions: ['1.21.4'],
              loaders: ['paper'],
              files: [{ url: 'https://cdn.modrinth.com/x.jar', filename: 'x.jar', primary: true }],
              dependencies: [{ project_id: 'vault', dependency_type: 'required' }],
            },
          ],
        });
      }),
      http.get('*/api/client/h0rizon/market/modrinth/projects/vault', () =>
        HttpResponse.json({
          project_id: 'vault',
          slug: 'vault',
          title: 'Vault',
          authors: [],
          gallery: [],
          loaders: [],
          categories: [],
          game_versions: [],
          links: {},
          body: '',
          downloads: 1,
        }),
      ),
      http.get('*/api/client/h0rizon/market/hangar/search', () =>
        HttpResponse.json({
          hits: [
            hit({
              project_id: 'h',
              slug: 'SimpleVoiceChat',
              title: 'Simple Voice Chat',
              author: 'henkelmax',
            }),
          ],
          total_hits: 1,
        }),
      ),
      http.get('https://api.spiget.org/v2/search/resources/:q', () => HttpResponse.json([])),
    );
    renderApp('/market/modrinth/svc?category=plugin');
    expect(await screen.findByText('Talk to people.', {}, T)).toBeInTheDocument();
    expect(screen.queryByText('Discord')).not.toBeInTheDocument();
    expect(screen.queryByText('Downloads')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Plugins' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Hangar' }, T)).toBeInTheDocument();
    await waitFor(() => expect(calls.some((c) => c.path.includes('loaders=paper'))).toBe(true), T);
    expect(calls.find((c) => c.path.includes('loaders='))?.path).toContain('category=plugin');
    await userEvent.click(screen.getByRole('tab', { name: /Dependencies/ }));
    expect(await screen.findByRole('link', { name: 'Vault' }, T)).toBeInTheDocument();
    expect(screen.getByText('Required')).toBeInTheDocument();
  });

  it('shows server presets and opens New instance on one', async () => {
    setup();
    msw.use(
      http.get('*/api/client/h0rizon/market/presets', () =>
        HttpResponse.json({
          presets: [
            {
              id: 'p1',
              slug: 'skyblock-classic',
              name: 'Skyblock Classic',
              summary: '9 plugins and a world',
              tags: [],
              kind: 'preset',
              software: 'paper',
              version: '1.21.4',
              publisher: { uuid: 'u', name: 'steve', verified: true },
              downloads: 2100,
              rating: { avg: null, count: 0 },
              health: null,
              verified_build: true,
              cover_url: null,
              updated_at: '',
            },
          ],
          total: 1,
        }),
      ),
    );
    renderApp('/market');
    const shelf = await screen.findByRole('region', { name: 'Server presets' }, T);
    expect(within(shelf).getByText('Works on Paper 1.21.4')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /Presets\s*1/ }, T)).toBeInTheDocument();
    // this target has no instances, so the preset can't be set up here
    await userEvent.click(
      within(shelf).getAllByRole('button', { name: 'View Skyblock Classic' })[0] as HTMLElement,
    );
    expect(await screen.findByText('Presets need a server with instances', {}, T)).toBeInTheDocument();
  });

  it('wears admin badges, marks official presets and follows the home layout', async () => {
    setup();
    msw.use(
      http.get('*/api/client/h0rizon/market/badges', () =>
        HttpResponse.json({
          badges: [{ slug: 'staff-pick', name: 'Staff pick', color: 'accent', icon: 'star' }],
          on: { 'modrinth:ess': ['staff-pick'] },
        }),
      ),
      http.get('*/api/client/h0rizon/market/layout', () =>
        HttpResponse.json({
          layout: {
            hero: { off: true },
            shelves: [
              { kind: 'presets', title: 'Whole servers' },
              { kind: 'featured', title: 'Our picks' },
            ],
          },
        }),
      ),
      http.get('*/api/client/h0rizon/market/presets', () =>
        HttpResponse.json({
          presets: [
            {
              id: 'p1',
              slug: 'skyblock-classic',
              name: 'Skyblock Classic',
              summary: '',
              tags: [],
              kind: 'preset',
              software: 'paper',
              version: '1.21.4',
              publisher: { uuid: 'u', name: 'admin', verified: true },
              downloads: 1,
              rating: { avg: null, count: 0 },
              health: null,
              verified_build: true,
              official: true,
              cover_url: null,
              updated_at: '',
            },
          ],
          total: 1,
        }),
      ),
    );
    renderApp('/market');
    const picks = await screen.findByRole('region', { name: 'Our picks' }, T);
    expect(within(picks).getByText('Staff pick')).toBeInTheDocument();
    const presets = await screen.findByRole('region', { name: 'Whole servers' }, T);
    expect(within(presets).getByText('Official')).toBeInTheDocument();
    // presets come first, and the slideshow is off
    expect(presets.compareDocumentPosition(picks) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Featured' })).toBeNull();
  });

  it('shows your creator profile from the account menu and edits it in place', async () => {
    const calls = setup();
    msw.use(
      http.get('*/api/client/h0rizon/market/publishers/u-1', () =>
        HttpResponse.json({
          publisher: { uuid: 'u-1', name: 'steve', bio: '', verified: false, joined: '2026-03-01T00:00:00Z' },
          presets: [
            {
              id: 'p1',
              slug: 'skyblock',
              name: 'Skyblock Classic',
              summary: 'One island and a shop.',
              downloads: 2100,
              updated_at: '2026-11-01T00:00:00Z',
            },
          ],
        }),
      ),
      http.put('*/api/client/h0rizon/market/publishers/me', async ({ request }) => {
        calls.push({ method: 'PUT', path: new URL(request.url).pathname, body: await request.json() });
        return HttpResponse.json({ publisher: {} });
      }),
    );
    renderApp('/market');
    await userEvent.click(await screen.findByRole('button', { name: /Account: / }, T));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Profile' }, T));
    expect(await screen.findByText('Skyblock Classic', {}, T)).toBeTruthy();
    expect(screen.getByRole('tab', { name: /Presets/ })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
    await userEvent.type(screen.getByLabelText('About you'), 'I build skyblock.');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(
      () =>
        expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({
          display_name: 'steve',
          bio: 'I build skyblock.',
        }),
      T,
    );
  });
});
