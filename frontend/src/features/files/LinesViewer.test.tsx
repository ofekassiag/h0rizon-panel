import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import LinesViewer, { PAGE_LINES, pageStart } from './LinesViewer';

describe('line paging', () => {
  it('finds the page for a line', () => {
    expect(pageStart(1)).toBe(1);
    expect(pageStart(PAGE_LINES)).toBe(1);
    expect(pageStart(PAGE_LINES + 1)).toBe(PAGE_LINES + 1);
    expect(pageStart(1234)).toBe(1001);
    expect(pageStart(0)).toBe(1);
  });
});

describe('LinesViewer', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('pages through a large file and jumps to a line', async () => {
    const asked: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (r: Request) => {
        const q = new URL(r.url).searchParams;
        const s = Number(q.get('start_line'));
        asked.push(`${q.get('file')} ${s}-${q.get('end_line')}`);
        const eof = s > 1000;
        const content = eof
          ? 'last line\n'
          : Array.from({ length: PAGE_LINES }, (_, i) => `line ${s + i}`).join('\n');
        return new Response(JSON.stringify({ start_line: s, end_line: s + 1, content, eof }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }),
    );
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter>
          <LinesViewer serverId="s1" path="/logs/latest.log" />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByText('line 1')).toBeInTheDocument();
    expect(screen.getByText('Lines 1–500')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Next lines' }));
    expect(await screen.findByText('line 501')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Go to line'), '1200{Enter}');
    expect(await screen.findByText('last line')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next lines' })).toBeDisabled();
    await waitFor(() =>
      expect(asked).toEqual([
        '/logs/latest.log 1-500',
        '/logs/latest.log 501-1000',
        '/logs/latest.log 1001-1500',
      ]),
    );
  });
});
