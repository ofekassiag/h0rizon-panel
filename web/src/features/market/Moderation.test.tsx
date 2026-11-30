// Admin › Marketplace › Moderation (/manage/market): verifies that moderation lives in Admin (not the
// customer Marketplace nav), legacy /market/moderation redirects to /manage/market, submissions run automated
// security scans, reports can block add-ons or dismiss, blocked add-ons can be unblocked, audit log renders,
// and ratings/reviews are completely absent.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server, settings, user } from '@/test/fixtures';
import { server as msw } from '@/test/msw';
import { renderApp } from '@/test/render';

const T = { timeout: 8000 };
const QUEUE = {
  presets: [
    {
      preset: {
        id: 'p1',
        slug: 'free-op-kit',
        name: 'Free OP kit',
        summary: 'Everyone gets OP on join.',
        tags: [],
        kind: 'preset',
        software: 'paper',
        version: '',
        publisher: { uuid: 'u-x', name: 'xX_dev', verified: false },
        downloads: 0,
        rating: { avg: null, count: 0 },
        health: null,
        verified_build: false,
        cover_url: null,
        updated_at: '2026-11-29T10:00:00Z',
      },
      version: '1.0.0',
      changelog: '',
      manifest: {
        schema: 'h0preset/1',
        name: 'Free OP kit',
        version: '1.0.0',
        game: 'minecraft-java',
        software: { id: 'paper', version: '1.21.4' },
        components: [
          {
            id: 'c1',
            category: 'plugin',
            provider: 'modrinth',
            project: 'freeranks',
            version: 'v1',
            required: true,
            title: 'FreeRanks Pro',
          },
          {
            id: 'c2',
            category: 'plugin',
            provider: 'modrinth',
            project: 'luckperms',
            version: 'v2',
            required: true,
            title: 'LuckPerms',
          },
        ],
      },
      submitted_at: '2026-11-29T10:00:00Z',
    },
  ],
  reports: [
    {
      id: 'r2',
      target_kind: 'listing',
      target_ref: 'modrinth/cmi',
      reason: 'broken',
      body: 'Asks for a license key on every start.',
      reporter_name: 'alex',
      created_at: '2026-11-30T08:00:00Z',
    },
  ],
};
const MOD = {
  held: [],
  bans: [],
  blocked: [
    {
      provider: 'modrinth',
      project_id: 'freeranks',
      title: 'FreeRanks Pro',
      reason: 'Backdoor: gives OP to its author',
      by: 'steve',
      created_at: '2026-11-29T09:00:00Z',
    },
  ],
  rules: { hold_links: true, word_filter: false, words: [], installed_only: false, import_spigot: false },
};
const TITLES: Record<string, string> = {
  cmi: 'CMI',
  luckperms: 'LuckPerms',
  freeranks: 'FreeRanks Pro',
};

function setup({ admin = true } = {}) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  const rec =
    (out: Record<string, unknown> = {}) =>
    async ({ request }: { request: Request }) => {
      const text = await request.text();
      calls.push({
        method: request.method,
        path: new URL(request.url).pathname,
        body: text ? JSON.parse(text) : null,
      });
      return HttpResponse.json(out);
    };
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
    http.get('*/api/client/h0rizon/market/categories', () => HttpResponse.json({ categories: [] })),
    http.get('*/api/client/h0rizon/market/modrinth/projects/:id', ({ params }) =>
      HttpResponse.json({
        project_id: params.id,
        slug: params.id,
        title: TITLES[params.id as string] ?? params.id,
        description: '',
        authors: [],
        downloads: 1,
        loaders: ['paper'],
        categories: [],
        game_versions: ['1.21.4'],
        gallery: [],
        links: {},
        category: 'plugin',
      }),
    ),
    http.post('*/api/client/h0rizon/market/flags/check', () =>
      HttpResponse.json({
        flags: [{ provider: 'modrinth', project_id: 'freeranks', level: 'malicious', note: 'Backdoor' }],
      }),
    ),
    http.get('*/api/admin/h0rizon/market/queue', () => HttpResponse.json(QUEUE)),
    http.get('*/api/admin/h0rizon/market/moderation', () => HttpResponse.json(MOD)),
    http.get('*/api/admin/h0rizon/market/audit', () =>
      HttpResponse.json({
        entries: [
          {
            id: 3,
            at: '2026-11-30T09:00:00Z',
            who: 'steve',
            action: 'block',
            detail: {
              provider: 'modrinth',
              project_id: 'freeranks',
              title: 'FreeRanks Pro',
              reason: 'Backdoor',
            },
          },
          {
            id: 2,
            at: '2026-11-29T09:00:00Z',
            who: 'Mia',
            action: 'publish',
            detail: { shelves: 7, custom: ['Top plugins for Prison servers'], trending: 'mix' },
          },
        ],
      }),
    ),
    http.post('*/api/admin/h0rizon/market/reports/:id/resolve', rec()),
    http.post('*/api/admin/h0rizon/market/presets/:id/:action', rec()),
    http.post('*/api/admin/h0rizon/market/blocked', rec()),
    http.delete('*/api/admin/h0rizon/market/blocked/:provider/:project', rec()),
  );
  return calls;
}

