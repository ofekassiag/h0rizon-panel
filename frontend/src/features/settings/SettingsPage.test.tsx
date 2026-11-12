import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DialogHost } from '@/components/ui/Dialog';
import { SettingsPage } from './SettingsPage';

function mockApi(o: { startup?: string; active?: string | null } = {}) {
  const calls: { method: string; path: string; search: string; body: string }[] = [];
  const files: Record<string, string> = {};
  if (o.active) files['/.h0/active'] = `${o.active}\n`;
  const server = {
    uuid: 'srv',
    uuid_short: 'a4ed0a21',
    name: 'Survival',
    description: null,
    is_owner: true,
    is_suspended: false,
    is_transferring: false,
    status: null,
    permissions: [],
    startup: o.startup ?? 'java -jar server.jar',
    egg: { name: 'Paper' },
    allocation: { ip: '10.0.0.1', ip_alias: null, port: 25565 },
    sftp_host: 'node.example.com',
    sftp_port: 2022,
    limits: { memory: 1024, cpu: 0, disk: 0, swap: 0 },
    feature_limits: { backups: 1, allocations: 1, databases: 0, schedules: 0 },
    timezone: null,
    auto_kill: { enabled: false, seconds: 30 },
    auto_start_behavior: 'unless_stopped',
    ignored_files: [],
    image: 'img:25',
    trash: { custom: false, defaults: { retention: 604800, usage_threshold: 90 } },
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: Request) => {
      const u = new URL(input.url);
      const body = input.method === 'GET' ? '' : await input.text();
      calls.push({ method: input.method, path: u.pathname, search: u.search, body });
      const json = (s: number, b: unknown) =>
        new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });
      const P = '/api/client/servers/srv';
      if (u.pathname === P) return json(200, { server });
      if (u.pathname === `${P}/resources`) return json(200, { resources: { state: 'offline' } });
      if (u.pathname === `${P}/files/contents`) {
        const f = u.searchParams.get('file') ?? '';
        return f in files ? new Response(files[f]) : json(404, { errors: ['not found'] });
      }
      if (u.pathname === `${P}/files/write`) {
        files[u.searchParams.get('file') ?? ''] = body;
        return json(200, {});
      }
      if (u.pathname === '/api/client/account')
        return json(200, { user: { uuid: 'me', username: 'u', admin: false, role: null } });
      if (input.method !== 'GET') return json(200, {});
      return json(404, { errors: ['not mocked'] });
    }),
  );
  return { calls, files };
}

function setup() {
  const router = createMemoryRouter(
    [
      {
        path: '/servers/:id/settings',
        element: (
          <>
            <SettingsPage />
            <DialogHost />
          </>
        ),
      },
    ],
    { initialEntries: ['/servers/srv/settings'] },
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}
const installs = (calls: { path: string; body: string }[]) =>
  calls.filter((c) => c.path.endsWith('/settings/install')).map((c) => JSON.parse(c.body));

afterEach(() => vi.unstubAllGlobals());

describe('Settings → Reinstall', () => {
  it('keeps files on a normal server unless the box is ticked', async () => {
    const { calls } = mockApi();
    setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Reinstall' }));
    const dlg = await screen.findByRole('dialog');
    expect(within(dlg).getByRole('checkbox')).toBeInTheDocument();
    await userEvent.click(within(dlg).getByRole('button', { name: 'Reinstall' }));
    await waitFor(() => expect(installs(calls)).toEqual([{ truncate_directory: false }]));
  });

  it('reinstalls the active instance on an instance server, never truncating', async () => {
    const { calls, files } = mockApi({ startup: 'sh .h0/boot.sh', active: 'survival' });
    setup();
    await waitFor(() => expect(screen.getByText(/Reinstalls the active instance/)).toBeInTheDocument());
    await userEvent.click(screen.getByRole('button', { name: 'Reinstall' }));
    const dlg = await screen.findByRole('dialog');
    expect(dlg).toHaveTextContent('Reinstall instance survival?');
    expect(within(dlg).queryByRole('checkbox')).toBeNull();
    await userEvent.click(within(dlg).getByRole('button', { name: 'Reinstall' }));
    await waitFor(() => expect(installs(calls)).toHaveLength(1));
    expect(installs(calls)[0]).toMatchObject({ truncate_directory: false });
    expect(files['/.h0/install']).toBe('survival\n');
  });

  it('only rewrites the launcher when no instance is active', async () => {
    const { calls, files } = mockApi({ startup: 'sh .h0/boot.sh', active: null });
    setup();
    await waitFor(() => expect(screen.getByText(/Reinstalls the active instance/)).toBeInTheDocument());
    await userEvent.click(screen.getByRole('button', { name: 'Reinstall' }));
    const dlg = await screen.findByRole('dialog');
    expect(dlg).toHaveTextContent('Reinstall the launcher?');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Reinstall' }));
    await waitFor(() => expect(installs(calls)).toEqual([{ truncate_directory: false }]));
    expect(files['/.h0/install']).toBeUndefined();
  });
});
