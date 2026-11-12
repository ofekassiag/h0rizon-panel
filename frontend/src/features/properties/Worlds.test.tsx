import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DialogHost } from '@/components/ui/Dialog';
import { groupWorlds, Worlds } from './Worlds';

afterEach(() => vi.unstubAllGlobals());

describe('worlds', () => {
  it('groups Paper dimension folders with their world', () => {
    expect(groupWorlds(['world_nether', 'world', 'world_the_end', 'creative', 'old_nether'])).toEqual([
      { name: 'creative', dims: [] },
      { name: 'old_nether', dims: [] },
      { name: 'world', dims: ['world_nether', 'world_the_end'] },
    ]);
  });

  it('lists level.dat folders, protects the active world and trashes others with their dimensions', async () => {
    const bodies: unknown[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (r: Request) => {
        const p = new URL(r.url).pathname;
        const json = (s: number, b: unknown) =>
          new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });
        if (p.endsWith('/files/list'))
          return json(200, {
            entries: {
              total: 4,
              per_page: 200,
              page: 1,
              data: ['world', 'world_nether', 'lobby', 'plugins'].map((name) => ({ name, directory: true })),
            },
          });
        if (p.endsWith('/files/stat')) {
          const b = JSON.parse(await r.text());
          return b.root === '/plugins' ? json(404, {}) : json(200, { entries: [{ name: 'level.dat' }] });
        }
        if (p.endsWith('/files/delete')) {
          bodies.push(JSON.parse(await r.text()));
          return json(200, {});
        }
        return json(404, {});
      }),
    );
    const onUse = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <Worlds serverId="s1" active="world" running={false} canEdit canDelete onUse={onUse} />
        <DialogHost />
      </QueryClientProvider>,
    );
    const card = await screen.findByRole('region', { name: 'Worlds' });
    expect(within(card).getByText('with world_nether')).toBeInTheDocument();
    expect(within(card).queryByText('plugins')).toBeNull();
    const rows = within(card).getAllByRole('button', { name: 'Delete' });
    expect(rows[1]).toBeDisabled(); // world (active)
    await userEvent.click(within(card).getByRole('button', { name: 'Use' }));
    expect(onUse).toHaveBeenCalledWith('lobby');
    await userEvent.click(rows[0] as HTMLElement);
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete world' }),
    );
    await waitFor(() => expect(bodies).toEqual([{ root: '/', files: ['lobby'], permanent: false }]));
  });

  it('locks every Delete while the server runs, and the chosen-but-unsaved world too', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (r: Request) => {
        const p = new URL(r.url).pathname;
        const json = (s: number, b: unknown) =>
          new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });
        if (p.endsWith('/files/list'))
          return json(200, {
            entries: {
              total: 2,
              per_page: 200,
              page: 1,
              data: [
                { name: 'world', directory: true },
                { name: 'lobby', directory: true },
              ],
            },
          });
        if (p.endsWith('/files/stat')) return json(200, { entries: [{ name: 'level.dat' }] });
        return json(404, {});
      }),
    );
    const { rerender } = render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <Worlds serverId="s1" active="world" pending="lobby" running canEdit canDelete onUse={() => {}} />
      </QueryClientProvider>,
    );
    const card = await screen.findByRole('region', { name: 'Worlds' });
    for (const b of within(card).getAllByRole('button', { name: 'Delete' })) expect(b).toBeDisabled();
    expect(within(card).getByText('Selected (save to apply)')).toBeInTheDocument();
    rerender(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <Worlds
          serverId="s1"
          active="world"
          pending="lobby"
          running={false}
          canEdit
          canDelete
          onUse={() => {}}
        />
      </QueryClientProvider>,
    );
    const again = await screen.findByRole('region', { name: 'Worlds' });
    // lobby is the pending choice, world is saved/active: both stay locked
    for (const b of within(again).getAllByRole('button', { name: 'Delete' })) expect(b).toBeDisabled();
  });
});
