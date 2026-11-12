import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DialogHost } from '@/components/ui/Dialog';
import { setAccountPermissions } from '@/lib/permissions';
import { useToasts } from '@/stores/toast';
import { exceptionHint, patternKind } from './IgnoredFilesField';
import { UsersPage } from './UsersPage';

const sub = (uuid: string, username: string, o: Record<string, unknown> = {}) => ({
  user: { uuid, username, totp_enabled: false, created: '2026-11-01T00:00:00Z' },
  permissions: ['control.console'],
  ignored_files: [],
  created: '2026-11-01T00:00:00Z',
  ...o,
});

type Opts = {
  perms?: string[];
  me?: string;
  max?: number;
  subs?: unknown[];
  status?: Record<string, [number, string]>;
  passwordLogin?: boolean;
  role?: string[];
};

function mockApi(o: Opts = {}) {
  const calls: { method: string; path: string; body: string; search: string }[] = [];
  const server = {
    uuid: 'srv',
    name: 's',
    is_owner: !o.perms,
    is_suspended: false,
    status: null,
    permissions: o.perms ?? [],
    ignored_files: o.perms ? ['/private'] : [],
    feature_limits: { backups: 0, allocations: 1, databases: 0, schedules: 0 },
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: Request) => {
      const u = new URL(input.url);
      calls.push({
        method: input.method,
        path: u.pathname,
        search: u.search,
        body: input.method === 'GET' ? '' : await input.text(),
      });
      const json = (s: number, b: unknown) =>
        new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });
      const forced = o.status?.[`${input.method} ${u.pathname}`];
      if (forced) return json(forced[0], { errors: [forced[1]] });
      if (u.pathname === '/api/client/servers/srv') return json(200, { server });
      if (u.pathname === '/api/client/account')
        return json(200, {
          user: {
            uuid: o.me ?? 'owner',
            username: 'me',
            role: o.role ? { server_permissions: o.role } : null,
          },
        });
      if (u.pathname === '/api/settings')
        return json(200, {
          captcha_provider: { type: 'none' },
          app: { password_login_enabled: o.passwordLogin ?? true },
          server: { max_subuser_count: o.max ?? 25 },
        });
      if (u.pathname === '/api/client/permissions')
        return json(200, {
          user_permissions: {},
          admin_permissions: {},
          server_permissions: {
            control: {
              description: 'Power and console',
              permissions: { console: 'Send commands', start: 'Start' },
            },
            files: { description: 'Files', permissions: { read: 'List files', delete: 'Delete files' } },
          },
        });
      if (u.pathname.endsWith('/files/ignore-matches')) {
        const { patterns } = JSON.parse(calls.at(-1)?.body ?? '{}') as { patterns: string[] };
        return json(200, { counts: patterns.map((p) => (p.includes('[') ? null : p === '*.env' ? 3 : 0)) });
      }
      if (u.pathname.endsWith('/subusers') && input.method === 'GET') {
        const data = o.subs ?? [
          sub('u1', 'alex', { user: { uuid: 'u1', username: 'alex', totp_enabled: true } }),
        ];
        return json(200, { subusers: { total: data.length, per_page: 100, page: 1, data } });
      }
      if (input.method !== 'GET') return json(200, {});
      return json(404, {});
    }),
  );
  return calls;
}

