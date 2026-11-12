import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DialogHost } from '@/components/ui/Dialog';
import { Dashboard } from './Dashboard';

const srv = (uuid: string, o: Record<string, unknown> = {}) => ({
  uuid,
  uuid_short: uuid,
  name: `srv-${uuid}`,
  is_owner: true,
  is_suspended: false,
  is_transferring: false,
  node_maintenance_enabled: false,
  status: null,
  permissions: [],
  egg: { name: 'Paper' },
  node_name: 'node1',
  limits: { memory: 1024, cpu: 0, disk: 0, swap: 0 },
  allocation: { ip: '10.0.0.1', ip_alias: null, port: 25565 },
  ...o,
});

function mockApi(o: { admin?: boolean; groups?: unknown[]; none?: boolean } = {}) {
  const calls: { method: string; path: string; search: string; body: string }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: Request) => {
      const u = new URL(input.url);
      calls.push({
        method: input.method,
        path: u.pathname,
        search: u.search,
        body: input.method === 'GET' ? '' : await input.text(),
      });
      const json = (s: number, b: unknown) =>
        new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });
      const page = (data: unknown[]) => ({ total: data.length, per_page: 100, page: 1, data });
      if (u.pathname === '/api/client/account')
        return json(200, { user: { uuid: 'me', username: 'ofek', admin: !!o.admin, role: null } });
      if (u.pathname === '/api/client/servers') {
        if (u.searchParams.get('other') === 'true')
          return json(200, { servers: page([srv('x', { is_owner: false, name: 'theirs' })]) });
        const all = o.none
          ? []
          : [
              srv('a'),
              srv('b', { permissions: ['control.start'], is_owner: false, node_maintenance_enabled: true }),
            ];
        const q = u.searchParams.get('search') ?? '';
        return json(200, { servers: page(all.filter((s) => s.name.includes(q))) });
      }
      if (u.pathname.endsWith('/resources'))
        return json(200, {
          resources: {
            state: 'offline',
            cpu_absolute: 0,
            memory_bytes: 0,
            memory_limit_bytes: 0,
            disk_bytes: 0,
          },
        });
      if (u.pathname === '/api/client/servers/groups' && input.method === 'GET')
        return json(200, {
          server_groups: o.groups ?? [
            { uuid: 'g1', name: 'Game servers', order: 0, server_order: ['a'], created: 'x' },
          ],
        });
      if (u.pathname === '/api/client/servers/groups/g1' && input.method === 'GET')
        return json(200, { servers: page([srv('a')]) });
      if (u.pathname === '/api/client/account/activity') return json(200, { activities: page([]) });
      if (input.method !== 'GET') return json(200, {});
      return json(404, {});
    }),
  );
  return calls;
}

function setup() {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  const router = createMemoryRouter(
    [
      {
        path: '/',
        element: (
          <>
            <Dashboard />
            <DialogHost />
          </>
        ),
      },
      { path: '/servers/:id', element: <p>server page</p> },
    ],
    { initialEntries: ['/'] },
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

afterEach(() => vi.unstubAllGlobals());

describe('Dashboard servers (Calagopus features)', () => {
  it('shows a get-started card instead of empty stats for a new account', async () => {
    mockApi({ none: true });
    setup();
    expect(await screen.findByRole('region', { name: 'Get started' })).toBeInTheDocument();
    expect(screen.queryByText('Servers online')).toBeNull();
  });

  it('keeps the normal view for an admin with no servers of their own', async () => {
    mockApi({ none: true, admin: true });
    setup();
    expect(await screen.findByText('Servers online')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Get started' })).toBeNull();
  });

  it('shows Foreign and node maintenance badges', async () => {
    mockApi();
    setup();
    expect(await screen.findByText('srv-b')).toBeInTheDocument();
    expect(screen.getByText('Foreign')).toBeInTheDocument();
    expect(screen.getByText('Node maintenance')).toBeInTheDocument();
  });

  it('starts an offline server from its card', async () => {
    const calls = mockApi();
    setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Start srv-a' }));
    await waitFor(() =>
      expect(calls.find((c) => c.path === '/api/client/servers/a/power')?.body).toBe('{"action":"start"}'),
    );
    // srv-b only has control.start, and no Stop is offered for an offline server
    expect(screen.getByRole('button', { name: 'Start srv-b' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Stop / })).toBeNull();
  });

  it('searches and opens the first match with Enter', async () => {
    const calls = mockApi();
    const router = setup();
    await screen.findByText('srv-a');
    await userEvent.type(screen.getByLabelText('Search servers'), 'srv-b');
    await waitFor(() =>
      expect(calls.some((c) => c.path === '/api/client/servers' && c.search.includes('search=srv-b'))).toBe(
        true,
      ),
    );
    await waitFor(() => expect(screen.queryByText('srv-a')).toBeNull());
    await userEvent.type(screen.getByLabelText('Search servers'), '{Enter}');
    expect(router.state.location.pathname).toBe('/servers/b');
  });

  it('bulk power only targets servers the user may control', async () => {
    const calls = mockApi();
    setup();
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Select srv-a' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select srv-b' }));
    const bar = screen.getByRole('toolbar', { name: 'Bulk power actions' });
    expect(within(bar).getByRole('button', { name: 'Start (2)' })).toBeEnabled();
    expect(within(bar).getByRole('button', { name: 'Stop (1)' })).toBeEnabled(); // srv-b lacks control.stop
    await userEvent.click(within(bar).getByRole('button', { name: 'Stop (1)' }));
    await waitFor(() =>
      expect(calls.filter((c) => c.path.endsWith('/power')).map((c) => c.path)).toEqual([
        '/api/client/servers/a/power',
      ]),
    );
  });

  it("offers other users' servers only to admins", async () => {
    mockApi();
    setup();
    await screen.findByText('srv-a');
    expect(screen.queryByRole('switch', { name: "Show other users' servers" })).toBeNull();
  });

  it("admins can include other users' servers", async () => {
    mockApi({ admin: true });
    setup();
    await userEvent.click(await screen.findByRole('switch', { name: "Show other users' servers" }));
    expect(await screen.findByText('theirs')).toBeInTheDocument();
  });

  it('groups: list members and remove one without deleting the server', async () => {
    const calls = mockApi();
    setup();
    await userEvent.click(await screen.findByRole('tab', { name: 'Grouped' }));
    const g = await screen.findByRole('region', { name: 'Group Game servers' });
    expect(await within(g).findByText('srv-a')).toBeInTheDocument();
    await userEvent.click(within(g).getByRole('button', { name: 'Remove srv-a from Game servers' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
    expect(JSON.parse(calls.find((c) => c.method === 'PATCH')?.body ?? '{}')).toEqual({
      name: 'Game servers',
      server_order: [],
    });
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
  });

  it('creates a group', async () => {
    const calls = mockApi({ groups: [] });
    setup();
    await userEvent.click(await screen.findByRole('tab', { name: 'Grouped' }));
    await userEvent.click(await screen.findByRole('button', { name: /Create group/ }));
    await userEvent.type(await screen.findByLabelText('Group name'), 'Minigames{Enter}');
    await waitFor(() =>
      expect(calls.some((c) => c.method === 'POST' && c.path === '/api/client/servers/groups')).toBe(true),
    );
    expect(JSON.parse(calls.find((c) => c.method === 'POST')?.body ?? '{}')).toEqual({
      name: 'Minigames',
      server_order: [],
    });
  });
});
