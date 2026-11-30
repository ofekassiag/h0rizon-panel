// Marketplace › Moderation (D-046 phase 3): reports, held reviews, submissions with a scan, blocked add-ons, the
// audit log and the rules; SpigotMC's own reviews on a SpigotMC plugin page.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server, settings, user } from '@/test/fixtures';
import { server as msw } from '@/test/msw';
import { renderApp } from '@/test/render';

const T = { timeout: 8000 };
const b64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
const RULES = { hold_links: true, word_filter: false, words: [], installed_only: false, import_spigot: true };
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
      id: 'r1',
      target_kind: 'review',
      target_ref: 'rev-1',
      reason: 'spam',
      body: '',
      reporter_name: 'Noa',
      created_at: '2026-11-30T09:00:00Z',
      review: {
        provider: 'modrinth',
        project_id: 'geyser',
        rating: 5,
        body: 'join play.cheapmc.net for FREE ranks',
        user_name: 'xx_pvp',
        hidden: false,
      },
    },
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
  held: [
    {
      id: 'h1',
      provider: 'modrinth',
      project_id: 'luckperms',
      user_name: 'Kenji',
      rating: 1,
      body: 'Use my fork instead: github.com/kenji/perms',
      reason: 'Contains a link',
      verified_install: false,
      held_at: '2026-11-30T09:30:00Z',
    },
  ],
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
  rules: RULES,
};
const TITLES: Record<string, string> = {
  geyser: 'Geyser',
  cmi: 'CMI',
  luckperms: 'LuckPerms',
  freeranks: 'FreeRanks Pro',
};

function setup({ admin = true, rules = RULES } = {}) {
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
    http.get('*/api/client/h0rizon/market/review-rules', () => HttpResponse.json({ rules })),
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
    http.get('*/api/admin/h0rizon/market/queue', () => {
      calls.push({ method: 'GET', path: '/api/admin/h0rizon/market/queue', body: null });
      return HttpResponse.json(QUEUE);
    }),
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
          {
            id: 1,
            at: '2026-11-28T09:00:00Z',
            who: 'Mia',
            action: 'approve',
            detail: { slug: 'minigame-lobby' },
          },
        ],
      }),
    ),
    http.post('*/api/admin/h0rizon/market/reviews/:id/ban', rec()),
    http.post('*/api/admin/h0rizon/market/reviews/:id/publish', rec()),
    http.post('*/api/admin/h0rizon/market/reports/:id/resolve', rec()),
    http.post('*/api/admin/h0rizon/market/presets/:id/:action', rec()),
    http.delete('*/api/admin/h0rizon/market/blocked/:provider/:project', rec()),
    http.put(
      '*/api/admin/h0rizon/market/moderation/rules',
      rec({ rules: { ...RULES, installed_only: true } }),
    ),
  );
  return calls;
}

