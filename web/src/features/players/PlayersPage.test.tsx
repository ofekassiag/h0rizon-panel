import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server, settings, user } from '@/test/fixtures';
import { server as msw } from '@/test/msw';
import { renderApp } from '@/test/render';

const FILES: Record<string, string> = {
  '/whitelist.json': JSON.stringify([{ name: 'Steve', uuid: '069a79f4-44e9-4726-a5be-fca90e38aaf5' }]),
  '/ops.json': JSON.stringify([{ name: 'Steve', uuid: '069a79f4-44e9-4726-a5be-fca90e38aaf5', level: 4 }]),
  '/banned-players.json': '[]',
  '/usercache.json': JSON.stringify([
    { name: 'Steve', uuid: '069a79f4-44e9-4726-a5be-fca90e38aaf5', expiresOn: '2026-12-10 12:00:00 +0000' },
    { name: 'Alex_02', uuid: 'ec561538-f3fd-461d-aff5-086b22154bce', expiresOn: '2026-12-01 12:00:00 +0000' },
  ]),
  '/server.properties': 'white-list=true\nmax-players=20\nlevel-name=world\n',
  '/world/stats/069a79f4-44e9-4726-a5be-fca90e38aaf5.json':
    '{"stats":{"minecraft:custom":{"minecraft:play_time":22464000}}}',
};

function setup() {
  const writes: { file: string; body: string }[] = [];
  msw.use(
    http.get('*/api/settings', () => HttpResponse.json(settings)),
    http.get('*/api/client/account', () => HttpResponse.json({ user })),
    http.get('*/api/announcements', () => HttpResponse.json({ announcements: [] })),
    http.get('*/api/client/servers', () =>
      HttpResponse.json({ servers: { total: 1, per_page: 100, page: 1, data: [server()] } }),
    ),
    http.get('*/api/client/servers/:id', () => HttpResponse.json({ server: server() })),
    http.get('*/api/client/servers/:id/announcements', () => HttpResponse.json({ announcements: [] })),
    http.get('*/api/client/servers/:id/files/contents', ({ request }) => {
      const f = new URL(request.url).searchParams.get('file') ?? '';
      return f in FILES
        ? HttpResponse.text(FILES[f])
        : HttpResponse.json({ errors: ['not found'] }, { status: 404 });
    }),
    http.get('*/api/client/servers/:id/files/list', () =>
      HttpResponse.json({
        is_filesystem_primary: true,
        is_filesystem_writable: true,
        is_filesystem_fast: true,
        uploads: [],
        entries: {
          total: 1,
          per_page: 500,
          page: 1,
          data: [
            {
              name: '069a79f4-44e9-4726-a5be-fca90e38aaf5.json',
              directory: false,
              file: true,
              size: 10,
              size_physical: 10,
              mode: '',
              mode_bits: '',
              editable: true,
              inner_editable: false,
              symlink: false,
              virtual: false,
              mime: '',
              created: '2026-03-12T10:00:00Z',
              modified: '2026-11-01T00:00:00Z',
            },
          ],
        },
      }),
    ),
    http.get('*/api/client/h0rizon/minecraft/profiles/:name', ({ params }) =>
      HttpResponse.json({ uuid: '853c80ef-3c37-49fd-aa49-938b674adae6', name: params.name }),
    ),
    http.post('*/api/client/servers/:id/files/write', async ({ request }) => {
      writes.push({ file: new URL(request.url).searchParams.get('file') ?? '', body: await request.text() });
      return HttpResponse.json({});
    }),
  );
  return writes;
}

describe('Players', () => {
  it('lists the whitelist with play time and the selected player', async () => {
    setup();
    renderApp('/servers/a4ed0a21/players');
    await userEvent.click(await screen.findByRole('tab', { name: /Whitelist/ }, { timeout: 5000 }));
    expect((await screen.findAllByText('312 h')).length).toBe(2);
    expect(screen.getByText('Operator · level 4')).toBeInTheDocument();
    expect(screen.getByText('12 March 2026')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: /Everyone/ }));
    expect(await screen.findByRole('button', { name: 'Alex_02' })).toBeInTheDocument();
  });

  it('adds to the whitelist by editing the file while the server is stopped', async () => {
    const writes = setup();
    renderApp('/servers/a4ed0a21/players');
    await userEvent.click(await screen.findByRole('button', { name: 'Add to whitelist' }, { timeout: 5000 }));
    await userEvent.type(await screen.findByRole('textbox', { name: 'Player name' }), 'Notch{Enter}');
    await waitFor(() => expect(writes.find((w) => w.file === '/whitelist.json')).toBeTruthy());
    const list = JSON.parse(writes.find((w) => w.file === '/whitelist.json')?.body ?? '[]');
    expect(list.map((x: { name: string }) => x.name)).toEqual(['Steve', 'Notch']);
  });

  it('bans a player with a reason after a confirm', async () => {
    const writes = setup();
    renderApp('/servers/a4ed0a21/players');
    await userEvent.click(await screen.findByRole('tab', { name: /Everyone/ }, { timeout: 5000 }));
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for Alex_02' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Ban…' }));
    const dlg = await screen.findByRole('dialog', { name: 'Ban Alex_02?' });
    await userEvent.type(within(dlg).getByRole('textbox', { name: 'Reason' }), 'Griefing');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Ban' }));
    await waitFor(() => expect(writes.find((w) => w.file === '/banned-players.json')).toBeTruthy());
    expect(JSON.parse(writes.find((w) => w.file === '/banned-players.json')?.body ?? '[]')[0]).toMatchObject({
      name: 'Alex_02',
      reason: 'Griefing',
      uuid: 'ec561538-f3fd-461d-aff5-086b22154bce',
    });
  });
});
