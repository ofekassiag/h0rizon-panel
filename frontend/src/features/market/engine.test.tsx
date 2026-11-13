import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Plan } from '@/lib/marketEngine';
import { useMarketJobs } from '@/stores/marketJobs';
import { ContentPage } from './ContentPage';
import { JobTray, PlanReviewHost, reviewPlan } from './engineUi';

const json = (s: number, b: unknown) =>
  new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });

const plan = (o: Partial<Plan> = {}): Plan => ({
  sha256: 'f'.repeat(64),
  target: { instance: 'survival', root: '/instances/survival' },
  summary: { download_bytes: 2048, adds: 1, replaces: 0, removes: 0, needs_restart: true },
  restore_point: { kind: 'none' },
  ops: [{ op: 'pull', to: 'plugins/x.jar', size: 2048 }, { op: 'record' }],
  items: [
    {
      category: 'plugin',
      provider: 'modrinth',
      project_id: 'p1',
      version_id: 'v1',
      version_number: '1.0',
      title: 'Example',
    },
  ],
  warnings: [{ code: 'needs_restart', text: 'Restart to apply.' }],
  conflicts: [],
  blocked: null,
  ...o,
});

const job = (state: string, o: Record<string, unknown> = {}) => ({
  id: 'j1',
  kind: 'install',
  state,
  step: state === 'succeeded' ? 2 : 1,
  total: 2,
  items: [{ title: 'Example', project_id: 'p1' }],
  created_at: '2026-11-13T10:00:00Z',
  updated_at: '2026-11-13T10:00:01Z',
  can_cancel: state === 'running',
  can_rollback: state === 'succeeded',
  ...o,
});

function wrap(ui: React.ReactNode, path = '/') {
  const router = createMemoryRouter(
    [
      { path: '/servers/:id/addons', element: <>{ui}</> },
      { path: '*', element: <>{ui}</> },
    ],
    { initialEntries: [path] },
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
      <PlanReviewHost />
      <JobTray />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  localStorage.clear();
  useMarketJobs.setState({ jobs: {} });
});

