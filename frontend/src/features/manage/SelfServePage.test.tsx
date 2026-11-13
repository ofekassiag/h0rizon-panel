import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DialogHost } from '@/components/ui/Dialog';
import type { SelfServeConfig } from '@/lib/api/h0rizon';
import { optionLabels, pickOption } from '@/test/select';
import { SelfServePage, validateConfig } from './SelfServePage';

const base: SelfServeConfig = {
  enabled: false,
  node_uuid: null,
  egg_uuid: null,
  memory_mb: 4096,
  disk_mb: 20480,
  cpu_percent: 200,
  port_start: 25565,
  port_end: 25665,
  backups: 2,
  schedules: 5,
};

type Call = { method: string; path: string; body: string };
function mockApi(
  o: { admin?: boolean; config?: SelfServeConfig | null; quotas?: unknown[]; market?: boolean } = {},
) {
  const calls: Call[] = [];
  let cf = false;
  let config = o.config === undefined ? base : o.config;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: Request) => {
      const u = new URL(input.url);
      const body = input.method === 'GET' ? '' : await input.text();
      calls.push({ method: input.method, path: u.pathname, body });
      const json = (s: number, b: unknown) =>
        new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });
      const page = (data: unknown[]) => ({ total: data.length, per_page: 100, page: 1, data });
      if (u.pathname === '/api/client/account')
        return json(200, { user: { uuid: 'me', username: 'admin', admin: o.admin ?? true, role: null } });
      if (u.pathname === '/api/admin/h0rizon/selfserve') {
        if (config === null) return json(404, { errors: ['not found'] });
        if (input.method === 'PUT') config = JSON.parse(body);
        return json(200, { config });
      }
      if (u.pathname === '/api/admin/h0rizon/quotas')
        return json(200, {
          quotas: o.quotas ?? [{ user_uuid: 'u1', username: 'alice', max_servers: 2, used: 1 }],
        });
      if (u.pathname.startsWith('/api/admin/h0rizon/quotas/')) return json(200, JSON.parse(body));
      if (u.pathname === '/api/admin/nodes')
        return json(200, { nodes: page([{ uuid: 'n1', name: 'node1' }]) });
      if (u.pathname === '/api/admin/nests')
        return json(200, { nests: page([{ uuid: 'ne', name: 'Minecraft' }]) });
      if (u.pathname === '/api/admin/nests/ne/eggs')
        return json(200, { eggs: page([{ uuid: 'e1', name: 'H0rizon Minecraft (multi-instance)' }]) });
      if (u.pathname === '/api/admin/h0rizon/market/curseforge') {
        if (input.method === 'PUT') cf = JSON.parse(body).api_key != null;
        return o.market === false ? json(404, {}) : json(200, { configured: cf });
      }
      if (u.pathname === '/api/admin/users')
        return json(200, { users: page([{ uuid: 'u2', username: 'bob', email: 'bob@example.com' }]) });
      return json(404, {});
    }),
  );
  return calls;
}

function setup() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <SelfServePage />
        <DialogHost />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('validateConfig', () => {
  it('mirrors the extension rules', () => {
    expect(validateConfig(base)).toBeNull();
    expect(validateConfig({ ...base, enabled: true })).toMatch(/node and an egg/);
    expect(validateConfig({ ...base, enabled: true, node_uuid: 'n', egg_uuid: 'e' })).toBeNull();
    expect(validateConfig({ ...base, port_end: 25000 })).toMatch(/last port/);
    expect(validateConfig({ ...base, memory_mb: 100 })).toMatch(/Memory/);
    expect(validateConfig({ ...base, disk_mb: Number.NaN })).toMatch(/Disk/);
    expect(validateConfig({ ...base, cpu_percent: 1.5 })).toMatch(/CPU/);
  });
});

