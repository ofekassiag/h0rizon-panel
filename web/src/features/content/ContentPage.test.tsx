import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server, settings, user } from '@/test/fixtures';
import { server as msw } from '@/test/msw';
import { renderApp } from '@/test/render';

const T = { timeout: 5000 };
const item = (o: Record<string, unknown>) => ({
  category: 'plugin',
  provider: 'modrinth',
  version_id: 'v1',
  size: 1_000_000,
  origin: 'marketplace',
  installed_at: '2026-11-16T10:00:00Z',
  required_by: [],
  update: false,
  latest_version_number: null,
  flag: null,
  ...o,
});
const INSTALLED = {
  channel: 'release',
  items: [
    item({
      project_id: 'lp',
      title: 'LuckPerms',
      version_number: '5.4.141',
      path: 'plugins/LuckPerms.jar',
      update: true,
      latest_version_number: '5.4.145',
    }),
    item({
      project_id: 'vault',
      title: 'Vault',
      version_number: '1.7.3',
      path: 'plugins/Vault.jar',
      required_by: ['shops'],
    }),
    item({ project_id: 'shops', title: 'Shops', version_number: '2.1.0', path: 'plugins/Shops.jar' }),
    item({
      project_id: 'we',
      title: 'WorldEdit',
      version_number: '7.3.6',
      path: 'plugins/WorldEdit.jar',
      provider: 'hangar',
    }),
  ],
  unknown: [{ path: 'plugins/Custom-1.0.jar', size: 2000 }],
};

function setup() {
  const calls: { method: string; path: string; body: unknown }[] = [];
  const rec =
    (resp: unknown) =>
    async ({ request }: { request: Request }) => {
      const u = new URL(request.url);
      const text = await request.text();
      let body: unknown = text;
      try {
        body = JSON.parse(text);
      } catch {
        // empty
      }
      calls.push({ method: request.method, path: `${u.pathname}${decodeURIComponent(u.search)}`, body });
      return HttpResponse.json(resp as Record<string, unknown>);
    };
  msw.use(
    http.get('*/api/settings', () => HttpResponse.json(settings)),
    http.get('*/api/client/account', () => HttpResponse.json({ user })),
    http.get('*/api/announcements', () => HttpResponse.json({ announcements: [] })),
    http.get('*/api/client/servers', () =>
      HttpResponse.json({ servers: { total: 1, per_page: 100, page: 1, data: [server()] } }),
    ),
    http.get('*/api/client/servers/:id', () => HttpResponse.json({ server: server() })),
    http.get('*/api/client/servers/:id/announcements', () => HttpResponse.json({ announcements: [] })),
    http.get('*/api/client/servers/:id/websocket', () =>
      HttpResponse.json({ errors: ['x'] }, { status: 403 }),
    ),
    http.get('*/api/client/servers/:id/h0rizon/minecraft/status', () =>
      HttpResponse.json({ errors: ['x'] }, { status: 404 }),
    ),
    http.get('*/api/client/servers/:id/h0rizon/market/installed', () => HttpResponse.json(INSTALLED)),
    http.get('*/api/client/servers/:id/files/contents', () => HttpResponse.text('resource-pack=\n')),
    http.get('*/api/client/servers/:id/files/list', ({ request }) => {
      const d = new URL(request.url).searchParams.get('directory');
      const data =
        d === '/plugins/.disabled' ? [{ name: 'WorldEdit.jar', file: true, directory: false, size: 9 }] : [];
      return HttpResponse.json({ entries: { total: data.length, per_page: 500, page: 1, data } });
    }),
    http.post('*/api/client/servers/:id/files/create-directory', rec({})),
    http.put('*/api/client/servers/:id/files/rename', rec({})),
    http.post(
      '*/api/client/servers/:id/h0rizon/market/plan/update',
      rec({ plan: { sha256: 'abc', blocked: null } }),
    ),
    http.post(
      '*/api/client/servers/:id/h0rizon/market/plan/remove',
      rec({ plan: { sha256: 'def', blocked: null } }),
    ),
    http.post('*/api/client/servers/:id/h0rizon/market/jobs', rec({ job: { id: 'j1', state: 'succeeded' } })),
  );
  return calls;
}

