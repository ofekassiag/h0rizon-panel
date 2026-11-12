import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DialogHost } from '@/components/ui/Dialog';
import { cidrError, describeRule, formatPorts, parsePorts, parseRuleset, shadowed } from '@/lib/firewall';
import { NetworkPage } from './NetworkPage';

describe('firewall helpers', () => {
  it('parses and formats ports', () => {
    expect(parsePorts('25565, 25570-25572')).toEqual([25565, 25570, 25571, 25572]);
    expect(parsePorts('')).toBeNull();
    expect(parsePorts('70000')).toMatch(/out of range/);
    expect(parsePorts('abc')).toMatch(/not a port/);
    expect(formatPorts([25572, 25565, 25570, 25571])).toBe('25565, 25570-25572');
  });
  it('validates CIDRs including zeroed host bits', () => {
    expect(cidrError('203.0.113.4')).toBeNull();
    expect(cidrError('10.0.0.0/8')).toBeNull();
    expect(cidrError('10.1.0.0/8')).toMatch(/host bits/);
    expect(cidrError('2001:db8::/32')).toBeNull();
    expect(cidrError('2001:db8::1/32')).toMatch(/host bits/);
    expect(cidrError('300.1.1.1')).toMatch(/not a valid/);
  });
  it('describes rules and finds shadowed ones', () => {
    expect(
      describeRule({ action: 'allow', protocols: ['tcp'], sources: ['10.0.0.0/8'], ports: [25565] }),
    ).toBe('TCP from 10.0.0.0/8 to port 25565');
    expect(describeRule({ action: 'deny' })).toBe('TCP & UDP from any source to all allocations');
    expect(shadowed([{ action: 'deny' }, { action: 'allow', sources: ['1.2.3.4'] }])).toEqual([1]);
    expect(parseRuleset([{ action: 'maybe' }])).toMatch(/allow or deny/);
  });
});

function mockApi(o: { rules?: unknown[]; supported?: boolean } = {}) {
  const calls: { method: string; path: string; body: string }[] = [];
  const server = {
    uuid: 'srv',
    uuid_short: 'a4ed0a21',
    name: 's',
    is_owner: true,
    is_suspended: false,
    status: null,
    permissions: [],
    feature_limits: { allocations: 2 },
  };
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
      if (u.pathname === '/api/settings')
        return json(200, { server: { max_firewall_rule_count: 100, max_firewall_rule_source_count: 50 } });
      if (u.pathname.endsWith('/allocations'))
        return json(200, {
          allocations: {
            total: 1,
            per_page: 100,
            page: 1,
            data: [
              {
                uuid: 'a',
                ip: '1.1.1.1',
                ip_alias: null,
                port: 25565,
                notes: null,
                is_primary: true,
                created: 'x',
              },
            ],
          },
        });
      if (u.pathname.endsWith('/firewall') && input.method === 'GET')
        return json(200, { supported: o.supported ?? true, allocation_ports: [25565], rules: o.rules ?? [] });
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
        path: '/servers/:id/network',
        element: (
          <>
            <NetworkPage />
            <DialogHost />
          </>
        ),
      },
    ],
    { initialEntries: ['/servers/srv/network'] },
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('Firewall tab', () => {
  it('adds an allow rule plus a default deny, and saves only on Save', async () => {
    const calls = mockApi();
    setup();
    await userEvent.click(await screen.findByRole('tab', { name: 'Firewall' }));
    expect(await screen.findByText(/Every connection to this server's ports is allowed/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Add rule/ }));
    const form = screen.getByRole('region', { name: 'Add firewall rule' });
    await userEvent.click(within(form).getByRole('checkbox', { name: /TCP/ }));
    await userEvent.type(within(form).getByLabelText('Sources'), '203.0.113.4');
    await userEvent.type(within(form).getByLabelText('Ports'), '25565');
    await userEvent.click(within(form).getByRole('button', { name: 'Add rule' }));
    await userEvent.click(screen.getByRole('button', { name: 'Deny everything else' }));
    expect(screen.getByText(/You have unsaved changes/)).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
    expect(JSON.parse(calls.find((c) => c.method === 'PUT')?.body ?? '{}')).toEqual({
      rules: [
        { action: 'allow', protocols: ['tcp'], sources: ['203.0.113.4'], ports: [25565], source_file: null },
        { action: 'deny', protocols: [], sources: [], ports: null, source_file: null },
      ],
    });
  });

  it('rejects networks with host bits set', async () => {
    mockApi();
    setup();
    await userEvent.click(await screen.findByRole('tab', { name: 'Firewall' }));
    await userEvent.click(await screen.findByRole('button', { name: /Add rule/ }));
    const form = screen.getByRole('region', { name: 'Add firewall rule' });
    await userEvent.type(within(form).getByLabelText('Sources'), '10.1.0.0/8');
    expect(within(form).getByText(/host bits set/)).toBeInTheDocument();
    expect(within(form).getByRole('button', { name: 'Add rule' })).toBeDisabled();
  });

  it('warns when the node cannot enforce rules and flags shadowed/unallocated', async () => {
    mockApi({ supported: false, rules: [{ action: 'deny' }, { action: 'allow', ports: [30000] }] });
    setup();
    await userEvent.click(await screen.findByRole('tab', { name: 'Firewall' }));
    expect(await screen.findByText(/will not enforce firewall rules/)).toBeInTheDocument();
    expect(screen.getByText(/Rule 2 can never match/)).toBeInTheDocument();
    expect(screen.getByText(/Ports 30000 aren't allocated/)).toBeInTheDocument();
  });
});
