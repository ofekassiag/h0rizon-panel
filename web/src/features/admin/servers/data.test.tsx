import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import type { ReactNode } from 'react';
import { server as msw } from '@/test/msw';
import { historySamples, iconUrl, uptimeWeek, useFleetStatus, useSamples, useSavedViews } from './data';
import { EMPTY_QUERY } from './fleetView';

function wrapper() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}

const missing = () => HttpResponse.json({ errors: ['not found'] }, { status: 404 });

describe('All servers data', () => {
  it('treats a missing extension as no data, without failing', async () => {
    msw.use(
      http.get('*/api/admin/h0rizon/servers/status', missing),
      http.get('*/api/admin/h0rizon/views', missing),
    );
    const { result } = renderHook(() => ({ s: useFleetStatus(), v: useSavedViews() }), {
      wrapper: wrapper(),
    });
    await waitFor(() => expect(result.current.v.ready).toBe(true));
    expect(result.current.s.size).toBe(0);
    expect(result.current.v.available).toBe(false);
    expect(result.current.v.views).toEqual([]);
  });

  it('maps fleet status by server uuid', async () => {
    msw.use(
      http.get('*/api/admin/h0rizon/servers/status', () =>
        HttpResponse.json({
          servers: [
            {
              uuid: 'u1',
              reachable: true,
              players_online: 12,
              players_max: 40,
              version: 'Paper 1.21.4',
              has_icon: true,
              checked_at: 1,
            },
          ],
        }),
      ),
    );
    const { result } = renderHook(() => useFleetStatus(), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.get('u1')?.players_online).toBe(12));
    expect(iconUrl('u1')).toBe('/api/admin/h0rizon/servers/u1/icon');
  });

  it('lists saved views, dropping ones whose query no longer parses', async () => {
    msw.use(
      http.get('*/api/admin/h0rizon/views', () =>
        HttpResponse.json({
          views: [
            {
              id: 'a',
              name: 'Big ones',
              query: { sort: 'memory' },
              shared: false,
              mine: true,
              owner_username: 'me',
            },
            {
              id: 'b',
              name: 'Broken',
              query: { sort: 'nope' },
              shared: true,
              mine: false,
              owner_username: 'ann',
            },
          ],
        }),
      ),
    );
    const { result } = renderHook(() => useSavedViews(), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.views).toHaveLength(1));
    expect(result.current.available).toBe(true);
    expect(result.current.views[0]?.query).toEqual({ ...EMPTY_QUERY, sort: 'memory' });
  });

  it('keeps the last 60 resource samples of the open server', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let n = 0;
    msw.use(
      http.get('*/api/client/servers/s1/resources', () => {
        n += 1;
        return HttpResponse.json({
          resources: { state: 'running', cpu_absolute: n, memory_bytes: n * 10, disk_bytes: 0, uptime: 0 },
        });
      }),
    );
    const { result } = renderHook(() => useSamples('s1'), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.cpu).toEqual([1]));
    for (let i = 0; i < 61; i++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_000);
      });
    }
    await waitFor(() => expect(result.current.cpu.at(-1)).toBe(62));
    expect(result.current.cpu).toHaveLength(60);
    expect(result.current.mem.at(-1)).toBe(620);
    vi.useRealTimers();
  });
});

describe('historySamples', () => {
  it('keeps the buckets with data, oldest first', () => {
    expect(
      historySamples([
        { start: '2026-11-25T10:02:00Z', cpu_average: 3, memory_average_bytes: 300 },
        { start: '2026-11-25T10:00:00Z', cpu_average: 1, memory_average_bytes: 100 },
        { start: '2026-11-25T10:01:00Z', cpu_average: null, memory_average_bytes: null },
      ]),
    ).toEqual({ cpu: [1, 3], mem: [100, 300] });
  });
});

describe('uptimeWeek', () => {
  it('gives the running share and one slot per point, oldest first', () => {
    const st = (running: number, offline: number) => ({ running, offline, starting: 0, stopping: 0 });
    expect(
      uptimeWeek([
        { start: '2026-11-25T06:00:00Z', states: st(0, 10) },
        { start: '2026-11-25T00:00:00Z', states: st(10, 0) },
        { start: '2026-11-25T12:00:00Z', states: st(5, 5) },
        { start: '2026-11-25T18:00:00Z', states: null },
      ]),
    ).toEqual({ share: 0.5, slots: ['up', 'down', 'part', null] });
  });
});
