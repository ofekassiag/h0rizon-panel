import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DialogHost } from '@/components/ui/Dialog';
import { AccountPage, avatarFileError, describeAgent, validSshKey } from './AccountPage';

const user = (o: Record<string, unknown> = {}) => ({
  uuid: 'me',
  username: 'ofek',
  email: 'me@example.com',
  email_verified: true,
  name_first: null,
  name_last: null,
  totp_enabled: false,
  require_two_factor: false,
  admin: false,
  role: null,
  ...o,
});

function mockApi(
  o: { user?: Record<string, unknown>; status?: Record<string, number>; emailCodes?: boolean } = {},
) {
  const calls: { method: string; path: string; body: string }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: Request) => {
      const u = new URL(input.url);
      const body = input.method === 'GET' ? '' : await input.text();
      calls.push({ method: input.method, path: u.pathname, body });
      const json = (s: number, b: unknown) =>
        new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });
      const forced = o.status?.[`${input.method} ${u.pathname}`];
      if (forced) return json(forced, { errors: ['nope'] });
      const A = '/api/client/account';
      if (u.pathname === A && input.method === 'GET') return json(200, { user: user(o.user) });
      if (u.pathname === '/api/settings')
        return json(200, {
          app: { two_factor_accepted_methods: ['totp', 'email'], email_two_factor_enabled: !!o.emailCodes },
        });
      if (u.pathname === `${A}/two-factor/email` && input.method === 'POST')
        return json(200, { recovery_codes: ['eeee-ffff'] });
      if (u.pathname === `${A}/two-factor` && input.method === 'GET')
        return json(200, {
          otp_url: 'otpauth://totp/H0rizon:ofek?secret=JBSWY3DPEHPK3PXP',
          secret: 'JBSWY3DPEHPK3PXP',
        });
      if (u.pathname === `${A}/two-factor` && input.method === 'POST')
        return json(200, { recovery_codes: ['aaaa-bbbb', 'cccc-dddd'] });
      if (u.pathname === `${A}/sessions`)
        return json(200, {
          sessions: {
            total: 2,
            per_page: 100,
            page: 1,
            data: [
              {
                uuid: 's1',
                ip: '1.2.3.4',
                user_agent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/140',
                is_using: true,
                last_used: '2026-11-09T10:00:00Z',
                created: '2026-11-01T00:00:00Z',
              },
              {
                uuid: 's2',
                ip: '5.6.7.8',
                user_agent: 'Mozilla/5.0 (iPhone) Safari/605',
                is_using: false,
                last_used: '2026-11-08T10:00:00Z',
                created: '2026-11-01T00:00:00Z',
              },
            ],
          },
        });
      if (u.pathname === `${A}/ssh-keys` && input.method === 'GET')
        return json(200, { ssh_keys: { total: 0, per_page: 100, page: 1, data: [] } });
      if (input.method !== 'GET') return json(200, {});
      return json(404, {});
    }),
  );
  return calls;
}

