import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DialogHost } from '@/components/ui/Dialog';
import { pickOption } from '@/test/select';
import { useFileClipboard } from './clipboard';
import { canDropInto, DRAG_TYPE, FileManager } from './FileManager';

const server = {
  uuid: 'srv',
  name: 'survival',
  is_owner: true,
  is_suspended: false,
  is_transferring: false,
  status: null,
  permissions: [],
};
const entry = (name: string, o: Record<string, unknown> = {}) => ({
  name,
  mode: 'rw-r--r--',
  mode_bits: '644',
  size: 1024,
  size_physical: 1024,
  editable: false,
  inner_editable: false,
  directory: false,
  file: true,
  symlink: false,
  virtual: false,
  mime: 'text/plain',
  created: '2026-11-09T10:00:00Z',
  modified: '2026-11-09T10:00:00Z',
  ...o,
});
const listing = (data: unknown[]) => ({
  is_filesystem_primary: true,
  is_filesystem_writable: true,
  is_filesystem_fast: true,
  entries: { total: data.length, per_page: 100, page: 1, data },
  uploads: [],
});

type Call = { method: string; path: string; query: URLSearchParams; body: string };

function mockApi(handler: (c: Call) => { status: number; body: unknown }) {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: Request) => {
      const u = new URL(input.url);
      const c = {
        method: input.method,
        path: u.pathname,
        query: u.searchParams,
        body: input.method === 'GET' ? '' : await input.text(),
      };
      calls.push(c);
      const r = handler(c);
      return new Response(JSON.stringify(r.body), {
        status: r.status,
        headers: { 'Content-Type': 'application/json' },
      });
    }),
  );
  return calls;
}

