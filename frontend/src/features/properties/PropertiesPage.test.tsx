import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DialogHost } from '@/components/ui/Dialog';
import { PropertiesPage } from './PropertiesPage';

const server = {
  uuid: 'srv',
  name: 's',
  is_owner: true,
  is_suspended: false,
  is_transferring: false,
  status: null,
  permissions: [],
};
const FILE = `#Minecraft server properties
difficulty=easy
level-type=minecraft\\:normal
motd=A Minecraft Server
rcon.password=hunter2
server-port=25565
white-list=false
custom-plugin-key=abc
`;

type Call = { method: string; path: string; query: URLSearchParams; body: string };

function mockApi(fileText: () => string | null, onWrite?: (file: string, body: string) => void) {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: Request) => {
      const u = new URL(input.url);
      const c = {
        method: input.method,
        path: u.pathname,
        query: u.searchParams,
        body: input.method === 'GET' ? '' : await input.text(),
      };
      calls.push(c);
      const json = (status: number, body: unknown) =>
        new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
      if (u.pathname === '/api/client/servers/srv') return json(200, { server });
      if (u.pathname.endsWith('/resources')) return json(200, { resources: { state: 'running' } });
      if (u.pathname.endsWith('/files/contents') && u.searchParams.get('file') === '/.h0/active')
        return new Response('survival\n', { status: 200 });
      if (
        u.pathname.endsWith('/files/contents') &&
        /\/server-icon\.png$/.test(u.searchParams.get('file') ?? '')
      )
        return json(404, { errors: ['file not found'] });
      if (u.pathname.endsWith('/files/contents')) {
        const t = fileText();
        return t === null
          ? json(404, { errors: ['file not found'] })
          : new Response(t, { status: 200, headers: { 'Content-Type': 'text/plain' } });
      }
      if (u.pathname.endsWith('/files/write')) {
        onWrite?.(u.searchParams.get('file') ?? '', c.body);
        return json(200, {});
      }
      return json(404, { errors: ['nope'] });
    }),
  );
  return calls;
}

/** Let the server-icon card's request settle so it can't re-render mid-typing. */
async function settled(calls: Call[]) {
  await waitFor(() => expect(calls.some((c) => c.query.get('file') === '/server-icon.png')).toBe(true));
  await new Promise((r) => setTimeout(r, 20));
}

