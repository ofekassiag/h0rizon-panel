import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bitsToFlags, FileDetails, flagsToBits, symbolic } from './FileDetails';

describe('permission bits', () => {
  it('round-trips octal and renders symbolic', () => {
    const f = bitsToFlags('754');
    expect(flagsToBits(f)).toBe('754');
    expect(symbolic(f, false)).toBe('-rwxr-xr--');
    expect(flagsToBits(bitsToFlags('0644'))).toBe('644');
  });
});

describe('FileDetails', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('shows stat, computes a checksum and applies chmod', async () => {
    const calls: { method: string; path: string; search: string; body: string }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (r: Request) => {
        const u = new URL(r.url);
        calls.push({
          method: r.method,
          path: u.pathname,
          search: u.search,
          body: r.method === 'GET' ? '' : await r.text(),
        });
        const json = (b: unknown) =>
          new Response(JSON.stringify(b), { status: 200, headers: { 'Content-Type': 'application/json' } });
        if (u.pathname.endsWith('/files/stat'))
          return json({
            entries: [
              {
                name: 'start.sh',
                mode: '-rw-r--r--',
                mode_bits: '644',
                size: 120,
                size_physical: 4096,
                mime: 'text/x-shellscript',
                directory: false,
                created: '2026-11-01T00:00:00Z',
                modified: '2026-11-02T00:00:00Z',
              },
            ],
          });
        if (u.pathname.endsWith('/files/fingerprint')) return json({ fingerprint: 'abc123' });
        return json({ updated: 1 });
      }),
    );
    render(
      <QueryClientProvider client={new QueryClient()}>
        <FileDetails serverId="srv" root="/" name="start.sh" canUpdate onClose={() => {}} />
      </QueryClientProvider>,
    );
    expect(await screen.findByText('-rw-r--r-- (644)')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Compute' }));
    expect(await screen.findByText('sha256: abc123')).toBeInTheDocument();
    expect(calls.find((c) => c.path.endsWith('/fingerprint'))?.search).toBe(
      '?file=%2Fstart.sh&algorithm=sha256',
    );
    await userEvent.click(screen.getByRole('checkbox', { name: 'Owner execute' }));
    await userEvent.click(screen.getByRole('button', { name: 'Apply' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
    expect(JSON.parse(calls.find((c) => c.method === 'PUT')?.body ?? '{}')).toEqual({
      root: '/',
      files: [{ file: 'start.sh', mode: '744' }],
    });
  });
});
