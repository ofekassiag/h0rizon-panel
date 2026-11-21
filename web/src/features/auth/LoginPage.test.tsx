import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { settings, user } from '@/test/fixtures';
import { server as msw } from '@/test/msw';
import { renderApp } from '@/test/render';

const base = () => [
  http.get('*/api/settings', () => HttpResponse.json(settings)),
  http.get('*/api/client/servers', () =>
    HttpResponse.json({ servers: { total: 0, per_page: 100, page: 1, data: [] } }),
  ),
];

describe('sign in', () => {
  it('shows how many nodes are online when the extension answers', async () => {
    msw.use(
      ...base(),
      http.get('*/api/client/account', () =>
        HttpResponse.json({ errors: ['unauthorized'] }, { status: 401 }),
      ),
      http.get('*/api/auth/h0rizon/nodes/online', () => HttpResponse.json({ online: 3 })),
    );
    renderApp('/login');
    expect(
      await screen.findByText(/All systems normal · 3 nodes online/, {}, { timeout: 5000 }),
    ).toBeInTheDocument();
  });

  it('signs in with a password and goes to the safe next page', async () => {
    let body: unknown;
    let signedIn = false;
    msw.use(
      ...base(),
      http.get('*/api/client/account', () =>
        signedIn
          ? HttpResponse.json({ user })
          : HttpResponse.json({ errors: ['unauthorized'] }, { status: 401 }),
      ),
      http.post('*/api/auth/login', async ({ request }) => {
        body = await request.json();
        signedIn = true;
        return HttpResponse.json({ type: 'completed', user });
      }),
    );
    const { router } = renderApp('/login?next=%2F');
    await userEvent.type(await screen.findByLabelText('Username or email'), 'steve');
    await userEvent.type(screen.getByLabelText('Password'), 'hunter22hunter');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(body).toEqual({ user: 'steve', password: 'hunter22hunter' });
  });

  it('asks for the second factor and sends the code with the confirmation token', async () => {
    let checkpoint: unknown;
    msw.use(
      ...base(),
      http.get('*/api/client/account', () =>
        HttpResponse.json({ errors: ['unauthorized'] }, { status: 401 }),
      ),
      http.post('*/api/auth/login', () =>
        HttpResponse.json({
          type: 'two_factor_required',
          token: 'tok-1',
          methods: ['totp'],
          user: { username: 'steve' },
        }),
      ),
      http.post('*/api/auth/login/checkpoint', async ({ request }) => {
        checkpoint = await request.json();
        return HttpResponse.json({ type: 'completed', user });
      }),
    );
    renderApp('/login');
    await userEvent.type(await screen.findByLabelText('Username or email'), 'steve');
    await userEvent.type(screen.getByLabelText('Password'), 'pw-12345678');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('heading', { name: 'Two-step check' })).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('6-digit code'), '123456');
    await waitFor(() =>
      expect(checkpoint).toEqual({ code: '123456', confirmation_token: 'tok-1', method: 'totp' }),
    );
  });

  it('creates an account with Calagopus field names', async () => {
    let body: unknown;
    msw.use(
      ...base(),
      http.get('*/api/client/account', () =>
        HttpResponse.json({ errors: ['unauthorized'] }, { status: 401 }),
      ),
      http.post('*/api/auth/register', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ user });
      }),
    );
    renderApp('/login');
    await userEvent.click(await screen.findByRole('radio', { name: 'Create account' }));
    await userEvent.type(screen.getByLabelText('Username'), 'new_player');
    await userEvent.type(screen.getByLabelText('Email'), 'np@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'long-enough-pw');
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));
    await waitFor(() =>
      expect(body).toEqual({ username: 'new_player', email: 'np@example.com', password: 'long-enough-pw' }),
    );
  });

  it('shows the field error for a short username without calling the API', async () => {
    msw.use(
      ...base(),
      http.get('*/api/client/account', () => HttpResponse.json({}, { status: 401 })),
    );
    renderApp('/login?mode=register');
    await userEvent.type(await screen.findByLabelText('Username'), 'ab');
    await userEvent.type(screen.getByLabelText('Email'), 'np@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'long-enough-pw');
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Use 3–15 letters, numbers or _.');
  });
});

describe('signed-out visitors', () => {
  it('are sent to sign-in with the page they wanted', async () => {
    msw.use(
      ...base(),
      http.get('*/api/client/account', () => HttpResponse.json({}, { status: 401 })),
    );
    const { router } = renderApp('/servers/a4ed0a21');
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(router.state.location.search).toEqual(expect.objectContaining({ next: '/servers/a4ed0a21' }));
  });
});

