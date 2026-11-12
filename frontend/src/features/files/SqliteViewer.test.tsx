import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import SqliteViewer, { browseSql, cellText, countSql, quoteIdent } from './SqliteViewer';
import { isSqlite } from './sqlite';

const t = (value: string) => ({ type: 'text' as const, value, truncated: false });
const col = (name: string, type_name = 'TEXT') => ({ name, type_name, binary: false });

describe('sqlite helpers', () => {
  it('detects databases like the stock UI', () => {
    expect(isSqlite('plugins/LuckPerms/luckperms-sqlite.db')).toBe(true);
    expect(isSqlite('data.SQLITE3')).toBe(true);
    expect(isSqlite('blob', 'application/vnd.sqlite3')).toBe(true);
    expect(isSqlite('world.dat')).toBe(false);
  });
  it('quotes identifiers so table names cannot break out', () => {
    expect(quoteIdent('a"b')).toBe('"a""b"');
    expect(browseSql('x"; DROP TABLE y; --', 100, 200)).toBe(
      'SELECT * FROM "x""; DROP TABLE y; --" LIMIT 100 OFFSET 200',
    );
    expect(countSql('users')).toBe('SELECT COUNT(*) FROM "users"');
  });
  it('renders cells', () => {
    expect(cellText({ type: 'null' })).toBeNull();
    expect(cellText({ type: 'binary', value: 'ff00', truncated: false })).toBe('0xff00');
  });
});

describe('SqliteViewer', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('lists tables, pages rows and always runs read-only', async () => {
    const bodies: { query: string; read_only: boolean }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (r: Request) => {
        const b = JSON.parse(await r.text());
        bodies.push(b);
        const res = (results: unknown) =>
          new Response(JSON.stringify({ results }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        if (b.query.includes('sqlite_master'))
          return res([
            {
              columns: [col('name'), col('type')],
              rows: [
                [t('players'), t('table')],
                [t('top'), t('view')],
              ],
              rows_affected: 0,
              truncated: false,
            },
          ]);
        if (b.query.startsWith('SELECT COUNT'))
          return res([
            { columns: [col('c', 'INTEGER')], rows: [[t('250')]], rows_affected: 0, truncated: false },
          ]);
        return res([
          {
            columns: [col('name'), col('uuid')],
            rows: [[t('Steve'), { type: 'null' }]],
            rows_affected: 0,
            truncated: false,
          },
        ]);
      }),
    );
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter>
          <SqliteViewer serverId="s1" path="/plugins/x/data.db" />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByText('Steve')).toBeInTheDocument();
    expect(screen.getByText('NULL')).toBeInTheDocument();
    expect(await screen.findByText('Page 1 of 3')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Next page' }));
    await waitFor(() => expect(bodies.some((b) => b.query.endsWith('OFFSET 100'))).toBe(true));
    await userEvent.click(within(screen.getByRole('navigation', { name: 'Tables' })).getByText('top'));
    await waitFor(() => expect(bodies.some((b) => b.query.startsWith('SELECT * FROM "top"'))).toBe(true));
    await userEvent.click(screen.getByRole('button', { name: 'SQL' }));
    await userEvent.click(screen.getByRole('button', { name: 'Run' }));
    await waitFor(() => expect(bodies.length).toBeGreaterThan(5));
    expect(bodies.every((b) => b.read_only === true)).toBe(true);
  });
});
