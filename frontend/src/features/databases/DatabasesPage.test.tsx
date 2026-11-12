import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DialogHost } from '@/components/ui/Dialog';
import { DatabasesPage, jdbc } from './DatabasesPage';

const db = (uuid: string, o: Record<string, unknown> = {}) => ({
  uuid,
  database_host_uuid: 'h1',
  type: 'mysql',
  host: '10.0.0.9',
  port: 3306,
  name: `s1_${uuid}`,
  is_locked: false,
  username: `u1_${uuid}`,
  created: '2026-11-01T00:00:00Z',
  ...o,
});

function mockApi(
  o: {
    dbs?: unknown[];
    hosts?: unknown[];
    instances?: unknown[];
    templates?: unknown[];
    limit?: number;
    perms?: string[];
  } = {},
) {
  const calls: { method: string; path: string; search: string; body: string }[] = [];
  const server = {
    uuid: 'srv',
    uuid_short: 'a4ed0a21',
    name: 's',
    is_owner: !o.perms,
    is_suspended: false,
    status: null,
    permissions: o.perms ?? [],
    feature_limits: { backups: 0, allocations: 1, databases: o.limit ?? 3, schedules: 0 },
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
      const P = '/api/client/servers/srv/databases';
      const page = (data: unknown[]) => ({ total: data.length, per_page: 100, page: 1, data });
      if (u.pathname === '/api/client/servers/srv') return json(200, { server });
      if (u.pathname === P && input.method === 'GET')
        return json(200, { databases: page(o.dbs ?? [db('a'), db('b', { is_locked: true })]) });
      if (u.pathname === `${P}/hosts`)
        return json(200, {
          database_hosts: o.hosts ?? [
            {
              uuid: 'h1',
              name: 'Main MySQL',
              maintenance_enabled: false,
              type: 'mysql',
              host: '10.0.0.9',
              port: 3306,
            },
          ],
        });
      if (u.pathname === `${P}/instances` && input.method === 'GET')
        return json(200, { instances: page(o.instances ?? []) });
      if (u.pathname === `${P}/instances/templates`) return json(200, { templates: o.templates ?? [] });
      if (u.pathname === `${P}/a` && input.method === 'GET')
        return json(200, { database: { ...db('a'), password: 'pw123' } });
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
        path: '/servers/:id/databases',
        element: (
          <>
            <DatabasesPage />
            <DialogHost />
          </>
        ),
      },
    ],
    { initialEntries: ['/servers/srv/databases'] },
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

describe('DatabasesPage', () => {
  it('builds JDBC strings per engine', () => {
    expect(jdbc(db('a') as Parameters<typeof jdbc>[0], 'pw')).toBe('jdbc:mysql://u1_a:pw@10.0.0.9:3306/s1_a');
    expect(jdbc(db('a', { type: 'postgres', port: 5432 }) as Parameters<typeof jdbc>[0], null)).toBe(
      'jdbc:postgresql://u1_a:<password>@10.0.0.9:5432/s1_a',
    );
  });

  it('explains when nothing is configured (no hosts, no templates)', async () => {
    mockApi({ dbs: [], hosts: [] });
    setup();
    expect(await screen.findByText(/No database hosts or managed-database templates/)).toBeInTheDocument();
  });

  it('lists classic databases with the shared limit; managed tab hidden when irrelevant', async () => {
    mockApi();
    setup();
    expect(await screen.findByText('s1_a')).toBeInTheDocument();
    expect(screen.getByText('2 of 3 maximum databases')).toBeInTheDocument();
    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.getByText('Locked')).toBeInTheDocument();
  });

  it('shows connection details with the password only on request', async () => {
    const calls = mockApi();
    setup();
    const menu = await openMenu('s1_a');
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'Details' }));
    const det = await screen.findByRole('region', { name: 'Connection details for s1_a' });
    await waitFor(() => expect(within(det).getByText(/••••/)).toBeInTheDocument());
    expect(within(det).getByText('jdbc:mysql://u1_a:<password>@10.0.0.9:3306/s1_a')).toBeInTheDocument();
    await userEvent.click(within(det).getByRole('button', { name: 'Show' }));
    expect(within(det).getAllByText(/pw123/).length).toBeGreaterThan(0);
    expect(calls.find((c) => c.path.endsWith('/databases/a'))?.search).toBe('?include_password=true');
  });

  it('hides the password without databases.read-password', async () => {
    mockApi({ perms: ['databases.read'] });
    setup();
    const menu = await openMenu('s1_a');
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'Details' }));
    expect(await screen.findByText(/needs databases.read-password/)).toBeInTheDocument();
  });

  it('requires typing the name to delete, and blocks locked databases', async () => {
    const calls = mockApi();
    setup();
    let menu = await openMenu('s1_b');
    expect(within(menu).getByRole('menuitem', { name: 'Delete (unlock first)' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await userEvent.keyboard('{Escape}');
    menu = await openMenu('s1_a');
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'Delete' }));
    const dlg = await screen.findByRole('dialog');
    await userEvent.type(within(dlg).getByLabelText('Type s1_a to confirm'), 's1_x');
    expect(within(dlg).getByRole('button', { name: 'Delete' })).toBeDisabled();
    await userEvent.clear(within(dlg).getByLabelText('Type s1_a to confirm'));
    await userEvent.type(within(dlg).getByLabelText('Type s1_a to confirm'), 's1_a');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Delete' }));
    await waitFor(() =>
      expect(calls.some((c) => c.method === 'DELETE' && c.path.endsWith('/databases/a'))).toBe(true),
    );
  });

  it('shows both tabs when managed templates exist', async () => {
    mockApi({
      templates: [
        {
          uuid: 't1',
          name: 'Small MariaDB',
          type: 'mariadb',
          docker_images: { '11': 'mariadb:11' },
          memory: 512,
          swap: 0,
          disk: 1024,
          cpu: 0,
          version: 1,
          created: 'x',
        },
      ],
    });
    setup();
    await userEvent.click(await screen.findByRole('tab', { name: 'Managed databases' }));
    expect(screen.getByText('No managed databases yet.')).toBeInTheDocument();
  });
});
