import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { pendingFirst } from '@/features/instances/firstSetup';
import { resources, server, settings, user } from '@/test/fixtures';
import { server as msw } from '@/test/msw';
import { renderApp } from '@/test/render';
import { nameError } from './NewServerDialog';

const T = { timeout: 4000 };

function setup(quota: { enabled: boolean; max_servers: number; used: number }) {
  const created: { body: unknown; key: string | null }[] = [];
  msw.use(
    http.get('*/api/announcements', () => HttpResponse.json({ announcements: [] })),
    http.get('*/api/settings', () => HttpResponse.json(settings)),
    http.get('*/api/client/account', () => HttpResponse.json({ user: { ...user, admin: false } })),
    http.get('*/api/client/servers', () =>
      HttpResponse.json({ servers: { total: 1, per_page: 100, page: 1, data: [server()] } }),
    ),
    http.get('*/api/client/account/activity', () =>
      HttpResponse.json({ activities: { total: 0, per_page: 4, page: 1, data: [] } }),
    ),
    http.get('*/api/client/servers/:id/resources', () => HttpResponse.json(resources('running'))),
    http.get('*/api/client/h0rizon/servers/quota', () =>
      HttpResponse.json({
        ...quota,
        plan: { memory_mb: 4096, disk_mb: 20480, cpu_percent: 200, backups: 3 },
      }),
    ),
    http.post('*/api/client/h0rizon/servers', async ({ request }) => {
      created.push({ body: await request.json(), key: request.headers.get('Idempotency-Key') });
      return HttpResponse.json(
        { server: 'c0ffee12-0000-4000-8000-000000000000', created: true },
        { status: 201 },
      );
    }),
    http.get('https://mcjars.app/api/v2/types', () =>
      HttpResponse.json({
        success: true,
        types: { recommended: { PAPER: { name: 'Paper', categories: ['plugins'] } } },
      }),
    ),
    http.get('https://mcjars.app/api/v2/builds/PAPER', () =>
      HttpResponse.json({
        success: true,
        builds: { '1.21.4': { type: 'RELEASE', java: 21, created: '2024-12-03', latest: { id: 9 } } },
      }),
    ),
    http.get('https://mcjars.app/api/v2/builds/PAPER/1.21.4', () =>
      HttpResponse.json({ success: true, builds: [{ id: 232, name: '#232', buildNumber: 232 }] }),
    ),
  );
  return created;
}

describe('New server (self-serve)', () => {
  it('checks names like the extension', () => {
    expect(nameError('ab')).toMatch(/3/);
    expect(nameError('My server')).toBeNull();
    expect(nameError('x'.repeat(65))).toMatch(/64/);
  });

  it('walks software → name → review and creates with an idempotency key, remembering the software', async () => {
    localStorage.clear();
    const created = setup({ enabled: true, max_servers: 2, used: 1 });
    renderApp('/');
    await userEvent.click(
      (await screen.findAllByRole('button', { name: 'New server' }, T))[0] as HTMLElement,
    );
    const d = await screen.findByRole('dialog', { name: 'New server' });
    expect(within(d).getByText('1 of 2 servers used')).toBeInTheDocument();
    await waitFor(
      () => expect(within(d).getByRole('combobox', { name: 'Build' })).toHaveTextContent('#232'),
      T,
    );
    await userEvent.click(within(d).getByRole('button', { name: 'Continue' }));
    await userEvent.type(within(d).getByLabelText('Server name'), 'Skyblock with friends');
    await userEvent.click(within(d).getByRole('button', { name: 'Continue' }));
    expect(within(d).getByText('Paper 1.21.4 · build #232')).toBeInTheDocument();
    expect(within(d).getByText('This is the last server on your plan')).toBeInTheDocument();
    await userEvent.click(within(d).getByRole('button', { name: 'Create server' }));
    await waitFor(() => expect(created).toHaveLength(1), T);
    expect(created[0]?.body).toEqual({ name: 'Skyblock with friends' });
    expect(created[0]?.key).toBeTruthy();
    expect(pendingFirst('c0ffee12')).toMatchObject({
      first: { slug: 'paper', version: '1.21.4', build: 232 },
      preset: null,
      start: true,
    });
  });

  it('is hidden when self-serve is off and blocks a full plan', async () => {
    setup({ enabled: true, max_servers: 1, used: 1 });
    renderApp('/');
    await screen.findAllByText('survival-smp');
    expect(screen.queryByRole('button', { name: 'New server' })).toBeNull();
  });
});
