// Brief E: the item page's Reviews, Alternatives, Add to collection, Report and modpack Set up; the FEATURED PRESET
// hero; the creator page's Report, On your servers and Install on cards.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server, settings, user } from '@/test/fixtures';
import { server as msw } from '@/test/msw';
import { renderApp } from '@/test/render';

const T = { timeout: 5000 };
const detail = (o: Record<string, unknown> = {}) => ({
  project_id: 'wm',
  slug: 'warp-master',
  title: 'Warp Master',
  description: 'Warps and homes',
  body: '## Features\n\n![Shot](https://cdn.example.com/shot.png)\n\n| Command | What it does |\n|---|---|\n| /warp | Opens the warps menu |',
  authors: [{ id: 'nova', name: 'NovaDev' }],
  downloads: 320_000,
  loaders: ['paper'],
  categories: ['utility'],
  game_versions: ['1.21.4'],
  gallery: [],
  links: {},
  category: 'plugin',
  ...o,
});
const preset = {
  id: 'p1',
  slug: 'skyblock-classic',
  name: 'Skyblock Classic',
  summary: 'One island and a shop',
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

function setup(targets: Record<string, unknown>[] = []) {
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
        targets: targets.length
          ? targets
          : [
              {
                instance: null,
                name: 'survival',
                root: '/',
                software: 'paper',
                version: '1.21.4',
                active: true,
              },
            ],
      }),
    ),
    http.get('*/api/client/h0rizon/market/modrinth/projects/wm', () => HttpResponse.json(detail())),
    http.get('*/api/client/h0rizon/market/modrinth/projects/wm/versions', () =>
      HttpResponse.json({ versions: [] }),
    ),
    http.get('*/api/client/h0rizon/market/hangar/search', () =>
      HttpResponse.json({ hits: [], total_hits: 0 }),
    ),
    http.get('https://api.spiget.org/v2/search/resources/:q', () => HttpResponse.json([])),
    http.get('*/api/client/h0rizon/market/modrinth/search', () =>
      HttpResponse.json({
        hits: [
          {
            project_id: 'wm',
            slug: 'warp-master',
            title: 'Warp Master',
            description: '',
            author: 'a',
            downloads: 1,
          },
          {
            project_id: 'ess',
            slug: 'essentials',
            title: 'EssentialsX',
            description: 'The essentials',
            author: 'b',
            downloads: 9,
          },
        ],
        total_hits: 2,
      }),
    ),
    http.get('*/api/client/h0rizon/market/modrinth/projects/wm/reviews', () =>
      HttpResponse.json({
        summary: { avg: 4.5, count: 2, dist: [0, 0, 0, 1, 1] },
        reviews: [
          {
            id: 'r1',
            user_name: 'alex',
            rating: 5,
            body: 'Works great',
            verified_install: true,
            created_at: '2026-11-17T10:00:00Z',
            mine: false,
          },
        ],
      }),
    ),
    http.put('*/api/client/h0rizon/market/modrinth/projects/wm/reviews/mine', rec({ review: {} })),
    http.post('*/api/client/h0rizon/market/reports', rec({})),
    http.get('*/api/client/h0rizon/market/collections', () =>
      HttpResponse.json({
        collections: [
          {
            id: 'c1',
            name: 'Survival',
            description: '',
            public: false,
            items_count: 1,
            followers: 0,
            owner_name: 'me',
            mine: true,
          },
        ],
      }),
    ),
    http.get('*/api/client/h0rizon/market/collections/c1', () =>
      HttpResponse.json({
        collection: {
          id: 'c1',
          name: 'Survival',
          description: '',
          public: false,
          items_count: 1,
          followers: 0,
          owner_name: 'me',
          mine: true,
          items: [{ provider: 'modrinth', project_id: 'ess', category: 'plugin' }],
        },
      }),
    ),
    http.put('*/api/client/h0rizon/market/collections/c1', rec({ collection: { id: 'c1' } })),
  );
  return calls;
}

