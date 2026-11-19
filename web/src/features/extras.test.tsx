// M7 extras (REBUILD_PLAN §4.6): each one with the extension v1.0 and its empty state without it (404).
// Stop when empty and "Build N is out" are tested in settings/SettingsPage.test.tsx; schedule runs in
// schedules/SchedulesPage.test.tsx.
import { Toaster } from '@h0/ds';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import type { ExtHealth } from '@/api/extras';
import { HealthDialog } from '@/features/server/HealthDialog';
import { healthView } from '@/features/server/health';
import { Pregen } from '@/features/worlds/Pregen';
import { pickRegions } from '@/features/worlds/terrain';
import { NotificationCenter } from '@/shell/NotificationCenter';
import { server, settings, user } from '@/test/fixtures';
import { server as msw } from '@/test/msw';
import { renderApp } from '@/test/render';

const T = { timeout: 5000 };

/** Renders `ui` in a router (any path) with a fresh query client. */
function harness(ui: ReactNode, path = '/') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const root = createRootRoute({
    component: () => (
      <>
        {ui}
        <Outlet />
      </>
    ),
  });
  const any = createRoute({ getParentRoute: () => root, path: '$', component: () => null });
  const router = createRouter({
    routeTree: root.addChildren([any]),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
      <Toaster />
    </QueryClientProvider>,
  );
  return { router };
}

const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();

