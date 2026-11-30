// The in-page Discover editor and the phase 2 layout (D-046): custom sections, hero slides, Trending modes and moves.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server, settings, user } from '@/test/fixtures';
import { server as msw } from '@/test/msw';
import { renderApp } from '@/test/render';

const T = { timeout: 8000 };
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
const pick = (id: string, title: string, o: Record<string, unknown> = {}) => ({
  provider: 'modrinth',
  project_id: id,
  category: 'plugin',
  slug: id,
  title,
  author: 'someone',
  description: `${title} does things.`,
  icon_url: null,
  downloads: 500,
  ...o,
});

/** What the extension returns before an admin saves anything (showcase.rs default_layout). */
const DEFAULT = {
  shelves: ['featured', 'trending', 'popular', 'presets', 'new', 'updated'].map((kind) => ({
    kind,
    hidden: false,
  })),
  hero: { off: false },
  trending: { mode: 'auto', window: 'week', pins: [], manual: [] },
};

function setup({ admin = true, layout = DEFAULT as unknown } = {}) {
  const puts: unknown[] = [];
  msw.use(
    http.get('*/api/settings', () => HttpResponse.json(settings)),
    http.get('*/api/client/account', () => HttpResponse.json({ user: { ...user, admin } })),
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
    http.get('*/api/client/servers/:id/h0rizon/market/installed', () =>
      HttpResponse.json({ items: [], unknown: [] }),
    ),
    http.get('*/api/client/servers/:id/h0rizon/market/recommendations', () =>
      HttpResponse.json({ items: [] }),
    ),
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
    http.get('*/api/client/h0rizon/market/presets', () => HttpResponse.json({ presets: [], total: 0 })),
    http.get('*/api/client/h0rizon/market/badges', () => HttpResponse.json({ badges: [], on: {} })),
    http.get('*/api/client/h0rizon/market/layout', () => HttpResponse.json({ layout })),
    http.get('*/api/client/h0rizon/market/home', ({ request }) => {
      const c = new URL(request.url).searchParams.get('category');
      return HttpResponse.json({
        sections: [
          {
            id: 'popular',
            title: 'Popular',
            items: [hit({ project_id: `${c}-pop`, title: `Popular ${c}` })],
          },
          {
            id: 'trending',
            title: 'Trending',
            items: [
              hit({ project_id: `${c}-up`, title: `Climber ${c}` }),
              hit({ project_id: `${c}-new`, title: `Newcomer ${c}` }),
            ],
            moves: { since: '2026-11-23', places: { [`${c}-up`]: 3 } },
          },
          {
            id: 'trending-month',
            title: 'Trending',
            items: [hit({ project_id: `${c}-m`, title: `Monthly ${c}` })],
            moves: { since: null, places: {} },
          },
        ],
      });
    }),
    http.get('*/api/client/h0rizon/market/modrinth/search', ({ request }) => {
      const q = new URL(request.url).searchParams.get('q') ?? '';
      return HttpResponse.json({
        hits: [hit({ project_id: 'chunky', slug: 'chunky', title: q ? `Chunky ${q}` : 'Chunky' })],
        total_hits: 1,
        offset: 0,
      });
    }),
    http.put('*/api/admin/h0rizon/market/layout', async ({ request }) => {
      const body = await request.json();
      puts.push(body);
      return HttpResponse.json({ layout: body });
    }),
  );
  return puts;
}

