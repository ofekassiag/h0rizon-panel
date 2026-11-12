import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildSearch, FileSearch, highlight, matchLine } from './FileSearch';

describe('file search helpers', () => {
  it('builds the stock-UI request shape', () => {
    expect(buildSearch('/plugins', 'conf', '', true, 100, true)).toEqual({
      root: '/plugins',
      path_filter: { include: ['**/*conf*'], exclude: [], case_insensitive: true },
      size_filter: null,
      content_filter: null,
      match_context: null,
    });
    const b = buildSearch('/', '', 'motd', false, 5, true);
    expect(b.path_filter).toBeNull();
    expect(b.content_filter).toEqual({
      query: 'motd',
      max_search_size: 5,
      include_unmatched: false,
      case_insensitive: false,
    });
    expect(b.match_context).toEqual({ before: 1, after: 1, max_matches: 3 });
    expect(buildSearch('/', '', 'motd', false, 5, false).content_filter).toBeNull();
  });
  it('finds the line of the first match inside a context block', () => {
    expect(
      matchLine({
        start_line: 4,
        end_line: 6,
        content: 'a\nmotd=x\nb',
        matches: [{ start_byte: 2, end_byte: 6 }],
      }),
    ).toBe(5);
    expect(matchLine({ start_line: 1, end_line: 1, content: 'motd', matches: [] })).toBe(1);
  });
  it('highlights by UTF-8 byte offsets', () => {
    expect(highlight('héllo motd=x', [{ start_byte: 7, end_byte: 11 }])).toEqual([
      { text: 'héllo ', hit: false },
      { text: 'motd', hit: true },
      { text: '=x', hit: false },
    ]);
  });
});

describe('FileSearch', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('shows matching files with highlighted lines and opens them', async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (r: Request) => {
        const u = new URL(r.url);
        if (r.method === 'POST') calls.push(await r.text());
        const json = (b: unknown) =>
          new Response(JSON.stringify(b), { status: 200, headers: { 'Content-Type': 'application/json' } });
        if (u.pathname === '/api/settings')
          return json({ server: { max_file_manager_content_search_size: 1024 } });
        return json({
          entries: [
            { name: 'server.properties', directory: false, size: 1200, editable: true },
            { name: 'plugins/x.jar', directory: false, size: 9, editable: false },
          ],
          content_matches: [
            {
              file: 'server.properties',
              truncated: false,
              blocks: [
                {
                  start_line: 3,
                  end_line: 3,
                  content: 'motd=Hello',
                  matches: [{ start_byte: 0, end_byte: 4 }],
                },
              ],
            },
          ],
        });
      }),
    );
    const onOpen = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <FileSearch serverId="srv" dir="/" canReadContent onOpen={onOpen} onClose={() => {}} />
      </QueryClientProvider>,
    );
    await userEvent.type(screen.getByLabelText('File content contains'), 'motd{Enter}');
    const res = await screen.findByText('/server.properties');
    expect(screen.getByText('motd').tagName).toBe('MARK');
    expect(screen.getByText('Line 3', { exact: false })).toBeInTheDocument();
    expect(JSON.parse(calls[0] ?? '{}').content_filter.max_search_size).toBe(1024);
    await userEvent.click(res);
    expect(onOpen).toHaveBeenCalledWith('/server.properties', false);
    await userEvent.click(screen.getByText('/plugins/x.jar'));
    await waitFor(() => expect(onOpen).toHaveBeenLastCalledWith('/plugins', true));
  });
});
