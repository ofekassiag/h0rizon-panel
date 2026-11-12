import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from './AppShell';
import { SERVER_SECTIONS } from './nav';
import { type PaletteItem, rank } from './Palette';
import { chordTarget, GO_KEYS } from './shortcuts';

describe('shortcut table', () => {
  it('maps chords to real server sections', () => {
    const ids = new Set(SERVER_SECTIONS.map((s) => s.id));
    for (const v of Object.values(GO_KEYS)) expect(ids.has(v.section)).toBe(true);
    expect(chordTarget('f', 'srv')).toBe('/servers/srv/files');
    expect(chordTarget('c', 'srv')).toBe('/servers/srv');
    expect(chordTarget('f', null)).toBeNull();
    expect(chordTarget('h', null)).toBe('/');
    expect(chordTarget('z', 'srv')).toBeNull();
  });
});

describe('AppShell shortcuts', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('opens help with ? and jumps with g then f, but not while typing', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (r: Request) => {
        const p = new URL(r.url).pathname;
        const json = (s: number, b: unknown) =>
          new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });
        if (p === '/api/client/account')
          return json(200, { user: { uuid: 'me', username: 'ofek', admin: false, role: null } });
        if (p === '/api/client/servers')
          return json(200, { servers: { total: 0, per_page: 100, page: 1, data: [] } });
        return json(404, {});
      }),
    );
    const router = createMemoryRouter(
      [
        {
          element: <AppShell />,
          children: [
            { path: '/servers/:id', element: <input aria-label="probe" /> },
            { path: '/servers/:id/files', element: <p>files</p> },
          ],
        },
      ],
      { initialEntries: ['/servers/srv'] },
    );
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    const probe = await screen.findByLabelText('probe');
    await userEvent.click(probe);
    await userEvent.keyboard('gf');
    expect(router.state.location.pathname).toBe('/servers/srv');
    probe.blur();
    await userEvent.keyboard('?');
    expect(await screen.findByRole('dialog', { name: 'Keyboard shortcuts' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await userEvent.keyboard('gf');
    await waitFor(() => expect(router.state.location.pathname).toBe('/servers/srv/files'));
  });
});

describe('quick actions palette', () => {
  const it_ = (label: string, group = 'Go to'): PaletteItem => ({
    id: label,
    label,
    group,
    icon: 'home',
    run: () => {},
  });
  it('needs every word and ranks word starts first', () => {
    const items = [it_('Account activity'), it_('Activity', 'This server'), it_('Backups', 'This server')];
    expect(rank(items, 'act').map((x) => x.label)).toEqual(['Activity', 'Account activity']);
    expect(rank(items, 'this back').map((x) => x.label)).toEqual(['Backups']);
    expect(rank(items, 'zzz')).toEqual([]);
    expect(rank(items, '  ')).toBe(items);
  });
  it('opens with Ctrl+K and jumps to a server with Enter', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (r: Request) => {
        const p = new URL(r.url).pathname;
        const json = (s: number, b: unknown) =>
          new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });
        if (p === '/api/client/account')
          return json(200, { user: { uuid: 'me', username: 'ofek', admin: false, role: null } });
        if (p === '/api/client/servers')
          return json(200, {
            servers: {
              total: 1,
              per_page: 100,
              page: 1,
              data: [{ uuid: 'srv2', name: 'Creative', egg: { name: 'Paper' }, permissions: [] }],
            },
          });
        return json(404, {});
      }),
    );
    const router = createMemoryRouter(
      [
        {
          element: <AppShell />,
          children: [
            { path: '/', element: <p>home</p> },
            { path: '/servers/:id', element: <p>server page</p> },
          ],
        },
      ],
      { initialEntries: ['/'] },
    );
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    await screen.findByText('home');
    await userEvent.click(screen.getByRole('button', { name: 'Quick actions' }));
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Quick actions' })).toBeNull());
    await userEvent.keyboard('{Control>}k{/Control}');
    const box = await screen.findByRole('combobox', { name: /Search servers/ });
    await userEvent.type(box, 'creat');
    await screen.findByRole('option', { name: /Creative/ });
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(router.state.location.pathname).toBe('/servers/srv2'));
    expect(screen.queryByRole('dialog', { name: 'Quick actions' })).toBeNull();
  });
});
