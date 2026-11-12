import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { firstFactor, LoginPage, safeNext } from './LoginPage';

type Handler = (url: string, init: RequestInit & { body?: string }) => { status: number; body: unknown };

function mockFetch(handler: Handler) {
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = input instanceof Request ? input : new Request(String(input), init);
    const body = req.method === 'GET' ? undefined : await req.text();
    const { status, body: out } = handler(new URL(req.url).pathname, { method: req.method, body });
    return new Response(JSON.stringify(out), { status, headers: { 'Content-Type': 'application/json' } });
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

const settings = { app: { name: 'H0rizon' }, captcha_provider: { type: 'none' } };

function setup(entry = '/login') {
  const router = createMemoryRouter(
    [
      { path: '/login', element: <LoginPage /> },
      { path: '/', element: <p>dashboard</p> },
    ],
    { initialEntries: [entry] },
  );
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

afterEach(() => vi.unstubAllGlobals());

describe('LoginPage', () => {
  it('signs in and redirects on completed login', async () => {
    const calls: string[] = [];
    mockFetch((path, init) => {
      calls.push(`${init.method} ${path}`);
      if (path === '/api/settings') return { status: 200, body: settings };
      if (path === '/api/auth/login') {
        expect(JSON.parse(init.body ?? '{}')).toEqual({ user: 'admin', password: 'pw' });
        return { status: 200, body: { type: 'completed', user: { username: 'admin' } } };
      }
      return { status: 404, body: { errors: ['nope'] } };
    });
    const router = setup();
    await userEvent.type(screen.getByLabelText('Username or email'), 'admin');
    await userEvent.type(screen.getByLabelText('Password'), 'pw');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(calls).toContain('POST /api/auth/login');
  });

  it('shows the Calagopus error message on bad credentials', async () => {
    mockFetch((path) =>
      path === '/api/settings'
        ? { status: 200, body: settings }
        : { status: 400, body: { errors: ['invalid username or password'] } },
    );
    setup();
    await userEvent.type(screen.getByLabelText('Username or email'), 'x');
    await userEvent.type(screen.getByLabelText('Password'), 'y');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('invalid username or password');
  });

  it('runs the TOTP checkpoint when 2FA is required', async () => {
    mockFetch((path, init) => {
      if (path === '/api/settings') return { status: 200, body: settings };
      if (path === '/api/auth/login')
        return {
          status: 200,
          body: { type: 'two_factor_required', token: 'tok', methods: ['totp'], user: { username: 'admin' } },
        };
      if (path === '/api/auth/login/checkpoint') {
        expect(JSON.parse(init.body ?? '{}')).toMatchObject({
          code: '123456',
          confirmation_token: 'tok',
          method: 'totp',
        });
        return { status: 200, body: { user: { username: 'admin' } } };
      }
      return { status: 404, body: {} };
    });
    const router = setup();
    await userEvent.type(screen.getByLabelText('Username or email'), 'admin');
    await userEvent.type(screen.getByLabelText('Password'), 'pw');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await userEvent.type(await screen.findByLabelText('Code'), '123456');
    await userEvent.click(screen.getByRole('button', { name: 'Verify' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });
  it('picks the first usable factor', () => {
    expect(firstFactor(['email', 'totp'])).toBe('totp');
    expect(firstFactor(['email'])).toBe('email');
    expect(firstFactor(['security_key'])).toBe('recovery');
  });

  it('signs in with an emailed code', async () => {
    const bodies: Record<string, unknown>[] = [];
    mockFetch((path, init) => {
      if (path === '/api/settings') return { status: 200, body: settings };
      if (path === '/api/auth/login')
        return {
          status: 200,
          body: { type: 'two_factor_required', token: 'tok', methods: ['email'], user: { username: 'alex' } },
        };
      if (path === '/api/auth/login/checkpoint/email') {
        bodies.push({ email: JSON.parse(init.body ?? '{}') });
        return { status: 200, body: {} };
      }
      if (path === '/api/auth/login/checkpoint') {
        bodies.push(JSON.parse(init.body ?? '{}'));
        return { status: 200, body: { user: { username: 'alex' } } };
      }
      return { status: 404, body: {} };
    });
    const router = setup();
    await userEvent.type(screen.getByLabelText('Username or email'), 'alex');
    await userEvent.type(screen.getByLabelText('Password'), 'pw');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Email me a code' }));
    expect(await screen.findByRole('button', { name: /Resend in/ })).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Code'), '123456');
    await userEvent.click(screen.getByRole('button', { name: 'Verify' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(bodies).toEqual([
      { email: { confirmation_token: 'tok' } },
      { code: '123456', confirmation_token: 'tok', method: 'email' },
    ]);
  });

  it('accepts a recovery code without a method', async () => {
    let body: unknown;
    mockFetch((path, init) => {
      if (path === '/api/settings') return { status: 200, body: settings };
      if (path === '/api/auth/login')
        return {
          status: 200,
          body: { type: 'two_factor_required', token: 'tok', methods: ['totp'], user: { username: 'alex' } },
        };
      if (path === '/api/auth/login/checkpoint') {
        body = JSON.parse(init.body ?? '{}');
        return { status: 200, body: {} };
      }
      return { status: 404, body: {} };
    });
    const router = setup();
    await userEvent.type(screen.getByLabelText('Username or email'), 'alex');
    await userEvent.type(screen.getByLabelText('Password'), 'pw');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Use a recovery code' }));
    await userEvent.type(screen.getByLabelText('Recovery code'), 'abcde12345');
    await userEvent.click(screen.getByRole('button', { name: 'Verify' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(body).toEqual({ code: 'abcde12345', confirmation_token: 'tok', method: null });
  });

  it('signs in with a passkey without a username (discoverable)', async () => {
    const bodies: unknown[] = [];
    mockFetch((path, init) => {
      if (path === '/api/settings')
        return { status: 200, body: { ...settings, webauthn: { enabled: true, allow_discoverable: true } } };
      if (path === '/api/auth/login/security-key/discoverable' && init.method === 'GET')
        return {
          status: 200,
          body: { uuid: 'ch1', options: { publicKey: { challenge: 'AQID', rpId: 'localhost' } } },
        };
      if (path === '/api/auth/login/security-key/discoverable') {
        bodies.push(JSON.parse(init.body ?? '{}'));
        return { status: 200, body: { user: { username: 'ofek' } } };
      }
      return { status: 404, body: {} };
    });
    const buf = (n: number[]) => new Uint8Array(n).buffer;
    const get = vi.fn(async () => ({
      id: 'cred',
      rawId: buf([7]),
      type: 'public-key',
      response: {
        clientDataJSON: buf([1]),
        authenticatorData: buf([2]),
        signature: buf([3]),
        userHandle: buf([4]),
      },
      getClientExtensionResults: () => ({}),
    }));
    vi.stubGlobal('PublicKeyCredential', class {});
    Object.defineProperty(navigator, 'credentials', { value: { get }, configurable: true });
    const router = setup();
    await userEvent.click(await screen.findByRole('button', { name: /Sign in with a passkey/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(bodies[0]).toMatchObject({
      uuid: 'ch1',
      public_key_credential: { id: 'cred', rawId: 'Bw', response: { userHandle: 'BA', signature: 'Aw' } },
    });
  });

  it('creates an account natively and lands signed in', async () => {
    let sent: unknown = null;
    mockFetch((path, init) => {
      if (path === '/api/settings')
        return { status: 200, body: { ...settings, app: { name: 'H0rizon', registration_enabled: true } } };
      if (path === '/api/auth/register') {
        sent = JSON.parse(init.body ?? '{}');
        return { status: 200, body: { user: { username: 'steve_1' } } };
      }
      return { status: 404, body: { errors: ['nope'] } };
    });
    const router = setup('/login');
    await userEvent.click(await screen.findByRole('link', { name: 'Create an account' }));
    await userEvent.type(screen.getByLabelText('Username'), 'steve_1');
    await userEvent.type(screen.getByLabelText('Email'), 'steve@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'longenough');
    await userEvent.type(screen.getByLabelText('Confirm password'), 'longenouhg');
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(screen.getByRole('alert')).toHaveTextContent('do not match');
    await userEvent.clear(screen.getByLabelText('Confirm password'));
    await userEvent.type(screen.getByLabelText('Confirm password'), 'longenough');
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(sent).toEqual({
      username: 'steve_1',
      email: 'steve@example.com',
      name_first: null,
      name_last: null,
      password: 'longenough',
    });
  });

  it('sends a reset link without saying whether the account exists', async () => {
    mockFetch((path, init) => {
      if (path === '/api/settings') return { status: 200, body: settings };
      if (path === '/api/auth/password/forgot') {
        expect(JSON.parse(init.body ?? '{}')).toEqual({ email: 'a@b.co' });
        return { status: 200, body: {} };
      }
      return { status: 404, body: { errors: ['nope'] } };
    });
    setup('/login?mode=forgot');
    await userEvent.type(await screen.findByLabelText('Email'), 'a@b.co');
    await userEvent.click(screen.getByRole('button', { name: 'Send reset link' }));
    expect(await screen.findByRole('status')).toHaveTextContent('If an account uses a@b.co');
  });

  it('keeps the classic links when a captcha is required', async () => {
    mockFetch((path) =>
      path === '/api/settings'
        ? {
            status: 200,
            body: {
              app: { name: 'H0rizon', registration_enabled: true },
              captcha_provider: { type: 'turnstile' },
            },
          }
        : { status: 404, body: {} },
    );
    setup('/login?mode=register');
    const link = await screen.findByRole('link', { name: 'Create an account' });
    expect(link).toHaveAttribute('href', 'https://old.ofekassiag.com/auth/register');
    expect(screen.queryByRole('button', { name: 'Create account' })).toBeNull();
  });

  it('only follows same-origin paths after sign-in', () => {
    const o = 'https://panel.example';
    expect(safeNext('/servers/a?x=1#y', o)).toBe('/servers/a?x=1#y');
    for (const bad of [
      '//evil.com',
      '/\\evil.com',
      '/\t/evil.com',
      'https://evil.com',
      'javascript:alert(1)',
      null,
    ])
      expect(safeNext(bad, o)).toBe('/');
  });
});

describe('captcha (Turnstile)', () => {
  const ts = { type: 'turnstile', site_key: 'site-1' };
  afterEach(() => {
    delete (window as { turnstile?: unknown }).turnstile;
  });
  /** fake widget: hands out tok-1, tok-2, … one per render, like a solved challenge */
  function fakeTurnstile(solve = true) {
    const render = vi.fn((_el: HTMLElement, o: { sitekey: string; callback: (t: string) => void }) => {
      const n = render.mock.calls.length;
      if (solve) setTimeout(() => o.callback(`tok-${n}`), 0);
      return `w${n}`;
    });
    const remove = vi.fn();
    (window as { turnstile?: unknown }).turnstile = { render, remove };
    return { render, remove };
  }

  it('sends the token with the login and renews the widget after a failure', async () => {
    const { render } = fakeTurnstile();
    const bodies: unknown[] = [];
    mockFetch((path, init) => {
      if (path === '/api/settings') return { status: 200, body: { ...settings, captcha_provider: ts } };
      if (path === '/api/auth/login') {
        bodies.push(JSON.parse(init.body ?? '{}'));
        return bodies.length === 1
          ? { status: 400, body: { errors: ['invalid username or password'] } }
          : { status: 200, body: { type: 'completed', user: { username: 'a' } } };
      }
      return { status: 404, body: {} };
    });
    const router = setup();
    await waitFor(() => expect(render).toHaveBeenCalledTimes(1));
    expect(render.mock.calls[0]?.[1].sitekey).toBe('site-1');
    await userEvent.type(screen.getByLabelText('Username or email'), 'a');
    await userEvent.type(screen.getByLabelText('Password'), 'b');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('invalid username or password');
    expect(bodies[0]).toEqual({ user: 'a', password: 'b', captcha: 'tok-1' });
    // the spent token is replaced by a new widget
    await waitFor(() => expect(render).toHaveBeenCalledTimes(2));
    await new Promise((r) => setTimeout(r, 5));
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(bodies[1]).toEqual({ user: 'a', password: 'b', captcha: 'tok-2' });
  });

  it('asks for the check before sending anything', async () => {
    fakeTurnstile(false);
    const fetch = mockFetch((path) =>
      path === '/api/settings'
        ? { status: 200, body: { ...settings, captcha_provider: ts } }
        : { status: 500, body: {} },
    );
    setup();
    await userEvent.type(await screen.findByLabelText('Username or email'), 'a');
    await userEvent.type(screen.getByLabelText('Password'), 'b');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('verify you are human');
    expect(
      fetch.mock.calls.some(([r]) => String(r instanceof Request ? r.url : r).includes('/auth/login')),
    ).toBe(false);
  });

  it('sends people to the classic panel for providers it does not render', async () => {
    mockFetch((path) =>
      path === '/api/settings'
        ? {
            status: 200,
            body: {
              ...settings,
              app: { ...settings.app, registration_enabled: true },
              captcha_provider: { type: 'hcaptcha', site_key: 'x' },
            },
          }
        : { status: 404, body: {} },
    );
    setup();
    expect(await screen.findByText(/requires a captcha \(hcaptcha\)/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Create an account' })).toHaveAttribute(
      'href',
      'https://old.ofekassiag.com/auth/register',
    );
  });

  it('falls back when the Turnstile script is blocked', async () => {
    mockFetch((path) =>
      path === '/api/settings'
        ? { status: 200, body: { ...settings, captcha_provider: ts } }
        : { status: 404, body: {} },
    );
    setup();
    let script: HTMLScriptElement | null = null;
    await waitFor(() => {
      script = document.head.querySelector('script[src*="challenges.cloudflare.com"]');
      expect(script).not.toBeNull();
    });
    (script as unknown as HTMLScriptElement).dispatchEvent(new Event('error'));
    expect(await screen.findByText(/human check couldn't load/)).toBeInTheDocument();
  });
});
