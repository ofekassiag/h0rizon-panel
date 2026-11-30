import { screen, waitFor, within } from '@testing-library/react';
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
    const card = (await screen.findByRole('link', { name: 'LuckPerms' }, T)).closest(
      'article',
    ) as HTMLElement;
    expect(within(card).getByText('5.4.141 → 5.4.145')).toBeInTheDocument();
    expect(within(card).getByText('Plugin')).toBeInTheDocument();
    expect(within(card).getByText('survival-smp')).toBeInTheDocument();
    expect(within(card).getByText('lobby › hub')).toBeInTheDocument();
    expect(within(card).getByText('Update ready')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'History' }));
    expect(await screen.findByText('Installed Chunky', {}, T)).toBeInTheDocument();
  });
});

describe('Publish preset', () => {
  it('captures the server, then creates the preset and submits it for review', async () => {
    setup();
    const calls: { path: string; body: unknown }[] = [];
    msw.use(
      http.get('*/api/client/servers/:id/h0rizon/market/targets', () =>
        HttpResponse.json({
          targets: [
            {
              instance: null,
              name: 'survival-smp',
              root: '/',
              software: 'paper',
              version: '1.21.4',
              active: true,
            },
          ],
        }),
      ),
      http.post('*/api/client/servers/:id/h0rizon/market/presets/capture', async ({ request }) => {
        calls.push({ path: 'capture', body: await request.json() });
        return HttpResponse.json({
          manifest: { schema: 'h0preset/1', components: [{ id: 'LuckPerms', title: 'LuckPerms' }] },
          secrets: [{ path: 'server.properties', hint: 'rcon.password' }],
          unmatched: [],
        });
      }),
      http.post('*/api/client/h0rizon/market/presets', async ({ request }) => {
        calls.push({ path: 'create', body: await request.json() });
        return HttpResponse.json({ preset: { id: 'p1', slug: 'my-smp', name: 'My SMP' } }, { status: 201 });
      }),
      http.post('*/api/client/h0rizon/market/presets/p1/submit', () =>
        HttpResponse.json({ preset: { id: 'p1', slug: 'my-smp', name: 'My SMP', status: 'pending' } }),
      ),
    );
    renderApp('/market/library');
    // Publish preset lives in the For <server> menu (D-046 market bar); it needs the install target loaded
    await waitFor(
      () =>
        expect(screen.getByRole('button', { name: /change where to install/ })).not.toHaveTextContent(
          /Loading|No server/,
        ),
      T,
    );
    await userEvent.click(screen.getByRole('button', { name: /change where to install/ }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Publish preset' }));
    const d = await screen.findByRole('dialog', { name: 'Publish preset' });
    await userEvent.type(within(d).getByLabelText('Name'), 'My SMP');
    await userEvent.click(within(d).getByRole('button', { name: 'Continue' }));
    expect(await within(d).findByText(/1 · LuckPerms/, {}, T)).toBeInTheDocument();
    expect(within(d).getByText('Removed for safety')).toBeInTheDocument();
    await userEvent.click(within(d).getByRole('button', { name: 'Continue' }));
    await userEvent.click(within(d).getByRole('button', { name: 'Submit for review' }));
    expect(await within(d).findByText('Pending review', {}, T)).toBeInTheDocument();
    expect(calls.find((c) => c.path === 'create')?.body).toMatchObject({
      name: 'My SMP',
      kind: 'preset',
      visibility: 'public',
      version: '1.0.0',
      manifest: { schema: 'h0preset/1' },
    });
  });
});
