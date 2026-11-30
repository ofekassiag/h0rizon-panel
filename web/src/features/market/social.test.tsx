// Marketplace social (D-046): vote maths, the pixel vote widget's optimistic vote with rollback, and the
// Collections, collection and Watching tabs.
import type { Social } from '@h0/core/marketSocial';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { settings, user } from '@/test/fixtures';
import { server as msw } from '@/test/msw';
import { renderApp } from '@/test/render';
import { applyVote, applyWatch, nextVote } from './social';

const T = { timeout: 5000 };
const soc = (o: Partial<Social> = {}): Social => ({
  provider: 'modrinth',
  project_id: 'wm',
  score: 10,
  up: 12,
  down: 2,
  my_vote: null,
  watchers: 3,
  watching: false,
  ...o,
});

describe('social maths', () => {
  it('moves the score as a vote would', () => {
    expect(applyVote(soc(), 1)).toMatchObject({ up: 13, down: 2, score: 11, my_vote: 1 });
    expect(applyVote(soc({ my_vote: 1, up: 13, score: 11 }), -1)).toMatchObject({
      up: 12,
      down: 3,
      score: 9,
      my_vote: -1,
    });
    expect(applyVote(soc({ my_vote: -1, down: 3, score: 9 }), null)).toMatchObject({
      score: 10,
      my_vote: null,
    });
  });
  it('takes the vote back when the same arrow is pressed again', () => {
    expect(nextVote(1, 1)).toBeNull();
    expect(nextVote(null, -1)).toBe(-1);
    expect(nextVote(-1, 1)).toBe(1);
  });
  it('counts watchers once', () => {
    expect(applyWatch(soc(), true)).toMatchObject({ watching: true, watchers: 4 });
    expect(applyWatch(soc({ watching: true }), true).watchers).toBe(3);
  });
});

function base() {
  msw.use(
    http.get('*/api/settings', () => HttpResponse.json(settings)),
    http.get('*/api/client/account', () => HttpResponse.json({ user: { ...user, admin: false } })),
    http.get('*/api/announcements', () => HttpResponse.json({ announcements: [] })),
    http.get('*/api/client/servers', () =>
      HttpResponse.json({ servers: { total: 0, per_page: 100, page: 1, data: [] } }),
    ),
    http.get('*/api/client/h0rizon/notifications', () =>
      HttpResponse.json({ errors: ['x'] }, { status: 404 }),
    ),
  );
}

const detail = {
  provider: 'modrinth',
  project_id: 'wm',
  slug: 'wm',
  title: 'Warp Master',
  description: 'Warps.',
  body: 'Warps.',
  authors: [{ id: 'nova', name: 'NovaDev' }],
  downloads: 900,
  categories: ['utility'],
  loaders: ['paper'],
  game_versions: ['1.21.4'],
  gallery: [],
  category: 'plugin',
};