describe('Marketplace moderation', { timeout: 30_000 }, () => {
  it('stops a spammer from reviewing from a report, with the count on the tab', async () => {
    const calls = setup();
    renderApp('/market/moderation');
    const tab = await screen.findByRole('button', { name: /^Moderation/ }, T);
    await waitFor(() => expect(tab).toHaveTextContent('4'), T);
    const card = (await screen.findByText(/^Review of/, {}, T)).closest('article') as HTMLElement;
    expect(await within(card).findByText('Geyser', {}, T)).toBeInTheDocument();
    expect(within(card).getByText(/join play\.cheapmc\.net/)).toBeInTheDocument();
    expect(within(card).getByText(/· 1 report · from Noa$/)).toBeInTheDocument();
    await userEvent.click(within(card).getByRole('button', { name: 'Remove and stop xx_pvp reviewing' }));
    const dlg = await screen.findByRole('dialog', { name: 'Stop xx_pvp reviewing' });
    await userEvent.click(within(dlg).getByRole('radio', { name: 'Spam or advertising' }));
    await userEvent.click(within(dlg).getByRole('button', { name: 'Remove and stop them' }));
    await waitFor(
      () => expect(calls.map((c) => c.path)).toContain('/api/admin/h0rizon/market/reports/r1/resolve'),
      T,
    );
    expect(calls.find((c) => c.method === 'POST')).toMatchObject({
      path: '/api/admin/h0rizon/market/reviews/rev-1/ban',
      body: { reason: 'Spam or advertising' },
    });
  });

  it('counts open reports about the same thing on each card', async () => {
    setup();
    const dup = { ...QUEUE.reports[0], id: 'r9', reporter_name: 'Mia' };
    msw.use(
      http.get('*/api/admin/h0rizon/market/queue', () =>
        HttpResponse.json({ ...QUEUE, reports: [...QUEUE.reports, dup] }),
      ),
    );
    renderApp('/market/moderation');
    expect(await screen.findByText(/· 2 reports · from Noa$/, {}, T)).toBeInTheDocument();
    expect(screen.getByText(/· 2 reports · from Mia$/)).toBeInTheDocument();
    expect(screen.getByText(/· 1 report · from alex$/)).toBeInTheDocument();
  });

  it('publishes a held review, scans a submission and approves it, and unblocks', async () => {
    const calls = setup();
    renderApp('/market/moderation');
    await userEvent.click(await screen.findByRole('tab', { name: /Held reviews/ }, T));
    const held = (await screen.findByText(/Use my fork/, {}, T)).closest('article') as HTMLElement;
    expect(within(held).getByText('Contains a link')).toBeInTheDocument();
    await userEvent.click(within(held).getByRole('button', { name: 'Publish' }));
    await waitFor(
      () =>
        expect(calls.filter((c) => c.method !== 'GET').at(-1)?.path).toBe(
          '/api/admin/h0rizon/market/reviews/h1/publish',
        ),
      T,
    );

    await userEvent.click(screen.getByRole('tab', { name: /Submissions/ }));
    const sub = (await screen.findByText('Free OP kit')).closest('article') as HTMLElement;
    expect(
      await within(sub).findByText('Flagged: includes FreeRanks Pro, which is blocked', {}, T),
    ).toBeInTheDocument();
    await userEvent.click(within(sub).getByRole('button', { name: 'Approve and publish' }));
    await waitFor(
      () =>
        expect(calls.filter((c) => c.method !== 'GET').at(-1)?.path).toBe(
          '/api/admin/h0rizon/market/presets/p1/approve',
        ),
      T,
    );

    await userEvent.click(screen.getByRole('tab', { name: /Blocked/ }));
    const list = await screen.findByRole('region', { name: 'Blocked add-ons' });
    expect(within(list).getByText(/Backdoor: gives OP/)).toBeInTheDocument();
    // the stored title names it while the source has no answer
    expect(within(list).getByRole('link', { name: 'FreeRanks Pro' })).toBeInTheDocument();
    await userEvent.click(within(list).getByRole('button', { name: 'Unblock' }));
    await waitFor(
      () =>
        expect(calls.filter((c) => c.method !== 'GET').at(-1)?.path).toBe(
          '/api/admin/h0rizon/market/blocked/modrinth/freeranks',
        ),
      T,
    );
  });

  it('reads the audit log and saves a rule', async () => {
    const calls = setup();
    renderApp('/market/moderation');
    await userEvent.click(await screen.findByRole('tab', { name: 'Audit log' }, T));
    expect(await screen.findByText('Blocked FreeRanks Pro (Backdoor)', {}, T)).toBeInTheDocument();
    expect(
      screen.getByText('Published Discover: sections “Top plugins for Prison servers”'),
    ).toBeInTheDocument();
    expect(screen.getByText('Approved the preset minigame-lobby')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Rules' }));
    await userEvent.click(
      await screen.findByRole('switch', { name: 'Only people who installed it can review' }),
    );
    await waitFor(
      () =>
        expect(calls.filter((c) => c.method !== 'GET').at(-1)?.path).toBe(
          '/api/admin/h0rizon/market/moderation/rules',
        ),
      T,
    );
    expect(calls.filter((c) => c.method !== 'GET').at(-1)?.body).toMatchObject({
      installed_only: true,
      hold_links: true,
      import_spigot: true,
    });
    // sources without reviews say so instead of offering a switch
    expect(screen.getAllByText('Nothing to import')).toHaveLength(3);
  });

  it('is for admins only', async () => {
    const calls = setup({ admin: false });
    renderApp('/market/moderation');
    expect(await screen.findByText('Only admins can see moderation', {}, T)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Moderation/ })).toBeNull();
    // players never ask for the admin queue
    expect(calls.filter((c) => c.path.startsWith('/api/admin/'))).toEqual([]);
  });
});

describe('SpigotMC reviews', { timeout: 30_000 }, () => {
  const spigot = () =>
    msw.use(
      http.get('https://api.spiget.org/v2/resources/9089', () =>
        HttpResponse.json({
          id: 9089,
          name: 'EssentialsX',
          tag: 'The essential plugin',
          downloads: 4_000_000,
          rating: { count: 544, average: 4.6 },
          author: { id: 7 },
          testedVersions: ['1.21'],
          description: b64('<p>Homes, warps and kits.</p>'),
        }),
      ),
      http.get('https://api.spiget.org/v2/authors/7', () => HttpResponse.json({ name: 'drtshock' })),
      http.get('https://api.spiget.org/v2/authors/376826', () => HttpResponse.json({ name: 'Plinfut' })),
      http.get('https://api.spiget.org/v2/resources/9089/reviews', () =>
        HttpResponse.json(
          [
            {
              id: 136832,
              author: { id: 376826 },
              rating: { count: 1, average: 5 },
              message: b64('Best plugin ever<br>Works on 1.21'),
              responseMessage: b64('Thanks!'),
              version: '2.21.0',
              date: 1781312054,
            },
          ],
          { headers: { 'x-page-count': '3' } },
        ),
      ),
    );

  it('shows SpigotMC’s own reviews with the author’s reply', async () => {
    setup({ admin: false });
    spigot();
    renderApp('/market/spigot/9089');
    const sec = await screen.findByRole('region', { name: 'Reviews from SpigotMC' }, T);
    expect(await within(sec).findByText(/Best plugin ever/, {}, T)).toBeInTheDocument();
    expect(await within(sec).findByText('Plinfut', {}, T)).toBeInTheDocument();
    expect(within(sec).getByText('From SpigotMC')).toBeInTheDocument();
    expect(within(sec).getByText('Thanks!')).toBeInTheDocument();
    expect(within(sec).getByText('Page 1 of 3')).toBeInTheDocument();
  });

  it('says so when an admin turned them off', async () => {
    setup({ admin: false, rules: { ...RULES, import_spigot: false } });
    spigot();
    renderApp('/market/spigot/9089');
    const sec = await screen.findByRole('region', { name: 'Reviews from SpigotMC' }, T);
    expect(within(sec).getByText('SpigotMC reviews are turned off on this panel.')).toBeInTheDocument();
    expect(within(sec).queryByText(/Best plugin ever/)).toBeNull();
  });
});
