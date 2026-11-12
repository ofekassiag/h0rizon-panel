import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DialogHost } from '@/components/ui/Dialog';
import { SettingsPage } from '@/features/settings/SettingsPage';
import { optionLabels, pickOption } from '@/test/select';
import { StartupPage } from './StartupPage';

const variable = (env: string, o: Record<string, unknown> = {}) => ({
  name: env,
  name_translations: {},
  description: null,
  description_translations: {},
  env_variable: env,
  default_value: null,
  value: '',
  is_editable: true,
  is_secret: false,
  rules: [],
  created: '2026-11-09T00:00:00Z',
  ...o,
});

function mockApi(o: { server?: Record<string, unknown>; perms?: string[] } = {}) {
  const calls: { method: string; path: string; body: string }[] = [];
  const server = {
    uuid: 'srv',
    uuid_short: 'a4ed0a21',
    name: 'Survival',
    description: 'my server',
    is_owner: !o.perms,
    is_suspended: false,
    is_transferring: false,
    status: null,
    permissions: o.perms ?? [],
    egg: {
      name: 'Paper',
      docker_images: { 'Java 21': 'ghcr.io/yolks:java_21', 'Java 25': 'ghcr.io/yolks:java_25' },
      startup_commands: { Default: 'java -Xmx{{SERVER_MEMORY}}M -jar {{SERVER_JARFILE}}' },
    },
    startup: 'java -Xmx{{SERVER_MEMORY}}M -jar {{SERVER_JARFILE}}',
    image: 'ghcr.io/yolks:java_25',
    limits: { memory: 4096, disk: 0, cpu: 0, swap: 0 },
    allocation: null,
    feature_limits: { backups: 0, allocations: 1, databases: 0, schedules: 0 },
    auto_kill: { enabled: false, seconds: 0 },
    auto_start_behavior: 'unless_stopped',
    timezone: null,
    sftp_host: 'node.example',
    sftp_port: 2022,
    trash: { custom: false, defaults: { retention: 604800, usage_threshold: 90 } },
    ...o.server,
  };
  const vars = [
    variable('SERVER_JARFILE', {
      name: 'Server Jar File',
      value: 'server.jar',
      default_value: 'paper.jar',
      rules: ['required', 'regex:/^([\\w\\d._-]+)(\\.jar)$/'],
    }),
    variable('LOCKED', { value: 'x', is_editable: false }),
    variable('RCON_PASS', { name: 'RCON password', value: 's3cret', is_secret: true }),
  ];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: Request) => {
      const u = new URL(input.url);
      calls.push({
        method: input.method,
        path: u.pathname,
        body: input.method === 'GET' ? '' : await input.text(),
      });
      const json = (s: number, b: unknown) =>
        new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });
      if (u.pathname === '/api/client/servers/srv') return json(200, { server });
      if (u.pathname === '/api/client/account') return json(200, { user: { username: 'ofek' } });
      if (u.pathname.endsWith('/resources')) return json(200, { resources: { state: 'offline' } });
      if (u.pathname.endsWith('/startup/variables') && input.method === 'GET')
        return json(200, { variables: vars });
      if (input.method !== 'GET') return json(input.method === 'POST' ? 202 : 200, {});
      return json(404, {});
    }),
  );
  return calls;
}

