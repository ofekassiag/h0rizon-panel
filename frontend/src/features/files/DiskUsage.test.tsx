import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DiskMeter, diskUsage, SpacePanel, usageLevel, usageRows } from './DiskUsage';

const MiB = 1024 * 1024;
const json = (b: unknown) =>
  new Response(JSON.stringify(b), { status: 200, headers: { 'Content-Type': 'application/json' } });
const wrap = (ui: React.ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      {ui}
    </QueryClientProvider>,
  );

describe('disk usage helpers', () => {
  it('levels at 80 and 95 percent', () => {
    expect(usageLevel(79.9)).toBe('ok');
    expect(usageLevel(80)).toBe('warn');
    expect(usageLevel(95)).toBe('bad');
  });
  it('treats a 0 limit as unlimited and caps at 100%', () => {
    expect(diskUsage(5 * MiB, 0)).toBeNull();
    expect(diskUsage(512 * MiB, 1024)).toEqual({ limit: 1024 * MiB, pct: 50, level: 'ok' });
    expect(diskUsage(2048 * MiB, 1024)?.pct).toBe(100);
  });
  it('sorts folders largest first and adds loose files and the rest', () => {
    const rows = usageRows({
      name: '/',
      size: 100,
      size_physical: 100,
      files_size: 10,
      inaccessible_size: 0,
      other_size: 5,
      other_count: 3,
      truncated: false,
      children: [
        { ...leaf('world'), size: 25 },
        { ...leaf('plugins'), size: 60 },
      ],
    });
    expect(rows.map((r) => [r.name, r.share])).toEqual([
      ['plugins', 0.6],
      ['world', 0.25],
      ['Files in this folder', 0.1],
      ['3 smaller folders', 0.05],
    ]);
    expect(rows.map((r) => r.folder)).toEqual([true, true, false, false]);
  });
});

function leaf(name: string) {
  return {
    name,
    size: 0,
    size_physical: 0,
    files_size: 0,
    inaccessible_size: 0,
    other_size: 0,
    other_count: 0,
    truncated: false,
    children: [],
  };
}

describe('DiskUsage components', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('shows a warning meter near the limit, with trash', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        json({
          resources: {
            disk_bytes: 900 * MiB,
            trash_bytes: 20 * MiB,
            memory_bytes: 0,
            memory_limit_bytes: 0,
            cpu_absolute: 0,
            state: 'running',
            uptime: 0,
            network: { rx_bytes: 0, tx_bytes: 0 },
          },
        }),
      ),
    );
    wrap(<DiskMeter serverId="s1" limitMib={1000} />);
    const m = await screen.findByRole('meter', { name: 'Disk usage' });
    expect(m).toHaveAttribute('aria-valuenow', '90');
    expect(m.getAttribute('aria-valuetext')).toMatch(/in trash/);
  });
  it('lists folder sizes and opens a folder', async () => {
    const urls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (r: Request) => {
        urls.push(r.url);
        return json({
          directory_sizes: {
            ...leaf('/plugins'),
            size: 100,
            size_physical: 100,
            children: [{ ...leaf('Dynmap'), size: 80 }],
            files_size: 20,
          },
        });
      }),
    );
    const onOpen = vi.fn();
    wrap(<SpacePanel serverId="s1" dir="/plugins" onOpen={onOpen} onClose={() => {}} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Dynmap/' }));
    expect(onOpen).toHaveBeenCalledWith('/plugins/Dynmap');
    expect(urls[0]).toContain('directory=%2Fplugins');
    expect(urls[0]).toContain('depth=1');
    expect(screen.getByText('Files in this folder')).toBeInTheDocument();
  });
});
