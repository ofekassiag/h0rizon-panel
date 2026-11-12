import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DialogHost } from '@/components/ui/Dialog';
import {
  ConsolePage,
  clampFont,
  consoleText,
  EULA_LINE,
  expandSnippet,
  filterLines,
  JAVA_LINE,
  openConsolePopout,
  PopoutConsole,
  requiredJava,
} from './ConsolePage';

const snippets = [
  { uuid: 's1', name: 'hello', command: 'say hello world!', eggs: [] },
  { uuid: 's2', name: 'heal', command: 'effect give @a instant_health', eggs: [] },
];

function mockApi(state = 'running') {
  const calls: { method: string; path: string; body: string }[] = [];
  const server = {
    uuid: 'srv',
    uuid_short: 'srv',
    name: 'Survival',
    description: '',
    is_owner: true,
    is_suspended: false,
    is_transferring: false,
    status: null,
    permissions: [],
    egg: { uuid: 'egg1', name: 'Paper' },
    node_name: 'node1',
    limits: { memory: 1024, disk: 0, cpu: 0, swap: 0 },
    feature_limits: { backups: 0, databases: 0, allocations: 1, schedules: 0 },
    allocation: null,
    image: 'img',
    sftp_host: 'h',
    sftp_port: 2022,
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
      if (u.pathname.endsWith('/resources'))
        return json(200, {
          resources: {
            state,
            cpu_absolute: 1,
            memory_bytes: 1,
            memory_limit_bytes: 2,
            disk_bytes: 1,
            network: { rx_bytes: 0, tx_bytes: 0 },
            uptime: 1000,
          },
        });
      if (u.pathname === '/api/client/servers/eggs/egg1/command-snippets')
        return json(200, { command_snippets: snippets });
      if (u.pathname.endsWith('/activity'))
        return json(200, {
          activities: {
            total: 1,
            per_page: 30,
            page: 1,
            data: [
              {
                user: { username: 'alex' },
                is_api: false,
                event: 'server:console.command',
                data: { command: 'whitelist add Steve' },
                created: '2026-11-09T10:00:00Z',
              },
            ],
          },
        });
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
        path: '/servers/:id',
        element: (
          <>
            <ConsolePage />
            <DialogHost />
          </>
        ),
      },
    ],
    { initialEntries: ['/servers/srv'] },
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('console helpers', () => {
  it('expands !snippets case-insensitively', () => {
    expect(expandSnippet('!hello', snippets)).toBe('say hello world!');
    expect(expandSnippet('!HELLO ', snippets)).toBe('say hello world!');
    expect(expandSnippet('!nope', snippets)).toBeNull();
    expect(expandSnippet('say !hello', snippets)).toBeNull();
  });
  it('recognises unsupported Java and the version needed', () => {
    const line =
      'java.lang.UnsupportedClassVersionError: io/papermc/paperclip/Main has been compiled by a more recent version of the Java Runtime (class file version 65.0), this version of the Java Runtime only recognizes class file versions up to 61.0';
    expect(JAVA_LINE.test(line)).toBe(true);
    expect(requiredJava([line])).toBe(21);
    expect(
      requiredJava(['*** Please update: this server requires running the server with Java 25 or newer']),
    ).toBe(25);
    expect(JAVA_LINE.test('Done (3.2s)!')).toBe(false);
  });
  it('recognises the Minecraft EULA message', () => {
    expect(
      EULA_LINE.test(
        '[ServerMain/INFO]: You need to agree to the EULA in order to run the server. Go to eula.txt for more info.',
      ),
    ).toBe(true);
    expect(EULA_LINE.test('Done (3.2s)!')).toBe(false);
  });
});

