import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DialogHost } from '@/components/ui/Dialog';
import { CategoryPage } from './CategoryPage';
import { ItemPage } from './ItemPage';
import { MarketHome } from './MarketHome';
import { MarketLayout } from './MarketLayout';

const json = (s: number, b: unknown) =>
  new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });
const server = {
  uuid: 'srv',
  name: 'Main',
  is_owner: true,
  permissions: [],
  egg: { name: 'Paper' },
  status: null,
  startup: 'java -jar server.jar',
};
const hit = (n: number) => ({
  project_id: `p${n}`,
  slug: `plugin-${n}`,
  title: `Plugin ${n}`,
  description: 'Does a thing.',
  author: 'someone',
  downloads: 1000 * n,
  icon_url: null,
  categories: ['paper', 'utility'],
  versions: ['1.21.4'],
  provider: 'modrinth',
  category: 'plugin',
});
const CATS = {
  categories: [
    {
      id: 'plugin',
      label: 'Plugins',
      description: 'Server plugins',
      providers: ['modrinth', 'hangar'],
      install: 'supported',
    },
    { id: 'mod', label: 'Mods', description: 'Mods', providers: ['modrinth'], install: 'supported' },
    { id: 'world', label: 'Worlds', description: 'Worlds', providers: ['curseforge'], install: 'planned' },
  ],
};
const VERSION = {
  id: 'v1',
  name: 'Plugin 1 1.0',
  version_number: '1.0',
  version_type: 'release',
  game_versions: ['1.21.4'],
  loaders: ['paper'],
  date_published: '2026-11-01T00:00:00Z',
  dependencies: [],
  unavailable: null,
  changelog: '- fixed **things**',
  files: [
    {
      url: 'https://cdn.modrinth.com/data/p1/x.jar',
      filename: 'x.jar',
      size: 1000,
      primary: true,
      hashes: { sha512: 'a'.repeat(128) },
    },
  ],
};

function mockApi(o: { v06?: boolean; secret?: boolean } = {}) {
  const calls: { method: string; path: string; body: string }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (r: Request) => {
      const u = new URL(r.url);
      const body = r.method === 'GET' ? '' : await r.text();
      calls.push({ method: r.method, path: u.pathname + u.search, body });
      const p = u.pathname;
      if (p === '/api/client/servers')
        return json(200, { servers: { total: 1, per_page: 100, page: 1, data: [server] } });
      if (p === '/api/client/servers/srv') return json(200, { server });
      if (p === '/api/client/servers/srv/h0rizon/market/presets/capture')
        return json(200, {
          manifest: {
            schema: 'h0preset/1',
            name: 'Main',
            version: '1.0.0',
            game: 'minecraft-java',
            software: { id: 'paper', version: '1.21.4' },
            properties: {},
            components: [],
            files: [],
            world: null,
          },
          secrets: o.secret ? [{ path: 'plugins/A/config.yml', line: 3, hint: 'password' }] : [],
          unmatched: [],
          skipped: [],
        });
      if (p === '/api/client/h0rizon/market/presets' && r.method === 'POST')
        return json(201, { preset: { id: 'x', slug: 'main' } });
      if (p === '/api/client/h0rizon/market/presets/x/submit')
        return json(200, { preset: { id: 'x', slug: 'main' } });
      if (!o.v06 && p.startsWith('/api/client/h0rizon/market/') && !p.endsWith('/providers'))
        return json(404, {});
      if (p.endsWith('/market/providers'))
        return json(200, {
          providers: [
            { id: 'modrinth', name: 'Modrinth', enabled: true, kinds: ['plugin', 'mod'] },
            { id: 'hangar', name: 'Hangar', enabled: true, kinds: ['plugin'] },
          ],
        });
      if (p.endsWith('/market/categories')) return json(200, CATS);
      if (p.endsWith('/market/home'))
        return json(200, {
          sections: [
            { id: 'trending', title: 'Trending', items: [hit(1), hit(2)] },
            { id: 'new', title: 'New', items: [] },
          ],
        });
      if (/\/market\/modrinth\/search$/.test(p))
        return json(200, { hits: [hit(1), hit(2), hit(3)], total_hits: 3, offset: 0 });
      if (/\/market\/modrinth\/projects\/p1$/.test(p))
        return json(200, {
          provider: 'modrinth',
          project_id: 'p1',
          slug: 'plugin-1',
          title: 'Plugin 1',
          description: 'Does a thing.',
          body: '## About\n\nIt **works**. <script>bad()</script>',
          body_format: 'markdown',
          icon_url: null,
          gallery: [
            { url: 'https://cdn.modrinth.com/g.png', title: 'Shot', description: null, featured: true },
          ],
          authors: [{ id: 'u1', name: 'someone', role: 'Owner' }],
          license: { id: 'MIT', name: 'MIT' },
          links: { source: 'https://github.com/x/y', issues: 'javascript:alert(1)' },
          categories: ['utility'],
          game_versions: ['1.21.4'],
          loaders: ['paper'],
          downloads: 1234,
          followers: 5,
          server_side: 'required',
          published: '2025-01-01T00:00:00Z',
          updated: '2026-11-01T00:00:00Z',
          category: 'plugin',
        });
      if (/\/market\/modrinth\/projects\/p1\/versions$/.test(p)) return json(200, { versions: [VERSION] });
      if (p.endsWith('/market/flags/check')) return json(200, { flags: [] });
      if (p === '/api/client/servers/srv/files/stat') {
        const pulled = calls.some((c) => c.path.endsWith('/files/pull'));
        return json(200, { entries: pulled ? [{ name: 'x.jar', size: 1000 }] : [] });
      }
      if (p === '/api/client/servers/srv/files/fingerprint')
        return json(200, { fingerprint: 'a'.repeat(128) });
      if (r.method !== 'GET') return json(200, {});
      return json(404, {});
    }),
  );
  return calls;
}

