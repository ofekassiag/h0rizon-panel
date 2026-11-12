import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DialogHost } from '@/components/ui/Dialog';
import { pickOption } from '@/test/select';
import { SchedulePage } from './SchedulePage';
import { SchedulesPage } from './SchedulesPage';

const schedule = (uuid: string, o: Record<string, unknown> = {}) => ({
  uuid,
  name: `sched-${uuid}`,
  enabled: true,
  triggers: [{ type: 'cron', schedule: '0 0 4 * * *', week_interval: 1 }],
  condition: { type: 'none' },
  last_run: null,
  last_failure: null,
  created: '2026-11-01T00:00:00Z',
  ...o,
});

function mockApi(o: { steps?: unknown[]; limit?: number; maxSteps?: number } = {}) {
  const calls: { method: string; path: string; body: string }[] = [];
  let stepSeq = 0;
  const server = {
    uuid: 'srv',
    name: 's',
    is_owner: true,
    is_suspended: false,
    status: null,
    permissions: [],
    timezone: 'Asia/Jerusalem',
    feature_limits: { backups: 0, allocations: 1, databases: 0, schedules: o.limit ?? 5 },
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: Request) => {
      const u = new URL(input.url);
      const body = input.method === 'GET' ? '' : await input.text();
      calls.push({ method: input.method, path: u.pathname, body });
      const json = (s: number, b: unknown) =>
        new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });
      const P = '/api/client/servers/srv/schedules';
      if (u.pathname === '/api/client/servers/srv') return json(200, { server });
      if (u.pathname === '/api/settings')
        return json(200, { server: { max_schedule_step_count: o.maxSteps ?? 10 } });
      if (u.pathname === P && input.method === 'GET') {
        const data = [schedule('a'), schedule('b', { enabled: false, triggers: [] })];
        return json(200, { schedules: { total: data.length, per_page: 100, page: 1, data } });
      }
      if (u.pathname === P && input.method === 'POST')
        return json(200, { schedule: schedule('new', JSON.parse(body)) });
      if (u.pathname === `${P}/a` && input.method === 'GET') return json(200, { schedule: schedule('a') });
      if (u.pathname === `${P}/a/steps` && input.method === 'GET')
        return json(200, { schedule_steps: o.steps ?? [] });
      if (u.pathname === `${P}/a/steps` && input.method === 'POST')
        return json(200, { schedule_step: { uuid: `s${++stepSeq}`, ...JSON.parse(body), created: 'x' } });
      if (u.pathname === `${P}/a/status`) return json(200, { status: { running: false, errors: {} } });
      if (input.method !== 'GET') return json(200, {});
      return json(404, {});
    }),
  );
  return calls;
}