function setup() {
  const router = createMemoryRouter(
    [
      {
        path: '/servers/:id/properties',
        element: (
          <>
            <PropertiesPage />
            <DialogHost />
          </>
        ),
      },
    ],
    { initialEntries: ['/servers/srv/properties'] },
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('PropertiesPage', () => {
  it('renders grouped controls, masks secrets, locks panel-managed keys, lists unknown keys under Advanced', async () => {
    mockApi(() => FILE);
    setup();
    expect(await screen.findByRole('switch', { name: 'Whitelist' })).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('radio', { name: 'easy' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByLabelText('RCON password')).toHaveAttribute('type', 'password');
    expect(screen.getByLabelText('Server port')).toBeDisabled();
    expect(screen.getByRole('heading', { name: 'Advanced' })).toBeInTheDocument();
    expect(screen.getByLabelText('custom-plugin-key')).toHaveValue('abc');
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
  });

  it('saves only the changed line, writes a backup first, and offers a restart', async () => {
    let text = FILE;
    const calls = mockApi(
      () => text,
      (f, b) => {
        if (f === '/server.properties') text = b;
      },
    );
    setup();
    await userEvent.click(await screen.findByRole('switch', { name: 'Whitelist' }));
    expect(screen.getByText('1 unsaved')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await screen.findByText(/Restart the server to apply/);
    const writes = calls.filter((c) => c.path.endsWith('/files/write'));
    expect(writes.map((w) => w.query.get('file'))).toEqual([
      '/server.properties.h0bak',
      '/server.properties',
    ]);
    expect(writes[0]?.body).toBe(FILE);
    expect(writes[1]?.body).toBe(FILE.replace('white-list=false', 'white-list=true'));
  });

  it('blocks invalid numbers and allows discarding', async () => {
    const calls = mockApi(() => FILE.replace('custom-plugin-key=abc', 'max-players=20'));
    setup();
    const input = await screen.findByLabelText('Max players');
    await settled(calls);
    await userEvent.clear(input);
    await userEvent.type(input, '0');
    expect(screen.getByText(/between 1 and 10000/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(screen.getByLabelText('Max players')).toHaveValue('20');
  });

  it('asks before overwriting a file that changed on the server', async () => {
    let text = FILE;
    const calls = mockApi(() => text);
    setup();
    await userEvent.click(await screen.findByRole('switch', { name: 'Whitelist' }));
    text = FILE.replace('difficulty=easy', 'difficulty=hard');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    const dlg = await screen.findByRole('dialog');
    expect(dlg).toHaveTextContent('File changed on the server');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Overwrite' }));
    await waitFor(() => expect(calls.filter((c) => c.path.endsWith('/files/write'))).toHaveLength(2));
    const final = calls.filter((c) => c.path.endsWith('/files/write'))[1]?.body ?? '';
    // merges onto the latest file: keeps the server-side difficulty change, applies ours
    expect(final).toContain('difficulty=hard');
    expect(final).toContain('white-list=true');
  });

  it('explains a missing server.properties', async () => {
    mockApi(() => null);
    setup();
    expect(await screen.findByText(/No server.properties yet/)).toBeInTheDocument();
  });

  it('previews the MOTD with Minecraft colour codes', async () => {
    // file escapes (\u00A7, \n) are decoded by the parser; the preview shows what the game shows
    const calls = mockApi(() => FILE.replace(/^motd=.*$/m, 'motd=\\u00A7aHello \\u00A7lworld\\nline two'));
    setup();
    await settled(calls);
    expect(
      await screen.findByRole('img', { name: 'MOTD preview: Hello world\nline two' }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Message of the day')).toHaveValue('§aHello §lworld\\nline two');
  });

  it('keeps unsaved edits when the file changes on the server meanwhile', async () => {
    let text = FILE.replace('custom-plugin-key=abc', 'max-players=20');
    const calls = mockApi(() => text);
    setup();
    const input = await screen.findByLabelText('Max players');
    await settled(calls);
    await userEvent.clear(input);
    await userEvent.type(input, '50');
    text = text.replace('difficulty=easy', 'difficulty=hard');
    const { focusManager } = await import('@tanstack/react-query');
    focusManager.setFocused(false);
    focusManager.setFocused(true);
    expect(await screen.findByText(/changed on the server while you were editing/)).toBeInTheDocument();
    expect(screen.getByLabelText('Max players')).toHaveValue('50');
    expect(screen.getByRole('radio', { name: 'hard' })).toHaveAttribute('aria-checked', 'true');
    focusManager.setFocused(undefined);
  });

  it("edits the active instance's server.properties on a multi-instance server", async () => {
    const srv = server as typeof server & { startup?: string };
    srv.startup = 'sh .h0/boot.sh';
    try {
      const calls = mockApi(() => FILE);
      setup();
      await userEvent.click(await screen.findByRole('switch', { name: 'Whitelist' }));
      await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
      await waitFor(() => expect(calls.filter((c) => c.path.endsWith('/files/write'))).toHaveLength(2));
      expect(calls.filter((c) => c.path.endsWith('/files/write')).map((c) => c.query.get('file'))).toEqual([
        '/instances/survival/server.properties.h0bak',
        '/instances/survival/server.properties',
      ]);
      const reads = calls.filter((c) => c.path.endsWith('/files/contents')).map((c) => c.query.get('file'));
      expect(reads).not.toContain('/server.properties');
      expect(reads).toContain('/instances/survival/server-icon.png');
    } finally {
      delete srv.startup;
    }
  });
});
