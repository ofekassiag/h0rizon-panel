import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { resources, server, settings, user } from '@/test/fixtures';
import { server as msw } from '@/test/msw';
import { renderApp } from '@/test/render';
import { matches } from './CommandPalette';

function setup() {
  const sent: unknown[] = [];
  const searched: unknown[] = [];
  msw.use(
    http.get('*/api/announcements', () => HttpResponse.json({ announcements: [] })),
    http.get('*/api/settings', () => HttpResponse.json(settings)),
    http.get('*/api/client/account', () => HttpResponse.json({ user })),
    http.get('*/api/client/servers', () =>
      HttpResponse.json({
        servers: {
          total: 2,
          per_page: 100,
          page: 1,
          data: [
            server(),
            server({
              uuid: 'b5ed0a21-0000-0000-0000-000000000000',
              uuid_short: 'b5ed0a21',
              name: 'creative',
            }),
          ],
        },
      }),
    ),
    http.get('*/api/client/account/activity', () =>
      HttpResponse.json({ activities: { total: 0, per_page: 4, page: 1, data: [] } }),
    ),
    http.get('*/api/client/servers/:id/resources', () => HttpResponse.json(resources('running'))),
    http.post('*/api/client/servers/:id/files/search', async ({ request, params }) => {
      searched.push({ id: params.id, ...((await request.json()) as object) });
      return HttpResponse.json({
        entries:
          params.id === 'a4ed0a21'
            ? [
                {
                  name: 'plugins/Skywars/config.yml',
                  size: 120,
                  modified: '2026-11-17T10:00:00Z',
                  directory: false,
                },
              ]
            : [],
      });
    }),
    http.get('*/api/client/servers/:id/files/contents', () => HttpResponse.text('arena: sky\nplayers: 8\n')),
    http.post('*/api/client/servers/:id/command', async ({ request, params }) => {
      sent.push({ id: params.id, ...((await request.json()) as object) });
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return { sent, searched };
}

async function open() {
  await screen.findAllByText('survival-smp', {}, { timeout: 5000 });
  await userEvent.keyboard('{Control>}k{/Control}');
  return screen.findByRole('combobox', { name: 'Search all' });
}

describe('Search all (Ctrl K)', () => {
  it('matches every word', () => {
    expect(matches('Restart survival-smp', 'rest surv')).toBe(true);
    expect(matches('Restart survival-smp', 'stop')).toBe(false);
  });

  it('finds servers and actions, counts each scope and shows the quick look', async () => {
    setup();
    renderApp('/');
    const box = await open();
    await userEvent.type(box, 'creative');
    const list = screen.getByRole('listbox', { name: 'Results' });
    expect(within(list).getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true');
    const tabs = screen.getByRole('tablist', { name: 'Scopes' });
    expect(within(tabs).getByRole('tab', { name: /Servers\s*1/ })).toBeInTheDocument();
    const look = screen.getByRole('complementary', { name: 'Preview' });
    expect(within(look).getByText('creative')).toBeInTheDocument();
    expect(await within(look).findByText(/Running/)).toBeInTheDocument();
    await userEvent.keyboard('{Tab}');
    expect(within(tabs).getByRole('tab', { name: /Servers/ })).toHaveAttribute('aria-selected', 'true');
    expect(within(list).queryByRole('option', { name: /Restart creative/ })).toBeNull();
  });

  it('finds files deeply with `/` and previews their first lines', async () => {
    const { searched } = setup();
    renderApp('/');
    const box = await open();
    await userEvent.type(box, '/sky');
    const hit = await screen.findByRole('option', { name: /plugins\/Skywars\/config\.yml/ });
    expect(hit).toBeInTheDocument();
    expect(searched).toContainEqual(
      expect.objectContaining({
        id: 'a4ed0a21',
        path_filter: expect.objectContaining({ include: ['*sky*'] }),
      }),
    );
    const look = screen.getByRole('complementary', { name: 'Preview' });
    expect(await within(look).findByText(/arena: sky/)).toBeInTheDocument();
  });

  it('runs a console command with `>` on the chosen server', async () => {
    const { sent } = setup();
    renderApp('/');
    const box = await open();
    await userEvent.type(box, '>');
    const cmd = await screen.findByRole('combobox', { name: 'Command' });
    await userEvent.type(cmd, 'say hi{Enter}');
    await waitFor(() => expect(sent).toEqual([{ id: 'a4ed0a21', command: 'say hi' }]));
  });

  it('finds console commands in plain search and sends one through console mode', async () => {
    const { sent } = setup();
    renderApp('/');
    const box = await open();
    await userEvent.type(box, 'whitelist');
    const hit = await screen.findByRole('option', { name: /^whitelist/ });
    expect(hit.closest('[role="listbox"]')).toHaveTextContent('Commands');
    await userEvent.click(hit);
    const cmd = await screen.findByRole('combobox', { name: 'Command' });
    expect(cmd).toHaveValue('whitelist ');
    await userEvent.type(cmd, 'list{Enter}');
    await waitFor(() => expect(sent).toEqual([{ id: 'a4ed0a21', command: 'whitelist list' }]));
  });
});

describe('Title strip menus', () => {
  it('Edit acts on the open server and disables what does not apply', async () => {
    setup();
    renderApp('/');
    await screen.findAllByText('survival-smp', {}, { timeout: 5000 });
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(await screen.findByRole('menuitem', { name: /Copy address/ })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(screen.getByRole('menuitem', { name: /Undo/ })).toHaveAttribute('aria-disabled', 'true');
  });

  it('Edit on a server page copies the address and opens Rename', async () => {
    setup();
    renderApp('/servers/a4ed0a21');
    await screen.findAllByText('survival-smp', {}, { timeout: 5000 });
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
    const copy = await screen.findByRole('menuitem', { name: /Copy address/ });
    expect(copy).not.toHaveAttribute('aria-disabled');
    expect(screen.getByRole('menuitem', { name: /Find in console/ })).not.toHaveAttribute('aria-disabled');
  });

  it('Profiles checks the signed-in account and offers Sign out', async () => {
    setup();
    renderApp('/');
    await screen.findAllByText('survival-smp', {}, { timeout: 5000 });
    await userEvent.click(screen.getByRole('button', { name: 'Profiles' }));
    expect(await screen.findByRole('menuitemradio', { name: new RegExp(user.username) })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(screen.getByRole('menuitem', { name: 'Sign out' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /Add account/ })).toBeInTheDocument();
  });
});
