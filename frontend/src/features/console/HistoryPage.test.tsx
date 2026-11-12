import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HistoryPage, limitAt, sliceState, summarise } from './HistoryPage';

const pt = (i: number, o: Record<string, unknown> = {}) => ({
  start: new Date(Date.UTC(2026, 10, 9, 10, i)).toISOString(),
  states: { offline: 0, starting: 0, stopping: 0, running: 60 },
  cpu_average: 10 + i,
  cpu_max: 20 + i,
  memory_average_bytes: 1024 ** 3,
  memory_max_bytes: 2 * 1024 ** 3,
  disk_bytes: 5 * 1024 ** 3,
  network_rx_bytes: 6000,
  network_tx_bytes: 3000,
  ...o,
});

function mockApi(status = 200) {
  const calls: URL[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: Request) => {
      const u = new URL(input.url);
      calls.push(u);
      const json = (s: number, b: unknown) =>
        new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });
      if (u.pathname === '/api/client/servers/srv')
        return json(200, {
          server: {
            uuid: 'srv',
            name: 's',
            is_owner: true,
            permissions: [],
            limits: { disk: 10240, memory: 4096, cpu: 0 },
          },
        });
      if (u.pathname.endsWith('/resources/history'))
        return status === 200
          ? json(200, {
              history: {
                resolution: 60,
                points: [pt(0), pt(1, { states: { offline: 60, starting: 0, stopping: 0, running: 0 } })],
                limits: [{ since: '2026-01-01T00:00:00Z', memory_limit_bytes: 4 * 1024 ** 3, cpu_limit: 0 }],
              },
            })
          : json(status, { errors: ['resource history is disabled'] });
      return json(404, {});
    }),
  );
  return calls;
}

function setup(q = '') {
  const router = createMemoryRouter([{ path: '/servers/:id/history', element: <HistoryPage /> }], {
    initialEntries: [`/servers/srv/history${q}`],
  });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

afterEach(() => vi.unstubAllGlobals());

describe('resource history helpers', () => {
  it('summarises uptime and running-only averages', () => {
    const s = summarise([
      pt(0),
      pt(1, { states: { offline: 60, starting: 0, stopping: 0, running: 0 }, cpu_average: 99 }),
    ]);
    expect(s.uptime).toBe(0.5);
    expect(s.cpuAvg).toBe(10); // offline slice excluded
    expect(s.rx).toBe(12000);
  });
  it('picks the limit in effect at a time', () => {
    const limits = [
      { since: '2026-01-01T00:00:00Z', memory_limit_bytes: 1, cpu_limit: 0 },
      { since: '2026-06-01T00:00:00Z', memory_limit_bytes: 2, cpu_limit: 0 },
    ];
    expect(limitAt(limits, Date.parse('2026-03-01'))?.memory_limit_bytes).toBe(1);
    expect(limitAt(limits, Date.parse('2026-07-01'))?.memory_limit_bytes).toBe(2);
    expect(limitAt(limits, Date.parse('2025-01-01'))).toBeNull();
  });
});

describe('HistoryPage', () => {
  it('requests the chosen range and renders summaries, charts and a table view', async () => {
    const calls = mockApi();
    setup();
    expect(await screen.findByText('50.0% running')).toBeInTheDocument();
    const q = calls.find((c) => c.pathname.endsWith('/history'));
    expect(Number(q?.searchParams.get('points'))).toBe(120);
    const span =
      Date.parse(q?.searchParams.get('end') ?? '') - Date.parse(q?.searchParams.get('start') ?? '');
    expect(span).toBe(86400_000);
    const mem = screen.getByRole('region', { name: 'Memory' });
    expect(within(mem).getByText('Limit')).toBeInTheDocument();
    await userEvent.click(within(mem).getByRole('button', { name: 'Table' }));
    expect(within(mem).getAllByRole('row').length).toBe(3);
    await userEvent.click(screen.getByRole('radio', { name: '7d' }));
    await waitFor(() => {
      const last = calls.filter((c) => c.pathname.endsWith('/history')).at(-1);
      expect(
        Date.parse(last?.searchParams.get('end') ?? '') - Date.parse(last?.searchParams.get('start') ?? ''),
      ).toBe(604800_000);
    });
  });

  it('ignores bogus range/back parameters instead of crashing', async () => {
    const calls = mockApi();
    setup('?range=constructor&back=1e30');
    expect(await screen.findByText('50.0% running')).toBeInTheDocument();
    const q = calls.find((c) => c.pathname.endsWith('/history'));
    expect(
      Date.parse(q?.searchParams.get('end') ?? '') - Date.parse(q?.searchParams.get('start') ?? ''),
    ).toBe(86400_000);
  });

  it('explains when the node has no history', async () => {
    mockApi(417);
    setup();
    expect(await screen.findByText(/Resource history is unavailable/)).toBeInTheDocument();
  });
});

describe('state timeline', () => {
  it('picks the dominant state per slice', () => {
    expect(sliceState({ running: 50, offline: 10, starting: 0, stopping: 0 })).toBe('running');
    expect(sliceState({ running: 5, offline: 10, starting: 20, stopping: 0 })).toBe('changing');
    expect(sliceState({ running: 0, offline: 60, starting: 0, stopping: 0 })).toBe('offline');
    expect(sliceState({ running: 0, offline: 0, starting: 0, stopping: 0 })).toBe('none');
    expect(sliceState(null)).toBe('none');
  });
});