describe('Console composer', () => {
  it('suggests snippets after ! and pastes the command on Enter (second Enter sends)', async () => {
    const calls = mockApi();
    setup();
    const input = await screen.findByLabelText('Console command');
    await waitFor(() => expect(input).toBeEnabled());
    await userEvent.type(input, '!he');
    const list = await screen.findByRole('listbox', { name: 'Command snippets' });
    expect(within(list).getAllByRole('option')).toHaveLength(2);
    await userEvent.type(input, 'llo{Enter}');
    expect(input).toHaveValue('say hello world!');
    await userEvent.type(input, '{Enter}');
    // no socket in tests → REST fallback
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/command'))).toBe(true));
    expect(JSON.parse(calls.find((c) => c.path.endsWith('/command'))?.body ?? '{}')).toEqual({
      command: 'say hello world!',
    });
  });

  it('prepends the command prefix', async () => {
    const calls = mockApi();
    setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Set a command prefix' }));
    await userEvent.type(screen.getByLabelText('Command prefix'), 'say ');
    const input = screen.getByLabelText('Console command');
    await waitFor(() => expect(input).toBeEnabled());
    await userEvent.type(input, 'hi{Enter}');
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/command'))).toBe(true));
    expect(JSON.parse(calls.find((c) => c.path.endsWith('/command'))?.body ?? '{}')).toEqual({
      command: 'say hi',
    });
  });

  it('asks before killing', async () => {
    const calls = mockApi();
    setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Kill' }));
    const dlg = await screen.findByRole('dialog');
    expect(dlg).toHaveTextContent(/corrupt/);
    await userEvent.click(within(dlg).getByRole('button', { name: 'Cancel' }));
    expect(calls.some((c) => c.path.endsWith('/power'))).toBe(false);
  });

  it('shows command history from the activity log and re-sends', async () => {
    const calls = mockApi();
    setup();
    await userEvent.click(await screen.findByRole('button', { name: /Commands/ }));
    const h = await screen.findByRole('region', { name: 'Command history' });
    expect(await within(h).findByText('whitelist add Steve')).toBeInTheDocument();
    expect(calls.find((c) => c.path.endsWith('/activity'))).toBeTruthy();
    await userEvent.click(within(h).getByRole('button', { name: 'Send again' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/command'))).toBe(true));
    expect(JSON.parse(calls.find((c) => c.path.endsWith('/command'))?.body ?? '{}')).toEqual({
      command: 'whitelist add Steve',
    });
  });
});

describe('console font size', () => {
  it('stays within 10–20 px', () => {
    expect(clampFont(4)).toBe(10);
    expect(clampFont(13.6)).toBe(14);
    expect(clampFont(99)).toBe(20);
  });
});

describe('console filter', () => {
  it('matches the visible text case-insensitively, ignoring colour codes', () => {
    const lines = [
      { id: 1, text: '\x1b[32mSteve joined the game' },
      { id: 2, text: 'Alex left the game' },
      { id: 3, text: '[Server] Saving...' },
    ];
    expect(filterLines(lines, 'GAME').map((l) => l.id)).toEqual([1, 2]);
    expect(filterLines(lines, '32m')).toEqual([]);
    expect(filterLines(lines, '  ')).toBe(lines);
  });
});

describe('saving the console log', () => {
  it('strips ANSI colours and keeps one line per entry', () => {
    expect(
      consoleText([
        { id: 1, text: '\x1b[33m[WARN]\x1b[0m low memory' },
        { id: 2, text: 'Done (3.2s)!', sys: false },
      ]),
    ).toBe('[WARN] low memory\nDone (3.2s)!\n');
  });
});

describe('pop-out console', () => {
  it('opens one named popup window per server', () => {
    const open = vi.fn(() => ({ focus: vi.fn() }));
    vi.stubGlobal('open', open);
    openConsolePopout('srv');
    expect(open).toHaveBeenCalledWith('/popout/srv', 'h0-console-srv', 'popup,width=960,height=640');
  });
  it('shows the log, power buttons and command box without the app chrome', async () => {
    mockApi();
    const router = createMemoryRouter([{ path: '/popout/:id', element: <PopoutConsole /> }], {
      initialEntries: ['/popout/srv'],
    });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    expect(await screen.findByRole('log', { name: 'Server console output' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Stop/ })).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe('Survival · console'));
    expect(screen.queryByRole('button', { name: /Pop out/ })).toBeNull();
  });
});
