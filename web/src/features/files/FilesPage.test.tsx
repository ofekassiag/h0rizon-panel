import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server, settings, user } from '@/test/fixtures';
import { server as msw } from '@/test/msw';
import { renderApp } from '@/test/render';

const entry = (name: string, o: Record<string, unknown> = {}) => ({
  name,
  mode: '-rw-r--r--',
  mode_bits: '644',
  size: 1200,
  size_physical: 4096,
  editable: true,
  inner_editable: false,
  directory: false,
  file: true,
  symlink: false,
  virtual: false,
  mime: 'text/plain',
  created: '2026-11-01T00:00:00Z',
  modified: new Date(Date.now() - 3 * 60_000).toISOString(),
  ...o,
});
const dir = (name: string) => entry(name, { directory: true, file: false, size: 0, editable: false });

const TREE: Record<string, unknown[]> = {
  '/': [
    entry('server.properties'),
    dir('plugins'),
    dir('world'),
    entry('paper.jar', { editable: false, size: 5e7 }),
  ],
  '/plugins': [entry('config.yml'), entry('worth.yml')],
};

function setup(perms = ['*']) {
  const calls: { method: string; path: string; body?: unknown; query?: string }[] = [];
  msw.use(
    http.get('*/api/settings', () => HttpResponse.json(settings)),
    http.get('*/api/client/account', () => HttpResponse.json({ user })),
    http.get('*/api/announcements', () => HttpResponse.json({ announcements: [] })),
    http.get('*/api/client/servers', () =>
      HttpResponse.json({
        servers: {
          total: 1,
          per_page: 100,
          page: 1,
          data: [server({ permissions: perms, is_owner: perms[0] === '*' })],
        },
      }),
    ),
    http.get('*/api/client/servers/:id', () =>
      HttpResponse.json({
        server: server({
          permissions: perms,
          is_owner: perms[0] === '*',
          sftp_host: 'node1.example.com',
          sftp_port: 2022,
        }),
      }),
    ),
    http.get('*/api/client/servers/:id/announcements', () => HttpResponse.json({ announcements: [] })),
    http.get('*/api/client/servers/:id/websocket', () =>
      HttpResponse.json({ token: 't', socket: 'wss://x/ws' }),
    ),
    http.get('*/api/client/servers/:id/activity', () =>
      HttpResponse.json({
        activities: {
          total: 1,
          per_page: 25,
          page: 1,
          data: [
            {
              event: 'server:file.write',
              data: { file: '/plugins/config.yml' },
              user,
              is_api: false,
              is_schedule: false,
              created: new Date().toISOString(),
            },
          ],
        },
      }),
    ),
    http.get('*/api/client/servers/:id/files/list', ({ request }) => {
      const d = new URL(request.url).searchParams.get('directory') ?? '/';
      const data = TREE[d] ?? [];
      return HttpResponse.json({
        is_filesystem_primary: true,
        is_filesystem_writable: true,
        is_filesystem_fast: true,
        entries: { total: data.length, per_page: 500, page: 1, data },
        uploads: [],
      });
    }),
    http.get('*/api/client/servers/:id/files/directory-sizes', () =>
      HttpResponse.json({
        directory_sizes: {
          name: '/',
          size: 3e9,
          size_physical: 3e9,
          files_size: 5e7,
          inaccessible_size: 0,
          other_size: 0,
          other_count: 0,
          truncated: false,
          children: [
            { name: 'world', size: 2e9 },
            { name: 'plugins', size: 4e8 },
          ],
        },
      }),
    ),
    http.get('*/api/client/servers/:id/files/trash', () =>
      HttpResponse.json({
        entries: {
          total: 1,
          per_page: 100,
          page: 1,
          data: [
            {
              uuid: '11111111-1111-4111-8111-111111111111',
              name: 'old-spawn',
              path: '/old-spawn',
              directory: true,
              file: false,
              size: 10,
              deleted: new Date().toISOString(),
            },
          ],
        },
      }),
    ),
    http.get('*/api/client/servers/:id/files/contents', () => HttpResponse.text('debug: false\n')),
    http.post('*/api/client/servers/:id/files/write', async ({ request }) => {
      calls.push({
        method: 'write',
        path: new URL(request.url).searchParams.get('file') ?? '',
        body: await request.text(),
      });
      return HttpResponse.json({});
    }),
    http.post('*/api/client/servers/:id/files/delete', async ({ request }) => {
      const body = await request.json();
      calls.push({ method: 'delete', path: '', body });
      return HttpResponse.json({ deleted: 2, entries: [{}, {}] });
    }),
    http.post('*/api/client/servers/:id/files/create-directory', async ({ request }) => {
      calls.push({ method: 'mkdir', path: '', body: await request.json() });
      return HttpResponse.json({});
    }),
    http.post('*/api/client/servers/:id/files/trash/restore', async ({ request }) => {
      calls.push({ method: 'restore', path: '', body: await request.json() });
      return HttpResponse.json({});
    }),
  );
  return calls;
}