describe('NotificationCenter', { timeout: 20_000 }, () => {
  it('shows the unread count, groups by day and marks one read only when it is opened', async () => {
    const posts: unknown[] = [];
    msw.use(
      http.get('*/api/client/h0rizon/notifications', () =>
        HttpResponse.json({
          items: [
            {
              id: 2,
              kind: 'crash',
              title: 'survival-smp crashed',
              body: 'It ran out of memory.',
              link: '/servers/a4ed0a21',
              server_uuid: 'a4ed0a21-0000-0000-0000-000000000000',
              created: ago(1),
              read: false,
            },
            {
              id: 1,
              kind: 'backup',
              title: 'Backup finished',
              body: 'Automatic · 812 MB · survival-smp',
              link: null,
              server_uuid: null,
              created: ago(3 * 24 * 60),
              read: true,
            },
          ],
          unread: 1,
          next: null,
        }),
      ),
      http.post('*/api/client/h0rizon/notifications/read', async ({ request }) => {
        posts.push(await request.json());
        return HttpResponse.json({ unread: 0 });
      }),
    );
    const { router } = harness(<NotificationCenter />);
    const bell = await screen.findByRole('button', { name: 'Notifications, 1 unread' }, T);
    await userEvent.click(bell);
    const panel = await screen.findByRole('dialog', { name: 'Notifications' });
    // opening doesn't mark anything read
    expect(posts).toEqual([]);
    expect(within(panel).getByText('Today')).toBeInTheDocument();
    expect(within(panel).getByText('Earlier')).toBeInTheDocument();
    expect(within(panel).getByRole('img', { name: 'Unread' })).toBeInTheDocument();
    await userEvent.click(within(panel).getByRole('tab', { name: /Unread/ }));
    expect(within(panel).queryByText('Backup finished')).not.toBeInTheDocument();
    await userEvent.click(within(panel).getByRole('button', { name: /survival-smp crashed/ }));
    await waitFor(() => expect(posts).toEqual([{ ids: [2] }]), T);
    await waitFor(() => expect(router.state.location.pathname).toBe('/servers/a4ed0a21'), T);
  });

  it('marks everything read with one click', async () => {
    const posts: unknown[] = [];
    msw.use(
      http.get('*/api/client/h0rizon/notifications', () =>
        HttpResponse.json({
          items: [
            {
              id: 5,
              kind: 'update',
              title: 'LuckPerms 5.4.145 is out',
              body: '',
              link: null,
              server_uuid: null,
              created: ago(2),
              read: false,
            },
          ],
          unread: 1,
          next: null,
        }),
      ),
      http.post('*/api/client/h0rizon/notifications/read', async ({ request }) => {
        posts.push(await request.json());
        return HttpResponse.json({ unread: 0 });
      }),
    );
    harness(<NotificationCenter />);
    await userEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }, T));
    await userEvent.click(await screen.findByRole('button', { name: 'Mark all as read' }));
    await waitFor(() => expect(posts).toEqual([{ all: true }]), T);
  });

  it('crash items offer View log and (for admins) Raise memory; the gear mutes a kind on the account', async () => {
    const patches: unknown[] = [];
    let saved: Record<string, unknown> = {};
    msw.use(
      http.get('*/api/client/account', () => HttpResponse.json({ user: { ...user, admin: true } })),
      http.get('*/api/client/account/settings', () => HttpResponse.json({ settings: saved })),
      http.patch('*/api/client/account/settings', async ({ request }) => {
        const b = (await request.json()) as { settings: Record<string, unknown> };
        patches.push(b);
        saved = { ...saved, ...b.settings };
        return HttpResponse.json({});
      }),
      http.get('*/api/client/h0rizon/notifications', () =>
        HttpResponse.json({
          items: [
            {
              id: 7,
              kind: 'crash',
              title: 'survival-smp crashed',
              body: 'It ran out of memory. Wings restarts it if crash detection is on.',
              link: '/servers/a4ed0a21-0000-0000-0000-000000000000',
              server_uuid: 'a4ed0a21-0000-0000-0000-000000000000',
              created: ago(3),
              read: false,
            },
            {
              id: 8,
              kind: 'update',
              title: 'LuckPerms 5.4.145 is out',
              body: '',
              link: null,
              server_uuid: null,
              created: ago(4),
              read: false,
            },
          ],
          unread: 2,
          next: null,
        }),
      ),
      http.post('*/api/client/h0rizon/notifications/read', () => HttpResponse.json({ unread: 1 })),
    );
    const { router } = harness(<NotificationCenter />);
    await userEvent.click(await screen.findByRole('button', { name: 'Notifications, 2 unread' }, T));
    const panel = await screen.findByRole('dialog', { name: 'Notifications' });
    expect(await within(panel).findByRole('button', { name: 'Raise memory' }, T)).toBeInTheDocument();
    await userEvent.click(within(panel).getByRole('button', { name: 'Notification settings' }));
    const set = await screen.findByRole('dialog', { name: 'Notification settings' });
    await userEvent.click(within(set).getByRole('switch', { name: 'Updates' }));
    await waitFor(
      () => expect(patches).toEqual([{ settings: { 'h0.notifications.muted': ['build', 'update'] } }]),
      T,
    );
    await userEvent.click(within(set).getByRole('button', { name: 'Back to notifications' }));
    const list = await screen.findByRole('dialog', { name: 'Notifications' });
    await waitFor(() => expect(within(list).queryByText('LuckPerms 5.4.145 is out')).toBeNull(), T);
    await userEvent.click(within(list).getByRole('button', { name: 'View log' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/servers/a4ed0a21'), T);
  });

  it('without the extension: an empty panel that says what fills it', async () => {
    msw.use(
      http.get('*/api/client/h0rizon/notifications', () =>
        HttpResponse.json({ errors: ['not found'] }, { status: 404 }),
      ),
    );
    harness(<NotificationCenter />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument(), T);
    await userEvent.click(screen.getByRole('button', { name: 'Notifications' }));
    const panel = await screen.findByRole('dialog', { name: 'Notifications' });
    expect(await within(panel).findByText('No notifications yet', {}, T)).toBeInTheDocument();
    expect(within(panel).getByText(/once the H0rizon extension v1\.0 is installed/)).toBeInTheDocument();
  });
});

describe('HealthScoreDialog', { timeout: 20_000 }, () => {
  const s = server() as never;
  const ext: ExtHealth = {
    health: {
      score: 68,
      band: 'fair',
      factors: [
        {
          key: 'memory',
          title: 'Memory is near the limit',
          evidence: '88 % on average',
          points: 10,
          tone: 'warn',
        },
        {
          key: 'crash',
          title: 'Crashed once this week',
          evidence: 'The last one ran out of memory',
          points: 5,
          tone: 'warn',
        },
      ],
      good: [{ key: 'cpu', label: 'CPU', value: '34 % avg' }],
      not_counted: ['tps'],
      calculated_at: ago(2),
    },
    window_hours: 24,
    refresh_secs: 300,
    trend_7d: 6,
    history: Array.from({ length: 40 }, (_, i) => ({ at: ago((40 - i) * 60), score: 60 + (i % 8) })),
  };
  const account = (admin: boolean) =>
    msw.use(http.get('*/api/client/account', () => HttpResponse.json({ user: { ...user, admin } })));

  it('with the extension: ranked fixes with points, the trend, Doing well and the biggest fix as primary', async () => {
    account(false);
    const view = {
      score: ext.health.score,
      factors: ext.health.factors,
      good: ext.health.good,
      notCounted: ext.health.not_counted,
    };
    harness(
      <HealthDialog s={s} open onOpenChange={() => {}} view={view} ext={ext} software="Paper 1.21.4" />,
    );
    const dlg = await screen.findByRole('dialog', { name: 'Server health' }, T);
    expect(within(dlg).getByRole('img', { name: 'Health score 68 of 100, Fair' })).toBeInTheDocument();
    expect(within(dlg).getByText('To raise the score · up to +15')).toBeInTheDocument();
    expect(within(dlg).getByText('+6 since last week')).toBeInTheDocument();
    expect(within(dlg).getByText(/Updated 2 min ago · every 5 min/)).toBeInTheDocument();
    expect(within(dlg).getByText('Crashed once this week')).toBeInTheDocument();
    // a fix the person can't do is disabled with the reason, and the primary moves on to the next one
    expect(within(dlg).getByRole('button', { name: 'Add memory' })).toBeDisabled();
    expect(within(dlg).getByText('Your admin sets the memory limit.')).toBeInTheDocument();
    expect(within(dlg).getByRole('button', { name: 'See the crash' })).toBeInTheDocument();
    expect(within(dlg).getByText('CPU')).toBeInTheDocument();
    expect(within(dlg).getByText(/Not counted: TPS/)).toBeInTheDocument();
  });

  it('without the extension: the browser score, and what it cannot count', async () => {
    account(true);
    const view = healthView({
      errors: [],
      crashes7d: 0,
      memAvg: 0.95,
      cpuAvg: 0.2,
      disk: 0.3,
      lastBackup: null,
    });
    harness(<HealthDialog s={s} open onOpenChange={() => {}} view={view} ext={null} software="" />);
    const dlg = await screen.findByRole('dialog', { name: 'Server health' }, T);
    expect(within(dlg).getByText('Memory near limit')).toBeInTheDocument();
    expect(within(dlg).getByText(/Worked out in your browser/)).toBeInTheDocument();
    expect(
      within(dlg).getByText(/Crashes, updates, Java and the trend need the H0rizon extension v1\.0/),
    ).toBeInTheDocument();
    expect(within(dlg).queryByText(/since last week/)).not.toBeInTheDocument();
    expect(await within(dlg).findByRole('button', { name: 'Fix memory first' }, T)).toBeInTheDocument();
  });

  it('says “Nothing to fix right now” at 90 or more', async () => {
    account(false);
    const view = healthView({
      errors: [],
      crashes7d: 0,
      memAvg: 0.2,
      cpuAvg: 0.2,
      disk: 0.2,
      lastBackup: Date.now(),
    });
    harness(<HealthDialog s={s} open onOpenChange={() => {}} view={view} ext={null} software="" />);
    const dlg = await screen.findByRole('dialog', { name: 'Server health' }, T);
    expect(within(dlg).getByText('Nothing to fix right now.')).toBeInTheDocument();
  });

  it('“See when” points the usage chart at the lowest score; the crash opens the console at it', async () => {
    account(false);
    const seen: { type: string; detail: unknown }[] = [];
    const rec = (e: Event) => seen.push({ type: e.type, detail: (e as CustomEvent).detail });
    window.addEventListener('h0:usage-jump', rec);
    window.addEventListener('h0:console-find', rec);
    const low = ext.history.reduce((a, b) => (b.score < a.score ? b : a));
    const view = {
      score: 70,
      factors: [
        { key: 'tps', title: 'Ticks fell behind', evidence: 'twice today', points: 5, tone: 'warn' as const },
        { key: 'crash', title: 'Crashed once', evidence: '', points: 5, tone: 'warn' as const },
      ],
      good: [],
      notCounted: [],
    };
    const closed: boolean[] = [];
    harness(
      <HealthDialog s={s} open onOpenChange={(o) => closed.push(o)} view={view} ext={ext} software="" />,
    );
    const dlg = await screen.findByRole('dialog', { name: 'Server health' }, T);
    await userEvent.click(within(dlg).getByRole('button', { name: 'See when' }));
    await userEvent.click(within(dlg).getByRole('button', { name: 'View crash' }));
    await waitFor(() =>
      expect(seen).toEqual([
        { type: 'h0:usage-jump', detail: { at: Date.parse(low.at) } },
        { type: 'h0:console-find', detail: { q: 'crash' } },
      ]),
    );
    expect(closed).toContain(false);
    window.removeEventListener('h0:usage-jump', rec);
    window.removeEventListener('h0:console-find', rec);
  });
});

describe('Pre-generation (Chunky)', { timeout: 20_000 }, () => {
  const s = server() as never;
  const list = (names: string[]) =>
    HttpResponse.json({
      is_filesystem_primary: true,
      is_filesystem_writable: true,
      is_filesystem_fast: true,
      uploads: [],
      entries: {
        total: names.length,
        per_page: 100,
        page: 1,
        data: names.map((name) => ({
          name,
          file: true,
          directory: false,
          size: 1000,
          mode: '-rw-r--r--',
          mode_bits: '644',
          mime: 'application/java-archive',
          created: '2026-11-01T00:00:00Z',
          modified: '2026-11-01T00:00:00Z',
          editable: false,
          symlink: false,
        })),
      },
    });

  it('without Chunky: points to it in the Marketplace', async () => {
    msw.use(
      http.get('*/api/client/servers/:id/files/list', ({ request }) =>
        new URL(request.url).searchParams.get('directory') === '/plugins'
          ? list(['EssentialsX.jar'])
          : list([]),
      ),
    );
    harness(<Pregen s={s} home="/" level="world" info={null} running lines={[]} send={() => true} />);
    expect(await screen.findByText('Pre-generate the world', {}, T)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Find Chunky' })).toHaveAttribute(
      'href',
      '/market/modrinth/chunky',
    );
  });

  it('with Chunky: shows progress from the console and pauses or starts with its commands', async () => {
    msw.use(
      http.get('*/api/client/servers/:id/files/list', ({ request }) =>
        new URL(request.url).searchParams.get('directory') === '/plugins'
          ? list(['Chunky-Bukkit-1.4.28.jar'])
          : list([]),
      ),
    );
    const sent: string[] = [];
    const line =
      '[12:00:01 INFO]: [Chunky] Task running for world. Processed: 164220 chunks (41.00%), ETA: 0:18:00, Rate: 150.0 cps, Current: 3, 4';
    harness(
      <Pregen
        s={s}
        home="/"
        level="world"
        info={null}
        running
        lines={[line]}
        send={(c) => {
          sent.push(c);
          return true;
        }}
      />,
    );
    expect(await screen.findByText('Running', {}, T)).toBeInTheDocument();
    expect(screen.getByText('41 % · about 18 min left')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Pre-generation' })).toHaveAttribute(
      'aria-valuenow',
      '41',
    );
    expect(screen.getByText(/164 220 of 400 537 chunks/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(sent).toEqual(['chunky pause']);
  });

  it('starts a pre-generation out to a radius', async () => {
    msw.use(
      http.get('*/api/client/servers/:id/files/list', ({ request }) =>
        new URL(request.url).searchParams.get('directory') === '/mods'
          ? list(['chunky-fabric-1.4.27.jar'])
          : list([]),
      ),
    );
    const sent: string[] = [];
    harness(
      <Pregen
        s={s}
        home="/"
        level="world"
        info={null}
        running
        lines={[]}
        send={(c) => {
          sent.push(c);
          return true;
        }}
      />,
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Pre-generate…' }, T));
    const dlg = await screen.findByRole('dialog', { name: 'Pre-generate world' });
    const r = within(dlg).getByRole('textbox', { name: 'Radius in blocks' });
    await userEvent.clear(r);
    await userEvent.type(r, '1000');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Start' }));
    expect(sent).toEqual(['chunky world world', 'chunky center 0 0', 'chunky radius 1000', 'chunky start']);
  });
});

describe('Creator Follow', { timeout: 20_000 }, () => {
  const base = () =>
    msw.use(
      http.get('*/api/settings', () => HttpResponse.json(settings)),
      http.get('*/api/client/account', () => HttpResponse.json({ user })),
      http.get('*/api/announcements', () => HttpResponse.json({ announcements: [] })),
      http.get('*/api/client/servers', () =>
        HttpResponse.json({ servers: { total: 0, per_page: 100, page: 1, data: [] } }),
      ),
      http.get('*/api/client/h0rizon/notifications', () =>
        HttpResponse.json({ errors: ['x'] }, { status: 404 }),
      ),
      http.get('*/api/client/h0rizon/market/modrinth/authors/abc', () =>
        HttpResponse.json({ author: { id: 'abc', name: 'Pop', bio: 'Makes Chunky.' }, projects: [] }),
      ),
    );

  it('follows a creator and shows the followers', async () => {
    base();
    const calls: string[] = [];
    msw.use(
      http.get('*/api/client/h0rizon/market/modrinth/authors/abc/follow', () =>
        HttpResponse.json({ following: false, followers: 1200 }),
      ),
      http.put('*/api/client/h0rizon/market/modrinth/authors/abc/follow', () => {
        calls.push('PUT');
        return HttpResponse.json({ following: true, followers: 1201 });
      }),
    );
    renderApp('/market/creators/modrinth/abc');
    expect(await screen.findByText('1.2K', {}, T)).toBeInTheDocument();
    expect(screen.getByText('Followers')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Follow' }));
    await waitFor(() => expect(calls).toEqual(['PUT']), T);
    expect(await screen.findByRole('button', { name: 'Following' }, T)).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('without the extension there is no Follow and no Followers stat', async () => {
    base();
    msw.use(
      http.get('*/api/client/h0rizon/market/modrinth/authors/abc/follow', () =>
        HttpResponse.json({ errors: ['x'] }, { status: 404 }),
      ),
    );
    renderApp('/market/creators/modrinth/abc');
    expect(await screen.findByRole('heading', { name: 'Pop' }, T)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Share' })).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'Follow' })).not.toBeInTheDocument();
    expect(screen.queryByText('Followers')).not.toBeInTheDocument();
  });
});

describe('World map terrain', () => {
  it('draws the regions nearest the spawn first and skips files it can’t read', () => {
    const r = (x: number, z: number, size = 100_000) => ({
      x,
      z,
      path: `/world/region/r.${x}.${z}.mca`,
      size,
      modified: '2026-11-01T00:00:00Z',
    });
    const all = [r(5, 5), r(0, 0), r(-1, 0), r(9, 9), r(1, 1, 4096), r(2, 2, 999_999_999)];
    expect(pickRegions(all, { x: 0, z: 0 }, 2).map((x) => `${x.x},${x.z}`)).toEqual(['0,0', '-1,0']);
    expect(pickRegions(all, { x: 2600, z: 2600 }, 1)[0]).toMatchObject({ x: 5, z: 5 });
    expect(pickRegions(all, null, 100)).toHaveLength(4);
  });
});
