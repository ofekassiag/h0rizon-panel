import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DialogHost } from '@/components/ui/Dialog';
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
});
