import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { settings, user } from '@/test/fixtures';
import { server as msw } from '@/test/msw';
import { renderApp } from '@/test/render';

const T = { timeout: 5000 };
const me = {
  ...user,
  totp_enabled: false,
  email_two_factor_enabled: false,
  two_factor_methods: [],
  has_password: true,
  avatar: null,
  created: '2026-01-01T00:00:00Z',
};
const paged = <T,>(key: string, data: T[]) => ({
  [key]: { total: data.length, per_page: 100, page: 1, data },
});

function setup() {
  const calls: { method: string; path: string; body: unknown }[] = [];
  const rec =
    (resp: Record<string, unknown> = {}) =>
    async ({ request }: { request: Request }) => {
      const text = await request.text();
      calls.push({
        method: request.method,
        path: new URL(request.url).pathname,
        body: text ? JSON.parse(text) : null,
      });
      return HttpResponse.json(resp);
    };
  msw.use(
    http.get('*/api/settings', () => HttpResponse.json(settings)),
    http.get('*/api/client/account', () => HttpResponse.json({ user: me })),
    http.get('*/api/announcements', () => HttpResponse.json({ announcements: [] })),
    http.get('*/api/client/servers', () => HttpResponse.json(paged('servers', []))),
    http.get('*/api/client/account/sessions', () =>
      HttpResponse.json(
        paged('sessions', [
          {
            uuid: 's1',
            ip: '203.0.113.7',
            user_agent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/130.0 Safari/537.36',
            is_using: true,
            last_used: '2026-11-16T10:00:00Z',
            created: '2026-11-01T00:00:00Z',
          },
          {
            uuid: 's2',
            ip: '198.51.100.4',
            user_agent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1',
            is_using: false,
            last_used: '2026-11-15T10:00:00Z',
            created: '2026-11-01T00:00:00Z',
          },
        ]),
      ),
    ),
    http.get('*/api/client/account/ssh-keys', () =>
      HttpResponse.json(
        paged('ssh_keys', [
          { uuid: 'k1', name: 'Laptop', fingerprint: 'SHA256:abc', created: '2026-10-01T00:00:00Z' },
        ]),
      ),
    ),
    http.get('*/api/client/account/api-keys', () => HttpResponse.json(paged('api_keys', []))),
    http.get('*/api/client/account/security-keys', () => HttpResponse.json(paged('security_keys', []))),
    http.get('*/api/client/account/oauth-links', () => HttpResponse.json(paged('oauth_links', []))),
    http.get('*/api/client/account/oauth-links/providers', () => HttpResponse.json({ oauth_providers: [] })),
    http.get('*/api/client/permissions', () =>
      HttpResponse.json({
        user_permissions: { account: { description: '', permissions: { read: '', update: '' } } },
        admin_permissions: {},
        server_permissions: {
          files: { description: '', permissions: { read: '', create: '', 'read-content': '' } },
        },
      }),
    ),
    http.patch('*/api/client/account', rec()),
    http.put('*/api/client/account/password', rec()),
    http.put('*/api/client/account/password-login', rec()),
    http.get('*/api/client/account/command-snippets', () => HttpResponse.json(paged('command_snippets', []))),
    http.post('*/api/client/account/command-snippets', rec({ command_snippet: { uuid: 'c1' } })),
    http.get('*/api/client/servers/eggs', () =>
      HttpResponse.json(
        paged('nest_eggs', [
          { uuid: 'e1', name: 'Paper' },
          { uuid: 'e2', name: 'Velocity' },
        ]),
      ),
    ),
    http.post('*/api/client/account/api-keys', rec({ api_key: { uuid: 'a1' }, key: 'h0_secret_value' })),
    http.delete('*/api/client/account/sessions', rec({ deleted: 1 })),
    http.get('*/api/client/account/activity', () =>
      HttpResponse.json(
        paged('activities', [
          {
            event: 'user:api-key.create',
            data: { name: 'bot' },
            is_api: false,
            ip: '203.0.113.7',
            created: '2026-11-16T09:00:00Z',
          },
        ]),
      ),
    ),
  );
  return calls;
}

