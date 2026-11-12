import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pickOption } from '@/test/select';
import { cellText, DbExplorer } from './DbExplorer';

afterEach(() => vi.unstubAllGlobals());

describe('database explorer', () => {
  it('formats cells', () => {
    expect(cellText({ type: 'null' })).toBe('NULL');
    expect(cellText({ type: 'text', value: 'abc', truncated: true })).toBe('abc…');
    expect(cellText({ type: 'binary', value: 'ff00', truncated: false })).toBe('0xff00');
  });

  it('lists tables and pages rows read-only', async () => {
    const bodies: unknown[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (r: Request) => {
        const p = new URL(r.url).pathname;
        const json = (b: unknown) =>
          new Response(JSON.stringify(b), { status: 200, headers: { 'Content-Type': 'application/json' } });
        if (p.endsWith('/explorer/schema'))
          return json({
            truncated: false,
            tables: [{ schema: null, name: 'players', view: false, row_estimate: 2, columns: [] }],
          });
        if (p.endsWith('/explorer/rows')) {
          bodies.push(JSON.parse(await r.text()));
          return json({
            result: {
              columns: [
                { name: 'id', type_name: 'INT', binary: false },
                { name: 'name', type_name: 'TEXT', binary: false },
              ],
              rows: [
                [
                  { type: 'text', value: '1', truncated: false },
                  { type: 'text', value: 'Steve', truncated: false },
                ],
                [{ type: 'text', value: '2', truncated: false }, { type: 'null' }],
              ],
              rows_affected: 0,
              truncated: false,
            },
          });
        }
        return json({});
      }),
    );
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <DbExplorer serverId="s1" databaseId="d1" />
      </QueryClientProvider>,
    );
    await pickOption(userEvent.setup(), await screen.findByRole('combobox', { name: 'Table' }), /^players/);
    expect(await screen.findByText('Steve')).toBeInTheDocument();
    expect(screen.getByText('NULL')).toBeInTheDocument();
    await waitFor(() => expect(bodies[0]).toEqual({ schema: null, table: 'players', limit: 100, offset: 0 }));
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled(); // fewer rows than a page
  });
});