function setup(tab = '') {
  const router = createMemoryRouter(
    [
      {
        path: '/me',
        element: (
          <>
            <AccountPage />
            <DialogHost />
          </>
        ),
      },
    ],
    { initialEntries: [`/me${tab}`] },
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}
const last = (calls: { method: string; path: string; body: string }[], m: string, p: string) =>
  JSON.parse(calls.filter((c) => c.method === m && c.path === p).at(-1)?.body ?? 'null');

afterEach(() => vi.unstubAllGlobals());

describe('helpers', () => {
  it('validates OpenSSH public keys', () => {
    expect(validSshKey('ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIExample me@laptop')).toBe(true);
    expect(validSshKey('-----BEGIN OPENSSH PRIVATE KEY-----')).toBe(false);
    expect(validSshKey('hello')).toBe(false);
  });
  it('checks avatar files before upload', () => {
    expect(avatarFileError({ type: 'image/png', size: 1000 })).toBeNull();
    expect(avatarFileError({ type: 'text/plain', size: 10 })).toMatch(/image/);
    expect(avatarFileError({ type: 'image/png', size: 9 * 1024 * 1024 })).toMatch(/8 MiB/);
  });
  it('describes user agents', () => {
    expect(describeAgent('Mozilla/5.0 (Windows NT 10.0) Chrome/140 Safari/537')).toBe('Chrome on Windows');
    expect(describeAgent('curl/8.0')).toBe('Script');
  });
});

describe('AccountPage', () => {
  it('saves the profile', async () => {
    const calls = mockApi();
    setup();
    const f = await screen.findByLabelText('First name');
    await userEvent.type(f, 'Ofek');
    await userEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    await waitFor(() => expect(last(calls, 'PATCH', '/api/client/account')).toEqual({ name_first: 'Ofek' }));
  });

  it('sets up two-factor with a local QR code and shows recovery codes once', async () => {
    const calls = mockApi();
    setup('?tab=security');
    await userEvent.click(await screen.findByRole('button', { name: 'Set up' }));
    const img = await screen.findByAltText('Two-factor QR code');
    expect(img.getAttribute('src')).toMatch(/^data:image\/png;base64,/);
    expect(screen.getByText('JBSWY3DPEHPK3PXP')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Code'), '123456');
    await userEvent.type(screen.getAllByLabelText('Current password')[0] as HTMLElement, 'pw');
    await userEvent.click(screen.getByRole('button', { name: 'Enable' }));
    expect(await screen.findByText(/aaaa-bbbb/)).toBeInTheDocument();
    expect(last(calls, 'POST', '/api/client/account/two-factor')).toEqual({ code: '123456', password: 'pw' });
  });

  it('uploads an avatar as raw image bytes', async () => {
    const calls = mockApi();
    setup();
    await screen.findByRole('region', { name: 'Avatar' });
    const file = new File([new Uint8Array([137, 80, 78, 71])], 'me.png', { type: 'image/png' });
    await userEvent.upload(screen.getByLabelText('Avatar image'), file);
    await waitFor(() =>
      expect(calls.some((c) => c.method === 'PUT' && c.path === '/api/client/account/avatar')).toBe(true),
    );
    expect(calls.find((c) => c.method === 'PUT' && c.path === '/api/client/account/avatar')?.body).toMatch(
      /PNG$/,
    );
  });

  it('hides email codes unless the panel allows them', async () => {
    mockApi();
    setup('?tab=security');
    await screen.findByRole('button', { name: 'Set up' });
    expect(screen.queryByRole('region', { name: 'Email codes' })).toBeNull();
  });

  it('turns on email codes after the password and shows recovery codes', async () => {
    const calls = mockApi({ emailCodes: true });
    setup('?tab=security');
    const card = await screen.findByRole('region', { name: 'Email codes' });
    await userEvent.click(within(card).getByRole('button', { name: 'Turn on' }));
    const dlg = await screen.findByRole('dialog');
    await userEvent.type(within(dlg).getByLabelText('Current password'), 'pw');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Turn on' }));
    expect(await screen.findByText(/eeee-ffff/)).toBeInTheDocument();
    expect(last(calls, 'POST', '/api/client/account/two-factor/email')).toEqual({ password: 'pw' });
  });

  it('needs a verified email before turning on email codes', async () => {
    mockApi({ emailCodes: true, user: { email_verified: false } });
    setup('?tab=security');
    const card = await screen.findByRole('region', { name: 'Email codes' });
    expect(within(card).getByRole('button', { name: 'Turn on' })).toBeDisabled();
  });

  it("can't disable two-factor when the role requires it", async () => {
    mockApi({ user: { totp_enabled: true, require_two_factor: true } });
    setup('?tab=security');
    expect(await screen.findByRole('button', { name: 'Disable' })).toBeDisabled();
  });

  it('changes the password and reports a wrong current password', async () => {
    mockApi({ status: { 'PUT /api/client/account/password': 401 } });
    setup('?tab=security');
    const form = await screen.findByRole('form', { name: 'Change password' });
    await userEvent.type(within(form).getByLabelText('Current password'), 'old');
    await userEvent.type(within(form).getByLabelText('New password'), 'newpassword1');
    await userEvent.type(within(form).getByLabelText('Repeat new password'), 'newpassword1');
    await userEvent.click(within(form).getByRole('button', { name: 'Change password' }));
    const { useToasts } = await import('@/stores/toast');
    await waitFor(() =>
      expect(
        useToasts
          .getState()
          .toasts.map((t) => t.text)
          .join(),
      ).toMatch(/current password is wrong/),
    );
  });

  it('signs out other sessions but keeps this browser', async () => {
    const calls = mockApi();
    setup('?tab=sessions');
    expect(await screen.findByText('This browser')).toBeInTheDocument();
    expect(screen.getByText('Safari on iOS')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Sign out other sessions' }));
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Sign out' }),
    );
    await waitFor(() =>
      // bulk endpoint: the server keeps the session making the request
      expect(calls.filter((c) => c.method === 'DELETE').map((c) => c.path)).toEqual([
        '/api/client/account/sessions',
      ]),
    );
  });

  it('rejects pasted private keys', async () => {
    mockApi();
    setup('?tab=ssh');
    await userEvent.click(await screen.findByRole('button', { name: /Add key/ }));
    await userEvent.type(screen.getByLabelText('Public key'), '-----BEGIN OPENSSH PRIVATE KEY-----');
    expect(screen.getByText(/This is a private key/)).toBeInTheDocument();
    expect(
      within(screen.getByRole('form', { name: 'Add SSH key' })).getByRole('button', { name: 'Add key' }),
    ).toBeDisabled();
  });
});

describe('command snippets tab', () => {
  it('creates a snippet limited to chosen eggs', async () => {
    const calls: { method: string; path: string; body: string }[] = [];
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
        if (u.pathname === '/api/client/account') return json(200, { user: user() });
        if (u.pathname === '/api/settings')
          return json(200, { user: { max_command_snippet_count: 100 }, app: {} });
        if (u.pathname === '/api/client/servers/eggs')
          return json(200, {
            nest_eggs: { total: 1, per_page: 100, page: 1, data: [{ uuid: 'egg1', name: 'Paper' }] },
          });
        if (u.pathname === '/api/client/account/command-snippets' && input.method === 'GET')
          return json(200, { command_snippets: { total: 0, per_page: 100, page: 1, data: [] } });
        return json(input.method === 'GET' ? 404 : 200, {});
      }),
    );
    setup('?tab=snippets');
    await userEvent.click(await screen.findByRole('button', { name: /Create snippet/ }));
    await userEvent.type(screen.getByLabelText('Name (you type !name)'), 'warn');
    await userEvent.type(screen.getByLabelText('Command'), 'say Restarting soon');
    await userEvent.click(await screen.findByRole('checkbox', { name: /Paper/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Create' }));
    await waitFor(() =>
      expect(
        calls.some((c) => c.method === 'POST' && c.path === '/api/client/account/command-snippets'),
      ).toBe(true),
    );
    expect(JSON.parse(calls.find((c) => c.method === 'POST')?.body ?? '{}')).toEqual({
      name: 'warn',
      command: 'say Restarting soon',
      eggs: ['egg1'],
    });
  });
});