describe('Files', () => {
  it('lists a folder (folders first), opens a sub-folder and shows the side column', async () => {
    setup();
    renderApp('/servers/a4ed0a21/files');
    const rows = await screen.findAllByRole('checkbox', { name: /^Select (?!all)/ }, { timeout: 5000 });
    expect(rows.map((r) => r.getAttribute('aria-label'))).toEqual([
      'Select plugins',
      'Select world',
      'Select paper.jar',
      'Select server.properties',
    ]);
    expect(screen.getByText('2 folders · 2 files · 47.7 MiB')).toBeInTheDocument();
    expect(
      await screen.findByText('sftp://node1.example.com:2022', {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.getByText(`${user.username}.a4ed0a21`)).toBeInTheDocument();
    expect(await screen.findByRole('img', { name: /Worlds 1\.9 GiB/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: 'plugins', hidden: false }));
    expect(await screen.findByRole('checkbox', { name: 'Select config.yml' })).toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: 'Path' })).getByText('plugins')).toHaveAttribute(
      'aria-current',
      'location',
    );
  });

  it('shows plugin counts, the newest log and links server.properties to Game settings', async () => {
    setup();
    const list = (data: unknown[]) =>
      HttpResponse.json({
        is_filesystem_primary: true,
        is_filesystem_writable: true,
        is_filesystem_fast: true,
        entries: { total: data.length, per_page: 500, page: 1, data },
        uploads: [],
      });
    msw.use(
      http.get('*/api/client/servers/:id/files/list', ({ request }) => {
        const d = new URL(request.url).searchParams.get('directory') ?? '/';
        if (d === '/') return list([...(TREE['/'] ?? []), dir('logs')]);
        if (d === '/plugins')
          return list([entry('Essentials.jar'), entry('LuckPerms.jar'), entry('old.jar.disabled'), dir('x')]);
        if (d === '/logs') return list([entry('latest.log'), entry('2026-11-01-1.log.gz')]);
        return list([]);
      }),
    );
    renderApp('/servers/a4ed0a21/files');
    expect(await screen.findByText(/^2 plugins · /, {}, { timeout: 5000 })).toBeInTheDocument();
    expect(await screen.findByText(/^latest\.log · 3 minutes ago$/)).toBeInTheDocument();
    const props = screen.getByRole('link', { name: /server\.properties.*Opens in Game settings/ });
    expect(props.getAttribute('href')).toMatch(/\/servers\/a4ed0a21\/settings#configuration$/);
  });

  it('looks further back than one page of activity for the "By" column', async () => {
    setup();
    const pages: string[] = [];
    const ev = (file: string, username: string) => ({
      event: 'server:file.write',
      data: { file },
      user: { ...user, username },
      is_api: false,
      is_schedule: false,
      created: new Date().toISOString(),
    });
    msw.use(
      http.get('*/api/client/servers/:id/activity', ({ request }) => {
        const q = new URL(request.url).searchParams;
        pages.push(`${q.get('page')}:${q.get('search')}`);
        const data =
          q.get('page') === '1'
            ? Array.from({ length: 100 }, (_, i) => ev(`/other-${i}.txt`, 'steve'))
            : [ev('/plugins/worth.yml', 'alexandra')];
        return HttpResponse.json({ activities: { total: 101, per_page: 100, page: 1, data } });
      }),
    );
    renderApp('/servers/a4ed0a21/files?path=%2Fplugins');
    expect(await screen.findByText('alexandra', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(pages).toEqual(['1:server:file.', '2:server:file.']);
  });

  it('opens the row actions on right-click (round 4)', async () => {
    setup();
    renderApp('/servers/a4ed0a21/files');
    const box = await screen.findByRole('checkbox', { name: 'Select paper.jar' }, { timeout: 5000 });
    const row = box.closest('.tr') as HTMLElement;
    await userEvent.pointer({ keys: '[MouseRight]', target: row });
    const menu = await screen.findByRole('menu');
    expect(within(menu).getByRole('menuitem', { name: 'Rename' })).toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: 'Delete' })).toBeInTheDocument();
  });

  it('selects files, shows the selection bar, and deletes to the trash after a confirm', async () => {
    const calls = setup();
    renderApp('/servers/a4ed0a21/files?path=%2Fplugins');
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Select all' }, { timeout: 5000 }));
    const bar = screen.getByRole('toolbar', { name: '2 selected' });
    await userEvent.click(within(bar).getByRole('button', { name: 'Delete' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Delete', hidden: false }));
    await waitFor(() => expect(calls.find((c) => c.method === 'delete')).toBeTruthy());
    expect(calls.find((c) => c.method === 'delete')?.body).toEqual({
      root: '/plugins',
      files: ['config.yml', 'worth.yml'],
      permanent: false,
    });
    expect(await screen.findByText('Moved 2 to the Trash')).toBeInTheDocument();
  });

  it('edits a text file and saves with Ctrl+S', async () => {
    const calls = setup();
    renderApp('/servers/a4ed0a21/files?path=%2Fplugins');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Actions for config.yml' }, { timeout: 5000 }),
    );
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }));
    const box = await screen.findByRole('textbox', { name: 'Contents of config.yml' });
    await waitFor(() => expect(box).toHaveValue('debug: false\n'));
    await userEvent.clear(box);
    await userEvent.type(box, 'debug: true{Control>}s{/Control}');
    await waitFor(() => expect(calls.find((c) => c.method === 'write')).toBeTruthy());
    expect(calls.find((c) => c.method === 'write')).toMatchObject({
      path: '/plugins/config.yml',
      body: 'debug: true',
    });
  });

  it('creates a folder and checks the name first', async () => {
    const calls = setup();
    renderApp('/servers/a4ed0a21/files');
    await userEvent.click(await screen.findByRole('button', { name: 'New folder' }, { timeout: 5000 }));
    const input = await screen.findByRole('textbox', { name: 'Name' });
    await userEvent.type(input, 'plugins{Enter}');
    expect(await screen.findByText('Something with that name is already here.')).toBeInTheDocument();
    await userEvent.clear(input);
    await userEvent.type(input, 'backups{Enter}');
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'mkdir')?.body).toEqual({ root: '/', name: 'backups' }),
    );
  });

  it('lists the trash and restores an item', async () => {
    const calls = setup();
    renderApp('/servers/a4ed0a21/files?tab=trash');
    expect(await screen.findByText('old-spawn', {}, { timeout: 5000 })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Restore' }));
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'restore')?.body).toEqual({
        entries: [{ uuid: '11111111-1111-4111-8111-111111111111', path: null }],
        overwrite: false,
      }),
    );
  });

  it('opens a file in the Advanced editor, marks it unsaved and saves with Ctrl+S', async () => {
    const calls = setup();
    renderApp('/servers/a4ed0a21/files?path=%2Fplugins&view=advanced');
    await userEvent.click(await screen.findByRole('button', { name: 'config.yml' }, { timeout: 5000 }));
    const ed = await screen.findByRole('textbox', { name: 'config.yml' });
    await waitFor(() => expect(ed).toHaveValue('debug: false\n'));
    await userEvent.click(ed);
    await userEvent.type(ed, '#');
    expect(await screen.findByRole('button', { name: 'Close config.yml (unsaved)' })).toBeInTheDocument();
    expect(screen.getByText('1 unsaved')).toBeInTheDocument();
    await userEvent.keyboard('{Control>}s{/Control}');
    await waitFor(() => expect(calls.find((c) => c.method === 'write')).toBeTruthy());
    expect(await screen.findByText('All saved')).toBeInTheDocument();
  });

  it('restores an unsaved draft after a reload', async () => {
    setup();
    localStorage.setItem(
      'h0:draft:a4ed0a21:/plugins/config.yml',
      JSON.stringify({ text: 'debug: true\n', saved: 'debug: false\n' }),
    );
    renderApp('/servers/a4ed0a21/files?path=%2Fplugins&view=advanced');
    await userEvent.click(await screen.findByRole('button', { name: 'config.yml' }, { timeout: 5000 }));
    const ed = await screen.findByRole('textbox', { name: 'config.yml' });
    await waitFor(() => expect(ed).toHaveValue('debug: true\n'));
    expect(screen.getByText('1 unsaved')).toBeInTheDocument();
    localStorage.clear();
  });

  it('asks before closing an unsaved tab', async () => {
    setup();
    renderApp('/servers/a4ed0a21/files?path=%2Fplugins&view=advanced');
    await userEvent.click(await screen.findByRole('button', { name: 'config.yml' }, { timeout: 5000 }));
    const ed = await screen.findByRole('textbox', { name: 'config.yml' });
    await waitFor(() => expect(ed).toHaveValue('debug: false\n'));
    await userEvent.type(ed, 'x');
    await userEvent.click(screen.getByRole('button', { name: 'Close config.yml (unsaved)' }));
    expect(await screen.findByRole('dialog', { name: 'Save changes to config.yml?' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Don’t save' }));
    await waitFor(() =>
      expect(screen.queryByRole('textbox', { name: 'config.yml' })).not.toBeInTheDocument(),
    );
  });

  it('lists backups and restores one without wiping the folder', async () => {
    const calls = setup();
    const done = new Date(Date.now() - 3_600_000).toISOString();
    const b = (uuid: string, name: string, o = {}) => ({
      uuid,
      name,
      kind: 'server',
      ignored_files: [],
      is_successful: true,
      is_locked: false,
      is_browsable: true,
      is_streaming: false,
      checksum: 'sha256:9f2c000000000000000000a71e',
      bytes: 812 * 1024 ** 2,
      files: 10,
      metadata: {},
      created: done,
      completed: done,
      ...o,
    });
    msw.use(
      http.get('*/api/client/servers/:id/backups', () =>
        HttpResponse.json({
          backups: {
            total: 2,
            per_page: 100,
            page: 1,
            data: [
              b('11111111-0000-4000-8000-000000000001', 'Nightly'),
              b('11111111-0000-4000-8000-000000000002', 'Broken', { is_successful: false }),
            ],
          },
        }),
      ),
      http.get('*/api/client/servers/:id/backups/usage', () =>
        HttpResponse.json({ usage: { server: 1e9, database_instance: 0 } }),
      ),
      http.get('*/api/client/servers/:id/schedules', () =>
        HttpResponse.json({ schedules: { total: 0, per_page: 100, page: 1, data: [] } }),
      ),
      http.get('*/api/client/servers/:id/backups/groups', () => HttpResponse.json({ backup_groups: [] })),
      http.post('*/api/client/servers/:id/backups/:b/restore', async ({ request, params }) => {
        calls.push({ method: 'restore-backup', path: String(params.b), body: await request.json() });
        return HttpResponse.json({});
      }),
    );
    renderApp('/servers/a4ed0a21/files?tab=backups');
    expect(await screen.findByText('Nightly', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByText(/sha256 9f2c…a71e/)).toBeInTheDocument();
    expect(screen.getByText('Failed')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Restore' }));
    const dlg = await screen.findByRole('dialog', { name: 'Restore Nightly?' });
    await userEvent.click(within(dlg).getByRole('checkbox', { name: /Back up the current files first/ }));
    await userEvent.click(within(dlg).getByRole('button', { name: 'Restore' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'restore-backup')).toBeTruthy());
    expect(calls.find((c) => c.method === 'restore-backup')?.body).toMatchObject({
      truncate_directory: false,
    });
  });

  it('files backups into folders: filter, move, and create straight into one (plan §5)', async () => {
    const calls = setup();
    const done = new Date(Date.now() - 3_600_000).toISOString();
    const G = '55555555-0000-4000-8000-000000000001';
    const b = (uuid: string, name: string, group: string | null) => ({
      uuid,
      name,
      kind: 'server',
      backup_group_uuid: group,
      ignored_files: [],
      is_successful: true,
      is_locked: false,
      is_browsable: true,
      is_streaming: false,
      checksum: null,
      bytes: 1024 ** 2,
      files: 1,
      metadata: {},
      created: done,
      completed: done,
    });
    const rec =
      (method: string) =>
      async ({ request }: { request: Request }) => {
        calls.push({ method, path: new URL(request.url).pathname, body: await request.json() });
        return HttpResponse.json({});
      };
    msw.use(
      http.get('*/api/client/servers/:id/backups', () =>
        HttpResponse.json({
          backups: {
            total: 2,
            per_page: 100,
            page: 1,
            data: [
              b('11111111-0000-4000-8000-000000000001', 'Nightly', null),
              b('11111111-0000-4000-8000-000000000002', 'Before update', G),
            ],
          },
        }),
      ),
      http.get('*/api/client/servers/:id/backups/usage', () =>
        HttpResponse.json({ usage: { server: 1e9, database_instance: 0 } }),
      ),
      http.get('*/api/client/servers/:id/schedules', () =>
        HttpResponse.json({ schedules: { total: 0, per_page: 100, page: 1, data: [] } }),
      ),
      http.get('*/api/client/servers/:id/backups/groups', () =>
        HttpResponse.json({
          backup_groups: [
            {
              uuid: G,
              name: 'Updates',
              order: 0,
              retention: { count: 3, days: 0, daily: 0, weekly: 0, monthly: 0, yearly: 0 },
              total_backups: 1,
              usable_backups: 1,
              usable_unlocked_backups: 1,
              created: done,
            },
          ],
        }),
      ),
      http.patch('*/api/client/servers/:id/backups/:b', rec('patch-backup')),
      http.post('*/api/client/servers/:id/backups', async ({ request }) => {
        calls.push({ method: 'create-backup', path: '', body: await request.json() });
        return HttpResponse.json({ backup: { uuid: 'x' } });
      }),
    );
    renderApp('/servers/a4ed0a21/files?tab=backups');
    expect(await screen.findByText('Nightly', {}, { timeout: 5000 })).toBeInTheDocument();
    await userEvent.click(await screen.findByRole('radio', { name: 'Updates · 1' }, { timeout: 5000 }));
    expect(screen.queryByText('Nightly')).not.toBeInTheDocument();
    expect(screen.getByText('Before update')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('radio', { name: 'All · 2' }));
    await userEvent.click(screen.getByRole('button', { name: 'Actions for Nightly' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Move to folder…' }));
    // Radix Select needs pointer capture, which jsdom lacks
    Element.prototype.hasPointerCapture ??= () => false;
    Element.prototype.releasePointerCapture ??= () => {};
    const mv = await screen.findByRole('dialog', { name: 'Move Nightly' });
    await userEvent.click(within(mv).getByRole('combobox', { name: 'Folder' }));
    await userEvent.click(await screen.findByRole('option', { name: 'Updates' }));
    await userEvent.click(within(mv).getByRole('button', { name: 'Move' }));
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'patch-backup')?.body).toEqual({ backup_group_uuid: G }),
    );

    await userEvent.click(screen.getByRole('radio', { name: 'Updates · 1' }));
    await userEvent.click(screen.getByRole('button', { name: 'Create backup' }));
    const cr = await screen.findByRole('dialog', { name: 'Create backup' });
    await userEvent.click(within(cr).getByRole('button', { name: 'Create backup' }));
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'create-backup')?.body).toMatchObject({ backup_group_uuid: G }),
    );
  });

  it('hides write actions without permission', async () => {
    setup(['files.read', 'files.read-content']);
    renderApp('/servers/a4ed0a21/files');
    await screen.findByRole('checkbox', { name: 'Select plugins' }, { timeout: 5000 });
    expect(screen.queryByRole('button', { name: 'Upload' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'New folder' })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /Trash/ })).not.toBeInTheDocument();
  });

  it('copies the selection to another server', async () => {
    const calls = setup();
    const other = server({
      uuid: 'bbbbbbbb-0000-4000-8000-000000000002',
      uuid_short: 'bbbbbbbb',
      name: 'lobby',
    });
    msw.use(
      http.get('*/api/client/servers', () =>
        HttpResponse.json({ servers: { total: 2, per_page: 100, page: 1, data: [server(), other] } }),
      ),
      http.post('*/api/client/servers/:id/files/copy-remote-many', async ({ request }) => {
        calls.push({ method: 'copy-remote', path: '', body: await request.json() });
        return HttpResponse.json({ results: [] });
      }),
    );
    renderApp('/servers/a4ed0a21/files?path=%2Fplugins');
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Select all' }, { timeout: 5000 }));
    await userEvent.click(
      within(screen.getByRole('toolbar', { name: '2 selected' })).getByRole('button', {
        name: 'Copy to other servers',
      }),
    );
    const d = await screen.findByRole('dialog', { name: /to other servers/ });
    await userEvent.click(await within(d).findByRole('checkbox', { name: 'lobby' }));
    await userEvent.click(within(d).getByRole('button', { name: 'Copy' }));
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'copy-remote')?.body).toEqual({
        root: '/plugins',
        files: [
          { from: 'config.yml', to: 'config.yml' },
          { from: 'worth.yml', to: 'worth.yml' },
        ],
        destination: '/plugins',
        destination_servers: [other.uuid],
        overwrite: false,
      }),
    );
  });

  it('downloads a file from a link into the folder', async () => {
    const calls = setup();
    msw.use(
      http.post('*/api/client/servers/:id/files/pull/query', () =>
        HttpResponse.json({
          query_result: { file_name: 'Chunky.jar', file_size: 2048, final_url: 'x', headers: {} },
        }),
      ),
      http.post('*/api/client/servers/:id/files/pull', async ({ request }) => {
        calls.push({ method: 'pull', path: '', body: await request.json() });
        return HttpResponse.json({});
      }),
    );
    renderApp('/servers/a4ed0a21/files?path=%2Fplugins');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Download from a link' }, { timeout: 5000 }),
    );
    const d = await screen.findByRole('dialog', { name: 'Download from a link' });
    await userEvent.type(within(d).getByLabelText('Link'), 'https://example.com/c.jar');
    await userEvent.tab();
    await waitFor(() => expect(within(d).getByLabelText('Save as')).toHaveValue('Chunky.jar'));
    await userEvent.click(within(d).getByRole('button', { name: 'Download' }));
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'pull')?.body).toEqual({
        root: '/plugins',
        url: 'https://example.com/c.jar',
        name: 'Chunky.jar',
        foreground: false,
      }),
    );
  });

  it('opens a SQLite file in the read-only table viewer through files/sqlite-query', async () => {
    setup();
    const queries: { file: string; query: string; read_only: boolean }[] = [];
    const set = (columns: string[], rows: string[][]) => ({
      columns: columns.map((name) => ({ name, type_name: 'TEXT' })),
      rows: rows.map((r) => r.map((value) => ({ type: 'text', value, truncated: false }))),
      rows_affected: 0,
      truncated: false,
    });
    msw.use(
      http.get('*/api/client/servers/:id/files/list', () =>
        HttpResponse.json({
          is_filesystem_primary: true,
          is_filesystem_writable: true,
          is_filesystem_fast: true,
          entries: {
            total: 1,
            per_page: 500,
            page: 1,
            data: [entry('luckperms.db', { mime: 'application/vnd.sqlite3', editable: false })],
          },
          uploads: [],
        }),
      ),
      http.post('*/api/client/servers/:id/files/sqlite-query', async ({ request }) => {
        const b = (await request.json()) as { file: string; query: string; read_only: boolean };
        queries.push(b);
        return HttpResponse.json({
          results: [
            b.query.includes('sqlite_master')
              ? set(['name', 'type'], [['players', 'table']])
              : { ...set(['uuid', 'name'], [['u1', 'steve']]), truncated: true },
          ],
        });
      }),
    );
    renderApp('/servers/a4ed0a21/files?path=%2Fplugins');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Actions for luckperms.db' }, { timeout: 5000 }),
    );
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Browse tables' }));
    const d = await screen.findByRole('dialog', { name: 'Browse luckperms.db' });
    expect(await within(d).findByRole('cell', { name: 'steve' })).toBeInTheDocument();
    expect(within(d).getByRole('button', { name: /players/ })).toHaveAttribute('aria-current', 'true');
    expect(queries.every((q) => q.read_only && q.file === '/plugins/luckperms.db')).toBe(true);
    expect(queries[1]?.query).toBe('SELECT * FROM "players" LIMIT 50 OFFSET 0');
    // a page cut short by the server (truncated) still pages on, from the row after the last one shown
    await userEvent.click(within(d).getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(queries.at(-1)?.query).toBe('SELECT * FROM "players" LIMIT 50 OFFSET 1'));
    expect(await within(d).findByText('Rows 2–2')).toBeInTheDocument();
  }, 15_000);

  it('shows a file’s history in the Advanced editor and uses an old version', async () => {
    setup();
    msw.use(
      http.get('*/api/client/servers/:id/files/revisions', () =>
        HttpResponse.json({
          revisions: [
            {
              id: 7,
              user: { username: 'steve' },
              size: 12,
              is_snapshot: false,
              created: '2026-11-17T10:00:00Z',
            },
          ],
        }),
      ),
      http.get('*/api/client/servers/:id/files/revisions/7', () => HttpResponse.text('debug: true\n')),
    );
    renderApp('/servers/a4ed0a21/files?path=%2Fplugins&view=advanced');
    await userEvent.click(await screen.findByRole('button', { name: 'config.yml' }, { timeout: 5000 }));
    const ed = await screen.findByRole('textbox', { name: 'config.yml' });
    await waitFor(() => expect(ed).toHaveValue('debug: false\n'));
    await userEvent.click(screen.getByRole('button', { name: 'History' }));
    const d = await screen.findByRole('dialog', { name: 'History of config.yml' });
    await userEvent.click(await within(d).findByRole('option', { name: /steve/ }));
    await waitFor(() => expect(within(d).getByLabelText('Preview')).toHaveTextContent('debug: true'));
    // Changes: this version against the editor's text now
    await userEvent.click(within(d).getByRole('radio', { name: 'Changes since' }));
    const ch = within(d).getByLabelText('Changes');
    expect(ch).toHaveTextContent('+1 −1');
    expect(ch.querySelector('.cl.rm')).toHaveTextContent('Removed: −debug: true');
    expect(ch.querySelector('.cl.rm')).toHaveAttribute('data-n', '1');
    expect(ch.querySelector('.cl.add')).toHaveTextContent('Added: +debug: false');
    await userEvent.click(within(d).getByRole('button', { name: 'Use this version' }));
    await waitFor(() => expect(ed).toHaveValue('debug: true\n'));
  });

  it('formats a YAML file in the Advanced editor and can undo it', async () => {
    localStorage.clear();
    setup();
    msw.use(
      http.get('*/api/client/servers/:id/files/contents', () =>
        HttpResponse.text('a:\n\tb: 1   \n\n\n\nc: 2\n'),
      ),
    );
    renderApp('/servers/a4ed0a21/files?path=%2Fplugins&view=advanced');
    await userEvent.click(await screen.findByRole('button', { name: 'config.yml' }, { timeout: 5000 }));
    const ed = await screen.findByRole('textbox', { name: 'config.yml' });
    await waitFor(() => expect(ed).toHaveValue('a:\n\tb: 1   \n\n\n\nc: 2\n'));
    await userEvent.click(screen.getByRole('button', { name: 'Format' }));
    await waitFor(() => expect(ed).toHaveValue('a:\n  b: 1\n\nc: 2\n'));
    expect(await screen.findByText('Formatted config.yml')).toBeInTheDocument();
    expect(screen.getByText('1 unsaved')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(ed).toHaveValue('a:\n\tb: 1   \n\n\n\nc: 2\n'));
  });

  it('shows the Backups and Server side panels in the Advanced editor', async () => {
    const calls = setup();
    const done = new Date(Date.now() - 3_600_000).toISOString();
    msw.use(
      http.get('*/api/client/servers/:id/backups', () =>
        HttpResponse.json({
          backups: {
            total: 1,
            per_page: 100,
            page: 1,
            data: [
              {
                uuid: '11111111-0000-4000-8000-000000000001',
                name: 'Nightly',
                kind: 'server',
                ignored_files: [],
                is_successful: true,
                is_locked: false,
                is_browsable: true,
                is_streaming: false,
                checksum: null,
                bytes: 812 * 1024 ** 2,
                files: 10,
                metadata: {},
                created: done,
                completed: done,
              },
            ],
          },
        }),
      ),
      http.get('*/api/client/servers/:id/schedules', () =>
        HttpResponse.json({ schedules: { total: 0, per_page: 100, page: 1, data: [] } }),
      ),
      http.post('*/api/client/servers/:id/backups', async ({ request }) => {
        calls.push({ method: 'backup', path: '', body: await request.json() });
        return HttpResponse.json({ backup: { uuid: '11111111-0000-4000-8000-000000000009' } });
      }),
    );
    renderApp('/servers/a4ed0a21/files?path=%2Fplugins&view=advanced');
    await userEvent.click(await screen.findByRole('button', { name: 'Backups' }, { timeout: 5000 }));
    const side = await screen.findByRole('complementary', { name: 'Backups' });
    expect(await within(side).findByText('Nightly')).toBeInTheDocument();
    expect(within(side).getByText(/^1 hour ago · 812(\.0)? MiB$/)).toBeInTheDocument();
    await userEvent.click(within(side).getByRole('button', { name: 'Back up now' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'backup')).toBeTruthy());
    await userEvent.click(screen.getByRole('button', { name: 'Server' }));
    const srv = await screen.findByRole('complementary', { name: 'Server' });
    expect(within(srv).getByRole('group', { name: 'Power' })).toBeInTheDocument();
    expect(within(srv).getByText('Saved files apply when the server starts.')).toBeInTheDocument();
  });
});
