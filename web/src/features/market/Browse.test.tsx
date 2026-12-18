import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server, settings, user } from '@/test/fixtures';
import { server as msw } from '@/test/msw';
import { renderApp } from '@/test/render';

const wait = { timeout: 5000 };
const hits = (provider: string) =>
  Array.from({ length: 40 }, (_, n) => ({
    project_id: String(n),
    slug: String(n),
    title: `${provider} project ${n}`,
    description: 'Plugin',
    author: provider,
    downloads: 100 - n * 2 + (provider === 'hangar' ? 1 : 0),
    categories: ['paper'],
    versions: ['1.21.4'],
    provider,
  }));

function setup() {
  msw.use(
    http.get('*/api/settings', () => HttpResponse.json(settings)),
    http.get('*/api/client/account', () => HttpResponse.json({ user })),
    http.get('*/api/announcements', () => HttpResponse.json({ announcements: [] })),
    http.get('*/api/client/servers', () =>
      HttpResponse.json({ servers: { total: 1, per_page: 100, page: 1, data: [server()] } }),
    ),
    http.get('*/api/client/servers/:id/h0rizon/market/targets', () =>
      HttpResponse.json({
        targets: [
          {
            instance: null,
            name: 'survival-smp',
            root: '/',
            software: 'paper',
            version: '1.21.4',
            active: true,
          },
        ],
      }),
    ),
    http.get('*/api/client/h0rizon/market/categories', () =>
      HttpResponse.json({
        categories: [
          {
            id: 'plugin',
            label: 'Plugins',
            description: '',
            providers: ['modrinth', 'hangar'],
            install: 'supported',
          },
        ],
        disabled_sources: ['spigot'],
      }),
    ),
    http.get('*/api/client/h0rizon/market/:provider/search', ({ request, params }) => {
      const offset = Number(new URL(request.url).searchParams.get('offset') ?? 0);
      const rows = hits(String(params.provider));
      return HttpResponse.json({ hits: rows.slice(offset, offset + 20), total_hits: rows.length, offset });
    }),
    http.get('*/api/client/h0rizon/market/watches', () => HttpResponse.json({ watches: [] })),
    http.get('*/api/client/servers/:id/h0rizon/market/installed', () =>
      HttpResponse.json({
        channel: 'release',
        unknown: [],
        items: [
          {
            provider: 'modrinth',
            category: 'plugin',
            project_id: 'rare',
            version_id: 'v1',
            version_number: '2.0',
            path: '/plugins/rare.jar',
            size: 100,
            origin: 'marketplace',
            title: 'Rare Installed Plugin',
          },
        ],
      }),
    ),
  );
}

describe('Browse results', { timeout: 20_000 }, () => {
  it('paginates the sorted fused result set in exactly 20 rows, including the last page', async () => {
    setup();
    renderApp('/market?category=plugin');
    const region = await screen.findByRole('region', { name: 'Browse plugins' }, wait);
    await within(region).findByText('1–20 of 80', {}, wait);
    for (let page = 1; page <= 4; page++) {
      const table = within(region).getByRole('table');
      expect(within(table).getAllByRole('row')).toHaveLength(21);
      expect(within(region).getByText(`${(page - 1) * 20 + 1}–${page * 20} of 80`)).toBeInTheDocument();
      const next = within(region).getByRole('button', { name: 'Next page' });
      if (page < 4) await userEvent.click(next);
      else expect(next).toBeDisabled();
    }
    // An installed project outside all provider pages is still shown using the target's installed records.
    await userEvent.click(within(region).getByRole('button', { name: 'Installed here' }));
    expect(
      await within(region).findByRole('link', { name: 'Rare Installed Plugin' }, wait),
    ).toBeInTheDocument();
    expect(within(region).getByText('1–1 of 1')).toBeInTheDocument();
  });

  it('keeps healthy Hangar results when Modrinth fails, and retries the failed source', async () => {
    setup();
    let failing = true;
    msw.use(
      http.get('*/api/client/h0rizon/market/modrinth/search', () =>
        failing
          ? HttpResponse.json({}, { status: 503 })
          : HttpResponse.json({ hits: [hits('modrinth')[0]], total_hits: 1, offset: 0 }),
      ),
    );
    renderApp('/market?category=plugin');
    const region = await screen.findByRole('region', { name: 'Browse plugins' }, wait);
    expect(await within(region).findByRole('link', { name: 'hangar project 0' }, wait)).toBeInTheDocument();
    expect(within(region).getByText(/Some sources could not be loaded: Modrinth/)).toBeInTheDocument();
    failing = false;
    await userEvent.click(within(region).getByRole('button', { name: 'Retry' }));
    await waitFor(
      () => expect(within(region).queryByText(/Some sources could not be loaded/)).toBeNull(),
      wait,
    );
    expect(await within(region).findByRole('link', { name: 'modrinth project 0' }, wait)).toBeInTheDocument();
  });
  it('searches multiple kinds from the global category and uses the result kind in item URLs', async () => {
    setup();
    const searched: string[] = [];
    msw.use(
      http.get('*/api/client/h0rizon/market/:provider/search', ({ request, params }) => {
        const query = new URL(request.url).searchParams;
        const category = query.get('category') ?? '';
        if (query.get('q') === 'example') searched.push(category);
        const provider = String(params.provider);
        return HttpResponse.json({
          hits:
            provider === 'modrinth'
              ? [{ ...hits(provider)[0], project_id: category, slug: category, title: `Example ${category}` }]
              : [],
          total_hits: provider === 'modrinth' ? 1 : 0,
          offset: 0,
        });
      }),
    );
    renderApp('/market?category=all&q=example');
    const region = await screen.findByRole('region', { name: 'Browse items' }, wait);
    const plugin = await within(region).findByRole('link', { name: 'Example plugin' }, wait);
    const mod = await within(region).findByRole('link', { name: 'Example mod' }, wait);
    expect(plugin).toHaveAttribute('href', expect.stringContaining('category=plugin'));
    expect(mod).toHaveAttribute('href', expect.stringContaining('category=mod'));
    expect(searched).toEqual(
      expect.arrayContaining(['plugin', 'mod', 'modpack', 'datapack', 'resourcepack']),
    );
  });

  it('shows an error with retry when every selected provider fails', async () => {
    setup();
    msw.use(
      http.get('*/api/client/h0rizon/market/:provider/search', () => HttpResponse.json({}, { status: 503 })),
    );
    renderApp('/market?category=plugin');
    const region = await screen.findByRole('region', { name: 'Browse plugins' }, wait);
    expect(await within(region).findByText('Search failed. Try again.', {}, wait)).toBeInTheDocument();
    expect(within(region).getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    expect(within(region).queryByText('Nothing matches these filters.')).toBeNull();
  });
});