function setup(path = '/servers/srv/files') {
  const router = createMemoryRouter(
    [
      {
        path: '/servers/:id/files/*',
        element: (
          <>
            <FileManager />
            <DialogHost />
          </>
        ),
      },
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

describe('drag-to-move rules', () => {
  it('refuses moves into the same folder or into the dragged folder itself', () => {
    expect(canDropInto('/', ['a.log'], '/logs')).toBe(true);
    expect(canDropInto('/logs', ['a.log'], '/logs')).toBe(false);
    expect(canDropInto('/', ['world'], '/world')).toBe(false);
    expect(canDropInto('/', ['world'], '/world/region')).toBe(false);
    expect(canDropInto('/', ['world'], '/worlds')).toBe(true);
    expect(canDropInto('/', [], '/x')).toBe(false);
  });
});

describe('FileManager', () => {
  it('lists folders first, navigates into a folder, and shows breadcrumbs', async () => {
    const calls = mockApi(({ path, query }) => {
      if (path === '/api/client/servers/srv') return { status: 200, body: { server } };
      if (path.endsWith('/files/list'))
        return query.get('directory') === '/'
          ? {
              status: 200,
              body: listing([entry('server.properties'), entry('plugins', { directory: true, file: false })]),
            }
          : { status: 200, body: listing([entry('Essentials.jar')]) };
      return { status: 404, body: { errors: ['nope'] } };
    });
    const router = setup();
    const names = await screen.findAllByTitle(/server.properties|plugins/);
    expect(names.map((n) => n.textContent)).toEqual(['plugins', 'server.properties']);
    expect(calls.find((c) => c.path.endsWith('/files/list'))?.query.get('sort')).toBe('name_asc');
    await userEvent.click(screen.getByTitle('plugins'));
    await screen.findByTitle('Essentials.jar');
    expect(router.state.location.pathname).toBe('/servers/srv/files/plugins');
    expect(within(screen.getByRole('navigation', { name: 'Path' })).getByText('plugins')).toBeInTheDocument();
  });

  it('renders openable names as real links (new-tab friendly) and others as buttons', async () => {
    mockApi(({ path }) => {
      if (path === '/api/client/servers/srv') return { status: 200, body: { server } };
      if (path.endsWith('/files/list'))
        return {
          status: 200,
          body: listing([
            entry('plugins', { directory: true, file: false }),
            entry('server.properties'),
            entry('world.mca', { mime: 'application/octet-stream' }),
          ]),
        };
      return { status: 404, body: {} };
    });
    setup();
    expect((await screen.findByTitle('plugins')).getAttribute('href')).toBe('/servers/srv/files/plugins');
    expect(screen.getByTitle('server.properties').getAttribute('href')).toBe(
      '/servers/srv/files?edit=%2Fserver.properties',
    );
    expect(screen.getByTitle('world.mca').tagName).toBe('BUTTON');
  });

  it('opens editable files in the editor route', async () => {
    mockApi(({ path }) => {
      if (path === '/api/client/servers/srv') return { status: 200, body: { server } };
      if (path.endsWith('/files/list')) return { status: 200, body: listing([entry('server.properties')]) };
      return { status: 404, body: {} };
    });
    const router = setup();
    await userEvent.click(await screen.findByTitle('server.properties'));
    expect(router.state.location.search).toBe('?edit=%2Fserver.properties');
  });

  it('opens files over the view limit in the line viewer instead of the editor', async () => {
    mockApi(({ path }) => {
      if (path === '/api/client/servers/srv') return { status: 200, body: { server } };
      if (path.endsWith('/files/list'))
        return {
          status: 200,
          body: listing([entry('latest.log', { size: 50 * 1024 * 1024, editable: true })]),
        };
      return { status: 404, body: {} };
    });
    const router = setup();
    await userEvent.click(await screen.findByTitle('latest.log'));
    expect(router.state.location.search).toBe('?lines=%2Flatest.log');
  });

  it('renames several selected files at once with a preview', async () => {
    const calls = mockApi(({ path }) => {
      if (path === '/api/client/servers/srv') return { status: 200, body: { server } };
      if (path.endsWith('/files/list'))
        return { status: 200, body: listing([entry('a.log'), entry('b.log'), entry('old-b.log')]) };
      if (path.endsWith('/files/rename')) return { status: 200, body: { renamed: 1 } };
      return { status: 404, body: {} };
    });
    setup();
    await screen.findByTitle('a.log');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select a.log' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select b.log' }));
    await userEvent.click(within(screen.getByRole('toolbar')).getByRole('button', { name: 'Rename…' }));
    const panel = await screen.findByRole('region', { name: 'Rename several items' });
    await userEvent.type(within(panel).getByLabelText('Add before'), 'old-');
    expect(within(panel).getByText('Name already exists')).toBeInTheDocument();
    await userEvent.click(within(panel).getByRole('button', { name: 'Rename 1' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/files/rename'))).toBe(true));
    expect(JSON.parse(calls.find((c) => c.path.endsWith('/files/rename'))?.body ?? '{}')).toEqual({
      root: '/',
      files: [{ from: 'a.log', to: 'old-a.log' }],
    });
  });

  it('deletes selected files after confirmation (trash by default)', async () => {
    const calls = mockApi(({ path }) => {
      if (path === '/api/client/servers/srv') return { status: 200, body: { server } };
      if (path.endsWith('/files/list'))
        return { status: 200, body: listing([entry('a.log'), entry('b.log')]) };
      if (path.endsWith('/files/delete')) return { status: 200, body: { deleted: 2, entries: [] } };
      return { status: 404, body: {} };
    });
    setup();
    await screen.findByTitle('a.log');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select all' }));
    expect(screen.getByText('2 selected')).toBeInTheDocument();
    await userEvent.click(within(screen.getByRole('toolbar')).getByRole('button', { name: /Delete/ }));
    const dlg = await screen.findByRole('dialog');
    expect(dlg).toHaveTextContent('Delete 2 items?');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/files/delete'))).toBe(true));
    const del = calls.find((c) => c.path.endsWith('/files/delete'));
    expect(JSON.parse(del?.body ?? '{}')).toEqual({ root: '/', files: ['a.log', 'b.log'], permanent: false });
  });

  it('validates new folder names before calling the API', async () => {
    const calls = mockApi(({ path }) => {
      if (path === '/api/client/servers/srv') return { status: 200, body: { server } };
      if (path.endsWith('/files/list')) return { status: 200, body: listing([]) };
      if (path.endsWith('/files/create-directory')) return { status: 200, body: {} };
      return { status: 404, body: {} };
    });
    setup();
    await screen.findByText('This folder is empty.');
    await userEvent.click(screen.getByRole('button', { name: /New folder/ }));
    const input = await screen.findByLabelText('Folder name');
    await userEvent.type(input, 'a/b');
    expect(await screen.findByText(/cannot contain/)).toBeInTheDocument();
    await userEvent.clear(input);
    await userEvent.type(input, 'worlds{Enter}');
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/create-directory'))).toBe(true));
    expect(JSON.parse(calls.find((c) => c.path.endsWith('/create-directory'))?.body ?? '{}')).toEqual({
      root: '/',
      name: 'worlds',
    });
  });
  it('copies with a free "copy" name and asks before replacing on 409', async () => {
    let copies = 0;
    const calls = mockApi(({ path }) => {
      if (path === '/api/client/servers/srv') return { status: 200, body: { server } };
      if (path.endsWith('/files/list'))
        return { status: 200, body: listing([entry('config.yml'), entry('config copy.yml')]) };
      if (path.endsWith('/files/copy'))
        return ++copies === 1
          ? { status: 409, body: { errors: ['exists'] } }
          : { status: 200, body: { entry: entry('config copy 1.yml') } };
      return { status: 404, body: {} };
    });
    setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for config.yml' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: /Copy/ }));
    expect(await screen.findByLabelText('Copy to')).toHaveValue('config copy 1.yml');
    await userEvent.click(screen.getByRole('button', { name: 'Copy' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Replace' }));
    await waitFor(() => expect(copies).toBe(2));
    const bodies = calls.filter((c) => c.path.endsWith('/files/copy')).map((c) => JSON.parse(c.body));
    expect(bodies[0]).toEqual({
      path: '/config.yml',
      destination: 'config copy 1.yml',
      overwrite: false,
      foreground: false,
    });
    expect(bodies[1].overwrite).toBe(true);
  });

  it('compresses the selection with the chosen format', async () => {
    const calls = mockApi(({ path }) => {
      if (path === '/api/client/servers/srv') return { status: 200, body: { server } };
      if (path.endsWith('/files/list'))
        return { status: 200, body: listing([entry('a.log'), entry('b.log')]) };
      if (path.endsWith('/files/compress')) return { status: 202, body: { identifier: 'x' } };
      return { status: 404, body: {} };
    });
    setup();
    await screen.findByTitle('a.log');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select all' }));
    await userEvent.click(within(screen.getByRole('toolbar')).getByRole('button', { name: 'Compress' }));
    await userEvent.type(await screen.findByLabelText('Archive name'), 'logs');
    await pickOption(userEvent.setup(), screen.getByRole('combobox', { name: 'Format' }), /zip/);
    expect(screen.getByText('Creates /logs.zip')).toBeInTheDocument();
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Compress' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/files/compress'))).toBe(true));
    expect(JSON.parse(calls.find((c) => c.path.endsWith('/files/compress'))?.body ?? '{}')).toEqual({
      root: '/',
      files: ['a.log', 'b.log'],
      format: 'zip',
      name: 'logs.zip',
      foreground: false,
    });
  });
  it('copies the selection to another server the user can write to', async () => {
    const other = { ...server, uuid: 'srv2', name: 'creative' };
    const locked = { ...server, uuid: 'srv3', name: 'locked', is_suspended: true };
    const calls = mockApi(({ path }) => {
      if (path === '/api/client/servers/srv') return { status: 200, body: { server } };
      if (path === '/api/client/servers')
        return {
          status: 200,
          body: { servers: { total: 3, per_page: 100, page: 1, data: [server, other, locked] } },
        };
      if (path.endsWith('/files/list'))
        return { status: 200, body: listing([entry('world', { directory: true, file: false })]) };
      if (path.endsWith('/files/copy-remote')) return { status: 202, body: { identifier: 'x', skipped: [] } };
      return { status: 404, body: {} };
    });
    setup();
    await screen.findByTitle('world');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select all' }));
    await userEvent.click(
      await within(screen.getByRole('toolbar')).findByRole('button', { name: 'Copy to server' }),
    );
    const dlg = await screen.findByRole('dialog');
    await userEvent.click(within(dlg).getByRole('combobox'));
    expect(
      within(await screen.findByRole('listbox'))
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['creative']);
    await userEvent.keyboard('{Escape}');
    await userEvent.click(within(dlg).getByRole('checkbox'));
    await userEvent.click(within(dlg).getByRole('button', { name: 'Copy' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/files/copy-remote'))).toBe(true));
    expect(JSON.parse(calls.find((c) => c.path.endsWith('/files/copy-remote'))?.body ?? '{}')).toEqual({
      root: '/',
      files: [{ from: 'world', to: 'world' }],
      destination: '/',
      destination_server: 'srv2',
      overwrite: true,
      foreground: false,
    });
  });
  it('moves a dragged file onto a folder row', async () => {
    const calls = mockApi(({ path }) => {
      if (path === '/api/client/servers/srv') return { status: 200, body: { server } };
      if (path.endsWith('/files/list'))
        return {
          status: 200,
          body: listing([entry('logs', { directory: true, file: false }), entry('a.log')]),
        };
      if (path.endsWith('/files/rename')) return { status: 200, body: { renamed: 1 } };
      return { status: 404, body: {} };
    });
    setup();
    const src = (await screen.findByTitle('a.log')).closest('.tr') as HTMLElement;
    const dst = screen.getByTitle('logs').closest('.tr') as HTMLElement;
    const store = new Map<string, string>();
    const dataTransfer = {
      types: [DRAG_TYPE],
      setData: (t: string, v: string) => store.set(t, v),
      getData: (t: string) => store.get(t) ?? '',
      effectAllowed: 'all',
      dropEffect: 'none',
      files: [],
    };
    fireEvent.dragStart(src, { dataTransfer });
    fireEvent.dragOver(dst, { dataTransfer });
    fireEvent.drop(dst, { dataTransfer });
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/files/rename'))).toBe(true));
    expect(JSON.parse(calls.find((c) => c.path.endsWith('/files/rename'))?.body ?? '{}')).toEqual({
      root: '/',
      files: [{ from: 'a.log', to: 'logs/a.log' }],
    });
  });
  it('extracts an archive into another folder', async () => {
    const calls = mockApi(({ path }) => {
      if (path === '/api/client/servers/srv') return { status: 200, body: { server } };
      if (path.endsWith('/files/list')) return { status: 200, body: listing([entry('pack.zip')]) };
      if (path.endsWith('/files/decompress')) return { status: 202, body: { identifier: 'op' } };
      return { status: 404, body: {} };
    });
    setup('/servers/srv/files/downloads');
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for pack.zip' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: /Extract to/ }));
    const input = await screen.findByLabelText('Destination folder');
    await userEvent.clear(input);
    await userEvent.type(input, '/plugins{Enter}');
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/files/decompress'))).toBe(true));
    expect(JSON.parse(calls.find((c) => c.path.endsWith('/files/decompress'))?.body ?? '{}')).toEqual({
      root: '/plugins',
      file: '/downloads/pack.zip',
      foreground: false,
    });
  });
  it('cuts with Ctrl+X and pastes into another folder as a move', async () => {
    useFileClipboard.setState({ clip: null });
    const calls = mockApi(({ path, query }) => {
      if (path === '/api/client/servers/srv') return { status: 200, body: { server } };
      if (path.endsWith('/files/list'))
        return query.get('directory') === '/'
          ? { status: 200, body: listing([entry('logs', { directory: true, file: false }), entry('a.log')]) }
          : { status: 200, body: listing([]) };
      if (path.endsWith('/files/rename')) return { status: 200, body: { renamed: 1 } };
      return { status: 404, body: {} };
    });
    const router = setup();
    await screen.findByTitle('a.log');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select a.log' }));
    (document.activeElement as HTMLElement | null)?.blur();
    await userEvent.keyboard('{Control>}x{/Control}');
    expect(useFileClipboard.getState().clip).toMatchObject({ mode: 'cut', dir: '/', names: ['a.log'] });
    expect(screen.getByRole('button', { name: 'Paste here' })).toBeDisabled(); // same folder
    await router.navigate('/servers/srv/files/logs');
    await screen.findByText('This folder is empty.');
    await userEvent.click(screen.getByRole('button', { name: 'Paste here' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/files/rename'))).toBe(true));
    expect(JSON.parse(calls.find((c) => c.path.endsWith('/files/rename'))?.body ?? '{}')).toEqual({
      root: '/',
      files: [{ from: 'a.log', to: 'logs/a.log' }],
    });
    expect(useFileClipboard.getState().clip).toBeNull();
  });

  it('copies with the selection bar and pastes with copy-many, keeping the clipboard', async () => {
    useFileClipboard.setState({
      clip: { serverId: 'srv', mode: 'copy', dir: '/', names: ['a.log', 'b.log'] },
    });
    const calls = mockApi(({ path }) => {
      if (path === '/api/client/servers/srv') return { status: 200, body: { server } };
      if (path.endsWith('/files/list')) return { status: 200, body: listing([entry('b.log')]) };
      if (path.endsWith('/files/copy-many'))
        return { status: 200, body: { copied: 1, skipped: [entry('b.log')] } };
      return { status: 404, body: {} };
    });
    setup('/servers/srv/files/backup');
    await screen.findByTitle('b.log');
    await userEvent.keyboard('{Control>}v{/Control}');
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/files/copy-many'))).toBe(true));
    expect(JSON.parse(calls.find((c) => c.path.endsWith('/files/copy-many'))?.body ?? '{}')).toEqual({
      root: '/',
      files: [
        { from: 'a.log', to: 'backup/a.log' },
        { from: 'b.log', to: 'backup/b.log' },
      ],
      overwrite: false,
      foreground: false,
    });
    expect(useFileClipboard.getState().clip?.mode).toBe('copy');
  });
});
