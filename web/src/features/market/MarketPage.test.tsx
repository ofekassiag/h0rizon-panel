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
    http.get('https://api.spiget.org/v2/search/resources/:q', () => HttpResponse.json([])),
    http.get('*/api/client/servers/:id/h0rizon/market/jobs/:job', ({ params }) =>
      HttpResponse.json({
        job: {
          id: params.job,
          kind: 'install',
          state: 'succeeded',
          step: 1,
          total: 1,
          created_at: '',
          updated_at: '',
          can_cancel: false,
          can_rollback: false,
        },
      }),
    ),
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
    http.get('*/api/client/h0rizon/market/categories', () =>
      HttpResponse.json({
        categories: [
          {
            id: 'plugin',
            label: 'Plugins',
            description: '',
            providers: ['modrinth', 'hangar'],
            install: 'supported',
          },
          { id: 'world', label: 'Worlds', description: '', providers: [], install: 'supported' },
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
    expect(
      screen.getByRole('button', { name: /for survival-smp.*change where to install/i }),
    ).toBeInTheDocument();
    // Discover has no table of its own (D-046): the Browse tab opens on the kind that fits the server
    await userEvent.click(screen.getByRole('button', { name: 'Browse' }));
    expect(await screen.findByRole('link', { name: 'LuckPerms' }, T)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Plugins/, pressed: true })).toBeInTheDocument();
  });

  it('ranks Trending this week in the Minecraft face and switches kind', async () => {
    setup();
    const asked: string[] = [];
    msw.use(
      http.get('*/api/client/h0rizon/market/home', ({ request }) => {
        const c = new URL(request.url).searchParams.get('category') ?? '';
        asked.push(c);
        return HttpResponse.json({
          sections: [
            {
              id: 'trending',
              title: 'Trending',
              items: [
                hit({ project_id: `${c}-a`, slug: `${c}-a`, title: `Top ${c}` }),
                hit({ project_id: `${c}-b`, slug: `${c}-b`, title: `Next ${c}` }),
              ],
            },
          ],
        });
      }),
    );
    renderApp('/market');
    const trend = await screen.findByRole('region', { name: 'Trending this week' }, T);
    // All: plugins, mods and modpacks taken in turn, numbered from 1
    await waitFor(() => expect(within(trend).getAllByRole('listitem')).toHaveLength(6), T);
    const first = within(trend).getAllByRole('listitem')[0] as HTMLElement;
    expect(within(first).getByText('1')).toHaveClass('mf-rank');
    expect(within(first).getByText('Top plugin')).toBeInTheDocument();
    await userEvent.click(within(trend).getByRole('button', { name: 'Mods' }));
    await waitFor(() => expect(within(trend).getAllByRole('listitem')).toHaveLength(2), T);
    expect(within(trend).getByText('Top mod')).toBeInTheDocument();
    expect(within(trend).getByRole('button', { name: 'Mods' })).toHaveAttribute('aria-pressed', 'true');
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
  it('tracks a running installation and its eventual completion after closing the install dialog', async () => {
    setup();
    let complete = false;
    const job = () => ({
      id: 'job-progress-regression',
      kind: 'install',
      state: complete ? 'succeeded' : 'running',
      step: complete ? 2 : 1,
      total: 2,
      created_at: '',
      updated_at: '',
      can_cancel: !complete,
      can_rollback: complete,
    });
    msw.use(
      http.post('*/api/client/servers/:id/h0rizon/market/jobs', () => HttpResponse.json({ job: job() })),
      http.get('*/api/client/servers/:id/h0rizon/market/jobs/job-progress-regression', () =>
        HttpResponse.json({ job: job() }),
      ),
    );
    renderApp('/market');
    await userEvent.click(await screen.findByRole('button', { name: 'Install EssentialsX' }, T));
    const dlg = await screen.findByRole('dialog', { name: 'Install EssentialsX' });
    await userEvent.click(await within(dlg).findByRole('button', { name: 'Install 2 items' }, T));
    await waitFor(
      () => expect(screen.queryByRole('dialog', { name: 'Install EssentialsX' })).not.toBeInTheDocument(),
      T,
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Installation jobs' }, T));
    const jobs = await screen.findByRole('dialog', { name: 'Installation jobs' });
    expect(within(jobs).getByRole('progressbar', { name: 'Installation progress' })).toHaveAttribute(
      'value',
      '1',
    );
    complete = true;
    await waitFor(() => expect(within(jobs).queryByRole('progressbar')).not.toBeInTheDocument(), T);
    expect(within(jobs).getAllByText(/survival-smp · Complete/).length).toBeGreaterThan(0);
    expect(within(jobs).getAllByText('Restart required').length).toBeGreaterThan(0);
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
    // the Source column is off by default (fused.html's default columns): turn it on as a saved choice would
    localStorage.setItem(
      'h0.market.browse',
      JSON.stringify({ cols: ['verdict', 'jars', 'mc', 'dl', 'rating', 'upd', 'src'] }),
    );
    renderApp('/market?category=plugin');
    // LuckPerms shows once, with the three places it's on
    // the platforms row carries each platform's logo, so its text is split across spans
    const rows = await screen.findAllByTitle('Where it’s published', {}, T);
    expect(rows.map((r) => r.textContent)).toContain('Modrinth · Hangar · SpigotMC');
    expect(screen.getAllByRole('link', { name: 'LuckPerms' })).toHaveLength(1);
    localStorage.removeItem('h0.market.browse');
    expect(await screen.findByText(/^pop4959 ·/, {}, T)).toBeInTheDocument();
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
      screen
        .queryAllByRole('combobox')
        .filter(
          (x) =>
            /search/i.test(x.getAttribute('aria-label') ?? '') &&
            !/versions/i.test(x.getAttribute('aria-label') ?? ''),
        ),
    ).toHaveLength(1);
    // the server runs Paper: its loaders are ticked
    await waitFor(
      () => expect(screen.getByRole('checkbox', { name: 'Paper' })).toHaveAttribute('aria-checked', 'true'),
      T,
    );
    await userEvent.click(screen.getByRole('checkbox', { name: 'Spigot' }));
    await waitFor(() => expect(calls.at(-1)?.path).toContain('loaders=paper%2Cbukkit'), T);
    const before = spiget;
    // Source facet: ticking Modrinth alone leaves SpigotMC out (none ticked = every source)
    await userEvent.click(screen.getByRole('checkbox', { name: 'Modrinth' }));
    // Typing opens live dropdown suggestions without instant-searching Browse; Enter submits to Browse
    const box = screen.getByRole('combobox', { name: 'Search the marketplace' });
    await userEvent.type(box, 'perms');
    const sugg = await screen.findByRole('listbox', { name: 'Search suggestions' }, T);
    expect(await within(sugg).findByText('LuckPerms', {}, T)).toBeInTheDocument();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(calls.at(-1)?.path).toContain('q=perms'), T);
    expect(spiget).toBe(before);
  });

  it('offers Hangar and Spigot matches in the quick search when Modrinth is unavailable', async () => {
    setup();
    msw.use(
      http.get('*/api/client/h0rizon/market/modrinth/search', () =>
        HttpResponse.json({ errors: ['offline'] }, { status: 503 }),
      ),
      http.get('*/api/client/h0rizon/market/hangar/search', () =>
        HttpResponse.json({
          hits: [
            hit({ project_id: 'hangar-only', slug: 'hangar-only', title: 'Hangar only', provider: 'hangar' }),
          ],
          total_hits: 1,
          offset: 0,
        }),
      ),
      http.get('https://api.spiget.org/v2/search/resources/:q', () =>
        HttpResponse.json([
          {
            id: 81534,
            name: 'Spigot only',
            tag: 'Spigot plugin',
            author: { id: 1 },
            downloads: 12,
            testedVersions: ['1.21'],
          },
        ]),
      ),
    );
    renderApp('/market?category=plugin');
    const search = await screen.findByRole('combobox', { name: 'Search the marketplace' }, T);
    await userEvent.type(search, 'only');
    const suggestions = await screen.findByRole('listbox', { name: 'Search suggestions' }, T);
    expect(await within(suggestions).findByText('Hangar only', {}, T)).toBeInTheDocument();
    expect(await within(suggestions).findByText('Spigot only', {}, T)).toBeInTheDocument();
    expect(within(suggestions).getByText(/Some sources are unavailable/)).toBeInTheDocument();
  });

  it('filters by genre: any ticked one matches, and only sources that can filter by it are asked', async () => {
    setup();
    const asked: string[] = [];
    let spiget = 0;
    msw.use(
      http.get('*/api/client/h0rizon/market/categories', () =>
        HttpResponse.json({
          categories: [
            {
              id: 'plugin',
              label: 'Plugins',
              description: '',
              providers: ['modrinth', 'hangar'],
              install: 'supported',
              genres: [
                { id: 'economy', label: 'Economy', providers: ['modrinth', 'hangar'] },
                { id: 'protection', label: 'Protection', providers: ['hangar'] },
              ],
            },
          ],
        }),
      ),
      http.get('*/api/client/h0rizon/market/:provider/search', ({ request, params }) => {
        asked.push(`${params.provider}${new URL(request.url).search}`);
        return HttpResponse.json({
          hits: [hit({ title: `Hit ${params.provider}` })],
          total_hits: 1,
          offset: 0,
        });
      }),
      http.get('https://api.spiget.org/v2/resources', () => {
        spiget++;
        return HttpResponse.json([]);
      }),
    );
    renderApp('/market?category=plugin');
    const filters = await screen.findByRole('complementary', { name: 'Filters' }, T);
    expect(await within(filters).findByText('Category', {}, T)).toBeInTheDocument();
    await waitFor(() => expect(spiget).toBeGreaterThan(0), T);
    await userEvent.click(within(filters).getByRole('checkbox', { name: 'Protection' }));
    // Protection is Hangar-only: Modrinth and SpigotMC aren't asked
    await waitFor(() => expect(asked.at(-1)).toMatch(/^hangar\?.*genres=protection/), T);
    const n = asked.length;
    const s = spiget;
    await userEvent.click(within(filters).getByRole('checkbox', { name: 'Economy' }));
    await waitFor(
      () =>
        expect(
          asked
            .slice(n)
            .filter((a) => a.includes('genres=protection%2Ceconomy'))
            .map((a) => a.split('?')[0]),
        ).toEqual(expect.arrayContaining(['modrinth', 'hangar'])),
      T,
    );
    expect(spiget).toBe(s);
    const active = screen.getByRole('group', { name: 'Active filters' });
    expect(within(active).getByRole('button', { name: /Protection/ })).toBeInTheDocument();
    expect(within(active).getByRole('button', { name: /Economy/ })).toBeInTheDocument();
    // excluding a category drops the rows that carry it and asks the sources nothing new
    const m = asked.length;
    await userEvent.click(within(filters).getByRole('button', { name: 'Exclude Economy' }));
    expect(within(active).queryByRole('button', { name: /^Economy/ })).toBeNull();
    expect(
      await within(active).findByRole('button', { name: /Category is not Economy/ }),
    ).toBeInTheDocument();
    expect(within(filters).getByRole('checkbox', { name: 'Economy' })).toHaveAttribute(
      'aria-checked',
      'mixed',
    );
    // The Protection-only window was already fetched; excluding Economy reuses it and filters locally.
    expect(asked).toHaveLength(m);
  });

  it('browses as a console: Add filter, row details, selection with Compare, cards and columns', async () => {
    setup();
    msw.use(
      http.get('*/api/client/h0rizon/market/modrinth/search', () =>
        HttpResponse.json({
          hits: [
            hit({ project_id: 'big', slug: 'big', title: 'Big One', downloads: 5_000_000 }),
            hit({ project_id: 'small', slug: 'small', title: 'Small One', downloads: 900 }),
          ],
          total_hits: 2,
          offset: 0,
        }),
      ),
      http.get('https://api.spiget.org/v2/resources', () => HttpResponse.json([])),
    );
    renderApp('/market?category=plugin');
    expect(await screen.findByRole('link', { name: 'Small One' }, T)).toBeInTheDocument();
    // Add filter: Downloads ≥ 1M keeps the big one only, as a removable chip
    await userEvent.click(screen.getByRole('button', { name: 'Add filter' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Value' }), '1000000');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Small One' })).toBeNull(), T);
    const bar = screen.getByRole('group', { name: 'Active filters' });
    await userEvent.click(within(bar).getByRole('button', { name: 'Remove filter Downloads' }));
    expect(await screen.findByRole('link', { name: 'Small One' }, T)).toBeInTheDocument();
    // a row opens into where it runs
    await userEvent.click(screen.getByRole('button', { name: 'Details for Big One' }));
    expect(screen.getByText(/^Where it runs/)).toBeInTheDocument();
    // two picked rows: the bulk bar compares them
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select Big One' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select Small One' }));
    const sel = screen.getByRole('region', { name: 'Selection' });
    expect(within(sel).getByText('selected')).toBeInTheDocument();
    await userEvent.click(within(sel).getByRole('button', { name: 'Compare' }));
    expect(await screen.findByRole('heading', { name: 'Compare 2', hidden: true }, T)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Close', hidden: true }));
    // cards instead of the table; the layout is remembered
    await userEvent.click(screen.getByRole('button', { name: 'Cards' }));
    expect(screen.queryByRole('table')).toBeNull();
    expect(JSON.parse(localStorage.getItem('h0.market.browse') ?? '{}').layout).toBe('cards');
    localStorage.removeItem('h0.market.browse');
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
    // opened as a plugin (the item page has Back, not a breadcrumb)
    expect(screen.getByText('Plugin', { selector: '.mf-imeta .mf-chip' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Hangar' }, T)).toBeInTheDocument();
    await waitFor(() => expect(calls.some((c) => c.path.includes('loaders=paper'))).toBe(true), T);
    expect(calls.find((c) => c.path.includes('loaders='))?.path).toContain('category=plugin');
    await userEvent.click(screen.getByRole('tab', { name: /Dependencies/ }));
    expect(await screen.findByRole('link', { name: 'Vault' }, T)).toBeInTheDocument();
    expect(screen.getByText('Required')).toBeInTheDocument();
  });

  it('opens preset details before setup and requires a server that supports instances', async () => {
    setup();
    const card = {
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
    };
    msw.use(
      http.get('*/api/client/h0rizon/market/presets', () => HttpResponse.json({ presets: [card], total: 1 })),
      http.get('*/api/client/h0rizon/market/presets/skyblock-classic', () =>
        HttpResponse.json({
          preset: {
            ...card,
            status: 'published',
            current_version: '1.0',
            body: 'Build an island.',
            gallery: [],
            versions: [],
            manifest: {
              schema: 'h0preset/1',
              name: card.name,
              version: '1.0',
              game: 'minecraft-java',
              software: { id: card.software, version: card.version },
              components: [
                {
                  id: 'plugin',
                  title: 'WorldEdit',
                  category: 'plugin',
                  provider: 'modrinth',
                  project: 'edit',
                  version: '1.0',
                  required: true,
                },
              ],
            },
          },
        }),
      ),
    );
    renderApp('/market');
    const shelf = await screen.findByRole('region', { name: 'Start fresh' }, T);
    expect(within(shelf).getByText(/Works on Paper 1\.21\.4/)).toBeInTheDocument();
    expect(within(shelf).getByText('Preset')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /Presets\s*1/ }, T)).toBeInTheDocument();
    await userEvent.click(within(shelf).getByRole('button', { name: 'View details Skyblock Classic' }));
    expect(await screen.findByRole('heading', { name: /Skyblock Classic/ }, T)).toBeInTheDocument();
    expect(screen.getByText('WorldEdit')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Presets need a server with instances' })).toBeDisabled();
  });

  it('pages preset results and sends kind filters to the catalog', async () => {
    setup();
    const calls: URLSearchParams[] = [];
    msw.use(
      http.get('*/api/client/h0rizon/market/presets', ({ request }) => {
        const p = new URL(request.url).searchParams;
        calls.push(p);
        const offset = Number(p.get('offset') ?? 0);
        return HttpResponse.json({
          presets: [
            {
              id: `p${offset}`,
              slug: `preset-${offset}`,
              name: `Preset ${offset}`,
              summary: '',
              tags: [],
              kind: p.get('kind') || 'preset',
              software: 'paper',
              version: '1.21.4',
              publisher: { uuid: 'u', name: 'steve', verified: true },
              downloads: 0,
              cover_url: null,
            },
          ],
          total: p.get('kind') === 'bundle' ? 1 : 21,
        });
      }),
    );
    renderApp('/market?category=preset');
    expect(await screen.findByRole('button', { name: 'View details Preset 0' }, T)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByRole('button', { name: 'View details Preset 20' }, T)).toBeInTheDocument();
    expect(calls.some((p) => p.get('offset') === '20' && p.get('limit') === '20')).toBe(true);
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Kind' }), 'bundle');
    expect(await screen.findByRole('button', { name: 'View details Preset 0' }, T)).toBeInTheDocument();
    expect(calls.some((p) => p.get('kind') === 'bundle' && p.get('offset') === '0')).toBe(true);
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  });

  it('shows installed projects and versions across servers and filters updates', async () => {
    setup();
    msw.use(
      http.get('*/api/client/h0rizon/market/library', () =>
        HttpResponse.json({
          items: [
            {
              category: 'plugin',
              provider: 'modrinth',
              project_id: 'lp',
              title: 'LuckPerms',
              path: 'plugins/lp.jar',
              version_number: '5.0',
              latest_version_number: '5.1',
              update: true,
              server: 'first',
              server_name: 'First server',
              instance: 'survival',
            },
            {
              category: 'plugin',
              provider: 'modrinth',
              project_id: 'lp',
              title: 'LuckPerms',
              path: 'plugins/lp.jar',
              version_number: '5.1',
              server: 'second',
              server_name: 'Second server',
              instance: null,
            },
          ],
        }),
      ),
    );
    renderApp('/market/library');
    expect(await screen.findByRole('link', { name: 'LuckPerms' }, T)).toBeInTheDocument();
    expect(screen.getByText(/First server › survival · 5.0/)).toBeInTheDocument();
    expect(screen.getByText(/Second server · 5.1/)).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Filter by server' }), 'second');
    expect(screen.queryByText(/First server › survival · 5.0/)).not.toBeInTheDocument();
    expect(screen.getByText(/Second server · 5.1/)).toBeInTheDocument();
  });

  it('votes on a Discover card with the pixel arrows', async () => {
    setup();
    const votes: unknown[] = [];
    const s = (provider: string, project_id: string, my_vote: 1 | -1 | null, score: number) => ({
      provider,
      project_id,
      score,
      up: score,
      down: 0,
      my_vote,
      watchers: 0,
      watching: false,
    });
    msw.use(
      http.get('*/api/client/h0rizon/market/social', ({ request }) => {
        const items = (new URL(request.url).searchParams.get('items') ?? '').split(',');
        return HttpResponse.json({
          items: items.map((x) => {
            const [p, id] = x.split(':');
            return s(p ?? '', id ?? '', null, 41);
          }),
        });
      }),
      http.put('*/api/client/h0rizon/market/:p/projects/:id/vote', async ({ params, request }) => {
        votes.push({ id: params.id, ...((await request.json()) as object) });
        return HttpResponse.json({ social: s(String(params.p), String(params.id), 1, 42) });
      }),
    );
    renderApp('/market');
    const shelf = await screen.findByRole('region', { name: 'Popular for Paper' }, T);
    const up = await within(shelf).findByRole('button', { name: 'Upvote EssentialsX' }, T);
    expect(up).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(up);
    await waitFor(() => expect(votes).toEqual([{ id: 'ess', value: 1 }]), T);
    expect(await within(shelf).findByText('42', {}, T)).toHaveClass('vu');
    expect(within(shelf).getByRole('button', { name: 'Upvote EssentialsX' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('adds the prototype’s Discover sections: top for the software, jars, genres, creators and collections', async () => {
    setup();
    const follows: string[] = [];
    msw.use(
      http.get('*/api/client/h0rizon/market/categories', () =>
        HttpResponse.json({
          categories: [
            {
              id: 'plugin',
              label: 'Plugins',
              description: '',
              providers: ['modrinth'],
              install: 'supported',
              genres: [{ id: 'economy', label: 'Economy', providers: ['modrinth'] }],
            },
          ],
        }),
      ),
      http.get('*/api/client/h0rizon/market/modrinth/authors/:a', ({ params }) =>
        HttpResponse.json({
          author: { id: `id-${params.a}`, name: String(params.a) },
          projects: [hit({ project_id: 'ess', title: 'EssentialsX', downloads: 5000 })],
        }),
      ),
      http.get('*/api/client/h0rizon/market/modrinth/authors/:a/follow', () =>
        HttpResponse.json({ following: false, followers: 3 }),
      ),
      http.put('*/api/client/h0rizon/market/modrinth/authors/:a/follow', ({ params }) => {
        follows.push(String(params.a));
        return HttpResponse.json({ following: true, followers: 4 });
      }),
      http.get('*/api/client/h0rizon/market/collections', () =>
        HttpResponse.json({
          collections: [
            {
              id: 'c1',
              name: 'Staff picks',
              description: 'What we install first.',
              public: true,
              items_count: 2,
              followers: 1,
              owner_name: 'H0rizon',
              mine: false,
            },
          ],
        }),
      ),
    );
    const { router } = renderApp('/market');
    const top = await screen.findByRole('region', { name: 'Top plugins for Paper servers' }, T);
    expect(within(top).getByText('LuckPerms')).toBeInTheDocument();
    const creators = await screen.findByRole('region', { name: 'Creators to follow' }, T);
    // follows are kept by the creator's id from their profile, not the display name
    await userEvent.click(await within(creators).findByRole('button', { name: 'Follow someone' }, T));
    await waitFor(() => expect(follows).toEqual(['id-someone']), T);
    const colls = await screen.findByRole('region', { name: 'Collections' }, T);
    expect(within(colls).getByText('Staff picks')).toBeInTheDocument();
    expect(within(colls).getByText(/2 add-ons · by H0rizon/)).toBeInTheDocument();
    // a jar and a genre open Browse with the filter in the URL
    const jars = screen.getByRole('region', { name: 'Find by server software' });
    await userEvent.click(within(jars).getByRole('button', { name: 'Fabric' }));
    await waitFor(
      () => expect(router.state.location.search).toMatchObject({ category: 'mod', loader: 'fabric' }),
      T,
    );
    await router.navigate({ to: '/market' });
    const genres = await screen.findByRole('region', { name: 'Popular categories' }, T);
    await userEvent.click(within(genres).getByRole('button', { name: 'Economy' }));
    await waitFor(
      () => expect(router.state.location.search).toMatchObject({ category: 'plugin', genre: 'economy' }),
      T,
    );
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
    // the card and About's "Most popular"
    expect(await screen.findAllByText('Skyblock Classic', {}, T)).toHaveLength(2);
    expect(screen.getByRole('button', { name: /Presets/ })).toHaveAttribute('aria-pressed', 'false');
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
  it('keeps Worlds as "soon" while CurseForge has no key', async () => {
    setup();
    let cf = 0;
    msw.use(
      http.get('*/api/client/h0rizon/market/curseforge/search', () => {
        cf++;
        return HttpResponse.json({ error: 'CurseForge is not set up on this panel' }, { status: 409 });
      }),
    );
    renderApp('/market?category=world');
    const pill = await screen.findByRole('button', { name: /Worlds/ }, T);
    expect(pill).toBeDisabled();
    expect(within(pill).getByText('soon')).toBeTruthy();
    // the address falls back to Discover
    expect(await screen.findByRole('heading', { name: 'Popular for Paper' }, T)).toBeInTheDocument();
    // no count or browse search is sent to CurseForge without a key
    expect(cf).toBe(0);
  });

  function worlds(server = { running: false }) {
    const calls = setup();
    const plan = (body: { options?: { replace_world?: boolean; world_name?: string } }) => ({
      plan: {
        sha256: body.options?.replace_world ? 'pr' : 'pn',
        target: { instance: null, root: '/', name: 'survival-smp' },
        summary: { download_bytes: 1, adds: 1, replaces: 0, removes: 0, needs_restart: false },
        restore_point: { kind: body.options?.replace_world ? 'backup' : 'none' },
        ops: [],
        items: [
          {
            category: 'world',
            provider: 'curseforge',
            project_id: '321',
            version_id: 'f1',
            version_number: '1.0',
            title: 'Sky Islands',
            required_by: [],
          },
        ],
        warnings: body.options?.replace_world
          ? [
              {
                code: 'replace_world',
                text: 'The current world (world) is set aside in the restore point and replaced.',
              },
              ...(server.running
                ? [
                    {
                      code: 'server_running',
                      text: 'This replaces or removes files, which can’t happen while the server runs: stop it first, or choose "Apply at next restart".',
                    },
                  ]
                : []),
            ]
          : [
              {
                code: 'world_added',
                text: `The world is added as ${body.options?.world_name ?? 'SkyIslands'}/. Set level-name in server.properties to play it.`,
              },
            ],
        conflicts: [],
        blocked: null,
      },
    });
    msw.use(
      http.get('*/api/client/h0rizon/market/categories', () =>
        HttpResponse.json({
          categories: [
            {
              id: 'world',
              label: 'Worlds',
              description: '',
              providers: ['curseforge'],
              install: 'supported',
            },
          ],
        }),
      ),
      http.get('*/api/client/h0rizon/market/:provider/search', ({ request, params }) => {
        if (params.provider !== 'curseforge') {
          calls.push({
            method: 'GET',
            path: new URL(request.url).pathname + new URL(request.url).search,
            body: null,
          });
          return HttpResponse.json({ hits: [], total_hits: 0, offset: 0 });
        }
        calls.push({
          method: 'GET',
          path: new URL(request.url).pathname + new URL(request.url).search,
          body: null,
        });
        return HttpResponse.json({
          hits: [
            {
              project_id: '321',
              slug: 'sky-islands',
              title: 'Sky Islands',
              description: 'Floating islands.',
              author: 'mapper',
              downloads: 5000,
              categories: [],
              versions: ['1.21.4'],
            },
          ],
          total_hits: 1200,
          offset: 0,
        });
      }),
      http.post('*/api/client/servers/:id/h0rizon/market/plan', async ({ request }) => {
        const body = (await request.json()) as { options?: { replace_world?: boolean; world_name?: string } };
        calls.push({ method: 'POST', path: '/market/plan', body });
        return HttpResponse.json(plan(body));
      }),
    );
    return calls;
  }

  it('browses CurseForge worlds once the key is set and adds one as a new folder', async () => {
    const calls = worlds();
    renderApp('/market');
    const pill = await screen.findByRole('button', { name: /Worlds/ }, T);
    await waitFor(() => expect(pill).toBeEnabled(), T);
    expect(await within(pill).findByText('1.2K', {}, T)).toBeTruthy();
    await userEvent.click(pill);
    // Worlds have no loader (hides redundant "Runs on" column) and CurseForge detail routes use numeric project_id
    const worldLink = await screen.findByRole('link', { name: 'Sky Islands' }, T);
    expect(worldLink).toHaveAttribute('href', expect.stringContaining('/market/curseforge/321'));
    expect(screen.queryByRole('columnheader', { name: 'Runs on' })).not.toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: 'Install Sky Islands' }, T));
    expect(
      calls.some((c) => c.path.startsWith('/api/client/h0rizon/market/curseforge/search?category=world')),
    ).toBe(true);
    // worlds are never asked of Modrinth or Hangar
    expect(calls.some((c) => /market\/(modrinth|hangar)\/search\?category=world/.test(c.path))).toBe(false);
    const dlg = await screen.findByRole('dialog', { name: 'Install Sky Islands' });
    expect(await within(dlg).findByText(/added as SkyIslands\//, {}, T)).toBeInTheDocument();
    const name = within(dlg).getByLabelText('Folder name');
    await userEvent.type(name, '.hidden');
    expect(within(dlg).getByText(/Use letters, digits/)).toBeInTheDocument();
    expect(within(dlg).getByRole('button', { name: 'Install' })).toBeDisabled();
    await userEvent.clear(name);
    await userEvent.type(name, 'sky');
    expect(await within(dlg).findByText(/added as sky\//, {}, T)).toBeInTheDocument();
    await waitFor(() => expect(within(dlg).getByRole('button', { name: 'Install' })).toBeEnabled(), T);
    await userEvent.click(within(dlg).getByRole('button', { name: 'Install' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/market/jobs'))).toBe(true), T);
    expect(calls.filter((c) => c.path === '/market/plan').at(-1)?.body).toMatchObject({
      items: [{ category: 'world', provider: 'curseforge', project_id: '321' }],
      options: { world_name: 'sky' },
    });
    // an invalid name is never sent
    expect(
      calls.some(
        (c) =>
          c.path === '/market/plan' &&
          (c.body as { options: { world_name?: string } }).options.world_name === '.hidden',
      ),
    ).toBe(false);
    expect(calls.find((c) => c.path.endsWith('/market/jobs'))?.body).toMatchObject({
      plan_sha256: 'pn',
      confirm: { accept_destructive: false },
    });
  });

  it('replaces the current world only after the server name is typed', async () => {
    const calls = worlds();
    renderApp('/market?category=world');
    await userEvent.click(await screen.findByRole('button', { name: 'Install Sky Islands' }, T));
    const dlg = await screen.findByRole('dialog', { name: 'Install Sky Islands' });
    await userEvent.click(within(dlg).getByRole('radio', { name: 'Replace the current world' }));
    expect(await within(dlg).findByText(/set aside in the restore point/, {}, T)).toBeInTheDocument();
    const go = within(dlg).getByRole('button', { name: 'Replace world' });
    expect(go).toBeDisabled();
    await userEvent.type(within(dlg).getByLabelText('Type survival-smp to confirm'), 'survival');
    expect(go).toBeDisabled();
    await userEvent.type(within(dlg).getByLabelText('Type survival-smp to confirm'), '-smp');
    await waitFor(() => expect(go).toBeEnabled(), T);
    await userEvent.click(go);
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/market/jobs'))).toBe(true), T);
    expect(calls.filter((c) => c.path === '/market/plan').at(-1)?.body).toMatchObject({
      options: { replace_world: true },
    });
    expect(calls.find((c) => c.path.endsWith('/market/jobs'))?.body).toMatchObject({
      plan_sha256: 'pr',
      confirm: { accept_destructive: true, typed: 'survival-smp' },
    });
  });

  it('waits for the server to stop before a world can be replaced', async () => {
    const state = { running: true };
    const calls = worlds(state);
    renderApp('/market?category=world');
    await userEvent.click(await screen.findByRole('button', { name: 'Install Sky Islands' }, T));
    const dlg = await screen.findByRole('dialog', { name: 'Install Sky Islands' });
    await userEvent.click(within(dlg).getByRole('radio', { name: 'Replace the current world' }));
    expect(await within(dlg).findByText('Stop the server first', {}, T)).toBeInTheDocument();
    // the engine's own note offers "Apply at next restart", which this dialog doesn't have
    expect(within(dlg).queryByText(/Apply at next restart/)).toBeNull();
    await userEvent.type(within(dlg).getByLabelText('Type survival-smp to confirm'), 'survival-smp');
    const go = within(dlg).getByRole('button', { name: 'Replace world' });
    expect(go).toBeDisabled();
    state.running = false;
    await waitFor(() => expect(go).toBeEnabled(), { timeout: 9000 });
    expect(within(dlg).queryByText('Stop the server first')).toBeNull();
    expect(calls.some((c) => c.path.endsWith('/market/jobs'))).toBe(false);
  });
});
