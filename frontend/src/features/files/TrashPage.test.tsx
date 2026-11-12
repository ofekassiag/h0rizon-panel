import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DialogHost } from '@/components/ui/Dialog';
import { TrashPage } from './TrashPage';

afterEach(() => vi.unstubAllGlobals());

const entry = (uuid: string, name: string) => ({
  uuid,
  name,
  path: `/${name}`,
  size: 10,
  directory: false,
  deleted: '2026-11-09T00:00:00Z',
});

function mock() {
  const calls: { method: string; path: string; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (r: Request) => {
      const p = new URL(r.url).pathname;
      const body = r.method === 'GET' ? null : JSON.parse((await r.text()) || 'null');
      calls.push({ method: r.method, path: p, body });
      const json = (s: number, b: unknown) =>
        new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });
      if (p === '/api/client/servers/srv')
        return json(200, {
          server: {
            uuid: 'srv',
            name: 'S',
            is_owner: true,
            permissions: [],
            trash: { custom: false, defaults: { retention: 604800, usage_threshold: 90 } },
          },
        });
      if (p.endsWith('/files/trash') && r.method === 'GET')
        return json(200, {
          entries: {
            total: 2,
            per_page: 50,
            page: 1,
            data: [entry('t1', 'ops.json'), entry('t2', 'notes.txt')],
          },
        });
      if (p.endsWith('/files/trash/restore')) {
        const b = body as { overwrite: boolean };
        return b.overwrite
          ? json(200, { restored: [{ uuid: 't1' }], conflicts: [] })
          : json(200, { restored: [], conflicts: [{ uuid: 't1' }] });
      }
      if (p.endsWith('/files/trash') && r.method === 'DELETE') return json(200, { deleted: 2 });
      return json(404, {});
    }),
  );
  return calls;
}

function setup() {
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
    ],
    { initialEntries: ['/servers/srv/trash'] },
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

describe('TrashPage', () => {
  it('asks before overwriting on a restore conflict, then retries only the conflicts', async () => {
    const calls = mock();
    setup();
    await screen.findByText('ops.json');
    await userEvent.click(screen.getAllByRole('button', { name: 'Restore' })[0] as HTMLElement);
    expect(await screen.findByText(/already exists at the original location/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Overwrite' }));
    await waitFor(() => expect(calls.filter((c) => c.path.endsWith('/restore'))).toHaveLength(2));
    const [first, second] = calls.filter((c) => c.path.endsWith('/restore'));
    expect(first?.body).toEqual({ entries: [{ uuid: 't1' }], overwrite: false });
    expect(second?.body).toEqual({ entries: [{ uuid: 't1' }], overwrite: true });
  });

  it('empties the trash only after confirming', async () => {
    const calls = mock();
    setup();
    await screen.findByText('ops.json');
    await userEvent.click(screen.getByRole('button', { name: /Empty trash/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: /Empty trash/ }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Empty trash' }));
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'DELETE')?.body).toEqual({ selector: { type: 'all' } }),
    );
  });
});