describe('Discover editor', { timeout: 30_000 }, () => {
  it('shows the weekly movement on automatic Trending and no editor to players', async () => {
    setup({ admin: false });
    renderApp('/market');
    const trend = await screen.findByRole('region', { name: 'Trending this week' }, T);
    const climber = (await within(trend).findAllByText('Climber plugin', {}, T))[0]?.closest(
      'li',
    ) as HTMLElement;
    expect(within(climber).getByText(/places up/)).toBeInTheDocument();
    expect(climber.querySelector('.mf-mv.up')?.textContent).toMatch(/^3/);
    const newcomer = within(trend).getByText('Newcomer plugin').closest('li') as HTMLElement;
    expect(within(newcomer).getByText('NEW')).toBeInTheDocument();
    // the month feed never shows up as a shelf of its own
    expect(screen.queryByText('Monthly plugin')).toBeNull();
    expect(screen.queryByRole('button', { name: /Edit Discover/ })).toBeNull();
  });

  it('adds a hand-picked section with a note, sets Trending to pins and publishes', async () => {
    const puts = setup();
    renderApp('/market');
    await userEvent.click(await screen.findByRole('button', { name: /Edit Discover/ }, T));
    const bar = await screen.findByRole('region', { name: 'Editing Discover' });
    expect(within(bar).getByRole('button', { name: 'Publish' })).toBeDisabled();
    // a section of our own at the very end
    const adds = screen.getAllByRole('button', { name: 'Add a section here' });
    await userEvent.click(adds[adds.length - 1] as HTMLElement);
    const dlg = await screen.findByRole('dialog', { name: 'New section' });
    await userEvent.type(within(dlg).getByLabelText('Title'), 'Top Plugins for Prison servers');
    await userEvent.click(await within(dlg).findByRole('button', { name: 'Add Chunky' }, T));
    await userEvent.type(within(dlg).getByLabelText('Note for Chunky'), 'Pre-generate the mines');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Add section' }));
    expect(
      await screen.findByRole('heading', { name: 'Top Plugins for Prison servers' }),
    ).toBeInTheDocument();
    expect(screen.getByText('“Pre-generate the mines”')).toBeInTheDocument();
    // Trending: pins on top of automatic
    await userEvent.click(within(bar).getByRole('button', { name: 'Trending' }));
    const td = await screen.findByRole('dialog', { name: 'Trending this week' });
    await userEvent.click(within(td).getByRole('radio', { name: 'Pins + automatic' }));
    await userEvent.click(await within(td).findByRole('button', { name: 'Add Chunky' }, T));
    await userEvent.click(within(td).getByRole('button', { name: 'Save Trending' }));
    const trend = await screen.findByRole('region', { name: 'Trending this week' });
    await waitFor(
      () => expect(within(trend).getAllByRole('listitem')[0]).toHaveTextContent(/Chunky.*PINNED/),
      T,
    );
    // hide Popular, then publish
    await userEvent.click(
      within(
        screen.getByText('Popular', { selector: '.mf-edtools b' }).closest('.mf-edtools') as HTMLElement,
      ).getByRole('button', { name: 'Hide' }),
    );
    await userEvent.click(within(bar).getByRole('button', { name: 'Publish' }));
    await waitFor(() => expect(puts).toHaveLength(1), T);
    const sent = puts[0] as {
      shelves: {
        kind: string;
        title?: string;
        hidden?: boolean;
        items?: { project_id: string; note?: string }[];
      }[];
      trending: { mode: string; pins: { project_id: string }[] };
    };
    const custom = sent.shelves.find((s) => s.kind === 'custom');
    expect(custom).toMatchObject({
      title: 'Top Plugins for Prison servers',
      source: 'pick',
      display: 'shelf',
    });
    expect(custom?.items?.[0]).toMatchObject({
      project_id: 'chunky',
      note: 'Pre-generate the mines',
      category: 'plugin',
    });
    expect(sent.shelves.at(-1)?.kind).toBe('custom');
    expect(sent.shelves.find((s) => s.kind === 'popular')?.hidden).toBe(true);
    expect(sent.trending).toMatchObject({ mode: 'mix', pins: [{ project_id: 'chunky' }] });
    // back to the page as everyone sees it
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Editing Discover' })).toBeNull(), T);
    expect(screen.queryByRole('heading', { name: 'Popular' })).toBeNull();
  });

  it('draws the published layout: hero slides, a rule section, a hand-picked Trending and {server} titles', async () => {
    setup({
      admin: false,
      layout: {
        hero: {
          off: false,
          picks: [
            { item: pick('geyser', 'Geyser'), kicker: 'Editors’ choice', why: 'Bedrock players join too.' },
          ],
        },
        trending: {
          mode: 'manual',
          window: 'week',
          pins: [],
          manual: [pick('luck', 'LuckPerms'), pick('ess', 'EssentialsX')],
        },
        shelves: [
          { kind: 'trending' },
          {
            kind: 'custom',
            id: 'fresh',
            title: 'Fresh for {server}',
            display: 'list',
            source: 'rule',
            rule: { category: 'plugin', genres: ['economy'], loaders: [], sort: 'updated', limit: 4 },
          },
        ],
      },
    });
    renderApp('/market');
    const hero = await screen.findByRole('region', { name: 'Featured' }, T);
    expect(within(hero).getByText('Editors’ choice')).toBeInTheDocument();
    expect(within(hero).getByText('Bedrock players join too.')).toBeInTheDocument();
    const trend = await screen.findByRole('region', { name: 'Trending this week' });
    expect(
      within(trend)
        .getAllByRole('listitem')
        .map((li) => li.querySelector('.mf-tmain b')?.textContent),
    ).toEqual(['LuckPerms', 'EssentialsX']);
    expect(within(trend).getByText('Picked by the admins')).toBeInTheDocument();
    const fresh = await screen.findByRole('region', { name: 'Fresh for survival-smp' }, T);
    expect(await within(fresh).findByText('Chunky', {}, T)).toBeInTheDocument();
  });
});
