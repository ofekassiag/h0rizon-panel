import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ServerLayout } from './socket';

afterEach(() => vi.unstubAllGlobals());

type Opts = {
  status: string | null;
  setup: { self_serve: boolean; phase: string; can_retry: boolean } | 'missing';
  retry?: number;
};

function mock(o: Opts) {
  const calls: string[] = [];
  let status = o.status;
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
            is_owner: true,
            is_suspended: false,
            is_transferring: false,
            permissions: [],
          },
        });
      if (p === '/api/client/h0rizon/servers/srv/setup')
        return o.setup === 'missing'
          ? json(404, {})
          : json(200, {
              ...o.setup,
              phase: status === 'installing' ? 'installing' : o.setup.phase,
            });
      if (p === '/api/client/h0rizon/servers/srv/setup/retry') {
        if (o.retry && o.retry !== 202) return json(o.retry, { errors: ['no'] });
        status = 'installing';
        return json(202, {});
      }
      if (p.endsWith('/announcements')) return json(200, { announcements: [] });
      return json(404, { errors: ['nope'] });
    }),
  );
  return { calls, finish: () => (status = null) };
}

function setup(path = '/servers/srv') {
  const router = createMemoryRouter(
    [
      {
        path: '/servers/:id',
        element: <ServerLayout />,
        children: [
          { index: true, element: <p>console page</p> },
          { path: 'instances', element: <p>instances page</p> },
        ],
      },
      { path: '/', element: <p>dashboard</p> },
    ],
    { initialEntries: [path] },
  );
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { router, qc };
}

describe('first-run setup gate', () => {
  it('replaces the page while a self-serve server installs, with no retry button', async () => {
    mock({ status: 'installing', setup: { self_serve: true, phase: 'installing', can_retry: false } });
    setup();
    expect(await screen.findByRole('heading', { name: 'Setting up Survival' })).toBeInTheDocument();
    expect(screen.queryByText('console page')).toBeNull();
    expect(screen.queryByRole('button', { name: /Try again/ })).toBeNull();
  });

  it('shows the failure and Try again restarts the install', async () => {
    const { calls } = mock({
      status: 'install_failed',
      setup: { self_serve: true, phase: 'install_failed', can_retry: true },
    });
    setup();
    expect(await screen.findByRole('heading', { name: /didn't finish/ })).toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: /Try again/ }));
    await waitFor(() => expect(calls).toContain('POST /api/client/h0rizon/servers/srv/setup/retry'));
    expect(await screen.findByRole('heading', { name: 'Setting up Survival' })).toBeInTheDocument();
  });

  it('says so when the retry is refused', async () => {
    mock({
      status: 'install_failed',
      setup: { self_serve: true, phase: 'install_failed', can_retry: true },
      retry: 429,
    });
    setup();
    await userEvent.click(await screen.findByRole('button', { name: /Try again/ }));
    expect(await screen.findByText(/Too many tries/)).toBeInTheDocument();
  });

  it('opens Instances by itself once the install succeeds', async () => {
    const m = mock({
      status: 'installing',
      setup: { self_serve: true, phase: 'installing', can_retry: false },
    });
    const { router, qc } = setup();
    await screen.findByRole('heading', { name: 'Setting up Survival' });
    m.finish();
    // what the 'install completed' socket event does
    await qc.invalidateQueries({ queryKey: ['server', 'srv'] });
    await waitFor(() => expect(router.state.location.pathname).toBe('/servers/srv/instances'), {
      timeout: 4000,
    });
  });

  it('leaves servers that are not self-serve (or an older extension) alone', async () => {
    mock({ status: 'install_failed', setup: 'missing' });
    setup();
    expect(await screen.findByText('console page')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Setting up/ })).toBeNull();
  });

  it('does not take over the Instances page', async () => {
    mock({ status: 'installing', setup: { self_serve: true, phase: 'installing', can_retry: false } });
    setup('/servers/srv/instances');
    expect(await screen.findByText('instances page')).toBeInTheDocument();
  });
});
