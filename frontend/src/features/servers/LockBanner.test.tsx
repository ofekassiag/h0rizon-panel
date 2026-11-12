import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DialogHost } from '@/components/ui/Dialog';
import { ServerLayout } from './socket';

afterEach(() => vi.unstubAllGlobals());

function mock(perms: string[] | null) {
  const calls: string[] = [];
  let status: string | null = 'backup_restore_failed';
  vi.stubGlobal(
    'fetch',
    vi.fn(async (r: Request) => {
      const p = new URL(r.url).pathname;
      calls.push(`${r.method} ${p}`);
      const json = (s: number, b: unknown) =>
        new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });
      if (p === '/api/client/servers/srv')
        return json(200, {
          server: {
            uuid: 'srv',
            name: 'Survival',
            status,
            is_owner: perms === null,
            is_suspended: false,
            permissions: perms ?? [],
          },
        });
      if (p === '/api/client/servers/srv/backups/unlock') {
        status = null;
        return json(200, {});
      }
      if (p.endsWith('/announcements'))
        return json(200, {
          announcements: [
            {
              uuid: 'n1',
              type: 'warning',
              dismissible: false,
              dismissible_end: null,
              title: 'Node move',
              content: 'Tonight',
            },
          ],
        });
      return json(404, { errors: ['nope'] });
    }),
  );
  return calls;
}

function setup() {
  const router = createMemoryRouter(
    [
      {
        path: '/servers/:id',
        element: (
          <>
            <ServerLayout />
            <DialogHost />
          </>
        ),
        children: [{ index: true, element: <p>page</p> }],
      },
    ],
    { initialEntries: ['/servers/srv'] },
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

describe('server lock banner', () => {
  it('unlocks after a failed restore and shows server announcements', async () => {
    const calls = mock(null);
    setup();
    expect(await screen.findByRole('region', { name: 'Announcement: Node move' })).toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: 'Acknowledge and unlock' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Unlock' }));
    await waitFor(() => expect(calls).toContain('POST /api/client/servers/srv/backups/unlock'));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Acknowledge and unlock' })).toBeNull());
  });

  it('hides the unlock without backups.restore', async () => {
    mock(['backups.read']);
    setup();
    await screen.findByText('page');
    await screen.findByRole('region', { name: 'Announcement: Node move' });
    expect(screen.queryByRole('button', { name: 'Acknowledge and unlock' })).toBeNull();
  });
});
