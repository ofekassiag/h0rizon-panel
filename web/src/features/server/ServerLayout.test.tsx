import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server, settings, user } from '@/test/fixtures';
import { server as msw } from '@/test/msw';
import { renderApp } from '@/test/render';

const T = { timeout: 5000 };

describe('ServerLayout dialogs', { timeout: 20_000 }, () => {
  it("a power confirm on a server page shows that server's icon in the tile", async () => {
    const s = server();
    msw.use(
      http.get('*/api/settings', () => HttpResponse.json(settings)),
      http.get('*/api/client/account', () => HttpResponse.json({ user })),
      http.get('*/api/announcements', () => HttpResponse.json({ announcements: [] })),
      http.get('*/api/client/servers', () =>
        HttpResponse.json({ servers: { total: 1, per_page: 100, page: 1, data: [s] } }),
      ),
      http.get('*/api/client/servers/:id', () => HttpResponse.json({ server: s })),
      http.get('*/api/client/servers/:id/announcements', () => HttpResponse.json({ announcements: [] })),
      http.get('*/api/client/servers/:id/websocket', () =>
        HttpResponse.json({ errors: ['x'] }, { status: 403 }),
      ),
      http.get('*/api/client/servers/:id/h0rizon/minecraft/status', () =>
        HttpResponse.json({ errors: ['x'] }, { status: 404 }),
      ),
      http.get('*/api/client/servers/:id/h0rizon/minecraft/players/history', () =>
        HttpResponse.json({ errors: ['x'] }, { status: 404 }),
      ),
    );
    renderApp(`/servers/${s.uuid_short}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Kill' }, T));
    const dialog = await screen.findByRole('dialog', undefined, T);
    // the tile is decorative (alt=""): the dialog title already names the server
    await waitFor(() => expect(dialog.querySelector('.h0d-tile img')).not.toBeNull());
    expect(dialog.querySelector('.h0d-tile img')).toHaveAttribute(
      'src',
      `/api/client/servers/${s.uuid_short}/h0rizon/minecraft/icon`,
    );
    expect(dialog.querySelector('.h0d-tile img')).toHaveAttribute('alt', '');
  });
});