describe('Account', { timeout: 20_000 }, () => {
  it('saves a changed username and name', async () => {
    const calls = setup();
    renderApp('/me');
    const box = await screen.findByRole('textbox', { name: 'Username' }, T);
    await userEvent.clear(box);
    await userEvent.type(box, 'stevie');
    await userEvent.type(screen.getByRole('textbox', { name: 'Last name' }), 'Jobs');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true), T);
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({
      username: 'stevie',
      name_first: 'Steve',
      name_last: 'Jobs',
    });
  });

  it('changes the password only when both new ones match', async () => {
    const calls = setup();
    renderApp('/me');
    await userEvent.click(await screen.findByRole('button', { name: 'Change password' }, T));
    const d = await screen.findByRole('dialog', { name: 'Change password' });
    await userEvent.type(within(d).getByLabelText('Current password'), 'old-pass');
    await userEvent.type(within(d).getByLabelText('New password'), 'new-pass-123');
    await userEvent.type(within(d).getByLabelText('New password again'), 'new-pass-12');
    expect(within(d).getByText('The two passwords don’t match.')).toBeInTheDocument();
    expect(within(d).getByRole('button', { name: 'Change password' })).toBeDisabled();
    await userEvent.type(within(d).getByLabelText('New password again'), '3');
    await userEvent.click(within(d).getByRole('button', { name: 'Change password' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/password'))).toBe(true), T);
    expect(calls.find((c) => c.path.endsWith('/password'))?.body).toEqual({
      password: 'old-pass',
      new_password: 'new-pass-123',
    });
  });

  it('creates a read-only API key and shows the secret once', async () => {
    const calls = setup();
    renderApp('/me');
    await userEvent.click(await screen.findByRole('button', { name: 'Create key' }, T));
    const d = await screen.findByRole('dialog', { name: 'Create an API key' });
    await userEvent.type(within(d).getByRole('textbox', { name: 'Name' }), 'bot');
    await userEvent.click(within(d).getByRole('button', { name: 'Create key' }));
    expect(await screen.findByDisplayValue('h0_secret_value', {}, T)).toBeInTheDocument();
    expect(calls.find((c) => c.path.endsWith('/api-keys'))?.body).toMatchObject({
      name: 'bot',
      allowed_ips: [],
      user_permissions: ['account.read'],
      server_permissions: ['files.read', 'files.read-content'],
      admin_permissions: [],
    });
  });

  it('lists sessions by device and signs out the others', async () => {
    const calls = setup();
    renderApp('/me');
    expect(await screen.findByText('Chrome on Windows', {}, T)).toBeInTheDocument();
    expect(screen.getByText('Safari on iOS')).toBeInTheDocument();
    expect(screen.getByText('This device')).toBeInTheDocument();
    expect(screen.getByText('SHA256:abc')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Sign out other sessions' }));
    const d = await screen.findByRole('dialog', { name: 'Sign out 1 other session?' });
    await userEvent.click(within(d).getByRole('button', { name: 'Sign out' }));
    await waitFor(
      () => expect(calls.some((c) => c.method === 'DELETE' && c.path.endsWith('/sessions'))).toBe(true),
      T,
    );
  });

  it('shows account activity on its own page', async () => {
    setup();
    renderApp('/activity');
    expect(await screen.findByText('API key created', {}, T)).toBeInTheDocument();
    expect(screen.getByText('bot')).toBeInTheDocument();
  });

  it('sets up an authenticator app from the required two-step gate and shows the recovery codes', async () => {
    const calls = setup();
    let gets = 0;
    msw.use(
      http.get('*/api/client/account', () => {
        gets++;
        return HttpResponse.json({
          user: { ...me, require_two_factor: true, two_factor_satisfied: gets > 1 },
        });
      }),
      http.get('*/api/client/account/two-factor', () =>
        HttpResponse.json({ otp_url: 'otpauth://totp/H0:steve?secret=ABC', secret: 'ABC' }),
      ),
      http.post('*/api/client/account/two-factor', async ({ request }) => {
        calls.push({ method: 'POST', path: '/2fa', body: await request.json() });
        return HttpResponse.json({ recovery_codes: ['aaaa-bbbb', 'cccc-dddd'] });
      }),
    );
    renderApp('/');
    await userEvent.click(await screen.findByRole('button', { name: 'Use an authenticator app' }, T));
    const d = await screen.findByRole('dialog', { name: 'Set up an authenticator app' });
    expect(await within(d).findByText('ABC', {}, T)).toBeInTheDocument();
    await userEvent.type(within(d).getByLabelText('6-digit code'), '123456');
    await userEvent.type(within(d).getByLabelText('Current password'), 'pw');
    await userEvent.click(within(d).getByRole('button', { name: 'Turn on' }));
    expect(await screen.findByText('aaaa-bbbb', {}, T)).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/2fa')?.body).toEqual({ code: '123456', password: 'pw' });
    // the gate stays until the codes are dismissed
    expect(screen.getByText('Set up two-step sign-in')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByText('Set up two-step sign-in')).not.toBeInTheDocument(), T);
  });

  it('turns password sign-in off after asking for the password', async () => {
    const calls = setup();
    renderApp('/me');
    await userEvent.click(await screen.findByRole('switch', { name: 'Sign in with a password' }, T));
    const d = await screen.findByRole('dialog', { name: 'Turn off password sign-in?' });
    await userEvent.type(within(d).getByLabelText('Current password'), 'old-pass');
    await userEvent.click(within(d).getByRole('button', { name: 'Turn off' }));
    await waitFor(
      () =>
        expect(calls.find((c) => c.path.endsWith('/password-login'))?.body).toEqual({
          disabled: true,
          password: 'old-pass',
        }),
      T,
    );
  });

  it('adds a command snippet for one server type', async () => {
    const calls = setup();
    renderApp('/me');
    await userEvent.click(await screen.findByRole('button', { name: 'Add snippet' }, T));
    const d = await screen.findByRole('dialog', { name: 'Add a snippet' });
    await userEvent.type(within(d).getByLabelText('Name'), 'Warn');
    await userEvent.type(within(d).getByLabelText('Command'), '/say Restarting soon');
    await userEvent.click(within(d).getByRole('checkbox', { name: 'Paper' }));
    await userEvent.click(within(d).getByRole('button', { name: 'Add snippet' }));
    await waitFor(
      () =>
        expect(calls.find((c) => c.path.endsWith('/command-snippets'))?.body).toEqual({
          name: 'Warn',
          command: 'say Restarting soon',
          eggs: ['e1'],
        }),
      T,
    );
  });
});