function setup(path: string) {
  const router = createMemoryRouter(
    [
      {
        path: '/servers/:id/schedules',
        element: (
          <>
            <SchedulesPage />
            <DialogHost />
          </>
        ),
      },
      {
        path: '/servers/:id/schedules/:scheduleId',
        element: (
          <>
            <SchedulePage />
            <DialogHost />
          </>
        ),
      },
    ],
    { initialEntries: [path] },
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}
const bodyOf = (calls: { method: string; path: string; body: string }[], m: string, p: string) =>
  JSON.parse(calls.filter((c) => c.method === m && c.path === p).at(-1)?.body ?? '{}');

afterEach(() => vi.unstubAllGlobals());

describe('SchedulesPage', () => {
  it('lists schedules with usage, status and readable triggers', async () => {
    mockApi();
    setup('/servers/srv/schedules');
    expect(await screen.findByText('sched-a')).toBeInTheDocument();
    expect(screen.getByText('2 of 5 maximum schedules · triggers, conditions and steps')).toBeInTheDocument();
    expect(screen.getByText('Daily at 04:00')).toBeInTheDocument();
    expect(screen.getByText(/No triggers: runs only when started by hand/)).toBeInTheDocument();
    expect(screen.getByText('Inactive')).toBeInTheDocument();
  });

  it('creates a schedule from the friendly cron editor', async () => {
    const calls = mockApi();
    const router = setup('/servers/srv/schedules');
    await userEvent.click(await screen.findByRole('button', { name: /Create/ }));
    await userEvent.type(screen.getByLabelText('Schedule name'), 'Nightly restart');
    await pickOption(userEvent.setup(), screen.getByRole('combobox', { name: 'Runs' }), 'Weekly');
    await pickOption(userEvent.setup(), screen.getByRole('combobox', { name: 'Weekday' }), 'Friday');
    expect(
      screen.getByText(/Weekly on Friday at 00:00\. Times use the server timezone \(Asia\/Jerusalem\)/),
    ).toBeInTheDocument();
    await userEvent.click(
      within(screen.getByRole('region', { name: 'Create schedule' })).getByRole('button', { name: 'Create' }),
    );
    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
    expect(bodyOf(calls, 'POST', '/api/client/servers/srv/schedules')).toEqual({
      name: 'Nightly restart',
      enabled: true,
      triggers: [{ type: 'cron', schedule: '0 0 0 * * 5', week_interval: 1 }],
      condition: { type: 'none' },
    });
    await waitFor(() => expect(router.state.location.pathname).toBe('/servers/srv/schedules/new'));
  });

  it('creates a schedule from a template with its steps in order', async () => {
    const calls = mockApi();
    const router = setup('/servers/srv/schedules');
    await userEvent.click(await screen.findByRole('button', { name: /From template/ }));
    await userEvent.click(await screen.findByRole('menuitem', { name: /Backup every 6 hours/ }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Create' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/servers/srv/schedules/new'));
    expect(bodyOf(calls, 'POST', '/api/client/servers/srv/schedules')).toMatchObject({
      name: 'Backup every 6 hours',
      triggers: [{ type: 'cron', schedule: '0 0 */6 * * *' }],
    });
    const steps = calls
      .filter((c) => c.method === 'POST' && c.path === '/api/client/servers/srv/schedules/new/steps')
      .map((c) => JSON.parse(c.body));
    expect(steps.map((x) => [x.order, x.action.type])).toEqual([
      [1, 'send_command'],
      [2, 'sleep'],
      [3, 'create_backup'],
    ]);
  });

  it('runs a schedule ignoring its conditions', async () => {
    const calls = mockApi();
    setup('/servers/srv/schedules');
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for sched-a' }));
    await userEvent.click(
      within(screen.getByRole('menu')).getByRole('menuitem', { name: 'Run now (ignore conditions)' }),
    );
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/a/trigger'))).toBe(true));
    expect(bodyOf(calls, 'POST', '/api/client/servers/srv/schedules/a/trigger')).toEqual({
      skip_condition: true,
    });
  });

  it('disables creating at the schedule limit', async () => {
    mockApi({ limit: 2 });
    setup('/servers/srv/schedules');
    await screen.findByText('sched-a');
    expect(screen.getByRole('button', { name: /Create/ })).toBeDisabled();
  });
});

describe('SchedulePage', () => {
  it('adding an If step also adds its End If', async () => {
    const calls = mockApi();
    setup('/servers/srv/schedules/a');
    await userEvent.click(await screen.findByRole('button', { name: 'Create first step' }));
    await pickOption(userEvent.setup(), screen.getByRole('combobox', { name: 'Action type' }), 'If');
    await pickOption(
      userEvent.setup(),
      screen.getByRole('combobox', { name: 'Condition type' }),
      'Server state',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Add step' }));
    await waitFor(() =>
      expect(calls.filter((c) => c.method === 'POST' && c.path.endsWith('/a/steps'))).toHaveLength(2),
    );
    const posts = calls
      .filter((c) => c.method === 'POST' && c.path.endsWith('/a/steps'))
      .map((c) => JSON.parse(c.body));
    expect(posts[0].action).toEqual({ type: 'if', condition: { type: 'server_state', state: 'running' } });
    expect(posts[1].action).toEqual({ type: 'end_if' });
  });

  it('shows steps with indentation info, badges and variable warnings', async () => {
    mockApi({
      steps: [
        {
          uuid: 'x1',
          order: 1,
          created: 'x',
          action: {
            type: 'create_backup',
            foreground: false,
            ignored_files: [],
            ignore_failure: true,
            name: null,
          },
        },
        {
          uuid: 'x2',
          order: 2,
          created: 'x',
          error: 'server offline',
          action: { type: 'send_command', command: { variable: 'msg' }, ignore_failure: false },
        },
      ],
    });
    setup('/servers/srv/schedules/a');
    expect(await screen.findByText('Create backup')).toBeInTheDocument();
    expect(screen.getByText('Background')).toBeInTheDocument();
    expect(screen.getByText('Ignores failure')).toBeInTheDocument();
    expect(screen.getByText('Last run: server offline')).toBeInTheDocument();
    expect(screen.getByText(/“msg” is never set by this schedule/)).toBeInTheDocument();
  });

  it('saves a nested pre-condition', async () => {
    const calls = mockApi();
    setup('/servers/srv/schedules/a');
    await userEvent.click(await screen.findByRole('tab', { name: 'Conditions' }));
    await pickOption(
      userEvent.setup(),
      screen.getByRole('combobox', { name: 'Pre-condition type' }),
      'NOT (must not be true)',
    );
    await pickOption(
      userEvent.setup(),
      screen.getByRole('combobox', { name: 'Pre-condition (negated) type' }),
      'Server state',
    );
    await pickOption(
      userEvent.setup(),
      screen.getByRole('combobox', { name: 'Pre-condition (negated) state' }),
      'offline',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Update' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
    expect(bodyOf(calls, 'PATCH', '/api/client/servers/srv/schedules/a')).toEqual({
      condition: { type: 'not', condition: { type: 'server_state', state: 'offline' } },
    });
  });

  it('shows the next cron runs on the Triggers tab', async () => {
    mockApi();
    setup('/servers/srv/schedules/a');
    await userEvent.click(await screen.findByRole('tab', { name: 'Triggers' }));
    expect(await screen.findByText(/^Next: .*\(Asia\/Jerusalem\)$/)).toBeInTheDocument();
  });
});
