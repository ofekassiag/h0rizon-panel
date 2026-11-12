import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DialogHost } from '@/components/ui/Dialog';
import type { ApiFullUser } from '@/lib/api/types';
import { FirstRun, NewServerButton } from './NewServer';

type Call = { method: string; path: string; body: string; key: string | null };

function mockApi(
  quota: { status: number; body?: unknown },
  create: { status: number; body: unknown }[] = [],
) {
  const calls: Call[] = [];
  const replies = [...create];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: Request) => {
      const u = new URL(input.url);
      calls.push({
        method: input.method,
        path: u.pathname,
        body: input.method === 'GET' ? '' : await input.text(),
        key: input.headers.get('Idempotency-Key'),
      });
      const json = (s: number, b: unknown) =>
        new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });
      if (u.pathname === '/api/client/h0rizon/servers/quota') return json(quota.status, quota.body ?? {});
      if (u.pathname === '/api/client/h0rizon/servers' && input.method === 'POST') {
        const r = replies.shift() ?? { status: 201, body: { server: 'new-uuid', created: true } };
        if (r.status === -1) throw new TypeError('network down');
        return json(r.status, r.body);
      }
      return json(404, {});
    }),
  );
  return calls;
}

const quota = (o: Record<string, unknown> = {}) => ({
  status: 200,
  body: {
    enabled: true,
    max_servers: 2,
    used: 0,
    plan: { memory_mb: 4096, disk_mb: 20480, cpu_percent: 200, backups: 2 },
    ...o,
  },
});

function setup(
  account: Partial<ApiFullUser> = { uuid: 'me', username: 'u', admin: false, role: null },
  first = false,
) {
  const router = createMemoryRouter(
    [
      {
        path: '/',
        element: (
          <>
            {first ? (
              <FirstRun account={account as ApiFullUser} />
            ) : (
              <NewServerButton account={account as ApiFullUser} />
            )}
            <DialogHost />
          </>
        ),
      },
      { path: '/servers/:id/instances', element: <p>instances page</p> },
    ],
    { initialEntries: ['/'] },
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('NewServerButton', () => {
  it('is disabled with a reason when the extension or self-serve is missing', async () => {
    mockApi({ status: 404 });
    setup();
    const b = await screen.findByRole('button', { name: 'New server' });
    expect(b).toBeDisabled();
    expect(b).toHaveAttribute('title', expect.stringMatching(/isn't turned on/));
  });

  it('links admins to the classic admin when self-serve is off', async () => {
    mockApi(quota({ enabled: false }));
    setup({ uuid: 'me', username: 'a', admin: true, role: null });
    await waitFor(() =>
      expect(screen.getByRole('link', { name: 'New server' })).toHaveAttribute(
        'href',
        'https://old.ofekassiag.com/admin/servers/new',
      ),
    );
  });

  it('is disabled when the quota is used up', async () => {
    mockApi(quota({ used: 2 }));
    setup();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'New server' })).toHaveAttribute(
        'title',
        "You've used all 2 of your servers.",
      ),
    );
    expect(screen.getByRole('button', { name: 'New server' })).toBeDisabled();
  });

  it('creates a server with an idempotency key and opens its Instances page', async () => {
    const calls = mockApi(quota());
    setup();
    const b = await screen.findByRole('button', { name: 'New server' });
    await waitFor(() => expect(b).toBeEnabled());
    await userEvent.click(b);
    const dlg = await screen.findByRole('dialog');
    expect(dlg).toHaveTextContent('4 GiB memory, 20 GiB disk and 2 CPU cores');
    await userEvent.type(within(dlg).getByLabelText('Server name'), '  Survival  ');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Create server' }));
    expect(await screen.findByText('instances page')).toBeInTheDocument();
    const post = calls.find((c) => c.method === 'POST');
    expect(JSON.parse(post?.body ?? '')).toEqual({ name: 'Survival' });
    expect(post?.key).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
  });

  it('retries a dropped request with the same key, but not a refusal', async () => {
    const calls = mockApi(quota(), [{ status: -1, body: null }]);
    setup();
    const b = await screen.findByRole('button', { name: 'New server' });
    await waitFor(() => expect(b).toBeEnabled());
    await userEvent.click(b);
    await userEvent.type(within(await screen.findByRole('dialog')).getByLabelText('Server name'), 'Abc');
    await userEvent.click(screen.getByRole('button', { name: 'Create server' }));
    expect(await screen.findByText('instances page')).toBeInTheDocument();
    const posts = calls.filter((c) => c.method === 'POST');
    expect(posts).toHaveLength(2);
    expect(posts[0]?.key).toBe(posts[1]?.key);
  });

  it('shows the refusal and stays put', async () => {
    const calls = mockApi(quota(), [{ status: 403, body: { errors: ["you've reached your server limit"] } }]);
    setup();
    const b = await screen.findByRole('button', { name: 'New server' });
    await waitFor(() => expect(b).toBeEnabled());
    await userEvent.click(b);
    await userEvent.type(within(await screen.findByRole('dialog')).getByLabelText('Server name'), 'Abc');
    await userEvent.click(screen.getByRole('button', { name: 'Create server' }));
    await waitFor(() => expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1));
    expect(screen.queryByText('instances page')).toBeNull();
  });
});

describe('FirstRun', () => {
  it('invites a user with a quota to create their first server', async () => {
    mockApi(quota({ max_servers: 1 }));
    setup(undefined, true);
    const card = await screen.findByRole('region', { name: 'Get started' });
    await waitFor(() => expect(card).toHaveTextContent('You can create one server.'));
    expect(within(card).getByRole('button', { name: 'New server' })).toBeEnabled();
  });

  it('says in words why a user without self-serve has no server', async () => {
    mockApi({ status: 404 });
    setup(undefined, true);
    const card = await screen.findByRole('region', { name: 'Get started' });
    await waitFor(() => expect(card).toHaveTextContent(/Ask an administrator to create one/));
    expect(within(card).getByRole('button', { name: 'New server' })).toBeDisabled();
  });

  it('tells a user who used their quota how to free a slot', async () => {
    mockApi(quota({ max_servers: 2, used: 2 }));
    setup(undefined, true);
    const card = await screen.findByRole('region', { name: 'Get started' });
    await waitFor(() => expect(card).toHaveTextContent(/used all 2 of your servers/));
  });
});
