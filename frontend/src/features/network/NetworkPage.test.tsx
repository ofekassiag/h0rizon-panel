import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DialogHost } from '@/components/ui/Dialog';
import { NetworkPage } from './NetworkPage';

const alloc = (uuid: string, port: number, o: Record<string, unknown> = {}) => ({
  uuid,
  ip: '10.0.0.5',
  ip_alias: 'play.example',
  port,
  notes: null,
  is_primary: false,
  created: '2026-11-09T00:00:00Z',
  ...o,
});

function mockApi(o: { perms?: string[]; limit?: number; status?: Record<string, number> } = {}) {
  const calls: { method: string; path: string; body: string }[] = [];
  const server = {
    uuid: 'srv',
    name: 's',
    is_owner: !o.perms,
    is_suspended: false,
    status: null,
    permissions: o.perms ?? [],
    feature_limits: { backups: 0, allocations: o.limit ?? 3, databases: 0, schedules: 0 },
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: Request) => {
      const u = new URL(input.url);
      calls.push({
        method: input.method,
        path: u.pathname,
        body: input.method === 'GET' ? '' : await input.text(),
      });
      const json = (s: number, b: unknown) =>
        new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });
      const forced = o.status?.[`${input.method} ${u.pathname}`];
      if (forced) return json(forced, { errors: ['nope'] });
      if (u.pathname === '/api/client/servers/srv') return json(200, { server });
      if (u.pathname.endsWith('/allocations') && input.method === 'GET') {
        const data = [alloc('b', 25566, { notes: 'Voice' }), alloc('a', 25565, { is_primary: true })];
        return json(200, { allocations: { total: 2, per_page: 100, page: 1, data } });
      }
      if (u.pathname.endsWith('/allocations') && input.method === 'POST')
        return json(200, { allocation: alloc('c', 25567) });
      if (u.pathname === '/api/client/permissions')
        return json(200, {
          user_permissions: {},
          admin_permissions: {},
          server_permissions: {
            control: {
              description: 'Power and console',
              permissions: { console: 'Send commands', start: 'Start' },
            },
            files: { description: 'Files', permissions: { read: 'List files', delete: 'Delete files' } },
          },
        });
      if (u.pathname.endsWith('/subusers') && input.method === 'GET')
        return json(200, {
          subusers: {
            total: 1,
            per_page: 100,
            page: 1,
            data: [
              {
                user: { uuid: 'u1', username: 'alex', totp_enabled: true, created: '2026-11-01T00:00:00Z' },
                permissions: ['control.console'],
                ignored_files: [],
                created: '2026-11-01T00:00:00Z',
              },
            ],
          },
        });
      if (input.method !== 'GET') return json(200, {});
      return json(404, {});
    }),
  );
  return calls;
}

function setup(el: React.ReactNode) {
  const router = createMemoryRouter(
    [
      {
        path: '/servers/:id/x',
        element: (
          <>
            {el}
            <DialogHost />
          </>
        ),
      },
    ],
    { initialEntries: ['/servers/srv/x'] },
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

const openMenu = async (name: string) => {
  await userEvent.click(await screen.findByRole('button', { name: `Actions for ${name}` }));
  return screen.getByRole('menu');
};

afterEach(() => vi.unstubAllGlobals());

describe('NetworkPage', () => {
  it('lists ports primary-first with alias, notes and usage', async () => {
    mockApi();
    setup(<NetworkPage />);
    const rows = await screen.findAllByText(/play\.example:/);
    expect(rows.map((r) => r.textContent)).toEqual(['play.example:25565', 'play.example:25566']);
    expect(screen.getByText('2 of 3 ports used')).toBeInTheDocument();
    expect(screen.getByText('Primary')).toBeInTheDocument();
    expect(screen.getByText(/Voice/)).toBeInTheDocument();
  });

  it('cannot remove the primary port; can make another primary', async () => {
    const calls = mockApi();
    setup(<NetworkPage />);
    let menu = await openMenu('play.example:25565');
    expect(within(menu).getByRole('menuitem', { name: /Remove \(primary port\)/ })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await userEvent.keyboard('{Escape}');
    menu = await openMenu('play.example:25566');
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'Make primary' }));
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Make primary' }),
    );
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
    const c = calls.find((x) => x.method === 'PATCH');
    expect(c?.path).toBe('/api/client/servers/srv/allocations/b');
    expect(JSON.parse(c?.body ?? '{}')).toEqual({ primary: true });
  });

  it('adds a port, and disables adding at the limit', async () => {
    const calls = mockApi();
    setup(<NetworkPage />);
    await userEvent.click(await screen.findByRole('button', { name: /Add port/ }));
    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
  });

  it('disables adding at the limit', async () => {
    mockApi({ limit: 2 });
    setup(<NetworkPage />);
    expect(await screen.findByText(/reached the port limit/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Add port/ })).toBeDisabled();
  });
});
