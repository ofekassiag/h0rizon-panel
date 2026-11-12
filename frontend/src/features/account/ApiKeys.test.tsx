import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DialogHost } from '@/components/ui/Dialog';
import { AccountPage } from './AccountPage';

const cat = (g: string, ks: string[]) => ({
  [g]: { description: g, permissions: Object.fromEntries(ks.map((k) => [k, k])) },
});

function mockApi(o: { admin?: boolean; keys?: unknown[] } = {}) {
  const calls: { method: string; path: string; body: string }[] = [];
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
      if (u.pathname === '/api/client/account')
        return json(200, {
          user: {
            uuid: 'me',
            username: 'ofek',
            email: 'e@x.y',
            email_verified: true,
            totp_enabled: false,
            admin: !!o.admin,
            role: null,
          },
        });
      if (u.pathname === '/api/settings') return json(200, { user: { max_api_key_count: 50 }, app: {} });
      if (u.pathname === '/api/client/permissions')
        return json(200, {
          user_permissions: cat('servers', ['read']),
          server_permissions: cat('control', ['console', 'start']),
          admin_permissions: cat('nodes', ['read']),
        });
      if (u.pathname === '/api/client/account/api-keys' && input.method === 'GET')
        return json(200, {
          api_keys: { total: (o.keys ?? []).length, per_page: 100, page: 1, data: o.keys ?? [] },
        });
      if (u.pathname === '/api/client/account/api-keys' && input.method === 'POST')
        return json(200, { api_key: {}, key: 'c7sp_SECRET123' });
      if (u.pathname.endsWith('/recreate')) return json(200, { key: 'c7sp_NEW456' });
      return json(input.method === 'GET' ? 404 : 200, {});
    }),
  );
  return calls;
}

function setup() {
  const router = createMemoryRouter(
    [
      {
        path: '/me',
        element: (
          <>
            <AccountPage />
            <DialogHost />
          </>
        ),
      },
    ],
    { initialEntries: ['/me?tab=api'] },
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('API keys', () => {
  it('creates a scoped, expiring, IP-limited key and shows the secret once', async () => {
    const calls = mockApi();
    setup();
    await userEvent.click(await screen.findByRole('button', { name: /Create key/ }));
    const form = screen.getByRole('region', { name: 'Create API key' });
    await userEvent.type(within(form).getByLabelText('Name'), 'Backups');
    await userEvent.type(within(form).getByLabelText(/Allowed IPs/), '203.0.113.4');
    await userEvent.click(
      await within(form).findByRole('checkbox', { name: 'All server control permissions' }),
    );
    expect(within(form).queryByText(/^Admin/)).toBeNull(); // not an admin
    await userEvent.click(within(form).getByRole('button', { name: 'Create key' }));
    expect(await screen.findByText('c7sp_SECRET123')).toBeInTheDocument();
    const b = JSON.parse(calls.find((c) => c.method === 'POST')?.body ?? '{}');
    expect(b).toMatchObject({
      name: 'Backups',
      allowed_ips: ['203.0.113.4'],
      server_permissions: ['control.console', 'control.start'],
      user_permissions: [],
      admin_permissions: [],
    });
    const days = (Date.parse(b.expires) - Date.now()) / 86400_000;
    expect(Math.round(days)).toBe(90);
    await userEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByText('c7sp_SECRET123')).toBeNull();
  });

  it('offers admin scopes only to admins', async () => {
    mockApi({ admin: true });
    setup();
    await userEvent.click(await screen.findByRole('button', { name: /Create key/ }));
    expect(await screen.findByRole('checkbox', { name: 'All admin nodes permissions' })).toBeInTheDocument();
  });

  it('recreates a secret after confirmation', async () => {
    mockApi({
      keys: [
        {
          uuid: 'k1',
          name: 'ci',
          key_start: 'c7sp_ab',
          allowed_ips: [],
          enabled: true,
          user_permissions: [],
          admin_permissions: [],
          server_permissions: ['control.console'],
          created: '2026-11-01T00:00:00Z',
        },
      ],
    });
    setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for ci' }));
    await userEvent.click(
      within(screen.getByRole('menu')).getByRole('menuitem', { name: 'Recreate secret' }),
    );
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Recreate' }),
    );
    await waitFor(() => expect(screen.getByText('c7sp_NEW456')).toBeInTheDocument());
  });
});
