import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RequireAccount } from '@/components/shell/AppShell';

const user = (o: Record<string, unknown> = {}) => ({
  uuid: 'u1',
  username: 'new',
  email: 'new@example.com',
  admin: false,
  require_email_verification: false,
  email_verified: true,
  require_two_factor: false,
  two_factor_satisfied: true,
  ...o,
});

function setup(u: ReturnType<typeof user>, path = '/') {
  const calls: string[] = [];
  let current = u;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: Request) => {
      const p = new URL(input.url).pathname;
      calls.push(`${input.method} ${p}`);
      const json = (b: unknown, status = 200) =>
        new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } });
      if (p === '/api/client/account') return json({ user: current });
      if (p === '/api/client/account/email/resend-verification') return json({});
      return json({ errors: ['x'] }, 404);
    }),
  );
  const router = createMemoryRouter(
    [{ path: '*', element: <RequireAccount>{<p>panel content</p>}</RequireAccount> }],
    { initialEntries: [path] },
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { calls, verify: () => (current = { ...current, email_verified: true }) };
}

afterEach(() => vi.unstubAllGlobals());

describe('account gates', () => {
  it('holds an unverified account on the verify screen until the email is confirmed', async () => {
    const t = setup(user({ require_email_verification: true, email_verified: false }));
    expect(await screen.findByRole('heading', { name: 'Verify your email' })).toBeInTheDocument();
    expect(screen.getByText('new@example.com')).toBeInTheDocument();
    expect(screen.queryByText('panel content')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Send the link again' }));
    expect(await screen.findByText('A new link is on its way.')).toBeInTheDocument();
    expect(t.calls).toContain('POST /api/client/account/email/resend-verification');
    t.verify();
    await userEvent.click(screen.getByRole('button', { name: "I've verified it" }));
    expect(await screen.findByText('panel content')).toBeInTheDocument();
  });

  it('sends an account that must use two-factor to its security settings only', async () => {
    setup(user({ require_two_factor: true, two_factor_satisfied: false }));
    expect(await screen.findByRole('link', { name: 'Open security settings' })).toHaveAttribute(
      'href',
      '/me?tab=security',
    );
    expect(screen.queryByText('panel content')).toBeNull();
  });

  it('lets that account open the account page', async () => {
    setup(user({ require_two_factor: true, two_factor_satisfied: false }), '/me');
    expect(await screen.findByText('panel content')).toBeInTheDocument();
  });

  it('leaves a normal account alone', async () => {
    setup(user());
    await waitFor(() => expect(screen.getByText('panel content')).toBeInTheDocument());
  });
});
