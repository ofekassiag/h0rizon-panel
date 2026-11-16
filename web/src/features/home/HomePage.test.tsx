import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { resources, server, settings, user } from '@/test/fixtures';
import { server as msw } from '@/test/msw';
import { renderApp } from '@/test/render';

function setup(state = 'running', perms = ['*'], announcements: unknown[] = []) {
  const power: unknown[] = [];
  msw.use(
    http.get('*/api/announcements', () => HttpResponse.json({ announcements })),
    http.get('*/api/settings', () => HttpResponse.json(settings)),
    http.get('*/api/client/account', () => HttpResponse.json({ user })),
    http.get('*/api/client/servers', () =>
      HttpResponse.json({
        servers: {
          total: 1,
          per_page: 100,
          page: 1,
          data: [server({ permissions: perms, is_owner: perms[0] === '*' })],
        },
      }),
    ),
    http.get('*/api/client/account/activity', () =>
      HttpResponse.json({ activities: { total: 0, per_page: 4, page: 1, data: [] } }),
    ),
    http.get('*/api/client/servers/:id/resources', () => HttpResponse.json(resources(state))),
    http.post('*/api/client/servers/:id/power', async ({ request, params }) => {
      power.push({ id: params.id, ...((await request.json()) as object) });
      return HttpResponse.json({});
    }),
  );
  return power;
}

describe('Home', () => {
  it('shows admin announcements with Markdown and remembers a dismissal', async () => {
    localStorage.clear();
    setup(
      'running',
      ['*'],
      [
        {
          uuid: '7d1a1c56-0000-4000-8000-000000000001',
          type: 'warning',
          dismissible: true,
          dismissible_end: null,
          title: 'Maintenance tonight',
          title_translations: {},
          content: 'Back at **22:00**. [Status](/status)',
          content_translations: {},
        },
      ],
    );
    renderApp('/');
    const title = await screen.findByText('Maintenance tonight');
    const box = title.closest('.alert') as HTMLElement;
    expect(within(box).getByText('22:00').tagName).toBe('STRONG');
    expect(within(box).getByRole('link', { name: 'Status' })).toHaveAttribute('href', '/status');
    await userEvent.click(within(box).getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText('Maintenance tonight')).not.toBeInTheDocument();
    expect(localStorage.getItem('h0:ann:7d1a1c56-0000-4000-8000-000000000001')).toBe('null');
  });

  it('lists servers with live status and stops one after a confirm', async () => {
    const power = setup('running');
    renderApp('/');
    const card = (await screen.findAllByRole('link', { name: 'survival-smp' }))
      .map((l) => l.closest('article'))
      .find(Boolean) as HTMLElement;
    await waitFor(() => expect(within(card).getByText('Running')).toBeInTheDocument());
    expect(screen.getByText(/1 of 1 servers online/)).toBeInTheDocument();
    await userEvent.click(within(card).getByRole('button', { name: 'Stop' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Stop server' }));
    await waitFor(() => expect(power).toEqual([{ id: 'a4ed0a21', action: 'stop' }]));
  });

  it('offers Start on a stopped server only with control.start', async () => {
    setup('offline', ['control.stop']);
    renderApp('/');
    const card = (await screen.findAllByRole('link', { name: 'survival-smp' }))
      .map((l) => l.closest('article'))
      .find(Boolean) as HTMLElement;
    await waitFor(() => expect(within(card).getByText('Offline')).toBeInTheDocument());
    expect(within(card).queryByRole('button', { name: 'Start' })).toBeNull();
  });

  it('flags a server near its memory limit and lists it under Needs attention', async () => {
    const r = resources('running');
    setup('running');
    msw.use(
      http.get('*/api/client/servers/:id/resources', () =>
        HttpResponse.json({ resources: { ...r.resources, memory_bytes: 0.95 * 4096 * 1024 * 1024 } }),
      ),
    );
    renderApp('/');
    expect(await screen.findByText(/survival-smp is using 95 % of its memory/)).toBeInTheDocument();
    expect(screen.getByText('Memory at 95 %')).toBeInTheDocument();
  });
});
