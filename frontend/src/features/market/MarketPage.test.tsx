import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { optionLabels, pickOption } from '@/test/select';
import { MarketPage } from './MarketPage';

const srv = (uuid: string, name: string, o: Record<string, unknown> = {}) => ({
  uuid,
  name,
  is_owner: true,
  permissions: [],
  egg: { name: 'Paper' },
  status: null,
  startup: 'java -jar server.jar',
  ...o,
});
const json = (s: number, b: unknown) =>
  new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });

function mockApi(list: ReturnType<typeof srv>[]) {
  const lists: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (r: Request | string) => {
      const url = typeof r === 'string' ? r : r.url;
      if (url.startsWith('https://api.modrinth.com')) throw new TypeError('blocked');
      const u = new URL(url);
      if (u.pathname === '/api/client/servers')
        return json(200, { servers: { total: list.length, per_page: 100, page: 1, data: list } });
      const m = /^\/api\/client\/servers\/([^/]+)(\/.*)?$/.exec(u.pathname);
      const s = list.find((x) => x.uuid === m?.[1]);
      if (m?.[2] === '/files/list') {
        lists.push(`${m[1]} ${u.searchParams.get('directory')}`);
        return json(200, { entries: { total: 0, per_page: 200, page: 1, data: [] } });
      }
      if (s && !m?.[2]) return json(200, { server: s });
      return json(404, {});
    }),
  );
  return lists;
}

function setup(path = '/market') {
  const router = createMemoryRouter([{ path: '/market', element: <MarketPage /> }], {
    initialEntries: [path],
  });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('MarketPage', () => {
  it('lists only servers you can add files to and switches between them', async () => {
    const lists = mockApi([
      srv('a', 'Alpha'),
      srv('b', 'Beta'),
      srv('c', 'Viewer only', { is_owner: false, permissions: ['files.read'] }),
    ]);
    setup();
    const pick = await screen.findByRole('combobox', { name: 'Install into' });
    expect(await optionLabels(userEvent.setup(), pick)).toEqual(['Alpha', 'Beta']);
    await waitFor(() => expect(lists).toContain('a /plugins'));
    await pickOption(userEvent.setup(), pick, 'Beta');
    await waitFor(() => expect(lists).toContain('b /plugins'));
    expect(localStorage.getItem('h0.market.server')).toBe('b');
    // one page header: the embedded add-on browser doesn't add its own
    expect(screen.queryByRole('heading', { name: 'Add-ons' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Marketplace' })).toBeInTheDocument();
  });

  it('takes the server from the URL', async () => {
    mockApi([srv('a', 'Alpha'), srv('b', 'Beta')]);
    setup('/market?server=b');
    expect(await screen.findByRole('combobox', { name: 'Install into' })).toHaveTextContent('Beta');
  });

  it('explains when no server allows installing', async () => {
    mockApi([srv('c', 'Viewer only', { is_owner: false, permissions: ['files.read'] })]);
    setup();
    expect(await screen.findByText(/none of yours lets you add files/)).toBeInTheDocument();
  });
});