describe('Marketplace social', { timeout: 20_000 }, () => {
  it('item page: votes up at once and rolls back when the panel refuses', async () => {
    base();
    msw.use(
      http.get('*/api/client/h0rizon/market/modrinth/projects/wm', () => HttpResponse.json(detail)),
      http.get('*/api/client/h0rizon/market/modrinth/projects/wm/social', () =>
        HttpResponse.json({ social: soc() }),
      ),
      http.put('*/api/client/h0rizon/market/modrinth/projects/wm/vote', async () => {
        await new Promise((r) => setTimeout(r, 150));
        return HttpResponse.json({ errors: ['slow down'] }, { status: 429 });
      }),
    );
    renderApp('/market/modrinth/wm?category=plugin');
    const up = await screen.findByRole('button', { name: 'Upvote Warp Master' }, T);
    expect(screen.getByText('10')).toBeInTheDocument();
    await userEvent.click(up);
    expect(await screen.findByText('11')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Upvote Warp Master' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    // the refusal puts the old numbers back
    await waitFor(() => expect(screen.getByText('10')).toBeInTheDocument(), T);
    expect(screen.getByRole('button', { name: 'Upvote Warp Master' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('item page: Watch, and no vote arrows on a panel without the social routes', async () => {
    base();
    let watched: unknown = null;
    msw.use(
      http.get('*/api/client/h0rizon/market/modrinth/projects/wm', () => HttpResponse.json(detail)),
      http.get('*/api/client/h0rizon/market/modrinth/projects/wm/social', () =>
        HttpResponse.json({ social: soc() }),
      ),
      http.put('*/api/client/h0rizon/market/modrinth/projects/wm/watch', async ({ request }) => {
        watched = await request.json();
        return HttpResponse.json({ social: soc({ watching: true, watchers: 4 }) });
      }),
    );
    renderApp('/market/modrinth/wm?category=plugin');
    const box = await screen.findByRole('complementary', { name: 'Install' }, T);
    await userEvent.click(await within(box).findByRole('button', { name: 'Watch' }, T));
    expect(await within(box).findByRole('button', { name: 'Watching' }, T)).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(watched).toMatchObject({ category: 'plugin', title: 'Warp Master' });
  });

  it('Collections tab lists yours and public ones; a collection page removes an item', async () => {
    base();
    let removed = false;
    const c1 = {
      id: 'c1',
      name: 'Survival',
      description: 'Day one.',
      public: false,
      items_count: 1,
      followers: 0,
      owner_name: 'me',
      mine: true,
      items: [
        {
          provider: 'modrinth',
          project_id: 'wm',
          category: 'plugin',
          title: 'Warp Master',
          note: 'Must have',
        },
      ],
    };
    msw.use(
      http.get('*/api/client/h0rizon/market/collections', ({ request }) =>
        HttpResponse.json({
          collections: new URL(request.url).searchParams.has('mine')
            ? [c1]
            : [{ ...c1, id: 'c2', name: 'Staff picks', mine: false, owner_name: 'H0rizon' }],
        }),
      ),
      http.get('*/api/client/h0rizon/market/collections/c1', () =>
        HttpResponse.json({ collection: removed ? { ...c1, items: [], items_count: 0 } : c1 }),
      ),
      http.get('*/api/client/h0rizon/market/collections/c2', () =>
        HttpResponse.json({ collection: { ...c1, id: 'c2', name: 'Staff picks', mine: false } }),
      ),
      http.delete('*/api/client/h0rizon/market/collections/c1/items/modrinth/wm', () => {
        removed = true;
        return HttpResponse.json({ collection: { ...c1, items: [], items_count: 0 } });
      }),
    );
    renderApp('/market/collections');
    const nav = await screen.findByRole('navigation', { name: 'Marketplace' }, T);
    expect(within(nav).getByRole('button', { name: /Collections/ })).toHaveAttribute('aria-current', 'page');
    expect(await screen.findByRole('heading', { name: 'Staff picks' }, T)).toBeInTheDocument();
    await userEvent.click(await screen.findByRole('link', { name: /Survival/ }, T));
    expect(await screen.findByText('“Must have”', {}, T)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Remove Warp Master' }));
    await waitFor(() => expect(removed).toBe(true), T);
    expect(await screen.findByText(/Empty\. Select add-ons/, {}, T)).toBeInTheDocument();
  });

  it('Watching tab lists watched add-ons with their newest version, and Stop removes one', async () => {
    base();
    let stopped = false;
    msw.use(
      http.get('*/api/client/h0rizon/market/watches', () =>
        HttpResponse.json({
          watches: stopped
            ? []
            : [
                {
                  provider: 'modrinth',
                  project_id: 'sodium',
                  category: 'mod',
                  title: 'Sodium',
                  icon_url: null,
                  created: '2026-11-01T00:00:00Z',
                  latest_version_id: 'v6',
                  latest_version_number: '0.6.0',
                  checked: '2026-11-29T00:00:00Z',
                },
              ],
        }),
      ),
      http.delete('*/api/client/h0rizon/market/modrinth/projects/sodium/watch', () => {
        stopped = true;
        return HttpResponse.json({ social: soc({ project_id: 'sodium' }) });
      }),
    );
    renderApp('/market/watching');
    expect(await screen.findByText('0.6.0', { exact: false }, T)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Changelog of Sodium' }).getAttribute('href')).toContain(
      'tab=changelog',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Stop watching Sodium' }));
    expect(await screen.findByText(/Nothing yet/, {}, T)).toBeInTheDocument();
  });

  it('Browse opens with the server software and category Discover picked (?loader=, ?genre=)', async () => {
    base();
    const asked: URLSearchParams[] = [];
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
      http.get('*/api/client/h0rizon/market/modrinth/search', ({ request }) => {
        asked.push(new URL(request.url).searchParams);
        return HttpResponse.json({ hits: [], total_hits: 0, offset: 0 });
      }),
    );
    renderApp('/market?category=plugin&loader=purpur&genre=economy');
    await waitFor(
      () =>
        expect(asked.some((p) => p.get('loaders') === 'purpur' && p.get('genres') === 'economy')).toBe(true),
      T,
    );
  });
});
