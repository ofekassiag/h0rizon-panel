import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server, settings, user } from '@/test/fixtures';
import { server as msw } from '@/test/msw';
import { renderApp } from '@/test/render';

const T = { timeout: 5000 };
const SCHEDS = [
  {
    uuid: 's1',
    name: 'Daily restart',
    enabled: true,
    triggers: [{ type: 'cron', schedule: '0 0 4 * * *' }],
    condition: { type: 'server_state', state: 'running' },
    last_run: '2026-11-16T04:00:00Z',
    last_failure: null,
    created: '2026-11-01T00:00:00Z',
  },
  {
    uuid: 's2',
    name: 'Map render',
    enabled: false,
    triggers: [{ type: 'cron', schedule: '0 0 5 * * *' }],
    condition: { type: 'none' },
    last_run: '2026-11-16T05:00:00Z',
    last_failure: '2026-11-16T05:00:00Z',
    created: '2026-11-01T00:00:00Z',
  },
];
const STEPS: Record<string, unknown[]> = {
  s1: [
    {
      uuid: 'a',
      order: 1,
      action: { type: 'send_command', command: 'say Restarting soon' },
      error: null,
      created: '',
    },
    { uuid: 'b', order: 2, action: { type: 'sleep', duration: 60000 }, error: null, created: '' },
    { uuid: 'c', order: 3, action: { type: 'send_power', action: 'restart' }, error: null, created: '' },
  ],
  s2: [
    {
      uuid: 'd',
      order: 1,
      action: { type: 'send_command', command: 'bluemap render' },
      error: 'unknown command',
      created: '',
    },
  ],
};

function setup() {
  const calls: { method: string; path: string; body: unknown }[] = [];
  const rec =
    (resp: Record<string, unknown>) =>
    async ({ request }: { request: Request }) => {
      const u = new URL(request.url);
      const text = await request.text();
      calls.push({ method: request.method, path: u.pathname, body: text ? JSON.parse(text) : null });
      return HttpResponse.json(resp);
    };
  msw.use(
    http.get('*/api/settings', () => HttpResponse.json(settings)),
    http.get('*/api/client/account', () => HttpResponse.json({ user })),
    http.get('*/api/announcements', () => HttpResponse.json({ announcements: [] })),
    http.get('*/api/client/servers', () =>
      HttpResponse.json({
        servers: {
          total: 1,
          per_page: 100,
          page: 1,
          data: [
            server({
              timezone: 'UTC',
              feature_limits: { allocations: 1, databases: 0, backups: 3, schedules: 10 },
            }),
          ],
        },
      }),
    ),
    http.get('*/api/client/servers/:id', () =>
      HttpResponse.json({
        server: server({
          timezone: 'UTC',
          feature_limits: { allocations: 1, databases: 0, backups: 3, schedules: 10 },
        }),
      }),
    ),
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
    http.get('*/api/client/servers/:id/schedules', () =>
      HttpResponse.json({ schedules: { total: 2, per_page: 100, page: 1, data: SCHEDS } }),
    ),
    http.get('*/api/client/servers/:id/schedules/:s/steps', ({ params }) =>
      HttpResponse.json({ schedule_steps: STEPS[params.s as string] ?? [] }),
    ),
    http.patch('*/api/client/servers/:id/schedules/:s', rec({})),
    http.post('*/api/client/servers/:id/schedules', rec({ schedule: { uuid: 'new1' } })),
    http.post('*/api/client/servers/:id/schedules/:s/steps', rec({})),
    http.patch('*/api/client/servers/:id/schedules/:s/steps/:step', rec({})),
  );
  return calls;
}