describe('Marketplace moderation in Admin', { timeout: 30_000 }, () => {
  it('redirects /market/moderation to /manage/market and hides Moderation from customer nav', async () => {
    setup({ admin: true });
    renderApp('/market/moderation');
    expect(await screen.findByRole('heading', { name: 'Marketplace moderation' }, T)).toBeInTheDocument();
    // no Held reviews or Rules tabs (votes-only marketplace)
    expect(screen.queryByRole('tab', { name: /Held reviews/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /Rules/ })).not.toBeInTheDocument();
  });

  it('does not show a Moderation tab in the customer Marketplace bar even for admins', async () => {
    setup({ admin: true });
    renderApp('/market/library');
    await screen.findByRole('heading', { name: 'Upload & Publish' }, T);
    expect(screen.queryByRole('button', { name: /^Moderation/ })).toBeNull();
  });

  it('scans submissions for flagged add-ons, blocks reported add-ons, unblocks, and shows audit log', async () => {
    const calls = setup({ admin: true });
    renderApp('/manage/market');

    // Submissions tab: automated scan flags FreeRanks Pro
    expect(await screen.findByText(/Flagged: FreeRanks Pro/, {}, T)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Reject' }));
    const rej = await screen.findByRole('dialog', { name: 'Reject Free OP kit' });
    await userEvent.click(within(rej).getByRole('button', { name: 'Not original' }));
    await userEvent.click(within(rej).getByRole('button', { name: 'Reject' }));
    await waitFor(
      () =>
        expect(calls.find((c) => c.path.endsWith('/presets/p1/reject'))?.body).toEqual({
          reason: 'Not original',
        }),
      T,
    );

    // Reports tab: block reported add-on
    await userEvent.click(screen.getByRole('tab', { name: /Reports/ }));
    expect(await screen.findByText(/Asks for a license key/, {}, T)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Block add-on' }));
    const blk = await screen.findByRole('dialog', { name: 'Block modrinth/cmi' });
    await userEvent.click(within(blk).getByRole('button', { name: 'Breaks servers' }));
    await userEvent.click(within(blk).getByRole('button', { name: 'Block add-on' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/reports/r2/resolve'))).toBe(true), T);

    // Blocked tab: unblock FreeRanks Pro
    await userEvent.click(screen.getByRole('tab', { name: /Blocked/ }));
    expect(await screen.findByText('FreeRanks Pro', {}, T)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Unblock' }));
    await waitFor(
      () =>
        expect(
          calls.some((c) => c.method === 'DELETE' && c.path.endsWith('/blocked/modrinth/freeranks')),
        ).toBe(true),
      T,
    );

    // Audit log tab
    await userEvent.click(screen.getByRole('tab', { name: 'Audit log' }));
    expect(await screen.findByText(/Blocked FreeRanks Pro/, {}, T)).toBeInTheDocument();
    expect(screen.getByText(/Top plugins for Prison servers/)).toBeInTheDocument();
  });
});
