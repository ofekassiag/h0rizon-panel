import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { eventDetail, eventLabel, fileLink } from '@/lib/activity';
import { AccountActivityPage, ServerActivityPage } from './ActivityLog';

const row = (event: string, o: Record<string, unknown> = {}) => ({
  user: { uuid: 'u1', username: 'alex', totp_enabled: false, created: 'x' },
  impersonator: null,
  event,
  ip: '203.0.113.7',
  data: {},
  is_api: false,
  is_schedule: false,
  created: '2026-11-09T10:00:00Z',
  ...o,
});

function mockApi(o: { perms?: string[]; total?: number } = {}) {
  const calls: URL[] = [];
  const server = {
    uuid: 'srv',
    name: 's',
    is_owner: !o.perms,
    is_suspended: false,
    status: null,
    permissions: o.perms ?? [],
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: Request) => {
      const u = new URL(input.url);
      calls.push(u);
      const json = (s: number, b: unknown) =>
        new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });
      if (u.pathname === '/api/client/servers/srv') return json(200, { server });
      const data = [
        row('server:power.restart', { data: { action: 'restart' } }),
        row('server:file.write', { data: { file: '/plugins/x/config.yml' } }),
        row('server:schedule.trigger', { user: null, is_schedule: true, ip: null }),
        row('server:console.command', {
          is_api: true,
          impersonator: { uuid: 'a', username: 'admin' },
          data: { command: 'say hi' },
        }),
      ];
      if (u.pathname.endsWith('/activity'))
        return json(200, { activities: { total: o.total ?? 4, per_page: 25, page: 1, data } });
      return json(404, {});
    }),
  );
  return calls;
}

function setup(el: React.ReactNode, path = '/servers/srv/activity') {
  const router = createMemoryRouter(
    [
      { path: '/servers/:id/activity', element: el },
      { path: '/activity', element: el },
      { path: '/servers/:id/files/*', element: <p>files page</p> },
    ],
    { initialEntries: [path] },
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

afterEach(() => vi.unstubAllGlobals());

describe('activity helpers', () => {
  it('humanises namespaced events', () => {
    expect(eventLabel('server:power.restart')).toBe('Power: restart');
    expect(eventLabel('server:file.write')).toBe('Files written');
    expect(eventLabel('server:database-instance.user.create')).toBe('Managed database user created');
    expect(eventLabel('user:api-key.update')).toBe('API key updated');
    expect(eventLabel('server:whatever.new-thing')).toBe('Whatever new thing');
    expect(eventDetail({ files: ['a', 'b', 'c', 'd'] })).toBe('a, b, c +1');
    expect(fileLink('server:file.write', { file: '/x.yml' })).toBe('/x.yml');
    expect(fileLink('server:file.delete', { file: '/x.yml' })).toBeNull();
  });
});

describe('ServerActivityPage', () => {
  it('shows actors (web/API/schedule), impersonation, IPs and readable events', async () => {
    mockApi();
    setup(<ServerActivityPage />);
    expect(await screen.findByText('Power: restart')).toBeInTheDocument();
    expect(screen.getByText('Schedule')).toBeInTheDocument();
    expect(screen.getByText('(API)')).toBeInTheDocument();
    expect(screen.getByText(/Impersonated by admin/)).toBeInTheDocument();
    expect(screen.getAllByText('203.0.113.7').length).toBe(3);
    expect(screen.getByText('server:console.command · say hi')).toBeInTheDocument();
  });

  it('hides IPs without activity.read-ip', async () => {
    mockApi({ perms: ['activity.read'] });
    setup(<ServerActivityPage />);
    await screen.findByText('Power: restart');
    expect(screen.queryByText('203.0.113.7')).toBeNull();
  });

  it('filters by user and searches through the API', async () => {
    const calls = mockApi();
    setup(<ServerActivityPage />);
    await userEvent.click((await screen.findAllByRole('button', { name: 'alex' }))[0] as HTMLElement);
    await waitFor(() => expect(calls.at(-1)?.searchParams.get('user')).toBe('u1'));
    expect(screen.getByRole('button', { name: /Clear user filter/ })).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Search activity'), 'power');
    await waitFor(() => expect(calls.at(-1)?.searchParams.get('search')).toBe('power'));
  });

  it('links file writes to the editor and pages through results', async () => {
    const calls = mockApi({ total: 60 });
    const router = setup(<ServerActivityPage />);
    expect(await screen.findByText('Page 1 of 3')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(calls.at(-1)?.searchParams.get('page')).toBe('2'));
    await userEvent.click(screen.getByRole('link', { name: 'Open file' }));
    expect(router.state.location.pathname).toBe('/servers/srv/files/plugins/x');
    expect(router.state.location.search).toBe(`?edit=${encodeURIComponent('/plugins/x/config.yml')}`);
  });
});

describe('AccountActivityPage', () => {
  it('uses the account log', async () => {
    const calls = mockApi();
    setup(<AccountActivityPage />, '/activity');
    expect(await screen.findByText('Power: restart')).toBeInTheDocument();
    expect(calls.some((c) => c.pathname === '/api/client/account/activity')).toBe(true);
  });
});