function setup(page: 'startup' | 'settings') {
  const router = createMemoryRouter(
    [
      {
        path: '/servers/:id/:section',
        element: (
          <>
            {page === 'startup' ? <StartupPage /> : <SettingsPage />}
            <DialogHost />
          </>
        ),
      },
    ],
    { initialEntries: [`/servers/srv/${page}`] },
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('StartupPage', () => {
  it('previews the command, masks secrets and locks read-only variables', async () => {
    mockApi();
    setup('startup');
    expect(await screen.findByText('java -Xmx4096M -jar server.jar')).toBeInTheDocument();
    expect(await screen.findByLabelText('RCON password')).toHaveAttribute('type', 'password');
    expect(screen.getByLabelText('LOCKED')).toBeDisabled();
  });

  it('validates and sends only changed variables', async () => {
    const calls = mockApi();
    setup('startup');
    const jar = await screen.findByLabelText('Server Jar File');
    await userEvent.clear(jar);
    await userEvent.type(jar, 'paper.zip');
    expect(screen.getByText(/required format/)).toBeInTheDocument();
    const save = screen.getByRole('button', { name: 'Save variables' });
    expect(save).toBeDisabled();
    await userEvent.clear(jar);
    await userEvent.type(jar, 'paper.jar');
    await userEvent.click(save);
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
    expect(JSON.parse(calls.find((c) => c.method === 'PUT')?.body ?? '{}')).toEqual({
      variables: [{ env_variable: 'SERVER_JARFILE', value: 'paper.jar' }],
    });
  });

  it('resets a variable to the egg default', async () => {
    mockApi();
    setup('startup');
    const jar = await screen.findByLabelText('Server Jar File');
    expect(screen.queryByRole('button', { name: 'Reset LOCKED to default' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Reset Server Jar File to default' }));
    expect(jar).toHaveValue('paper.jar');
    expect(screen.queryByRole('button', { name: 'Reset Server Jar File to default' })).toBeNull();
  });

  it('switches the docker image from the egg list', async () => {
    const calls = mockApi();
    setup('startup');
    await pickOption(
      userEvent.setup(),
      await screen.findByRole('combobox', { name: 'Docker image' }),
      'Java 21',
    );
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/startup/docker-image'))).toBe(true));
    expect(JSON.parse(calls.find((c) => c.method === 'PUT')?.body ?? '{}')).toEqual({
      image: 'ghcr.io/yolks:java_21',
    });
  });

  it('does not offer to overwrite a custom admin image', async () => {
    mockApi({ server: { image: 'custom/image:1' } });
    setup('startup');
    expect(await screen.findByText(/custom image set by an administrator/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Docker image')).toBeNull();
  });

  it('explains that instances manage the image on instance servers', async () => {
    mockApi({ server: { startup: 'sh .h0/boot.sh' } });
    setup('startup');
    expect(await screen.findByText(/Instances set this to the Java each instance needs/)).toBeInTheDocument();
  });

  it('hides the page without startup.read', async () => {
    mockApi({ perms: ['control.console'] });
    setup('startup');
    expect(await screen.findByText(/permission to view startup/)).toBeInTheDocument();
  });
});

describe('SettingsPage', () => {
  it('shows the SFTP username as username.short-id', async () => {
    mockApi();
    setup('settings');
    expect(await screen.findByText('ofek.a4ed0a21')).toBeInTheDocument();
  });

  it('renames the server', async () => {
    const calls = mockApi();
    setup('settings');
    const name = await screen.findByLabelText('Server name');
    await userEvent.clear(name);
    await userEvent.type(name, 'Creative');
    await userEvent.click(screen.getByRole('button', { name: 'Save details' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/settings/rename'))).toBe(true));
    expect(JSON.parse(calls.find((c) => c.path.endsWith('/rename'))?.body ?? '{}')).toEqual({
      name: 'Creative',
      description: 'my server',
    });
  });

  it('reinstalls without deleting files by default', async () => {
    const calls = mockApi();
    setup('settings');
    await userEvent.click(await screen.findByRole('button', { name: 'Reinstall' }));
    const dlg = await screen.findByRole('dialog');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Reinstall' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/settings/install'))).toBe(true));
    expect(JSON.parse(calls.find((c) => c.path.endsWith('/install'))?.body ?? '{}')).toEqual({
      truncate_directory: false,
    });
  });

  it('asks twice before a wiping reinstall', async () => {
    const calls = mockApi();
    setup('settings');
    await userEvent.click(await screen.findByRole('button', { name: 'Reinstall' }));
    let dlg = await screen.findByRole('dialog');
    await userEvent.click(within(dlg).getByRole('checkbox'));
    await userEvent.click(within(dlg).getByRole('button', { name: 'Reinstall' }));
    dlg = await screen.findByRole('dialog', { name: 'Delete every file?' });
    await userEvent.click(within(dlg).getByRole('button', { name: 'Delete and reinstall' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/settings/install'))).toBe(true));
    expect(JSON.parse(calls.find((c) => c.path.endsWith('/install'))?.body ?? '{}')).toEqual({
      truncate_directory: true,
    });
  });

  it('sets auto-start and validates auto-kill seconds', async () => {
    const calls = mockApi();
    setup('settings');
    await userEvent.click(await screen.findByRole('radio', { name: 'Never' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/auto-start'))).toBe(true));
    await userEvent.click(screen.getByRole('switch', { name: 'Auto-kill' }));
    const sec = screen.getByLabelText('Auto-kill seconds');
    await userEvent.clear(sec);
    await userEvent.type(sec, '5000');
    expect(screen.getByText('1–3600 seconds.')).toBeInTheDocument();
  });

  it('saves a custom trash policy in seconds and percent', async () => {
    const calls = mockApi();
    setup('settings');
    const days = await screen.findByLabelText('Trash retention (days)');
    expect(days).toHaveValue('7');
    await userEvent.clear(days);
    await userEvent.type(days, '3');
    const row = days.closest('.lr') as HTMLElement;
    await userEvent.click(within(row).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/settings/trash'))).toBe(true));
    expect(JSON.parse(calls.find((c) => c.path.endsWith('/settings/trash'))?.body ?? '{}')).toEqual({
      custom: { retention: 259200, usage_threshold: 90 },
    });
  });

  it('tells password-less accounts to use an SSH key for SFTP', async () => {
    mockApi();
    const orig = globalThis.fetch as unknown as (r: Request) => Promise<Response>;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (r: Request) =>
        new URL(r.url).pathname === '/api/client/account'
          ? new Response(JSON.stringify({ user: { username: 'ofek', has_password: false } }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            })
          : orig(r),
      ),
    );
    setup('settings');
    expect(await screen.findByText(/password can't be used for SFTP/)).toBeInTheDocument();
  });

  it('offers Acknowledge and unlock after a failed install when the panel allows it', async () => {
    const calls = mockApi({ server: { status: 'install_failed' } });
    const orig = globalThis.fetch as unknown as (r: Request) => Promise<Response>;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (r: Request) =>
        new URL(r.url).pathname === '/api/settings'
          ? new Response(
              JSON.stringify({ app: {}, server: { allow_acknowledging_installation_failure: true } }),
              { status: 200, headers: { 'Content-Type': 'application/json' } },
            )
          : orig(r),
      ),
    );
    setup('settings');
    await userEvent.click(await screen.findByRole('button', { name: 'Acknowledge and unlock' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/settings/install/cancel'))).toBe(true));
  });

  it('lets users replace a custom image when the admin flag allows it', async () => {
    mockApi({ server: { image: 'custom/image:1' } });
    const orig = globalThis.fetch as unknown as (r: Request) => Promise<Response>;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (r: Request) =>
        new URL(r.url).pathname === '/api/settings'
          ? new Response(
              JSON.stringify({ app: {}, server: { allow_overwriting_custom_docker_image: true } }),
              { status: 200, headers: { 'Content-Type': 'application/json' } },
            )
          : orig(r),
      ),
    );
    setup('startup');
    const sel = await screen.findByRole('combobox', { name: 'Docker image' });
    expect(await optionLabels(userEvent.setup(), sel)).toContain('Custom (current)');
  });
});