function setup() {
  const router = createMemoryRouter(
    [
      {
        path: '/servers/:id/users',
        element: (
          <>
            <UsersPage />
            <DialogHost />
          </>
        ),
      },
    ],
    { initialEntries: ['/servers/srv/users'] },
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

const openMenu = async (name: string) => {
  await userEvent.click(await screen.findByRole('button', { name: `Actions for ${name}` }));
  return screen.getByRole('menu');
};
const toasts = () =>
  useToasts
    .getState()
    .toasts.map((t) => t.text)
    .join(' | ');

afterEach(() => {
  vi.unstubAllGlobals();
  setAccountPermissions({});
});

describe('UsersPage (Calagopus subusers)', () => {
  it('shows the panel-wide subuser limit and 2FA state', async () => {
    mockApi();
    setup();
    expect(await screen.findByText(/1 of 25 maximum subusers/)).toBeInTheDocument();
    expect(await screen.findByText('alex')).toBeInTheDocument();
    expect(screen.getByText('2FA')).toBeInTheDocument();
  });

  it('disables adding at the limit', async () => {
    mockApi({ max: 1 });
    setup();
    await screen.findByText(/1 of 1 maximum/);
    expect(screen.getByRole('button', { name: /Add user/ })).toBeDisabled();
  });

  it('invites by email with grouped permissions', async () => {
    const calls = mockApi();
    setup();
    await userEvent.click(await screen.findByRole('button', { name: /Add user/ }));
    await userEvent.type(screen.getByLabelText('Email'), 'sam@example.com');
    expect(screen.getByText(/an account is created and they're emailed a link/)).toBeInTheDocument();
    await userEvent.click(await screen.findByRole('checkbox', { name: 'All control permissions' }));
    await userEvent.click(screen.getByRole('button', { name: /^files/i }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'files.read' }));
    await userEvent.click(screen.getByRole('button', { name: 'Add subuser' }));
    await waitFor(() =>
      expect(calls.some((c) => c.method === 'POST' && c.path.endsWith('/subusers'))).toBe(true),
    );
    const body = JSON.parse(
      calls.find((c) => c.method === 'POST' && c.path.endsWith('/subusers'))?.body ?? '{}',
    );
    expect(body.email).toBe('sam@example.com');
    expect([...body.permissions].sort()).toEqual(['control.console', 'control.start', 'files.read']);
    expect(body.ignored_files).toEqual([]);
  });

  it('applies a preset, keeping only permissions that can be granted', async () => {
    const calls = mockApi();
    setup();
    await userEvent.click(await screen.findByRole('button', { name: /Add user/ }));
    await userEvent.type(screen.getByLabelText('Email'), 'mod@example.com');
    await userEvent.click(await screen.findByRole('button', { name: 'Presets' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: /Moderator/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Add subuser' }));
    await waitFor(() =>
      expect(calls.some((c) => c.method === 'POST' && c.path.endsWith('/subusers'))).toBe(true),
    );
    const body = JSON.parse(
      calls.find((c) => c.method === 'POST' && c.path.endsWith('/subusers'))?.body ?? '{}',
    );
    expect(body.permissions.length).toBeGreaterThan(0);
    expect(body.permissions).toContain('control.console');
    expect(body.permissions.every((k: string) => !k.startsWith('subusers.'))).toBe(true);
  });

  it('re-appends the editor’s own hidden paths so Calagopus accepts the subuser', async () => {
    const calls = mockApi({ perms: ['subusers.read', 'subusers.create', 'control.console'] });
    setup();
    await userEvent.click(await screen.findByRole('button', { name: /Add user/ }));
    await userEvent.type(screen.getByLabelText('Email'), 'pal@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Add subuser' }));
    await waitFor(() =>
      expect(calls.some((c) => c.method === 'POST' && c.path.endsWith('/subusers'))).toBe(true),
    );
    const body = JSON.parse(
      calls.find((c) => c.method === 'POST' && c.path.endsWith('/subusers'))?.body ?? '{}',
    );
    expect(body.ignored_files).toEqual(['/private']);
  });

  it('says when password login is off that the account must exist', async () => {
    mockApi({ passwordLogin: false });
    setup();
    await userEvent.click(await screen.findByRole('button', { name: /Add user/ }));
    expect(await screen.findByText(/must belong to an existing account/)).toBeInTheDocument();
  });

  it('maps the Calagopus "must sign in" 404 to a clear message', async () => {
    mockApi({
      status: {
        'POST /api/client/servers/srv/subusers': [
          404,
          'user not found, they must sign in before being added',
        ],
      },
    });
    setup();
    await userEvent.click(await screen.findByRole('button', { name: /Add user/ }));
    await userEvent.type(screen.getByLabelText('Email'), 'nobody@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Add subuser' }));
    await waitFor(() => expect(toasts()).toMatch(/sign in to the panel once/));
  });

  it("doesn't let you edit or remove your own access", async () => {
    mockApi({ me: 'u1', perms: ['subusers.read', 'subusers.update', 'subusers.delete'] });
    setup();
    expect(await screen.findByText('(you)')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Actions for alex' })).toBeNull();
  });

  it('only offers permissions you hold, including ones from your role', async () => {
    mockApi({ perms: ['subusers.read', 'subusers.update', 'control.console'], role: ['files.read'] });
    setup();
    const menu = await openMenu('alex');
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'Edit' }));
    await userEvent.click(await screen.findByRole('button', { name: /^control/i }));
    expect(screen.getByRole('checkbox', { name: 'control.console' })).toBeEnabled();
    expect(screen.getByRole('checkbox', { name: 'control.start' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: /^files/i }));
    expect(screen.getByRole('checkbox', { name: 'files.read' })).toBeEnabled();
    expect(screen.getByRole('checkbox', { name: 'files.delete' })).toBeDisabled();
    expect(screen.getByText(/hidden from you are added on top/)).toBeInTheDocument();
  });

  it('counts ignored-file matches on the node per line', async () => {
    const calls = mockApi();
    setup();
    await userEvent.click(await screen.findByRole('button', { name: /Add user/ }));
    const area = screen.getByLabelText('Ignored files');
    await userEvent.type(area, '*.env{Enter}# note{Enter}!keep.txt{Enter}bad[[');
    expect(await screen.findByText('3 matched', {}, { timeout: 2000 })).toBeInTheDocument();
    expect(screen.getByText('Comment')).toBeInTheDocument();
    expect(screen.getByText('Exception')).toBeInTheDocument();
    expect(screen.getByText('Invalid pattern')).toBeInTheDocument();
    expect(screen.getByText(/!keep.txt matches at any depth/)).toBeInTheDocument();
    const req = calls.filter((c) => c.path.endsWith('/ignore-matches')).at(-1);
    expect(JSON.parse(req?.body ?? '{}')).toEqual({ patterns: ['*.env', 'bad['] });
  });

  it('bulk-removes selected subusers after one confirmation', async () => {
    const calls = mockApi({ subs: [sub('u1', 'alex'), sub('u2', 'blair')] });
    setup();
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Select all subusers' }));
    await userEvent.click(screen.getByRole('button', { name: /Remove 2/ }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(calls.filter((c) => c.method === 'DELETE')).toHaveLength(2));
    expect(calls.filter((c) => c.method === 'DELETE').map((c) => c.path)).toEqual([
      '/api/client/servers/srv/subusers/u1',
      '/api/client/servers/srv/subusers/u2',
    ]);
  });
});

describe('ignored-file pattern helpers', () => {
  it('classifies lines and warns about unanchored exceptions', () => {
    expect(patternKind('  ')).toBe('blank');
    expect(patternKind('# x')).toBe('comment');
    expect(patternKind('!a')).toBe('exception');
    expect(patternKind('*.env')).toBe('pattern');
    expect(exceptionHint('!server.properties')).toMatch(/!\/server.properties/);
    expect(exceptionHint('!/server.properties')).toBeNull();
  });
});
