import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server, settings, user } from '@/test/fixtures';
import { server as msw } from '@/test/msw';
import { renderApp } from '@/test/render';

const T = { timeout: 5000 };
const s = server();
const lp = (o: Record<string, unknown>) => ({
  category: 'plugin',
  provider: 'modrinth',
  project_id: 'lp',
  version_id: 'v1',
  version_number: '5.4.141',
  path: 'plugins/LuckPerms.jar',
  title: 'LuckPerms',
  icon_url: null,
  latest_version_number: '5.4.145',
  update: true,
  flag: null,
  server: s.uuid,
  server_name: 'survival-smp',
  instance: null,
  ...o,
});

function setup() {
  msw.use(
    http.get('*/api/settings', () => HttpResponse.json(settings)),
    http.get('*/api/client/account', () => HttpResponse.json({ user })),
    http.get('*/api/announcements', () => HttpResponse.json({ announcements: [] })),
    http.get('*/api/client/servers', () =>
      HttpResponse.json({ servers: { total: 1, per_page: 100, page: 1, data: [s] } }),
    ),
    http.get('*/api/client/servers/:id/h0rizon/market/targets', () => HttpResponse.json({ targets: [] })),
    http.get('*/api/client/h0rizon/market/library', () =>
      HttpResponse.json({ items: [lp({}), lp({ server_name: 'lobby', instance: 'hub' })] }),
    ),
    http.get('*/api/client/h0rizon/market/library/history', () =>
      HttpResponse.json({
        events: [
          {
            id: 3,
            at: new Date().toISOString(),
            server_uuid: s.uuid,
            instance_slug: null,
            action: 'job',
            subject: { kind: 'install', items: [{ title: 'Chunky' }] },
            outcome: 'done',
          },
        ],
      }),
    ),
  );
}

describe('My library', () => {
  it('lists each project once with its servers and update, and shows the history', async () => {
    setup();
    renderApp('/market/library');
    const row = (await screen.findByText('LuckPerms 5.4.141 → 5.4.145', {}, T)).closest(
      '.irow',
    ) as HTMLElement;
    expect(within(row).getByText('Plugin · survival-smp, lobby › hub')).toBeInTheDocument();
    expect(within(row).getByText('Update')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'History' }));
    expect(await screen.findByText('Installed Chunky', {}, T)).toBeInTheDocument();
  });
});
