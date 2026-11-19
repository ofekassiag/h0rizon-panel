import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server, settings, user } from '@/test/fixtures';
import { server as msw } from '@/test/msw';
import { renderApp } from '@/test/render';

interface Sizes {
  name: string;
  size: number;
  children: Sizes[];
  [k: string]: unknown;
}
const sizes = (name: string, size: number, children: string[] = []): Sizes => ({
  name,
  size,
  size_physical: size,
  files_size: 0,
  inaccessible_size: 0,
  other_size: 0,
  other_count: 0,
  truncated: false,
  children: children.map((c) => ({ ...sizes(c, 1), children: [] })),
});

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
    http.get('*/api/client/servers/:id/files/directory-sizes', () =>
      HttpResponse.json({
        directory_sizes: {
          ...sizes('/', 3e9),
          children: [
            sizes('world', 2e9, ['region']),
            sizes('creative_flat', 4e7, ['region']),
            sizes('plugins', 1e8, ['Essentials']),
          ],
        },
      }),
    ),
    http.get('*/api/client/servers/:id/files/contents', ({ request }) => {
      const f = new URL(request.url).searchParams.get('file');
      if (f === '/server.properties') return HttpResponse.text('motd=Hi\nlevel-name=world\n');
      return HttpResponse.json({ errors: ['not found'] }, { status: 404 });
    }),
    http.get('*/api/client/servers/:id/files/list', () =>
      HttpResponse.json({
        is_filesystem_primary: true,
        is_filesystem_writable: true,
        is_filesystem_fast: true,
        uploads: [],
        entries: { total: 0, per_page: 500, page: 1, data: [] },
      }),
    ),
    http.post('*/api/client/servers/:id/files/write', async ({ request }) => {
      writes.push({ file: new URL(request.url).searchParams.get('file') ?? '', body: await request.text() });
      return HttpResponse.json({});
    }),
  );
  return writes;
}

describe('Worlds', () => {
  it('lists worlds and loads another one by setting level-name', async () => {
    const writes = setup();
    renderApp('/servers/a4ed0a21/worlds');
    expect(await screen.findByText('Default: world', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(await screen.findByText('creative_flat')).toBeInTheDocument();
    expect(screen.queryByText('plugins')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Load' }));
    const dlg = await screen.findByRole('dialog', { name: 'Load creative_flat?' });
    await userEvent.click(within(dlg).getByRole('button', { name: 'Load' }));
    await waitFor(() => expect(writes.find((w) => w.file === '/server.properties')).toBeTruthy());
    expect(writes.find((w) => w.file === '/server.properties')?.body).toBe(
      'motd=Hi\nlevel-name=creative_flat\n',
    );
  });

  it('says where an uploaded world came from (its .h0 marker)', async () => {
    setup();
    msw.use(
      http.get('*/api/client/servers/:id/files/directory-sizes', () =>
        HttpResponse.json({
          directory_sizes: {
            ...sizes('/', 3e9),
            children: [sizes('world', 2e9, ['region']), sizes('event_2025', 65e7, ['region', '.h0'])],
          },
        }),
      ),
      http.get('*/api/client/servers/:id/files/contents', ({ request }) => {
        const f = new URL(request.url).searchParams.get('file');
        if (f === '/server.properties') return HttpResponse.text('level-name=world\n');
        if (f === '/event_2025/.h0/world.json')
          return HttpResponse.text('{"source":"event_2025.zip","imported":"2026-11-01T00:00:00Z"}');
        return HttpResponse.json({ errors: ['not found'] }, { status: 404 });
      }),
    );
    renderApp('/servers/a4ed0a21/worlds');
    expect(
      await screen.findByText(/^Imported from event_2025\.zip · 6\d\d(\.\d)? MiB$/, {}, { timeout: 5000 }),
    ).toBeInTheDocument();
  });

  it('checks a new world’s name before writing', async () => {
    const writes = setup();
    renderApp('/servers/a4ed0a21/worlds');
    await userEvent.click(
      (await screen.findAllByRole('button', { name: 'New world' }, { timeout: 5000 }))[0] as HTMLElement,
    );
    const dlg = await screen.findByRole('dialog', { name: 'New world' });
    await userEvent.type(within(dlg).getByRole('textbox', { name: 'Name' }), 'creative_flat');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Create' }));
    expect(await within(dlg).findByText('A folder with that name already exists.')).toBeInTheDocument();
    expect(writes).toHaveLength(0);
  });
});