describe('SelfServePage', () => {
  it('is for admins only', async () => {
    mockApi({ admin: false });
    setup();
    expect(await screen.findByText(/Only administrators/)).toBeInTheDocument();
  });

  it('explains when extension v0.2 is not installed', async () => {
    mockApi({ config: null });
    setup();
    expect(await screen.findByText(/version 0.2 of the H0rizon extension/)).toBeInTheDocument();
  });

  it('turns self-serve on with a node and egg, and saves', async () => {
    const calls = mockApi();
    setup();
    const sw = await screen.findByRole('switch', { name: 'Self-serve creation' });
    await userEvent.click(sw);
    expect(screen.getByRole('alert')).toHaveTextContent(/node and an egg/);
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    await waitFor(async () =>
      expect(await optionLabels(userEvent.setup(), screen.getByRole('combobox', { name: 'Node' }))).toContain(
        'node1',
      ),
    );
    await pickOption(userEvent.setup(), screen.getByRole('combobox', { name: 'Node' }), 'node1');
    await waitFor(async () =>
      expect(await optionLabels(userEvent.setup(), screen.getByRole('combobox', { name: 'Egg' }))).toContain(
        'Minecraft / H0rizon Minecraft (multi-instance)',
      ),
    );
    await pickOption(
      userEvent.setup(),
      screen.getByRole('combobox', { name: 'Egg' }),
      'Minecraft / H0rizon Minecraft (multi-instance)',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(calls.some((c) => c.method === 'PUT' && c.path === '/api/admin/h0rizon/selfserve')).toBe(true),
    );
    const put = calls.find((c) => c.method === 'PUT');
    expect(JSON.parse(put?.body ?? '')).toEqual({ ...base, enabled: true, node_uuid: 'n1', egg_uuid: 'e1' });
  });

  it('lists quotas, changes one and adds a user', async () => {
    const calls = mockApi();
    setup();
    const section = await screen.findByRole('region', { name: 'Quotas' });
    expect(await within(section).findByText('alice')).toBeInTheDocument();
    expect(within(section).getByText('1 of 2 used')).toBeInTheDocument();
    await userEvent.click(within(section).getByRole('button', { name: 'Change' }));
    const dlg = await screen.findByRole('dialog');
    const input = within(dlg).getByLabelText('Servers');
    await userEvent.clear(input);
    await userEvent.type(input, '5');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.some((c) => c.path === '/api/admin/h0rizon/quotas/u1')).toBe(true));
    expect(JSON.parse(calls.find((c) => c.path === '/api/admin/h0rizon/quotas/u1')?.body ?? '')).toEqual({
      max_servers: 5,
    });

    await userEvent.type(within(section).getByLabelText('Find a user'), 'bo');
    await userEvent.click(await within(section).findByRole('button', { name: 'Allow…' }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.some((c) => c.path === '/api/admin/h0rizon/quotas/u2')).toBe(true));
    expect(JSON.parse(calls.find((c) => c.path === '/api/admin/h0rizon/quotas/u2')?.body ?? '')).toEqual({
      max_servers: 1,
    });
  });
  it('stores a CurseForge key without ever showing it, and hides the card without v0.5', async () => {
    const calls = mockApi();
    setup();
    const card = await screen.findByRole('region', { name: 'Marketplace' });
    expect(card).toHaveTextContent('No key: CurseForge is off.');
    await userEvent.click(within(card).getByRole('button', { name: 'Add key' }));
    const dlg = await screen.findByRole('dialog');
    await userEvent.type(within(dlg).getByRole('textbox'), '$2a$10$abcdefghijklmnopqrstuv');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(card).toHaveTextContent('A key is stored.'));
    const put = calls.find((c) => c.method === 'PUT' && c.path === '/api/admin/h0rizon/market/curseforge');
    expect(JSON.parse(put?.body ?? '{}')).toEqual({ api_key: '$2a$10$abcdefghijklmnopqrstuv' });
    expect(card).not.toHaveTextContent('abcdefghijklmnop');
  });

  it('has no marketplace card when the extension is older than v0.5', async () => {
    mockApi({ market: false });
    setup();
    await screen.findByRole('region', { name: 'Quotas' });
    expect(screen.queryByRole('region', { name: 'Marketplace' })).toBeNull();
  });
});