describe('Schedules', { timeout: 20_000 }, () => {
  it('lists schedules with steps, last results and a timeline lane each', async () => {
    setup();
    renderApp('/servers/a4ed0a21/schedules');
    expect(await screen.findByRole('button', { name: 'Edit Daily restart' }, T)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Daily restart' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Map render, paused' })).toBeInTheDocument();
    expect(screen.getByText('Last run went fine')).toBeInTheDocument();
    // a paused schedule shows its status instead of its last result (preview: Weekend event)
    expect(screen.getAllByText('Paused').length).toBeGreaterThan(0);
    expect(screen.getByText('say Restarting soon')).toBeInTheDocument();
  });

  it('shows the last 5 runs from the extension’s run history (v1.0)', async () => {
    setup();
    msw.use(
      http.get('*/api/client/servers/:id/h0rizon/schedules/runs', () =>
        HttpResponse.json({
          schedules: {
            s1: {
              runs: [
                { at: '2026-11-16T04:00:00Z', ok: true },
                { at: '2026-11-15T04:00:00Z', ok: true },
                { at: '2026-11-14T04:00:00Z', ok: true },
              ],
              total: 3,
              failed: 0,
            },
          },
          resolution_secs: 60,
          keep_days: 90,
        }),
      ),
    );
    renderApp('/servers/a4ed0a21/schedules');
    expect(await screen.findByText('Last 3 ran fine', {}, T)).toBeInTheDocument();
  });

  it('without the extension, each row shows core’s last result', async () => {
    setup();
    msw.use(
      http.get('*/api/client/servers/:id/h0rizon/schedules/runs', () =>
        HttpResponse.json({ errors: ['x'] }, { status: 404 }),
      ),
    );
    renderApp('/servers/a4ed0a21/schedules');
    expect(await screen.findByText('Last run went fine', {}, T)).toBeInTheDocument();
    expect(screen.queryByText(/ran fine$/)).not.toBeInTheDocument();
  });

  it('turns a schedule on with its switch', async () => {
    const calls = setup();
    renderApp('/servers/a4ed0a21/schedules');
    await userEvent.click(await screen.findByRole('switch', { name: 'Map render' }, T));
    await waitFor(
      () => expect(calls.find((c) => c.path.endsWith('/schedules/s2'))?.body).toEqual({ enabled: true }),
      T,
    );
  });

  it('creates a schedule from a template with its steps in order', async () => {
    const calls = setup();
    renderApp('/servers/a4ed0a21/schedules');
    await userEvent.click(await screen.findByRole('button', { name: 'New schedule' }, T));
    const pick = await screen.findByRole('dialog', { name: 'New schedule' });
    await userEvent.click(within(pick).getByRole('radio', { name: /Regular backups/ }));
    await userEvent.click(within(pick).getByRole('button', { name: 'Continue' }));
    const ed = await screen.findByRole('dialog', { name: 'New schedule' });
    expect(within(ed).getByRole('textbox', { name: 'Name' })).toHaveValue('Regular backups');
    await userEvent.click(within(ed).getByRole('button', { name: 'Save' }));
    await waitFor(
      () => expect(calls.filter((c) => c.path.endsWith('/schedules/new1/steps')).length).toBe(3),
      T,
    );
    expect(calls.find((c) => c.method === 'POST' && c.path.endsWith('/schedules'))?.body).toMatchObject({
      name: 'Regular backups',
      triggers: [{ type: 'cron', schedule: '0 0 */6 * * *' }],
    });
    const orders = calls
      .filter((c) => c.path.endsWith('/steps'))
      .map((c) => c.body as { order: number; action: { type: string } });
    expect(orders.map((o) => [o.order, o.action.type])).toEqual([
      [1, 'send_command'],
      [2, 'sleep'],
      [3, 'create_backup'],
    ]);
  });

  it('edits a command step and saves only what changed', async () => {
    const calls = setup();
    renderApp('/servers/a4ed0a21/schedules');
    await userEvent.click(await screen.findByRole('button', { name: 'Edit Daily restart' }, T));
    const ed = await screen.findByRole('dialog', { name: 'Edit Daily restart' });
    await userEvent.click(within(ed).getByRole('button', { name: 'Edit step 1' }));
    const box = within(ed).getByRole('textbox', { name: 'Command' });
    await userEvent.clear(box);
    await userEvent.type(box, 'say Bye');
    await userEvent.click(within(ed).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/steps/a'))).toBe(true), T);
    expect(calls.find((c) => c.path.endsWith('/steps/a'))?.body).toEqual({
      action: { type: 'send_command', command: 'say Bye' },
      order: 1,
    });
    expect(calls.some((c) => c.path.endsWith('/steps/b') || c.path.endsWith('/steps/c'))).toBe(false);
  });

  it('edits a nested condition in Wings units and saves it whole', async () => {
    const calls = setup();
    const nested = {
      type: 'and',
      conditions: [
        { type: 'server_state', state: 'running' },
        { type: 'uptime', comparator: 'greater_than', value: 600_000 },
      ],
    };
    msw.use(
      http.get('*/api/client/servers/:id/schedules', () =>
        HttpResponse.json({
          schedules: { total: 1, per_page: 100, page: 1, data: [{ ...SCHEDS[0], condition: nested }] },
        }),
      ),
    );
    renderApp('/servers/a4ed0a21/schedules');
    await userEvent.click(await screen.findByRole('button', { name: 'Edit Daily restart' }, T));
    const ed = await screen.findByRole('dialog', { name: 'Edit Daily restart' });
    expect(within(ed).queryByText(/classic panel/)).toBeNull();
    const up = within(ed).getByRole('textbox', { name: 'Uptime' });
    expect(up).toHaveValue('10');
    expect(within(ed).getByRole('combobox', { name: 'Uptime unit' })).toHaveTextContent('minutes');
    within(ed).getByRole('combobox', { name: 'Uptime unit' }).focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(await screen.findByRole('option', { name: 'hours' }, T));
    expect(up).toHaveValue('0.1667'); // the 10 minutes stay 10 minutes
    await userEvent.clear(up);
    await userEvent.type(up, '2');
    await userEvent.click(within(ed).getByRole('button', { name: 'Add a check' }));
    within(ed).getByRole('combobox', { name: 'Check 3' }).focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(await screen.findByRole('option', { name: 'File exists' }, T));
    await userEvent.type(within(ed).getByRole('textbox', { name: 'File path' }), 'plugins/x.lock');
    await userEvent.click(within(ed).getByRole('button', { name: 'Save' }));
    await waitFor(
      () => expect(calls.some((c) => c.method === 'PATCH' && c.path.endsWith('/schedules/s1'))).toBe(true),
      T,
    );
    expect(calls.find((c) => c.method === 'PATCH' && c.path.endsWith('/schedules/s1'))?.body).toMatchObject({
      condition: {
        type: 'and',
        conditions: [
          { type: 'server_state', state: 'running' },
          { type: 'uptime', comparator: 'greater_than', value: 7_200_000 },
          { type: 'file_exists', file: 'plugins/x.lock' },
        ],
      },
    });
  });

  it('opens more checks from the switch and won’t save one left blank', async () => {
    const calls = setup();
    renderApp('/servers/a4ed0a21/schedules');
    await userEvent.click(await screen.findByRole('button', { name: 'Edit Daily restart' }, T));
    const ed = await screen.findByRole('dialog', { name: 'Edit Daily restart' });
    await userEvent.click(within(ed).getByRole('button', { name: /More checks/ }));
    expect(within(ed).getByRole('combobox', { name: 'Only if' })).toHaveTextContent('All of these');
    expect(within(ed).getByRole('combobox', { name: 'Server state' })).toHaveTextContent('Running');
    await userEvent.click(within(ed).getByRole('button', { name: 'Add a check' }));
    within(ed).getByRole('combobox', { name: 'Check 2' }).focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(await screen.findByRole('option', { name: 'Variable equals' }, T));
    expect(within(ed).getByRole('textbox', { name: 'Variable' })).toHaveAttribute('aria-invalid', 'true');
    expect(within(ed).getByRole('alert')).toHaveTextContent('Name the variable to check.');
    await userEvent.click(within(ed).getByRole('button', { name: 'Save' }));
    expect(
      await screen.findByText('Name the variable to check.', { selector: '*:not([role=alert])' }, T),
    ).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'PATCH' && c.path.endsWith('/schedules/s1'))).toBe(false);
  });

  it('says how often it ran, adds a Discord message and drags steps into a new order', async () => {
    const calls = setup();
    msw.use(
      http.get('*/api/client/servers/:id/h0rizon/schedules/runs', () =>
        HttpResponse.json({
          schedules: { s1: { runs: [], total: 24, failed: 0 } },
          resolution_secs: 60,
          keep_days: 90,
        }),
      ),
    );
    renderApp('/servers/a4ed0a21/schedules');
    await userEvent.click(await screen.findByRole('button', { name: 'Edit Daily restart' }, T));
    const ed = await screen.findByRole('dialog', { name: 'Edit Daily restart' });
    expect(await within(ed).findByText('Ran 24 times', {}, T)).toBeInTheDocument();
    await userEvent.click(within(ed).getByRole('button', { name: 'Add step' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Discord message' }));
    await userEvent.type(
      within(ed).getByRole('textbox', { name: 'Discord webhook link' }),
      'https://discord.com/api/webhooks/1/abc',
    );
    await userEvent.type(within(ed).getByRole('textbox', { name: 'Message' }), 'Restarting');
    // drag the first step below the second
    const steps = ed.querySelectorAll('.s2-step');
    const dt = { setData: () => {}, effectAllowed: '' };
    const { fireEvent } = await import('@testing-library/react');
    fireEvent.dragStart(steps[0] as Element, { dataTransfer: dt });
    fireEvent.dragOver(steps[1] as Element, { dataTransfer: dt });
    fireEvent.drop(steps[1] as Element, { dataTransfer: dt });
    await userEvent.click(within(ed).getByRole('button', { name: 'Save' }));
    await waitFor(
      () => expect(calls.some((c) => c.method === 'POST' && c.path.endsWith('/steps'))).toBe(true),
      T,
    );
    const post = calls.find((c) => c.method === 'POST' && c.path.endsWith('/steps'))?.body as {
      action: { type: string; url: string; body: string };
    };
    expect(post.action).toMatchObject({
      type: 'http_request',
      url: 'https://discord.com/api/webhooks/1/abc',
    });
    expect(JSON.parse(post.action.body)).toEqual({ content: 'Restarting' });
    expect(calls.some((c) => /\/steps\/[ab]$/.test(c.path))).toBe(true);
  });

  it('shows a running schedule with its step and stops it', async () => {
    const calls = setup();
    msw.use(
      http.get('*/api/client/servers/:id/schedules/:s/status', ({ params }) =>
        HttpResponse.json({
          status:
            params.s === 's1' ? { running: true, step: 'b', errors: {} } : { running: false, errors: {} },
        }),
      ),
      http.post('*/api/client/servers/:id/schedules/:s/abort', async ({ request }) => {
        calls.push({ method: 'POST', path: new URL(request.url).pathname, body: null });
        return HttpResponse.json({});
      }),
    );
    renderApp('/servers/a4ed0a21/schedules');
    expect(await screen.findByText('Running · step 2 of 3', {}, T)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Actions for Daily restart' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Stop this run' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/schedules/s1/abort'))).toBe(true), T);
  });

  it('imports a schedule file', async () => {
    const calls = setup();
    msw.use(
      http.post('*/api/client/servers/:id/schedules/import', async ({ request }) => {
        calls.push({ method: 'POST', path: '/import', body: await request.json() });
        return HttpResponse.json({ schedule: { uuid: 's9' } });
      }),
    );
    renderApp('/servers/a4ed0a21/schedules');
    const input = await screen.findByLabelText('Import a schedule file', {}, T);
    const file = new File([JSON.stringify({ name: 'Night backup', steps: [] })], 'night.json', {
      type: 'application/json',
    });
    await userEvent.upload(input, file);
    await waitFor(
      () =>
        expect(calls.find((c) => c.path === '/import')?.body).toEqual({ name: 'Night backup', steps: [] }),
      T,
    );
  });
});