function setup(path: string) {
  const router = createMemoryRouter(
    [
      {
        path: '/market',
        element: <MarketLayout />,
        children: [
          { index: true, element: <MarketHome /> },
          { path: 'presets/:slug', element: <p>Preset page</p> },
          { path: 'c/:category', element: <CategoryPage /> },
          {
            path: 'p/:provider/:project',
            element: (
              <>
                <ItemPage />
                <DialogHost />
              </>
            ),
          },
        ],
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

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('marketplace frame', () => {
  it('keeps the header and search while the tab content changes', async () => {
    mockApi({ v06: true });
    setup('/market');
    const search = await screen.findByRole('textbox', { name: 'Search the marketplace' });
    expect(await screen.findByRole('heading', { name: 'Trending' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: /Mods/ }));
    await waitFor(() =>
      expect(screen.getByRole('link', { name: /Mods/ })).toHaveAttribute('aria-current', 'page'),
    );
    expect(screen.queryByRole('heading', { name: 'Trending' })).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Search the marketplace' })).toBe(search);
    expect(screen.getByRole('heading', { name: 'Marketplace' })).toBeInTheDocument();
  });

  it('saves an instance as a preset from a dialog', async () => {
    const calls = mockApi({ v06: true });
    setup('/market');
    await userEvent.click(await screen.findByRole('button', { name: /Save as preset/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Read the instance' }));
    await userEvent.type(await screen.findByLabelText('One-line summary'), 'My setup');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Preset page')).toBeInTheDocument();
    const post = calls.find((c) => c.method === 'POST' && c.path === '/api/client/h0rizon/market/presets');
    expect(JSON.parse(post?.body ?? '{}')).toMatchObject({
      name: 'Main',
      summary: 'My setup',
      visibility: 'private',
    });
  });
});

describe('preset creator dialog', () => {
  const open = async (o: { secret?: boolean } = {}) => {
    const calls = mockApi({ v06: true, ...o });
    setup('/market');
    await userEvent.click(await screen.findByRole('button', { name: /Save as preset/ }));
    await screen.findByRole('heading', { name: 'Pick the instance' });
    return calls;
  };

  it('adds and removes config file chips and stops at 20', async () => {
    await open();
    const input = screen.getByLabelText('Config files to include');
    await userEvent.type(input, 'bukkit.yml{Enter}');
    expect(screen.getByRole('button', { name: 'Remove bukkit.yml' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Remove bukkit.yml' }));
    expect(screen.queryByRole('button', { name: 'Remove bukkit.yml' })).toBeNull();
    await userEvent.click(input);
    await userEvent.paste(Array.from({ length: 25 }, (_, i) => `plugins/p${i}.yml`).join('\n'));
    expect(screen.getAllByRole('button', { name: /^Remove plugins\// })).toHaveLength(20);
    expect(screen.getByLabelText('Config files to include')).toBeDisabled();
  });

  it('keeps the listing locked until the instance is read', async () => {
    await open();
    expect(screen.getByLabelText('Name')).toBeDisabled();
    expect(screen.getByLabelText('One-line summary')).toBeDisabled();
    expect(screen.getByRole('radio', { name: /Everyone/ })).toBeDisabled();
    expect(screen.getByRole('group', { name: 'Listing' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Read the instance' }));
    await waitFor(() => expect(screen.getByLabelText('One-line summary')).toBeEnabled());
    expect(screen.getByLabelText('Name')).toHaveValue('Main');
  });

  it('submits a public preset for review', async () => {
    const calls = await open();
    await userEvent.click(screen.getByRole('button', { name: 'Read the instance' }));
    await userEvent.type(await screen.findByLabelText('One-line summary'), 'Shared setup');
    await userEvent.click(screen.getByRole('radio', { name: /Everyone/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Save and submit for review' }));
    expect(await screen.findByText('Preset page')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST' && c.path.endsWith('/presets/x/submit'))).toBe(true);
    const post = calls.find((c) => c.method === 'POST' && c.path === '/api/client/h0rizon/market/presets');
    expect(JSON.parse(post?.body ?? '{}')).toMatchObject({ visibility: 'public' });
  });

  it('shows secrets as a warning and keeps Save disabled', async () => {
    await open({ secret: true });
    await userEvent.click(screen.getByRole('button', { name: 'Read the instance' }));
    await userEvent.type(await screen.findByLabelText('One-line summary'), 'Has a password');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('plugins/A/config.yml:3');
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });
});

describe('marketplace pages', () => {
  it('home falls back to the v0.5 add-on browser when the extension has no catalog', async () => {
    mockApi({ v06: false });
    setup('/market');
    expect(await screen.findByRole('combobox', { name: 'Install into' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Categories' })).toBeNull();
  });

  it('home shows categories and non-empty rails with compatibility for the target', async () => {
    mockApi({ v06: true });
    setup('/market');
    expect(await screen.findByRole('heading', { name: 'Trending' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'New' })).toBeNull(); // empty rail hidden
    expect(screen.getByRole('link', { name: /Worlds/ })).toHaveTextContent('soon');
    expect(screen.getByRole('link', { name: /Plugin 1/ })).toHaveAttribute(
      'href',
      '/market/p/modrinth/p1?category=plugin',
    );
  });

  it("category page searches with the target's loaders and version", async () => {
    const calls = mockApi({ v06: true });
    setup('/market/c/plugin');
    expect(await screen.findByText('Plugin 3')).toBeInTheDocument();
    const search = calls.find((c) => c.path.includes('/modrinth/search'))?.path ?? '';
    expect(search).toContain('category=plugin');
    expect(search).toContain('loaders=paper%2Cspigot%2Cbukkit');
  });

  it('item page renders sanitized details and installs the compatible version', async () => {
    const calls = mockApi({ v06: true });
    setup('/market/p/modrinth/p1');
    expect(await screen.findByRole('heading', { name: 'Plugin 1', level: 2 })).toBeInTheDocument();
    expect(screen.getByText('works')).toBeInTheDocument();
    expect(document.querySelector('script')).toBeNull();
    expect(screen.getByRole('link', { name: 'Source code' })).toHaveAttribute(
      'href',
      'https://github.com/x/y',
    );
    expect(screen.queryByRole('link', { name: 'Issues' })).toBeNull(); // javascript: dropped
    // classic Paper server: version unknown, loaders match → compatible
    expect(await screen.findByText('Compatible')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Install' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Install' }));
    await waitFor(() =>
      expect(
        calls.some((c) => c.path.endsWith('/files/fingerprint') || c.path.includes('/files/fingerprint?')),
      ).toBe(true),
    );
    const pull = calls.find((c) => c.path.endsWith('/files/pull'));
    expect(JSON.parse(pull?.body ?? '{}')).toMatchObject({
      url: VERSION.files[0]?.url,
      root: '/plugins',
      name: 'x.jar',
    });
    await userEvent.click(screen.getByRole('tab', { name: /Versions/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Changelog' }));
    expect(screen.getByText('things').tagName).toBe('STRONG');
  });
});
