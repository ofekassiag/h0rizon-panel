import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DialogHost } from '@/components/ui/Dialog';
import { FileHistory } from './FileHistory';
import { FileManager } from './FileManager';
import { retentionText, TrashPage } from './TrashPage';

const server = {
  uuid: 'srv',
  name: 's',
  is_owner: true,
  is_suspended: false,
  is_transferring: false,
  status: null,
  permissions: [],
  trash: { custom: false, defaults: { retention: 604800, usage_threshold: 90 } },
};
type Call = { method: string; path: string; query: URLSearchParams; body: string };

function mockApi(extra: (c: Call) => Response | null = () => null) {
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
      const json = (s: number, b: unknown) =>
        new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });
      const r = extra(c);
      if (r) return r;
      if (u.pathname === '/api/client/servers/srv') return json(200, { server });
      if (u.pathname.endsWith('/files/list'))
        return json(200, {
          is_filesystem_primary: true,
          is_filesystem_writable: true,
          is_filesystem_fast: true,
          entries: { total: 0, per_page: 100, page: 1, data: [] },
          uploads: [],
        });
      if (u.pathname.endsWith('/files/trash') && c.method === 'GET')
        return json(200, {
          entries: {
            total: 2,
            per_page: 50,
            page: 1,
            data: [
              {
                uuid: 't1',
                name: 'ops.json',
                path: '/ops.json',
                directory: false,
                file: true,
                size: 120,
                deleted: '2026-11-09T10:00:00Z',
              },
              {
                uuid: 't2',
                name: 'world',
                path: '/world',
                directory: true,
                file: false,
                size: 9000,
                deleted: '2026-11-09T11:00:00Z',
              },
            ],
          },
        });
      if (u.pathname.endsWith('/files/trash') && c.method === 'DELETE') return json(200, { deleted: 2 });
      return json(c.method === 'GET' ? 404 : 200, {});
    }),
  );
  return calls;
}

function show(path: string) {
  const router = createMemoryRouter(
    [
      {
        path: '/servers/:id/trash',
        element: (
          <>
            <TrashPage />
            <DialogHost />
          </>
        ),
      },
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
}

afterEach(() => vi.unstubAllGlobals());

describe('Trash', () => {
  it('describes retention', () => {
    expect(retentionText(server)).toBe('Deleted files are kept for 7 days, then removed automatically.');
    expect(
      retentionText({ trash: { custom: true, retention: 0, defaults: { retention: 604800 } } } as never),
    ).toMatch(/off/);
  });

  it('restores, asking before overwriting conflicts', async () => {
    let second = false;
    const calls = mockApi((c) => {
      if (!c.path.endsWith('/files/trash/restore')) return null;
      const b = JSON.parse(c.body);
      const res = b.overwrite
        ? { restored: [{ uuid: 't1' }], conflicts: [] }
        : { restored: [], conflicts: [{ uuid: 't1', destination: { name: 'ops.json' } }] };
      second = b.overwrite;
      return new Response(JSON.stringify(res), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    show('/servers/srv/trash');
    expect(await screen.findByText('/world')).toBeInTheDocument();
    const row = screen.getByText('ops.json').closest('.lr') as HTMLElement;
    await userEvent.click(within(row).getByRole('button', { name: 'Restore' }));
    const dlg = await screen.findByRole('dialog');
    expect(dlg).toHaveTextContent('ops.json already exists');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Overwrite' }));
    await waitFor(() => expect(second).toBe(true));
    const bodies = calls.filter((c) => c.path.endsWith('/trash/restore')).map((c) => JSON.parse(c.body));
    expect(bodies).toEqual([
      { entries: [{ uuid: 't1' }], overwrite: false },
      { entries: [{ uuid: 't1' }], overwrite: true },
    ]);
  });

  it('empties the trash after confirmation', async () => {
    const calls = mockApi();
    show('/servers/srv/trash');
    await userEvent.click(await screen.findByRole('button', { name: /Empty trash/ }));
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Empty trash' }),
    );
    await waitFor(() => expect(calls.some((c) => c.method === 'DELETE')).toBe(true));
    expect(JSON.parse(calls.find((c) => c.method === 'DELETE')?.body ?? '{}')).toEqual({
      selector: { type: 'all' },
    });
  });
});

describe('File history', () => {
  it('lists revisions, shows one and restores it', async () => {
    mockApi((c) => {
      if (c.path.endsWith('/files/revisions'))
        return new Response(
          JSON.stringify({
            revisions: [
              {
                id: 3,
                user: { username: 'alex' },
                size: 10,
                is_snapshot: true,
                created: '2026-11-09T10:00:00Z',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      if (c.path.endsWith('/files/revisions/3'))
        return new Response('motd=old\n', { status: 200, headers: { 'Content-Type': 'text/plain' } });
      return null;
    });
    const onRestore = vi.fn(async () => {});
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <FileHistory
          serverId="srv"
          path="/server.properties"
          dirty={false}
          canWrite
          onRestore={onRestore}
          onClose={() => {}}
        />
        <DialogHost />
      </QueryClientProvider>,
    );
    expect(await screen.findByText('alex')).toBeInTheDocument();
    expect(screen.getByText('Full snapshot')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'View' }));
    expect(await screen.findByRole('region', { name: 'Revision 3 content' })).toHaveTextContent('motd=old');
    await userEvent.click(screen.getByRole('button', { name: 'Restore this version' }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Restore' }));
    await waitFor(() => expect(onRestore).toHaveBeenCalledWith('motd=old\n', 3));
  });

  it('explains when the node has no history (417)', async () => {
    mockApi((c) =>
      c.path.endsWith('/files/revisions')
        ? new Response(JSON.stringify({ errors: ['not supported'] }), {
            status: 417,
            headers: { 'Content-Type': 'application/json' },
          })
        : null,
    );
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <FileHistory
          serverId="srv"
          path="/a.txt"
          dirty={false}
          canWrite
          onRestore={async () => {}}
          onClose={() => {}}
        />
      </QueryClientProvider>,
    );
    expect(await screen.findByText(/doesn't keep file history/)).toBeInTheDocument();
  });
});

describe('Pull from URL', () => {
  it('queries the URL, then pulls in the background into the current folder', async () => {
    const calls = mockApi((c) =>
      c.path.endsWith('/files/pull/query')
        ? new Response(
            JSON.stringify({
              query_result: { file_name: 'Plugin-1.0.jar', file_size: 2048, final_url: 'x', headers: {} },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          )
        : null,
    );
    show('/servers/srv/files/plugins');
    await userEvent.click(await screen.findByRole('button', { name: /From URL/ }));
    await userEvent.type(await screen.findByLabelText('File URL'), 'https://cdn.example.com/p.jar{Enter}');
    const name = await screen.findByLabelText('File name');
    expect(name).toHaveValue('Plugin-1.0.jar');
    await userEvent.type(name, '{Enter}');
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/files/pull'))).toBe(true));
    expect(JSON.parse(calls.find((c) => c.path.endsWith('/files/pull'))?.body ?? '{}')).toEqual({
      url: 'https://cdn.example.com/p.jar',
      root: '/plugins',
      name: 'Plugin-1.0.jar',
      use_header: false,
      foreground: false,
    });
  });
});
