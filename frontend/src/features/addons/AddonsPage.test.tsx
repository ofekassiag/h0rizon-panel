import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DialogHost } from '@/components/ui/Dialog';
import { useToasts } from '@/stores/toast';
import { AddonsPage, guessKind } from './AddonsPage';

const server = {
  uuid: 'srv',
  name: 's',
  is_owner: true,
  permissions: [],
  egg: { name: 'Paper' },
  status: null,
};
const sha = 'd'.repeat(128);
const json = (s: number, b: unknown) =>
  new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });

function setup() {
  const router = createMemoryRouter(
    [
      {
        path: '/servers/:id/addons',
        element: (
          <>
            <AddonsPage />
            <DialogHost />
          </>
        ),
      },
    ],
    { initialEntries: ['/servers/srv/addons'] },
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('add-ons', () => {
  it('guesses plugins or mods from the egg', () => {
    expect(guessKind('Paper')).toEqual({ kind: 'plugin', loader: null });
    expect(guessKind('Fabric 1.21')).toEqual({ kind: 'mod', loader: 'fabric' });
    expect(guessKind('NeoForge')).toEqual({ kind: 'mod', loader: 'neoforge' });
  });

  it('explains the missing CSP permission when Modrinth is blocked', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (r: Request | string) => {
        const url = typeof r === 'string' ? r : r.url;
        if (url.startsWith('https://api.modrinth.com')) throw new TypeError('blocked by CSP');
        return json(200, { server });
      }),
    );
    setup();
    expect(await screen.findByText(/can't reach Modrinth/)).toBeInTheDocument();
  });

  it('lists installed jars and removes one to the trash', async () => {
    const bodies: unknown[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (r: Request | string) => {
        const url = typeof r === 'string' ? r : r.url;
        if (url.startsWith('https://api.modrinth.com')) throw new TypeError('blocked');
        const req = r as Request;
        const p = new URL(req.url).pathname;
        if (p.endsWith('/files/list'))
          return json(200, {
            entries: {
              total: 2,
              per_page: 200,
              page: 1,
              data: [
                { name: 'LuckPerms.jar', size: 2048, modified: '2026-11-10T00:00:00Z', file: true },
                { name: 'LuckPerms', size: 0, modified: '2026-11-10T00:00:00Z', file: false },
              ],
            },
          });
        if (p.endsWith('/files/delete')) {
          bodies.push(JSON.parse(await req.text()));
          return json(200, {});
        }
        return json(200, { server });
      }),
    );
    setup();
    const card = await screen.findByRole('region', { name: 'Installed' });
    expect(within(card).queryByText('LuckPerms')).toBeNull();
    await userEvent.click(within(card).getByRole('button', { name: 'Remove' }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove' }));
    await waitFor(() =>
      expect(bodies).toEqual([{ root: '/plugins', files: ['LuckPerms.jar'], permanent: false }]),
    );
  });

  it('searches, installs into /plugins and verifies the checksum', async () => {
    const panel: string[] = [];
    let pulled = false;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (r: Request | string) => {
        const url = typeof r === 'string' ? r : r.url;
        if (url.includes('/tag/loader')) return json(200, []);
        if (url.includes('/search'))
          return json(200, {
            total_hits: 1,
            offset: 0,
            hits: [
              {
                project_id: 'P1',
                slug: 'ess',
                title: 'EssentialsX',
                description: 'Essentials',
                author: 'md',
                downloads: 5,
              },
            ],
          });
        if (url.includes('/projects?ids='))
          return json(200, [{ id: 'lp', title: 'LuckPerms', slug: 'luckperms' }]);
        if (url.includes('/project/P1/version'))
          return json(200, [
            {
              id: 'v1',
              name: 'EssentialsX 2.21',
              version_number: '2.21',
              version_type: 'release',
              game_versions: ['1.21.4'],
              loaders: ['paper'],
              dependencies: [{ project_id: 'lp', dependency_type: 'required' }],
              files: [
                {
                  url: 'https://cdn.modrinth.com/data/P1/EssentialsX.jar',
                  filename: 'EssentialsX.jar',
                  size: 9,
                  primary: true,
                  hashes: { sha512: sha },
                },
              ],
            },
          ]);
        const req = r as Request;
        const p = new URL(req.url).pathname;
        if (p === '/api/client/servers/srv') return json(200, { server });
        panel.push(`${req.method} ${p}`);
        if (p.endsWith('/files/stat')) return pulled ? json(200, { entries: [{ size: 9 }] }) : json(404, {});
        if (p.endsWith('/files/pull')) {
          pulled = true;
          expect(JSON.parse(await req.text())).toMatchObject({
            url: 'https://cdn.modrinth.com/data/P1/EssentialsX.jar',
            root: '/plugins',
            name: 'EssentialsX.jar',
          });
          return json(202, {});
        }
        if (p.endsWith('/files/fingerprint')) return json(200, { fingerprint: sha });
        return json(200, {});
      }),
    );
    setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Install' }));
    const dlg = await screen.findByRole('dialog');
    expect(dlg).toHaveTextContent('/plugins/EssentialsX.jar');
    expect(dlg).toHaveTextContent('Also needs: LuckPerms');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Install' }));
    await waitFor(() => expect(panel.some((x) => x.endsWith('/files/fingerprint'))).toBe(true));
    expect(panel.some((x) => x.endsWith('/files/delete'))).toBe(false);
  });
  it('uses the extension providers: Hangar search, platform, sha256 install', async () => {
    const calls: string[] = [];
    let pulled = false;
    let fingerprintAlgo = '';
    const sha256 = 'e'.repeat(64);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (r: Request | string) => {
        const req = r as Request;
        const u = new URL(typeof r === 'string' ? r : r.url);
        const p = u.pathname;
        if (u.hostname === 'api.modrinth.com')
          throw new Error('browser must not call Modrinth in extension mode');
        if (p === '/api/client/servers/srv') return json(200, { server });
        if (p === '/api/client/h0rizon/market/providers')
          return json(200, {
            providers: [
              { id: 'modrinth', name: 'Modrinth', enabled: true, kinds: ['plugin', 'mod'] },
              { id: 'hangar', name: 'Hangar', enabled: true, kinds: ['plugin'] },
              { id: 'curseforge', name: 'CurseForge', enabled: false, kinds: ['plugin', 'mod'] },
            ],
          });
        if (p.startsWith('/api/client/h0rizon/market/')) calls.push(`${p}?${u.searchParams}`);
        if (p === '/api/client/h0rizon/market/modrinth/search')
          return json(200, { total_hits: 0, offset: 0, hits: [] });
        if (p === '/api/client/h0rizon/market/hangar/search')
          return json(200, {
            total_hits: 1,
            offset: 0,
            hits: [
              {
                project_id: 'LuckTAB',
                slug: 'LuckTAB',
                title: 'LuckTAB',
                description: 'tab',
                author: 'Lucas',
                downloads: 3,
                page_url: 'https://hangar.papermc.io/Lucas/LuckTAB',
              },
            ],
          });
        if (p === '/api/client/h0rizon/market/hangar/projects/LuckTAB/versions')
          return json(200, {
            versions: [
              {
                id: '1',
                name: '2.9.0',
                version_number: '2.9.0',
                version_type: 'release',
                game_versions: ['1.21.4'],
                loaders: ['velocity'],
                dependencies: [{ project_id: null, dependency_type: 'required', name: 'LuckPerms' }],
                files: [
                  {
                    url: 'https://hangarcdn.papermc.io/plugins/Lucas/LuckTAB/LuckTAB.jar',
                    filename: 'LuckTAB.jar',
                    size: 9,
                    primary: true,
                    hashes: { sha256 },
                  },
                ],
              },
            ],
          });
        if (p.endsWith('/files/stat')) return pulled ? json(200, { entries: [{ size: 9 }] }) : json(404, {});
        if (p.endsWith('/files/pull')) {
          pulled = true;
          expect(JSON.parse(await req.text())).toMatchObject({ name: 'LuckTAB.jar', root: '/plugins' });
          return json(202, {});
        }
        if (p.endsWith('/files/fingerprint')) {
          fingerprintAlgo = u.searchParams.get('algorithm') ?? '';
          return json(200, { fingerprint: sha256 });
        }
        return json(200, {});
      }),
    );
    setup();
    const source = await screen.findByRole('group', { name: 'Source' });
    // CurseForge has no key on this panel: not offered
    expect(within(source).queryByRole('button', { name: 'CurseForge' })).toBeNull();
    await userEvent.click(within(source).getByRole('button', { name: 'Hangar' }));
    expect(screen.queryByRole('button', { name: 'Mods' })).toBeNull();
    await userEvent.click(await screen.findByRole('combobox', { name: 'Platform' }));
    await userEvent.click(await screen.findByRole('option', { name: 'Velocity' }));
    const link = await screen.findByRole('link', { name: 'LuckTAB' });
    expect(link).toHaveAttribute('href', 'https://hangar.papermc.io/Lucas/LuckTAB');
    await waitFor(() =>
      expect(calls.some((c) => c.includes('hangar/search') && c.includes('loaders=velocity'))).toBe(true),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Install' }));
    const dlg = await screen.findByRole('dialog');
    expect(dlg).toHaveTextContent('Also needs: LuckPerms');
    expect(dlg).toHaveTextContent("Hangar's SHA-256 checksum");
    await userEvent.click(within(dlg).getByRole('button', { name: 'Install' }));
    await waitFor(() => expect(fingerprintAlgo).toBe('sha256'));
  });

  it('explains a version that is hosted outside the provider', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (r: Request | string) => {
        const u = new URL(typeof r === 'string' ? r : r.url);
        const p = u.pathname;
        if (p === '/api/client/servers/srv') return json(200, { server });
        if (p === '/api/client/h0rizon/market/providers')
          return json(200, {
            providers: [{ id: 'hangar', name: 'Hangar', enabled: true, kinds: ['plugin'] }],
          });
        if (p.endsWith('/search'))
          return json(200, {
            total_hits: 1,
            offset: 0,
            hits: [{ project_id: 'X', slug: 'X', title: 'Ext', description: '', author: 'a', downloads: 1 }],
          });
        if (p.endsWith('/versions'))
          return json(200, {
            versions: [
              {
                id: '1',
                name: '1',
                version_number: '1',
                game_versions: [],
                loaders: ['paper'],
                files: [],
                unavailable: 'This version is hosted outside Hangar; download it from the project page.',
              },
            ],
          });
        return json(200, {});
      }),
    );
    setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Install' }));
    await waitFor(() =>
      expect(useToasts.getState().toasts.map((t) => t.text)).toContain(
        'This version is hosted outside Hangar; download it from the project page.',
      ),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
