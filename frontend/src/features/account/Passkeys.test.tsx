import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DialogHost } from '@/components/ui/Dialog';
import { Passkeys } from './Passkeys';

const json = (s: number, b: unknown) =>
  new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });

function mock(rp = 'localhost', keys: unknown[] = []) {
  const calls: { method: string; path: string; body: string }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (r: Request) => {
      const p = new URL(r.url).pathname;
      calls.push({ method: r.method, path: p, body: r.method === 'GET' ? '' : await r.text() });
      if (p === '/api/settings')
        return json(200, {
          webauthn: { enabled: true, allow_discoverable: true },
          user: { max_security_key_count: 5 },
        });
      if (p === '/api/client/account/security-keys' && r.method === 'GET')
        return json(200, { security_keys: { total: keys.length, per_page: 100, page: 1, data: keys } });
      if (p === '/api/client/account')
        return json(200, {
          user: { uuid: 'me', username: 'ofek', has_password: true, password_login_disabled: false },
        });
      if (p === '/api/client/account/security-keys' && r.method === 'POST')
        return json(200, {
          security_key: { uuid: 'k1', name: 'Laptop', credential_id: '', created: '2026-11-10T00:00:00Z' },
          options: {
            publicKey: {
              rp: { id: rp, name: 'H0rizon' },
              user: { id: 'AQID', name: 'ofek', displayName: 'ofek' },
              challenge: 'BAUG',
              pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
            },
          },
        });
      return json(200, {});
    }),
  );
  return calls;
}

function setup() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <Passkeys />
      <DialogHost />
    </QueryClientProvider>,
  );
}

async function addFlow() {
  await userEvent.click(await screen.findByRole('button', { name: /Add passkey/ }));
  let dlg = await screen.findByRole('dialog');
  await userEvent.type(within(dlg).getByLabelText('Name'), 'Laptop');
  await userEvent.click(within(dlg).getByRole('button', { name: 'Continue' }));
  dlg = await screen.findByRole('dialog', { name: 'Confirm your password' });
  await userEvent.type(within(dlg).getByLabelText('Current password'), 'pw');
  await userEvent.click(within(dlg).getByRole('button', { name: 'Continue' }));
}

afterEach(() => vi.unstubAllGlobals());

describe('Passkeys', () => {
  it('registers a passkey through the browser and finishes the challenge', async () => {
    const calls = mock();
    const buf = (n: number[]) => new Uint8Array(n).buffer;
    const create = vi.fn(async () => ({
      id: 'cred',
      rawId: buf([9]),
      type: 'public-key',
      response: { clientDataJSON: buf([1]), attestationObject: buf([2]) },
      getClientExtensionResults: () => ({}),
    }));
    vi.stubGlobal('PublicKeyCredential', class {});
    Object.defineProperty(navigator, 'credentials', { value: { create }, configurable: true });
    setup();
    await addFlow();
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/k1/challenge'))).toBe(true));
    expect(
      JSON.parse(
        calls.find((c) => c.method === 'POST' && c.path === '/api/client/account/security-keys')?.body ??
          '{}',
      ),
    ).toEqual({
      name: 'Laptop',
      password: 'pw',
      allow_usernameless_login: true,
    });
    expect(
      JSON.parse(calls.find((c) => c.path.endsWith('/k1/challenge'))?.body ?? '{}').public_key_credential,
    ).toMatchObject({
      id: 'cred',
      rawId: 'CQ',
      response: { clientDataJSON: 'AQ', attestationObject: 'Ag' },
    });
    expect(create).toHaveBeenCalledOnce();
  });

  it('refuses a passkey for another domain and removes the unfinished key', async () => {
    const calls = mock('example.org');
    const create = vi.fn();
    vi.stubGlobal('PublicKeyCredential', class {});
    Object.defineProperty(navigator, 'credentials', { value: { create }, configurable: true });
    setup();
    await addFlow();
    await waitFor(() =>
      expect(
        calls.some((c) => c.method === 'DELETE' && c.path === '/api/client/account/security-keys/k1'),
      ).toBe(true),
    );
    expect(create).not.toHaveBeenCalled();
  });

  it('turns off password sign-in only once a passkey exists', async () => {
    const calls = mock('localhost', [
      { uuid: 'k1', name: 'Laptop', credential_id: 'c', last_used: null, created: '2026-11-10T00:00:00Z' },
    ]);
    setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Turn off' }));
    const dlg = await screen.findByRole('dialog');
    await userEvent.type(within(dlg).getByLabelText('Current password'), 'pw');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Turn off' }));
    await waitFor(() =>
      expect(calls.some((c) => c.path === '/api/client/account/password-login')).toBe(true),
    );
    expect(
      JSON.parse(calls.find((c) => c.path === '/api/client/account/password-login')?.body ?? '{}'),
    ).toEqual({
      disabled: true,
      password: 'pw',
    });
  });

  it('keeps password sign-in on while there are no passkeys', async () => {
    mock();
    setup();
    expect(await screen.findByRole('button', { name: 'Turn off' })).toBeDisabled();
  });
});
