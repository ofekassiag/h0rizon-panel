import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server, settings, user } from '@/test/fixtures';
import { server as msw } from '@/test/msw';
import { renderApp } from '@/test/render';

const T = { timeout: 5000 };
const ROWS = [
  {
    event: 'server:power.restart',
    data: { action: 'restart' },
    is_api: false,
    is_schedule: false,
    created: '2026-11-16T10:00:00Z',
    user: { uuid: 'u1', username: 'alex', avatar: null, totp_enabled: false, created: '' },
    ip: '1.2.3.4',
  },
  {
    event: 'server:file.write',
    data: { file: '/server.properties', revision_id: 'r' },
    is_api: true,
    is_schedule: false,
    created: '2026-11-16T09:00:00Z',
    user: { uuid: 'u2', username: 'sam', avatar: null, totp_enabled: false, created: '' },
  },
  {
    event: 'server:backup.create',
    data: { name: 'nightly' },
    is_api: false,
    is_schedule: true,
    created: '2026-11-16T04:00:00Z',
    user: null,
  },
];

function setup() {
  const seen: URL[] = [];
  msw.use(
    http.get('*/api/settings', () => HttpResponse.json(settings)),
    http.get('*/api/client/account', () => HttpResponse.json({ user })),
    http.get('*/api/announcements', () => HttpResponse.json({ announcements: [] })),
    http.get('*/api/client/servers', () =>
      HttpResponse.json({ servers: { total: 1, per_page: 100, page: 1, data: [server()] } }),
    ),
    http.get('*/api/client/servers/:id', () => HttpResponse.json({ server: server() })),
    http.get('*/api/client/servers/:id/announcements', () => HttpResponse.json({ announcements: [] })),
    http.get('*/api/client/servers/:id/websocket', () =>
      HttpResponse.json({ errors: ['x'] }, { status: 403 }),
    ),
    http.get('*/api/client/servers/:id/h0rizon/minecraft/status', () =>
      HttpResponse.json({ errors: ['x'] }, { status: 404 }),
    ),
    http.get('*/api/client/servers/:id/activity', ({ request }) => {
      const u = new URL(request.url);
      seen.push(u);
      const who = u.searchParams.get('user');
      const data = who ? ROWS.filter((r) => r.user?.uuid === who) : ROWS;
      return HttpResponse.json({ activities: { total: data.length, per_page: 25, page: 1, data } });
    }),
  );
  return seen;
}

describe('Server activity', { timeout: 20_000 }, () => {
  it('lists events with who did them and the detail', async () => {
    setup();
    renderApp('/servers/a4ed0a21/activity');
    expect(await screen.findByText('Power: restart', {}, T)).toBeInTheDocument();
    expect(screen.getByText('alex')).toBeInTheDocument();
    expect(screen.getByText('API')).toBeInTheDocument();
    expect(screen.getByText('Schedule')).toBeInTheDocument();
    expect(screen.getByText('/server.properties')).toBeInTheDocument();
    expect(screen.getByText('3 of 3 events')).toBeInTheDocument();
  });

  it('filters by type on the page and by person on the server', async () => {
    const seen = setup();
    renderApp('/servers/a4ed0a21/activity');
    await screen.findByText('Power: restart', {}, T);
    await userEvent.click(screen.getByRole('button', { name: /^Type/ }));
    await userEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Backups' }));
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByText('Power: restart')).not.toBeInTheDocument(), T);
    expect(screen.getByText('Backup created')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^Type/ }));
    await userEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Backups' }));
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByRole('button', { name: /^Person/ }));
    await userEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'sam' }));
    await waitFor(() => expect(seen.some((u) => u.searchParams.get('user') === 'u2')).toBe(true), T);
    await waitFor(() => expect(screen.queryByText('alex')).not.toBeInTheDocument(), T);
  });

  it('searches on the server after typing stops', async () => {
    const seen = setup();
    renderApp('/servers/a4ed0a21/activity');
    await screen.findByText('Power: restart', {}, T);
    await userEvent.type(screen.getByRole('textbox', { name: 'Search events' }), 'power');
    await waitFor(() => expect(seen.some((u) => u.searchParams.get('search') === 'power')).toBe(true), T);
  });
});
