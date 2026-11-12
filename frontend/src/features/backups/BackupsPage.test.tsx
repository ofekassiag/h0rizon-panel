import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DialogHost } from '@/components/ui/Dialog';
import { pickOption } from '@/test/select';
import { BackupsPage } from './BackupsPage';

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
  ...o,
});

function mockApi(
  opts: { state?: string; limit?: number; backups?: unknown[]; system?: unknown[]; startup?: string } = {},
) {
  const calls: { method: string; path: string; body: string }[] = [];
  const server = {
    uuid: 'srv',
    name: 's',
    is_owner: true,
    is_suspended: false,
    is_transferring: false,
    status: null,
    permissions: [],
    startup: opts.startup ?? 'java -jar server.jar',
    feature_limits: { backups: opts.limit ?? 3, allocations: 1, databases: 0, schedules: 0 },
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
      if (u.pathname.endsWith('/resources'))
        return json(200, { resources: { state: opts.state ?? 'offline' } });
      if (u.pathname.endsWith('/backups/usage'))
        return json(200, { usage: { server: 2097152, database_instance: 0 } });
      if (u.pathname.endsWith('/backups/system')) {
        const data = opts.system ?? [];
        return json(200, { backups: { total: data.length, per_page: 100, page: 1, data } });
      }
      if (u.pathname.endsWith('/export')) return json(202, { identifier: 'op' });
      if (u.pathname.endsWith('/download'))
        return json(200, { url: 'https://node.example/download/backup?token=t' });
      if (u.pathname.endsWith('/backups') && input.method === 'GET') {
        const data = opts.backups ?? [backup('a'), backup('b', { is_locked: true })];
        return json(200, { backups: { total: data.length, per_page: 100, page: 1, data } });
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
        path: '/servers/:id/files/*',
        element: <p>files page</p>,
      },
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
    {
      initialEntries: ['/servers/srv/backups'],
    },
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

describe('BackupsPage', () => {
  it('shows usage, statuses, and blocks deleting locked backups', async () => {
    mockApi();
    setup();
    expect(await screen.findByText(/2 of 3 backups used · 2.0 MiB stored/)).toBeInTheDocument();
    expect(screen.getByText('Ready')).toBeInTheDocument();
    expect(screen.getByText('Locked')).toBeInTheDocument();
    const menu = await openMenu('backup-b');
    expect(within(menu).getByRole('menuitem', { name: /Delete \(unlock first\)/ })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('creates a backup with the given name', async () => {
    const calls = mockApi();
    setup();
    await userEvent.click(await screen.findByRole('button', { name: /Create backup/ }));
    await userEvent.type(await screen.findByLabelText('Name (optional)'), 'before-update{Enter}');
    await waitFor(() =>
      expect(calls.some((c) => c.method === 'POST' && c.path.endsWith('/backups'))).toBe(true),
    );
    expect(JSON.parse(calls.find((c) => c.method === 'POST')?.body ?? '{}')).toEqual({
      name: 'before-update',
      ignored_files: [],
    });
  });

  it('disables creating at the limit', async () => {
    mockApi({ limit: 2 });
    setup();
    expect(await screen.findByText(/reached the backup limit/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Create backup/ })).toBeDisabled();
  });

  it('refuses to restore while the server runs', async () => {
    const calls = mockApi({ state: 'running' });
    setup();
    const menu = await openMenu('backup-a');
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'Restore' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent('Stop the server first');
    expect(calls.some((c) => c.path.endsWith('/restore'))).toBe(false);
  });

  it('restores without wiping files unless the clean-restore box is ticked', async () => {
    const calls = mockApi();
    setup();
    const menu = await openMenu('backup-a');
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'Restore' }));
    const dlg = await screen.findByRole('dialog');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Restore' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/backups/a/restore'))).toBe(true));
    expect(JSON.parse(calls.find((c) => c.path.endsWith('/restore'))?.body ?? '{}')).toEqual({
      truncate_directory: false,
      restore_startup: false,
      database_instance_uuid: null,
    });
  });

  it('marks instance backups with the instances they leave out', async () => {
    mockApi({
      startup: 'sh .h0/boot.sh',
      backups: [backup('a', { ignored_files: ['/instances/old/', '/instances/creative/'] }), backup('b')],
    });
    setup();
    expect(await screen.findByText(/without instances old, creative/)).toBeInTheDocument();
    expect(screen.getAllByText(/without instance/)).toHaveLength(1);
  });

  it('never offers a clean restore on an instance server', async () => {
    const calls = mockApi({ startup: 'sh .h0/boot.sh' });
    setup();
    const menu = await openMenu('backup-a');
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'Restore' }));
    const dlg = await screen.findByRole('dialog');
    expect(within(dlg).queryByRole('checkbox')).toBeNull();
    expect(dlg).toHaveTextContent(/other instances, are kept/);
    await userEvent.click(within(dlg).getByRole('button', { name: 'Restore' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/backups/a/restore'))).toBe(true));
    expect(JSON.parse(calls.find((c) => c.path.endsWith('/restore'))?.body ?? '{}').truncate_directory).toBe(
      false,
    );
  });

  it('explains when backups are disabled', async () => {
    mockApi({ limit: 0, backups: [] });
    setup();
    expect(await screen.findByText('Backups are not enabled for this server.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Create backup/ })).not.toBeInTheDocument();
  });
  it('shows system backups read-only and exports a backup into the files', async () => {
    const calls = mockApi({
      backups: [backup('a', { kind: 'server', is_browsable: true })],
      system: [backup('sys', { name: 'nightly/policy', kind: 'server' })],
    });
    setup();
    const sys = await screen.findByRole('region', { name: 'System backups' });
    await userEvent.click(within(sys).getByRole('button', { name: 'Actions for nightly/policy' }));
    const items = (await screen.findAllByRole('menuitem')).map((m) => m.textContent);
    expect(items).toContain('Export to files…');
    expect(items.some((t) => /Delete|Rename|Lock/.test(t ?? ''))).toBe(false);
    await userEvent.click(screen.getByRole('menuitem', { name: /Export to files/ }));
    const dlg = await screen.findByRole('dialog');
    await userEvent.clear(within(dlg).getByLabelText('Folder'));
    await userEvent.type(within(dlg).getByLabelText('Folder'), '/exports');
    expect(within(dlg).getByText('Creates /exports/nightly-policy.tar.gz')).toBeInTheDocument();
    await userEvent.click(within(dlg).getByRole('button', { name: 'Export' }));
    await screen.findByText('files page');
    const ex = calls.find((c) => c.path.endsWith('/backups/sys/export'));
    expect(JSON.parse(ex?.body ?? '{}')).toEqual({
      path: '/exports/nightly-policy.tar.gz',
      archive_format: 'tar_gz',
      foreground: false,
    });
  });
  it('offers Browse files only for browsable backups', async () => {
    mockApi({ backups: [backup('a', { kind: 'server', is_browsable: true }), backup('b')] });
    setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for backup-a' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Browse files' }));
    await screen.findByText('files page');
  });
  it('downloads a streaming backup in a chosen format and shows its details', async () => {
    const calls = mockApi({
      backups: [
        backup('a', { kind: 'server', is_streaming: true, checksum: 'sha256:abc', metadata: { world: 'w' } }),
      ],
    });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for backup-a' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Download as…' }));
    const dlg = await screen.findByRole('dialog');
    await pickOption(userEvent.setup(), within(dlg).getByRole('combobox', { name: 'Format' }), /zip/);
    await userEvent.click(within(dlg).getByRole('button', { name: 'Download' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/backups/a/download'))).toBe(true));
    expect(click).toHaveBeenCalled();
    click.mockRestore();
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for backup-a' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Details' }));
    expect(await screen.findByText('sha256:abc')).toBeInTheDocument();
  });
});