describe('Marketplace community', { timeout: 30_000 }, () => {
  it('renders rich descriptions, reviews, alternatives and sends a review and a report', async () => {
    const calls = setup();
    renderApp('/market/modrinth/wm?category=plugin');
    expect(await screen.findByRole('columnheader', { name: 'Command' }, T)).toBeInTheDocument();
    expect(document.querySelector('.prose img')?.getAttribute('src')).toBe(
      'https://cdn.example.com/shot.png',
    );
    await userEvent.click(await screen.findByRole('tab', { name: /Reviews/ }, T));
    expect(await screen.findByText('Works great', {}, T)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Write a review' }));
    const dlg = await screen.findByRole('dialog');
    await userEvent.click(within(dlg).getByRole('radio', { name: '4 stars' }));
    await userEvent.type(within(dlg).getByRole('textbox'), 'Nice');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Post review' }));
    await waitFor(
      () => expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({ rating: 4, body: 'Nice' }),
      T,
    );

    await userEvent.click(screen.getByRole('tab', { name: /Alternatives/ }));
    expect(await screen.findByRole('link', { name: 'EssentialsX' }, T)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Warp Master' })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Report' }));
    const rep = await screen.findByRole('dialog');
    await userEvent.click(within(rep).getByRole('button', { name: 'Send report' }));
    await waitFor(
      () =>
        expect(calls.find((c) => c.path.endsWith('/market/reports'))?.body).toEqual({
          target_kind: 'listing',
          target_ref: 'modrinth/wm',
          reason: 'broken',
          body: '',
        }),
      T,
    );
  });

  it('adds the item to a collection, keeping what is there', async () => {
    const calls = setup();
    renderApp('/market/modrinth/wm?category=plugin');
    await userEvent.click(await screen.findByRole('button', { name: 'Add to collection' }, T));
    const dlg = await screen.findByRole('dialog');
    await waitFor(() => expect(within(dlg).getByRole('button', { name: 'Add' })).toBeEnabled(), T);
    await userEvent.click(within(dlg).getByRole('button', { name: 'Add' }));
    await waitFor(
      () =>
        expect(
          calls.find((c) => c.method === 'PUT' && c.path.endsWith('/collections/c1'))?.body,
        ).toMatchObject({
          name: 'Survival',
          items: [
            { provider: 'modrinth', project_id: 'ess' },
            { provider: 'modrinth', project_id: 'wm', category: 'plugin' },
          ],
        }),
      T,
    );
  });

  it('offers Set up for a modpack, opening New instance with the pack', async () => {
    setup([
      {
        instance: 'survival',
        name: 'Survival',
        root: '/instances/survival',
        software: 'fabric',
        version: '1.21.4',
        active: true,
      },
    ]);
    msw.use(
      http.get('*/api/client/h0rizon/market/modrinth/projects/wm', () =>
        HttpResponse.json(detail({ category: 'modpack', loaders: ['fabric'], title: 'Cozy Pack' })),
      ),
    );
    renderApp('/market/modrinth/wm?category=modpack');
    const link = await screen.findByRole('link', { name: 'Set up' }, T);
    expect(link.getAttribute('href')).toContain('/instances?modpack=modrinth%2Fwm');
  });

  it('leads the hero with a featured preset and its installs', async () => {
    setup();
    msw.use(
      http.get('*/api/client/h0rizon/market/home', () =>
        HttpResponse.json({ sections: [{ id: 'popular', title: 'Popular', items: [] }] }),
      ),
      http.get('*/api/client/h0rizon/market/presets', () =>
        HttpResponse.json({ presets: [preset], total: 1 }),
      ),
    );
    renderApp('/market');
    const hero = await screen.findByRole('region', { name: 'Featured' }, T);
    expect(within(hero).getByText(/featured preset/i)).toBeInTheDocument();
    expect(within(hero).getAllByText(/2\.1K installs/).length).toBeGreaterThan(0);
    expect(within(hero).getByRole('button', { name: 'View preset' })).toBeInTheDocument();
  });

  it('creator page: On your servers, compatibility, Install, and More › Report', async () => {
    const calls = setup();
    msw.use(
      http.get('*/api/client/h0rizon/market/modrinth/authors/nova', () =>
        HttpResponse.json({
          author: { id: 'nova', name: 'NovaDev' },
          projects: [
            {
              project_id: 'wm',
              slug: 'warp-master',
              title: 'Warp Master',
              description: 'Warps',
              author: 'NovaDev',
              downloads: 5,
              categories: ['paper'],
              versions: ['1.21.4'],
              category: 'plugin',
              provider: 'modrinth',
            },
            {
              project_id: 'shops',
              slug: 'shops',
              title: 'NovaShops',
              description: 'Shops',
              author: 'NovaDev',
              downloads: 5,
              categories: ['paper'],
              versions: ['1.21.4'],
              category: 'plugin',
              provider: 'modrinth',
            },
          ],
        }),
      ),
      http.get('*/api/client/h0rizon/market/library', () =>
        HttpResponse.json({
          items: [
            {
              provider: 'modrinth',
              project_id: 'shops',
              category: 'plugin',
              server: 'a4ed0a21',
              instance: null,
            },
          ],
        }),
      ),
    );
    renderApp('/market/creators/modrinth/nova');
    expect(await screen.findByText('On your servers', {}, T)).toBeInTheDocument();
    expect(screen.getByText('Installed')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Install Warp Master' }, T)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Install NovaShops' })).not.toBeInTheDocument();
    await userEvent.click(
      within(document.querySelector('.cpf-acts') as HTMLElement).getByRole('button', { name: 'More' }),
    );
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Report NovaDev' }));
    const rep = await screen.findByRole('dialog');
    await userEvent.click(within(rep).getByRole('button', { name: 'Send report' }));
    await waitFor(
      () =>
        expect(calls.find((c) => c.path.endsWith('/market/reports'))?.body).toMatchObject({
          target_kind: 'publisher',
          target_ref: 'modrinth/nova',
        }),
      T,
    );
  });
});
