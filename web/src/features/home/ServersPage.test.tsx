import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { resources, server, settings, user } from '@/test/fixtures';
import { server as msw } from '@/test/msw';
import { renderApp } from '@/test/render';

const main = () => within(screen.getByRole('main'));

const mine = server({ name: 'survival-smp', is_owner: true, permissions: ['*'] });
const friend = server({
  uuid: 'b5fe1b32-0000-4000-8000-000000000002',
  uuid_short: 'b5fe1b32',
  name: 'creative-lab',
  is_owner: false,
  permissions: ['control.console', 'control.start', 'files.read'],
});

function setup(list = [mine, friend]) {
  msw.use(
    http.get('*/api/announcements', () => HttpResponse.json({ announcements: [] })),
    http.get('*/api/settings', () => HttpResponse.json(settings)),
    http.get('*/api/client/account', () => HttpResponse.json({ user })),
    http.get('*/api/client/servers', () =>
      HttpResponse.json({ servers: { total: list.length, per_page: 100, page: 1, data: list } }),
    ),
    http.get('*/api/client/servers/:id/resources', ({ params }) =>
      HttpResponse.json(resources(params.id === 'a4ed0a21' ? 'running' : 'offline')),
    ),
  );
}

describe('Home › Servers and Shared', () => {
  it('Home has no tab bar: Servers is a rail button; Shared is part of Servers, Activity of Account', async () => {
    setup();
    renderApp('/');
    const navs = await screen.findAllByRole('navigation', { name: 'Main' }, { timeout: 5000 });
    for (const nav of navs) {
      expect(within(nav).getByRole('link', { name: 'Servers' })).toHaveAttribute('href', '/servers');
      expect(within(nav).queryByRole('link', { name: 'Shared' })).toBeNull();
      expect(within(nav).queryByRole('link', { name: 'Activity' })).toBeNull();
    }
    expect(screen.queryByRole('navigation', { name: 'Home' })).toBeNull();
  }, 10_000);

  it('lists every server in a table, filters mine/shared and searches', async () => {
    setup();
    renderApp('/servers');
    expect(await screen.findByRole('heading', { name: /Servers/ }, { timeout: 5000 })).toBeInTheDocument();
    await waitFor(() => main().getByRole('link', { name: 'creative-lab' }), { timeout: 5000 });
    expect(main().getByRole('link', { name: 'survival-smp' })).toBeInTheDocument();
    expect(screen.getByText(/shared with you$/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: 'Mine' }));
    expect(main().queryByRole('link', { name: 'creative-lab' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: 'All' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Search servers' }), 'creative');
    expect(main().queryByRole('link', { name: 'survival-smp' })).not.toBeInTheDocument();
    expect(screen.getByText('1 of 2 servers')).toBeInTheDocument();
  });

  it('sorts by a header and says which way', async () => {
    setup();
    renderApp('/servers');
    await waitFor(() => main().getByRole('link', { name: 'creative-lab' }), { timeout: 5000 });
    const names = () =>
      main()
        .getAllByRole('link', { name: /creative-lab|survival-smp/ })
        .map((l) => l.textContent);
    expect(names()).toEqual(['creative-lab', 'survival-smp']);
    await userEvent.click(screen.getByRole('button', { name: 'Name, sorted up' }));
    expect(names()).toEqual(['survival-smp', 'creative-lab']);
    expect(screen.getByRole('button', { name: 'Name, sorted down' })).toBeInTheDocument();
  });

  it('Shared shows what you can do on each shared server', async () => {
    setup();
    // the old /shared link opens Servers with Shared picked
    renderApp('/shared');
    expect(
      await screen.findByRole('radio', { name: 'Shared', checked: true }, { timeout: 5000 }),
    ).toBeInTheDocument();
    const list = await screen.findByRole('list', { name: 'What you can do on creative-lab' });
    expect(within(list).getByText('Console').closest('li')).toHaveClass('on');
    expect(within(list).getByText('Files').closest('li')).toHaveClass('on');
    expect(within(list).getByText('Backups').closest('li')).not.toHaveClass('on');
    expect(main().queryByRole('link', { name: 'survival-smp' })).not.toBeInTheDocument();
  });

  it('Shared explains itself when nothing is shared', async () => {
    setup([mine]);
    renderApp('/shared');
    expect(await screen.findByText('Nothing shared with you yet', {}, { timeout: 5000 })).toBeInTheDocument();
  });

  it('keeps the server table usable when the list fails', async () => {
    msw.use(
      http.get('*/api/settings', () => HttpResponse.json(settings)),
      http.get('*/api/client/account', () => HttpResponse.json({ user })),
      http.get('*/api/client/servers', () => HttpResponse.json({ errors: ['down'] }, { status: 500 })),
    );
    renderApp('/servers');
    await waitFor(() => expect(screen.getAllByText(/Couldn’t load your servers/).length).toBeGreaterThan(0), {
      timeout: 8000,
    });
  });
});
