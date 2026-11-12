import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DialogHost } from '@/components/ui/Dialog';
import { BackupsPage } from './BackupsPage';
import { retentionSummary } from './groups';

const backup = (uuid: string, o: Record<string, unknown> = {}) => ({
  uuid,
  name: `backup-${uuid}`,
  is_successful: true,
  is_locked: false,
  bytes: 1048576,
  files: 10,
  completed: '2026-11-09T10:00:00Z',
  created: '2026-11-09T09:59:00Z',
  deletion_status: null,
  backup_group_uuid: null,
  retention_status: null,
  ...o,
});
const group = {
  uuid: 'g1',
  name: 'Nightly',
  order: 0,
  retention: { count: 5, daily: 7 },
  total_backups: 1,
  usable_backups: 1,
  usable_unlocked_backups: 1,
  created: 'x',
};

function mockApi() {
  const calls: { method: string; path: string; body: string }[] = [];
  const server = {
    uuid: 'srv',
    name: 's',
    is_owner: true,
    is_suspended: false,
    is_transferring: false,
    status: null,
    permissions: [],
    feature_limits: { backups: 5, allocations: 1, databases: 0, schedules: 0 },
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
      if (u.pathname === '/api/client/servers/srv') return json(200, { server });
      if (u.pathname === '/api/settings') return json(200, { server: { max_backup_group_count: 10 } });
      if (u.pathname.endsWith('/resources')) return json(200, { resources: { state: 'offline' } });
      if (u.pathname.endsWith('/backups/usage'))
        return json(200, { usage: { server: 2097152, database_instance: 0 } });
      if (u.pathname.endsWith('/backups/groups') && input.method === 'GET')
        return json(200, { backup_groups: [group] });
      if (u.pathname.endsWith('/backups') && input.method === 'GET') {
        const data = [
          backup('a', {
            backup_group_uuid: 'g1',
            retention_status: {
              state: 'retained',
              retention: { count: 5, daily: 7 },
              rule: 'daily',
              rules: ['count', 'daily'],
              expires: null,
            },
          }),
          backup('b'),
        ];
        return json(200, { backups: { total: 2, per_page: 100, page: 1, data } });
      }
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
        path: '/servers/:id/backups',
        element: (
          <>
            <BackupsPage />
            <DialogHost />
          </>
        ),
      },
    ],
    { initialEntries: ['/servers/srv/backups'] },
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}
const body = (calls: { method: string; path: string; body: string }[], m: string, end: string) =>
  JSON.parse(calls.filter((c) => c.method === m && c.path.endsWith(end)).at(-1)?.body ?? 'null');

afterEach(() => vi.unstubAllGlobals());

describe('backup groups', () => {
  it('summarises retention rules', () => {
    expect(retentionSummary({ count: 5, daily: 7, weekly: 0 })).toBe('Keep latest: 5, Keep daily: 7');
    expect(retentionSummary({})).toBeNull();
  });

  it('shows groups with their backups, retention badges, and an Ungrouped section', async () => {
    mockApi();
    setup();
    const g = await screen.findByRole('region', { name: 'Backup group Nightly' });
    expect(await within(g).findByText('backup-a')).toBeInTheDocument();
    expect(within(g).getByText('Daily: 7')).toBeInTheDocument();
    expect(within(g).getByText('Retention')).toHaveAttribute('title', 'Keep latest: 5, Keep daily: 7');
    const u = screen.getByRole('region', { name: 'Ungrouped backups' });
    expect(within(u).getByText('backup-b')).toBeInTheDocument();
  });

  it('moves a backup into a group and back out', async () => {
    const calls = mockApi();
    setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for backup-b' }));
    await userEvent.click(
      within(screen.getByRole('menu')).getByRole('menuitem', { name: 'Move to Nightly' }),
    );
    await waitFor(() => expect(body(calls, 'PATCH', '/backups/b')).toEqual({ backup_group_uuid: 'g1' }));
    await userEvent.click(screen.getByRole('button', { name: 'Actions for backup-a' }));
    await userEvent.click(
      within(screen.getByRole('menu')).getByRole('menuitem', { name: 'Remove from group' }),
    );
    await waitFor(() => expect(body(calls, 'PATCH', '/backups/a')).toEqual({ backup_group_uuid: null }));
  });

  it('creates a group with retention rules (empty = off)', async () => {
    const calls = mockApi();
    setup();
    await userEvent.click(await screen.findByRole('button', { name: /Create group/ }));
    const form = screen.getByRole('region', { name: 'Create backup group' });
    await userEvent.type(within(form).getByLabelText('Group name'), 'Weekly');
    await userEvent.type(within(form).getByLabelText('Keep weekly'), '4');
    await userEvent.click(within(form).getByRole('button', { name: 'Create' }));
    await waitFor(() =>
      expect(body(calls, 'POST', '/backups/groups')).toEqual({
        name: 'Weekly',
        retention: { count: 0, days: 0, daily: 0, weekly: 4, monthly: 0, yearly: 0 },
      }),
    );
  });

  it('creates a backup inside a group', async () => {
    const calls = mockApi();
    setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Create backup in Nightly' }));
    await userEvent.type(await screen.findByLabelText('Name (optional)'), 'pre-update{Enter}');
    await waitFor(() =>
      expect(body(calls, 'POST', '/backups')).toEqual({
        name: 'pre-update',
        ignored_files: [],
        backup_group_uuid: 'g1',
      }),
    );
  });

  it('deletes a group (typed name) keeping its backups, optionally locking them', async () => {
    const calls = mockApi();
    setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Delete Nightly' }));
    await userEvent.type(await screen.findByLabelText('Type Nightly to confirm'), 'Nightly{Enter}');
    const dlg = await screen.findByRole('dialog', { name: 'Lock the backups first?' });
    await userEvent.click(within(dlg).getByRole('checkbox'));
    await userEvent.click(within(dlg).getByRole('button', { name: 'Delete group' }));
    await waitFor(() => expect(body(calls, 'DELETE', '/backups/groups/g1')).toEqual({ lock_backups: true }));
  });
});
