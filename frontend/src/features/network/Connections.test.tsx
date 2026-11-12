import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DialogHost } from '@/components/ui/Dialog';
import { hostnameError } from './Connections';
import { NetworkPage } from './NetworkPage';

const peer = (uuid: string, name: string) => ({
  server_uuid: uuid,
  server_name: name,
  name: name.toLowerCase(),
  alias: `${uuid}0000000`.slice(0, 8),
  address: '127.0.1.2',
  ports: [{ port: 25577, protocols: ['tcp'], created: 'x' }],
  created: 'x',
});

function mockApi(state: Record<string, unknown>) {
  const calls: { method: string; path: string; search: string; body: string }[] = [];
  const server = {
    uuid: 'srv',
    uuid_short: 'a4ed0a21',
    name: 'Lobby',
    is_owner: true,
    is_suspended: false,
    status: null,
    permissions: [],
    feature_limits: { allocations: 1 },
  };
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
      if (u.pathname === '/api/client/servers/srv') return json(200, { server });
      if (u.pathname === '/api/settings') return json(200, { server: { max_tunnel_port_count: 10 } });
      if (u.pathname.endsWith('/allocations'))
        return json(200, { allocations: { total: 0, per_page: 100, page: 1, data: [] } });
      if (u.pathname === '/api/client/servers/srv/tunnel' && input.method === 'GET')
        return json(200, { ports: [], allocation_ports: [25565], outgoing: [], incoming: [], ...state });
      if (u.pathname.endsWith('/connections/available'))
        return json(200, {
          servers: { total: 1, per_page: 100, page: 1, data: [{ uuid: 'p2', name: 'Survival' }] },
        });
      if (input.method !== 'GET') return json(200, {});
      return json(404, {});
    }),
  );
  return calls;
}

function setup() {
  const router = createMemoryRouter(
    [
      {
        path: '/servers/:id/network',
        element: (
          <>
            <NetworkPage />
            <DialogHost />
          </>
        ),
      },
    ],
    { initialEntries: ['/servers/srv/network'] },
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}
const open = async () => userEvent.click(await screen.findByRole('tab', { name: 'Connections' }));

afterEach(() => vi.unstubAllGlobals());

describe('private network', () => {
  it('validates hostnames like Calagopus', () => {
    expect(hostnameError('lobby-1')).toBeNull();
    expect(hostnameError('')).toBeNull();
    expect(hostnameError('-bad')).toMatch(/dash/);
    expect(hostnameError('Lobby')).toMatch(/lowercase/);
    expect(hostnameError('deadbeef')).toMatch(/reserved/);
  });

  it('explains when the node is not on the private network (this install today)', async () => {
    mockApi({ supported: false, tunnel: null });
    setup();
    await open();
    expect(await screen.findByText(/not on the private network, so it can't join/)).toBeInTheDocument();
  });

  it('joins with an optional hostname', async () => {
    const calls = mockApi({ supported: true, tunnel: null });
    setup();
    await open();
    await userEvent.click(await screen.findByRole('button', { name: 'Join private network' }));
    await userEvent.type(await screen.findByLabelText('Hostname (optional)'), 'lobby{Enter}');
    await waitFor(() =>
      expect(calls.some((c) => c.method === 'POST' && c.path.endsWith('/srv/tunnel'))).toBe(true),
    );
    expect(JSON.parse(calls.find((c) => c.method === 'POST')?.body ?? '{}')).toEqual({ name: 'lobby' });
  });

  it('grants and revokes each direction on the right server', async () => {
    const calls = mockApi({
      supported: true,
      tunnel: { name: 'lobby', alias: 'a4ed0a21', address: '127.0.1.1', created: 'x' },
      outgoing: [peer('p1', 'Proxy')],
      incoming: [],
    });
    setup();
    await open();
    expect(await screen.findByText(/Reach it at proxy.tunnel/)).toBeInTheDocument();
    // inbound grant is a POST on the PEER's route
    await userEvent.click(screen.getByRole('switch', { name: 'Proxy can reach this server' }));
    await waitFor(() =>
      expect(
        calls.some((c) => c.method === 'POST' && c.path === '/api/client/servers/p1/tunnel/connections'),
      ).toBe(true),
    );
    expect(
      JSON.parse(calls.find((c) => c.path === '/api/client/servers/p1/tunnel/connections')?.body ?? '{}'),
    ).toEqual({ server: 'srv' });
    // outbound revoke asks first, then DELETE …/p1?incoming=false on this server
    await userEvent.click(screen.getByRole('switch', { name: 'This server can reach Proxy' }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'DELETE')).toBe(true));
    const d = calls.find((c) => c.method === 'DELETE');
    expect(d?.path).toBe('/api/client/servers/srv/tunnel/connections/p1');
    expect(d?.search).toBe('?incoming=false');
  });

  it('edits offered ports with one-click allocation ports', async () => {
    const calls = mockApi({ supported: true, tunnel: { name: 'lobby', alias: 'a4ed0a21', created: 'x' } });
    setup();
    await open();
    await userEvent.click(await screen.findByRole('button', { name: 'Edit ports' }));
    await userEvent.click(screen.getByRole('button', { name: '+ 25565' }));
    await userEvent.click(
      within(screen.getByRole('region', { name: 'Offered ports' })).getByRole('button', { name: 'Save' }),
    );
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
    expect(JSON.parse(calls.find((c) => c.method === 'PUT')?.body ?? '{}')).toEqual({
      ports: [{ port: 25565, protocols: ['tcp'] }],
    });
  });
});