describe('links from Calagopus emails and OAuth', () => {
  const noAccount = () =>
    http.get('*/api/client/account', () => HttpResponse.json({ errors: ['unauthorized'] }, { status: 401 }));
  const tok = 'A1'.repeat(48);

  it('sets a new password from the reset link', async () => {
    let body: unknown;
    msw.use(
      ...base(),
      noAccount(),
      http.post('*/api/auth/password/reset', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({});
      }),
    );
    renderApp(`/auth/reset-password?token=${tok}`);
    await userEvent.type(await screen.findByLabelText('New password'), 'brand-new-pass');
    await userEvent.type(screen.getByLabelText('Type it again'), 'brand-new-pass');
    await userEvent.click(screen.getByRole('button', { name: 'Save new password' }));
    expect(await screen.findByText('Password changed')).toBeInTheDocument();
    expect(body).toEqual({ token: tok, new_password: 'brand-new-pass' });
  });

  it('says a cut-off reset link does not work', async () => {
    msw.use(...base(), noAccount());
    renderApp('/auth/reset-password?token=short');
    expect(await screen.findByText('This link doesn’t work')).toBeInTheDocument();
  });

  it('confirms an email address', async () => {
    msw.use(
      ...base(),
      noAccount(),
      http.post('*/api/auth/email/verify', () =>
        HttpResponse.json({ user_uuid: 'u', email: 'steve@example.com' }),
      ),
    );
    renderApp(`/auth/verify-email?token=${tok}`);
    expect(await screen.findByText('Email confirmed')).toBeInTheDocument();
  });

  it('offers OAuth providers and explains callback errors', async () => {
    msw.use(
      ...base(),
      noAccount(),
      http.get('*/api/auth/oauth', () =>
        HttpResponse.json({
          oauth_providers: [
            { uuid: 'p1', name: 'Discord', icon: null, link_viewable: true, user_manageable: true },
          ],
        }),
      ),
    );
    renderApp('/auth/login?error=registration_disabled');
    expect(await screen.findByRole('button', { name: /Continue with Discord/ })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('new accounts are switched off');
  });

  it('opens the second step from the OAuth checkpoint link', async () => {
    msw.use(...base(), noAccount());
    const data = btoa(JSON.stringify({ user: { username: 'steve' }, token: 't', methods: ['totp'] }));
    renderApp(`/auth/login/checkpoint?data=${encodeURIComponent(data)}`);
    expect(await screen.findByText(/steve/)).toBeInTheDocument();
  });

  it('offers only passkeys and sign-in providers when password sign-in is off, with no classic hand-off', async () => {
    msw.use(
      http.get('*/api/settings', () =>
        HttpResponse.json({ ...settings, app: { ...settings.app, password_login_enabled: false } }),
      ),
      http.get('*/api/auth/oauth', () =>
        HttpResponse.json({ oauth_providers: [{ uuid: 'op1', name: 'Discord', icon: null }] }),
      ),
      noAccount(),
    );
    renderApp('/login');
    expect(
      await screen.findByRole('button', { name: /Continue with Discord/ }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.getByText('Password sign-in is off here. Use one of these instead.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Password')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Forgot password?' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Sign in' })).toBeNull();
    expect(screen.queryByText(/classic/i)).toBeNull();
    expect(screen.queryByRole('link', { name: 'Old panel' })).toBeNull();
  });

  it('keeps Create account and Forgot password off when password sign-in is off, and retries unreadable settings', async () => {
    let fail = true;
    msw.use(
      http.get('*/api/settings', () =>
        fail
          ? HttpResponse.json({ errors: ['down'] }, { status: 500 })
          : HttpResponse.json({ ...settings, app: { ...settings.app, password_login_enabled: false } }),
      ),
      http.get('*/api/auth/oauth', () =>
        HttpResponse.json({ oauth_providers: [{ uuid: 'op1', name: 'Discord', icon: null }] }),
      ),
      noAccount(),
    );
    renderApp('/login?mode=register');
    expect(await screen.findByText('The panel isn’t answering', {}, { timeout: 10_000 })).toBeInTheDocument();
    expect(screen.queryByText(/Password sign-in is off/)).toBeNull();
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByRole('button', { name: /Continue with Discord/ }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Create your account')).toBeNull();
    expect(screen.queryByLabelText('Email')).toBeNull();
  }, 20_000);

  it('shows the 404 page for an unknown address and a classic URL with no H0rizon page', async () => {
    msw.use(...base(), noAccount());
    renderApp('/admin/no-such-page');
    expect(await screen.findByText('Page not found', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(window.location.href).not.toContain('old.ofekassiag.com');
  });

  it('sends a classic server link to the H0rizon server page', async () => {
    msw.use(...base(), noAccount());
    const { router } = renderApp('/server/a4ed0a21/subusers');
    await waitFor(() => expect(router.state.location.pathname).not.toBe('/server/a4ed0a21/subusers'));
    expect(['/servers/a4ed0a21/settings', '/login']).toContain(router.state.location.pathname);
  });
});