describe('Content', { timeout: 20_000 }, () => {
  it('lists plugins with sources, disabled jars and updates', async () => {
    setup();
    renderApp('/servers/a4ed0a21/content');
    expect(await screen.findByRole('switch', { name: 'Enable LuckPerms' }, T)).toBeInTheDocument();
    expect(screen.getByText('Custom')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Enable WorldEdit' })).not.toBeChecked();
    expect(screen.getByRole('switch', { name: 'Enable Vault' })).toBeChecked();
    expect(screen.getAllByText('Uploaded').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: '5.4.145' })).toBeInTheDocument();
    expect(screen.getByText('Needed by')).toBeInTheDocument();
  });

  it('turns a plugin off by moving it to .disabled and asks for a restart', async () => {
    const calls = setup();
    renderApp('/servers/a4ed0a21/content');
    await userEvent.click(await screen.findByRole('switch', { name: 'Enable Vault' }, T));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/files/rename'))).toBe(true), T);
    expect(calls.find((c) => c.path.endsWith('/files/rename'))?.body).toEqual({
      root: '/',
      files: [{ from: 'plugins/Vault.jar', to: 'plugins/.disabled/Vault.jar' }],
    });
    expect(await screen.findByText('Restart to apply 1 change', {}, T)).toBeInTheDocument();
  });

  it('updates through a marketplace plan and job', async () => {
    const calls = setup();
    renderApp('/servers/a4ed0a21/content');
    await userEvent.click(await screen.findByRole('button', { name: '5.4.145' }, T));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/market/jobs'))).toBe(true), T);
    expect(calls.find((c) => c.path.endsWith('/plan/update'))?.body).toEqual({
      items: [{ path: 'plugins/LuckPerms.jar' }],
      target: null,
    });
    expect(calls.find((c) => c.path.endsWith('/market/jobs'))?.body).toMatchObject({ plan_sha256: 'abc' });
  });

  it('shows marketplace descriptions, who changed what, and installs an older version', async () => {
    const calls = setup();
    msw.use(
      http.get('*/api/client/h0rizon/market/:provider/projects/:pid', ({ params }) =>
        params.pid === 'lp'
          ? HttpResponse.json({ title: 'LuckPerms', description: 'A permissions plugin', project_id: 'lp' })
          : HttpResponse.json({ errors: ['x'] }, { status: 404 }),
      ),
      http.get('*/api/client/h0rizon/market/modrinth/projects/lp/versions', () =>
        HttpResponse.json({
          versions: [
            {
              id: 'v2',
              version_number: '5.4.145',
              loaders: ['paper'],
              game_versions: ['1.21.4'],
              files: [{}],
            },
            {
              id: 'v0',
              version_number: '5.4.100',
              loaders: ['paper'],
              game_versions: ['1.21.1'],
              files: [{}],
            },
          ],
        }),
      ),
      http.get('*/api/client/servers/:id/activity', () =>
        HttpResponse.json({
          activities: {
            total: 2,
            per_page: 50,
            page: 1,
            data: [
              {
                event: 'server:file.rename',
                data: { files: [{ from: 'plugins/Shops.jar', to: 'plugins/.disabled/Shops.jar' }] },
                created: '2026-11-17T10:00:00Z',
                is_api: false,
                user: { uuid: 'u2', username: 'Steve' },
              },
              {
                event: 'h0rizon:market.job.create',
                data: { kind: 'install' },
                created: '2026-11-16T09:59:00Z',
                is_api: false,
                user: { uuid: 'u1', username: 'Alex' },
              },
            ],
          },
        }),
      ),
      http.post('*/api/client/servers/:id/h0rizon/market/plan', async ({ request }) => {
        calls.push({ method: 'POST', path: '/plan', body: await request.json() });
        return HttpResponse.json({ plan: { sha256: 'p1', blocked: null } });
      }),
    );
    renderApp('/servers/a4ed0a21/content');
    expect(await screen.findByText('A permissions plugin', {}, T)).toBeInTheDocument();
    expect(await screen.findByText('Steve turned off Shops', {}, T)).toBeInTheDocument();
    expect(screen.getByText('Alex installed LuckPerms 5.4.141')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Activity' }).some((a) => a.closest('.side-h'))).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Actions for LuckPerms' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Versions…' }));
    await userEvent.click(await screen.findByRole('radio', { name: /5\.4\.100/ }, T));
    await userEvent.click(screen.getByRole('button', { name: 'Install 5.4.100' }));
    await waitFor(() => expect(calls.some((c) => c.path === '/plan')).toBe(true), T);
    expect(calls.find((c) => c.path === '/plan')?.body).toMatchObject({
      items: [{ provider: 'modrinth', project_id: 'lp', version_id: 'v0', category: 'plugin' }],
      target: null,
    });
  });

  it('warns about dependants before removing', async () => {
    const calls = setup();
    renderApp('/servers/a4ed0a21/content');
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for Vault' }, T));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Remove…' }));
    const dlg = await screen.findByRole('alertdialog').catch(() => screen.findByRole('dialog'));
    expect(within(dlg).getByText(/Shops needs Vault/)).toBeInTheDocument();
    await userEvent.click(within(dlg).getByRole('button', { name: 'Remove plugin' }));
    await waitFor(
      () =>
        expect(calls.find((c) => c.path.endsWith('/plan/remove'))?.body).toEqual({
          paths: ['plugins/Vault.jar'],
          target: null,
        }),
      T,
    );
  });
});
