import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DialogHost } from '@/components/ui/Dialog';
import { PlayersPage } from './PlayersPage';

const server = {
  uuid: 'srv',
  name: 's',
  is_owner: true,
  is_suspended: false,
  is_transferring: false,
  status: null,
  permissions: [],
};
const FILES: Record<string, string> = {
  '/whitelist.json': '[{"uuid":"u1","name":"Steve"},{"uuid":"u2","name":"Alex"}]',
  '/ops.json': '[{"uuid":"u1","name":"Steve","level":4,"bypassesPlayerLimit":false}]',
  '/banned-players.json':
    '[{"uuid":"u3","name":"Griefer","created":"x","source":"Server","expires":"forever","reason":"grief"}]',
  '/banned-ips.json': '[]',
  '/server.properties': 'white-list=false\n',
};

function mockApi(state = 'offline', ext = false) {
  const writes: { file: string; body: string }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: Request) => {
      const u = new URL(input.url);
      const json = (status: number, body: unknown) =>
        new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
      if (u.pathname === '/api/client/servers/srv') return json(200, { server });
      if (ext && u.pathname.startsWith('/api/client/h0rizon/minecraft/profiles/')) {
        const name = decodeURIComponent(u.pathname.split('/').pop() ?? '');
        if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) return json(400, { errors: ['invalid minecraft username'] });
        if (name === 'Nobody123') return json(404, { errors: ['no Minecraft account with that name'] });
        return json(200, { uuid: '069a79f4-44e9-4726-a5be-fca90e38aaf5', name: 'Notch' });
      }
      if (u.pathname.endsWith('/resources')) return json(200, { resources: { state } });
      if (u.pathname.endsWith('/files/contents')) {
        const f = u.searchParams.get('file') ?? '';
        return f in FILES ? new Response(FILES[f], { status: 200 }) : json(404, { errors: ['not found'] });
      }
      if (u.pathname.endsWith('/files/write')) {
        writes.push({ file: u.searchParams.get('file') ?? '', body: await input.text() });
        return json(200, {});
      }
      return json(404, {});
    }),
  );
  return writes;
}

function setup() {
  const router = createMemoryRouter(
    [
      {
        path: '/servers/:id/players',
        element: (
          <>
            <PlayersPage />
            <DialogHost />
          </>
        ),
      },
    ],
    {
      initialEntries: ['/servers/srv/players'],
    },
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('PlayersPage (server stopped)', () => {
  it('shows counts per tab and that nobody is online', async () => {
    mockApi();
    setup();
    expect(await screen.findByText(/nobody is online/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('tab', { name: /Whitelist/ })).toHaveTextContent('2'));
    expect(screen.getByRole('tab', { name: /Operators/ })).toHaveTextContent('1');
    expect(screen.getByRole('tab', { name: /Banned/ })).toHaveTextContent('1');
  });

  it('whitelist: warns when off, disables adding, removes by editing the file', async () => {
    const writes = mockApi();
    setup();
    await userEvent.click(await screen.findByRole('tab', { name: /Whitelist/ }));
    expect(await screen.findByText(/whitelist is off/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Add player/ })).toBeDisabled();
    await userEvent.click(await screen.findByRole('button', { name: 'Remove Steve from whitelist' }));
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]?.file).toBe('/whitelist.json');
    expect(JSON.parse(writes[0]?.body ?? '[]')).toEqual([{ uuid: 'u2', name: 'Alex' }]);
  });

  it('operators: changes level offline by editing ops.json', async () => {
    const writes = mockApi();
    setup();
    await userEvent.click(await screen.findByRole('tab', { name: /Operators/ }));
    const group = await screen.findByRole('radiogroup', { name: 'Operator level for Steve' });
    await userEvent.click(group.querySelectorAll('button')[1] as HTMLElement);
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(JSON.parse(writes[0]?.body ?? '[]')[0]).toMatchObject({ name: 'Steve', level: 2 });
  });

  it('banned: unbans offline by editing banned-players.json', async () => {
    const writes = mockApi();
    setup();
    await userEvent.click(await screen.findByRole('tab', { name: /Banned/ }));
    expect(await screen.findByText(/grief · by Server/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Unban' }));
    await waitFor(() => expect(writes[0]?.file).toBe('/banned-players.json'));
    expect(JSON.parse(writes[0]?.body ?? '{}')).toEqual([]);
  });
});

describe('PlayersPage with the H0rizon extension (server stopped)', () => {
  it('adds an operator offline by looking up the UUID and writing ops.json', async () => {
    const writes = mockApi('offline', true);
    setup();
    await userEvent.click(await screen.findByRole('tab', { name: /Operators/ }));
    const add = await screen.findByRole('button', { name: /Add operator/ });
    await waitFor(() => expect(add).toBeEnabled());
    expect(screen.getByText(/written to the files and apply on the next start/)).toBeInTheDocument();
    await userEvent.click(add);
    await userEvent.type(await screen.findByLabelText('Player name'), 'notch{Enter}');
    await waitFor(() => expect(writes.some((w) => w.file === '/ops.json')).toBe(true));
    const ops = JSON.parse(writes.find((w) => w.file === '/ops.json')?.body ?? '[]');
    expect(ops.at(-1)).toEqual({
      uuid: '069a79f4-44e9-4726-a5be-fca90e38aaf5',
      name: 'Notch',
      level: 4,
      bypassesPlayerLimit: false,
    });
  });

  it('keeps adds disabled while stopped when the extension is missing', async () => {
    mockApi('offline', false);
    setup();
    await userEvent.click(await screen.findByRole('tab', { name: /Whitelist/ }));
    expect(await screen.findByRole('button', { name: /Add player/ })).toBeDisabled();
  });

  it('reports unknown accounts without writing anything', async () => {
    const writes = mockApi('offline', true);
    setup();
    await userEvent.click(await screen.findByRole('tab', { name: /Whitelist/ }));
    const add = await screen.findByRole('button', { name: /Add player/ });
    await waitFor(() => expect(add).toBeEnabled());
    await userEvent.click(add);
    await userEvent.type(await screen.findByLabelText('Player name'), 'Nobody123{Enter}');
    const { useToasts } = await import('@/stores/toast');
    await waitFor(() =>
      expect(
        useToasts
          .getState()
          .toasts.map((t) => t.text)
          .join(),
      ).toMatch(/No Minecraft account is called Nobody123/),
    );
    expect(writes).toHaveLength(0);
  });

  it('whitelists a returning player while stopped using usercache.json (no extension)', async () => {
    FILES['/usercache.json'] =
      '[{"name":"Herobrine","uuid":"8667ba71-b85a-4004-af54-457a9734eed7","expiresOn":"2026-12-01 00:00:00 +0000"}]';
    try {
      const writes = mockApi('offline', false);
      setup();
      await userEvent.click(await screen.findByRole('tab', { name: /Whitelist/ }));
      const add = await screen.findByRole('button', { name: /Add player/ });
      await waitFor(() => expect(add).toBeEnabled());
      await userEvent.click(add);
      await userEvent.type(await screen.findByLabelText('Player name'), 'herobrine{Enter}');
      await waitFor(() => expect(writes.some((w) => w.file === '/whitelist.json')).toBe(true));
      expect(JSON.parse(writes.find((w) => w.file === '/whitelist.json')?.body ?? '[]').at(-1)).toEqual({
        uuid: '8667ba71-b85a-4004-af54-457a9734eed7',
        name: 'Herobrine',
      });
    } finally {
      delete FILES['/usercache.json'];
    }
  });
});