describe('plan review', () => {
  it('starts an add-only plan bound to its sha and tracks the job', async () => {
    const calls: { path: string; body: string; idem: string | null }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (r: Request) => {
        const u = new URL(r.url);
        calls.push({
          path: u.pathname,
          body: r.method === 'GET' ? '' : await r.text(),
          idem: r.headers.get('Idempotency-Key'),
        });
        if (u.pathname.endsWith('/jobs')) return json(201, { job: job('queued') });
        if (u.pathname.endsWith('/jobs/j1')) return json(200, { job: job('succeeded') });
        return json(404, {});
      }),
    );
    wrap(null);
    let result: unknown;
    act(() => {
      void reviewPlan({
        server: 'srv',
        plan: plan(),
        title: 'Install Example',
        confirmName: 'Survival',
        allowOnRestart: true,
      }).then((j) => {
        result = j;
      });
    });
    expect(await screen.findByRole('heading', { name: 'Install Example' })).toBeInTheDocument();
    expect(screen.getByText(/1 to add · 0 to replace · 0 to remove/)).toBeInTheDocument();
    expect(screen.getByText(/no restore point is needed/)).toBeInTheDocument();
    expect(screen.queryByText(/Type/)).toBeNull(); // no typed confirmation for adds
    await userEvent.click(screen.getByRole('button', { name: 'Install' }));
    await waitFor(() => expect(result).toMatchObject({ id: 'j1' }));
    const start = calls.find((c) => c.path === '/api/client/servers/srv/h0rizon/market/jobs');
    expect(JSON.parse(start?.body ?? '{}')).toEqual({
      plan_sha256: 'f'.repeat(64),
      confirm: { accept_destructive: false },
      on_restart: false,
    });
    expect(start?.idem).toBeTruthy();
    expect(await screen.findByText('Done')).toBeInTheDocument(); // tray polled to the final state
    expect(screen.getByRole('button', { name: 'Roll back' })).toBeInTheDocument();
  });

  it('needs the typed name and the tick for destructive plans, and blocks blocked plans', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json(201, { job: job('queued') })),
    );
    wrap(null);
    act(() => {
      void reviewPlan({
        server: 'srv',
        plan: plan({
          summary: { download_bytes: 0, adds: 0, replaces: 1, removes: 1, needs_restart: true },
          restore_point: { kind: 'snapshot', paths: ['plugins/old.jar'] },
          ops: [{ op: 'remove', path: 'plugins/old.jar', reason: 'replaced by update' }],
        }),
        title: 'Update Example',
        confirmName: 'Survival',
        allowOnRestart: false,
      });
    });
    const apply = await screen.findByRole('button', { name: 'Apply' });
    expect(apply).toBeDisabled();
    expect(screen.getByText(/copy of the 1 replaced file/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('checkbox', { name: /I understand/ }));
    expect(apply).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/Type Survival/), 'Survival');
    expect(apply).toBeEnabled();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    act(() => {
      void reviewPlan({
        server: 'srv',
        plan: plan({ blocked: { reason: 'Flagged as malicious by the admins.' } }),
        title: 'Install Bad',
        confirmName: 'x',
        allowOnRestart: true,
      });
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('Flagged as malicious');
    expect(screen.getByRole('button', { name: 'Install' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  });
});

describe('Content tab', () => {
  const server = {
    uuid: 'srv',
    name: 'Main',
    is_owner: true,
    permissions: [],
    egg: { name: 'H0rizon' },
    status: null,
    startup: 'sh .h0/boot.sh',
  };

  it('falls back to the Add-ons browser without the engine', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (r: Request) => {
        const p = new URL(r.url).pathname;
        if (p === '/api/client/servers/srv')
          return json(200, { server: { ...server, startup: 'java -jar x.jar', egg: { name: 'Paper' } } });
        if (p.endsWith('/files/list'))
          return json(200, { entries: { total: 0, per_page: 200, page: 1, data: [] } });
        return json(404, {});
      }),
    );
    wrap(<ContentPage />, '/servers/srv/addons');
    expect(await screen.findByRole('heading', { name: 'Add-ons' }, { timeout: 4000 })).toBeInTheDocument();
  });

  it('lists installed content with updates, pins, flags and the update-all plan', async () => {
    const calls: { method: string; path: string; body: string }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (r: Request) => {
        const u = new URL(r.url);
        const body = r.method === 'GET' ? '' : await r.text();
        calls.push({ method: r.method, path: u.pathname + u.search, body });
        const p = u.pathname;
        const M = '/api/client/servers/srv/h0rizon/market';
        if (p === '/api/client/servers/srv') return json(200, { server });
        if (p === `${M}/targets`)
          return json(200, {
            targets: [
              {
                instance: 'survival',
                name: 'Survival',
                root: '/instances/survival',
                software: 'paper',
                version: '1.21.4',
                active: true,
              },
            ],
          });
        if (p === `${M}/installed`)
          return json(200, {
            channel: 'release',
            items: [
              {
                category: 'plugin',
                provider: 'modrinth',
                project_id: 'a',
                version_id: 'v1',
                version_number: '1.0',
                path: 'plugins/a.jar',
                size: 10,
                origin: 'marketplace',
                title: 'Alpha',
                update: true,
                latest_version_number: '1.1',
              },
              {
                category: 'plugin',
                provider: 'modrinth',
                project_id: 'b',
                version_id: 'v1',
                version_number: '2.0',
                path: 'plugins/b.jar',
                size: 10,
                origin: 'adopted',
                title: 'Beta',
                pinned: true,
                update: true,
              },
              {
                category: 'plugin',
                provider: 'hangar',
                project_id: 'c',
                version_id: 'v1',
                version_number: '3.0',
                path: 'plugins/c.jar',
                size: 10,
                origin: 'marketplace',
                title: 'Gamma',
                flag: { level: 'vulnerable', note: 'CVE-2026-1' },
              },
            ],
            unknown: [{ path: 'plugins/custom.jar', size: 4096 }],
          });
        if (p === `${M}/plan/update`)
          return json(200, {
            plan: plan({
              summary: { download_bytes: 1, adds: 1, replaces: 1, removes: 0, needs_restart: true },
            }),
          });
        return json(404, {});
      }),
    );
    wrap(<ContentPage />, '/servers/srv/addons');
    expect(await screen.findByRole('link', { name: 'Alpha' }, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getByText(/found on disk/)).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/Gamma.*known security problem.*CVE-2026-1/);
    expect(screen.getByText('plugins/custom.jar')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pinned' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('link', { name: 'Plugins' })).toHaveAttribute(
      'href',
      `/market/c/plugin?server=${encodeURIComponent('srv|survival')}`,
    );
    // the pinned one is not part of "update all"
    await userEvent.click(screen.getByRole('button', { name: 'Update all (1)' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/plan/update'))).toBe(true));
    const upd = calls.find((c) => c.path.endsWith('/plan/update'));
    expect(JSON.parse(upd?.body ?? '{}')).toEqual({ target: 'survival', items: [{ path: 'plugins/a.jar' }] });
    expect(await screen.findByRole('button', { name: 'Apply' })).toBeDisabled(); // replaces → typed confirm
  });
});
