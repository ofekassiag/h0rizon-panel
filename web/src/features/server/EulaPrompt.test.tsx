import { screen, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { createStore } from 'zustand';
import { resources, server, settings, user } from '@/test/fixtures';
import { server as msw } from '@/test/msw';
import { renderApp } from '@/test/render';
import type { ConsoleState } from './socket';

// The socket after a reload of a server that stopped: Wings sends no console history for an offline server
// (`send_offline_server_logs: false`), so the store has offline stats and no lines.
vi.mock('./socket', async (orig) => {
  const real = await orig<typeof import('./socket')>();
  return {
    ...real,
    useServerSocket: () => {
      const [store] = useState(() =>
        createStore<ConsoleState>(() => ({
          conn: 'live',
          power: 'offline',
          lines: [],
          stats: resources('offline').resources as ConsoleState['stats'],
          samples: [],
          socket: null,
          work: { install: null, transfer: null, restore: null },
          backups: {},
        })),
      );
      return store;
    },
  };
});

const T = { timeout: 5000 };
let eulaReads = 0;

function mockServer(eula: string | null) {
  eulaReads = 0;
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
    http.get('*/api/client/servers/:id/files/contents', ({ request }) => {
      const file = new URL(request.url).searchParams.get('file');
      if (file === '/eula.txt') eulaReads++;
      if (file === '/eula.txt' && eula != null) return new HttpResponse(eula);
      return HttpResponse.json({ errors: ['not found'] }, { status: 404 });
    }),
    http.get('*/api/client/servers/:id/h0rizon/minecraft/status', () =>
      HttpResponse.json({ errors: ['x'] }, { status: 404 }),
    ),
    http.get('*/api/client/servers/:id/h0rizon/minecraft/players/history', () =>
      HttpResponse.json({ errors: ['x'] }, { status: 404 }),
    ),
  );
  return s;
}

describe('EULA prompt', { timeout: 20_000 }, () => {
  it('shows from eula.txt when the console has no history (after a reload)', async () => {
    const s = mockServer('#By changing the setting below to TRUE...\neula=false\n');
    renderApp(`/servers/${s.uuid_short}`);
    expect(await screen.findByText('Accept the Minecraft EULA to start', undefined, T)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Accept and start' })).toBeInTheDocument();
  });

  it('stays hidden when eula.txt already says true', async () => {
    const s = mockServer('eula=true\n');
    renderApp(`/servers/${s.uuid_short}`);
    await screen.findByRole('button', { name: 'Start' }, T);
    await waitFor(() => expect(eulaReads).toBeGreaterThan(0), T);
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText('Accept the Minecraft EULA to start')).toBeNull();
  });
});
