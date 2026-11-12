import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import axe from 'axe-core';
import { useEffect } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Palette } from '@/components/shell/Palette';
import { ShortcutHelp } from '@/components/shell/shortcuts';
import { DialogHost, formDialog } from '@/components/ui/Dialog';
import { AccountPage } from '@/features/account/AccountPage';
import { Passkeys } from '@/features/account/Passkeys';
import { AddonsPage } from '@/features/addons/AddonsPage';
import { LoginPage } from '@/features/auth/LoginPage';
import { BackupsPage } from '@/features/backups/BackupsPage';
import { HistoryPage } from '@/features/console/HistoryPage';
import { Dashboard } from '@/features/dashboard/Dashboard';
import LinesViewer from '@/features/files/LinesViewer';
import SqliteViewer from '@/features/files/SqliteViewer';
import { TrashPage } from '@/features/files/TrashPage';
import { NetworkPage } from '@/features/network/NetworkPage';
import { SchedulesPage } from '@/features/schedules/SchedulesPage';
import { SettingsPage } from '@/features/settings/SettingsPage';
import { StartupPage } from '@/features/startup/StartupPage';
import { UsersPage } from '@/features/users/UsersPage';

/**
 * Plan §30 (Phase 9): automated accessibility checks. jsdom can't compute colour contrast, so that rule
 * is off here (contrast is verified against the DS tokens in research/design-tokens.md). Fails on
 * serious/critical axe violations.
 */
const server = {
  uuid: 'srv',
  uuid_short: 'a4ed0a21',
  name: 'Survival',
  description: '',
  is_owner: true,
  is_suspended: false,
  is_transferring: false,
  status: null,
  permissions: [],
  ignored_files: [],
  egg: { name: 'Paper', docker_images: { 'Java 21': 'img:21', 'Java 25': 'img:25' }, startup_commands: {} },
  startup: 'java -jar {{SERVER_JARFILE}}',
  image: 'img:25',
  limits: { memory: 4096, disk: 10240, cpu: 0, swap: 0 },
  allocation: null,
  feature_limits: { backups: 3, allocations: 3, databases: 1, schedules: 5 },
  auto_kill: { enabled: false, seconds: 0 },
  auto_start_behavior: 'unless_stopped',
  timezone: null,
  sftp_host: 'node.example',
  sftp_port: 2022,
  trash: { custom: false, defaults: { retention: 604800, usage_threshold: 90 } },
};
const page = (data: unknown[]) => ({ total: data.length, per_page: 100, page: 1, data });
const FIX: [RegExp, unknown][] = [
  [/^\/api\/client\/servers\/srv$/, { server }],
  [/\/resources$/, { resources: { state: 'offline' } }],
  [
    /^\/api\/client\/account$/,
    {
      user: {
        uuid: 'me',
        username: 'ofek',
        email: 'me@example.com',
        email_verified: true,
        totp_enabled: false,
        require_two_factor: false,
        admin: false,
        role: null,
      },
    },
  ],
  [
    /^\/api\/settings$/,
    {
      captcha_provider: { type: 'none' },
      app: { name: 'H0rizon', password_login_enabled: true, two_factor_accepted_methods: ['totp'] },
      server: { max_subuser_count: 25, max_schedule_step_count: 10 },
    },
  ],
  [
    /\/startup\/variables$/,
    {
      variables: [
        {
          name: 'Jar',
          env_variable: 'SERVER_JARFILE',
          value: 'server.jar',
          is_editable: true,
          is_secret: false,
          rules: ['required'],
        },
      ],
    },
  ],
  [
    /\/allocations$/,
    {
      allocations: page([
        {
          uuid: 'a',
          ip: '10.0.0.1',
          ip_alias: null,
          port: 25565,
          notes: null,
          is_primary: true,
          created: 'x',
        },
      ]),
    },
  ],
  [
    /\/subusers$/,
    {
      subusers: page([
        {
          user: { uuid: 'u1', username: 'alex', totp_enabled: true },
          permissions: ['control.console'],
          ignored_files: [],
          created: '2026-11-01T00:00:00Z',
        },
      ]),
    },
  ],
  [
    /\/schedules$/,
    {
      schedules: page([
        {
          uuid: 's',
          name: 'Nightly',
          enabled: true,
          triggers: [{ type: 'cron', schedule: '0 0 4 * * *' }],
          condition: { type: 'none' },
          created: 'x',
        },
      ]),
    },
  ],
  [
    /\/backups$/,
    {
      backups: page([
        {
          uuid: 'b',
          name: 'before update',
          is_successful: true,
          is_locked: false,
          bytes: 1048576,
          files: 3,
          completed: '2026-11-01T00:00:00Z',
          created: '2026-11-01T00:00:00Z',
        },
      ]),
    },
  ],
  [/\/backups\/usage$/, { usage: { server: 1048576, database_instance: 0 } }],
  [
    /\/files\/trash$/,
    {
      entries: page([
        {
          uuid: 't',
          name: 'ops.json',
          path: '/ops.json',
          directory: false,
          file: true,
          size: 10,
          deleted: '2026-11-01T00:00:00Z',
        },
      ]),
    },
  ],
  [
    /\/resources\/history$/,
    {
      history: {
        resolution: 60,
        points: [
          {
            start: '2026-11-09T10:00:00Z',
            cpu_average: 5,
            cpu_max: 9,
            memory_average_bytes: 100,
            memory_max_bytes: 200,
            disk_bytes: 300,
            network_rx_bytes: 10,
            network_tx_bytes: 5,
            states: { offline: 0, starting: 0, stopping: 0, running: 60 },
          },
          {
            start: '2026-11-09T10:01:00Z',
            cpu_average: 6,
            cpu_max: 8,
            memory_average_bytes: 100,
            memory_max_bytes: 200,
            disk_bytes: 300,
            network_rx_bytes: 10,
            network_tx_bytes: 5,
            states: { offline: 0, starting: 0, stopping: 0, running: 60 },
          },
        ],
        limits: [],
      },
    },
  ],
  [/\/files\/lines$/, { start_line: 1, end_line: 2, content: 'first line\nsecond line\n', eof: true }],
  [
    /\/files\/sqlite-query$/,
    {
      results: [
        {
          columns: [
            { name: 'name', type_name: 'TEXT', binary: false },
            { name: 'type', type_name: 'TEXT', binary: false },
          ],
          rows: [
            [
              { type: 'text', value: 'players', truncated: false },
              { type: 'text', value: 'table', truncated: false },
            ],
          ],
          rows_affected: 0,
          truncated: false,
        },
      ],
    },
  ],
  [
    /\/account\/security-keys$/,
    {
      security_keys: page([
        { uuid: 'k', name: 'Laptop', credential_id: 'x', last_used: null, created: '2026-11-01T00:00:00Z' },
      ]),
    },
  ],
  [/^\/api\/client\/servers$/, { servers: page([server]) }],
  [/^\/api\/client\/servers\/groups$/, { server_groups: [] }],
  [/^\/api\/client\/account\/activity$/, { activities: page([]) }],
  [
    /^\/api\/client\/permissions$/,
    {
      server_permissions: { control: { description: 'Control', permissions: { console: 'Send commands' } } },
    },
  ],
];

/** Opens the shared form dialog (input + dropdown + checkbox + hint) so axe sees it. */
function OpenFormDialog() {
  useEffect(() => {
    void formDialog({
      title: 'Compress 2 items',
      input: { label: 'Archive name' },
      choice: { label: 'Format', value: 'zip', options: [{ value: 'zip', label: '.zip' }] },
      checkbox: { label: 'Replace existing' },
      hint: () => 'Creates /a.zip',
    });
  }, []);
  return null;
}

function stub() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: Request) => {
      const p = new URL(input.url).pathname;
      const hit = FIX.find(([re]) => re.test(p));
      return new Response(JSON.stringify(hit ? hit[1] : {}), {
        status: hit ? 200 : 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }),
  );
}

function show(el: React.ReactNode, path = '/servers/srv/x') {
  const router = createMemoryRouter(
    [
      {
        path: '/servers/:id/x',
        element: (
          <main>
            {el}
            <DialogHost />
          </main>
        ),
      },
      { path: '/login', element: el },
      { path: '/me', element: <main>{el}</main> },
    ],
    { initialEntries: [path] },
  );
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

async function violations(container: HTMLElement) {
  const r = await axe.run(container, {
    rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
  });
  return r.violations
    .filter((v) => (process.env.A11Y_ALL ? true : v.impact === 'serious' || v.impact === 'critical'))
    .map((v) => `${v.id}(${v.impact}): ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
}

afterEach(() => vi.unstubAllGlobals());

describe('accessibility (axe, serious/critical)', () => {
  const cases: [string, React.ReactNode, string, string][] = [
    ['login', <LoginPage key="l" />, '/login', 'Sign in'],
    ['startup', <StartupPage key="s" />, '/servers/srv/x', 'Variables'],
    ['settings', <SettingsPage key="se" />, '/servers/srv/x', 'Danger zone'],
    ['network', <NetworkPage key="n" />, '/servers/srv/x', 'Primary'],
    ['users', <UsersPage key="u" />, '/servers/srv/x', 'alex'],
    ['schedules', <SchedulesPage key="sc" />, '/servers/srv/x', 'Nightly'],
    ['backups', <BackupsPage key="b" />, '/servers/srv/x', 'before update'],
    ['account', <AccountPage key="a" />, '/me', 'Save profile'],
    ['trash', <TrashPage key="t" />, '/servers/srv/x', 'ops.json'],
    ['history', <HistoryPage key="h" />, '/servers/srv/x', 'CPU load'],
    ['dashboard', <Dashboard key="d" />, '/me', 'Survival'],
    ['lines', <LinesViewer key="lv" serverId="srv" path="/latest.log" />, '/servers/srv/x', 'second line'],
    ['add-ons (Modrinth blocked)', <AddonsPage key="ad" />, '/servers/srv/x', 'Add-ons'],
    ['form dialog', <OpenFormDialog key="fd" />, '/servers/srv/x', 'Creates /a.zip'],
    ['palette', <Palette key="pal" serverId="srv" onClose={() => {}} />, '/servers/srv/x', 'Dashboard'],
    ['shortcut help', <ShortcutHelp key="sh" onClose={() => {}} />, '/servers/srv/x', 'Keyboard shortcuts'],
    ['passkeys', <Passkeys key="pk" />, '/me', 'Laptop'],
    ['sqlite', <SqliteViewer key="q" serverId="srv" path="/data.db" />, '/servers/srv/x', 'Page 1'],
  ];
  it('detects a real violation (sanity check)', async () => {
    const { container } = render(
      <main>
        <button type="button" />
        {/* biome-ignore lint/a11y/useAltText: deliberate violation for the axe sanity check */}
        <img src="x.png" />
      </main>,
    );
    const v = await violations(container);
    expect(v.some((x) => x.startsWith('button-name'))).toBe(true);
    expect(v.some((x) => x.startsWith('image-alt'))).toBe(true);
  });
  for (const [name, el, path, ready] of cases)
    it(name, async () => {
      stub();
      show(el, path);
      expect((await screen.findAllByText(ready)).length).toBeGreaterThan(0);
      // whole body, so portalled dialogs (palette, help, prompts) are checked too
      expect(await violations(document.body)).toEqual([]);
    });
});

describe('design tokens only (plan §30)', () => {
  it('components contain no raw hex/rgba colours', () => {
    const walk = (d: string): string[] =>
      readdirSync(d).flatMap((n) => {
        const p = join(d, n);
        return statSync(p).isDirectory() ? walk(p) : /\.tsx$/.test(n) && !n.includes('.test.') ? [p] : [];
      });
    const bad = walk(join(__dirname, '..')).flatMap((f) =>
      [...readFileSync(f, 'utf8').matchAll(/['"`][^'"`\n]*(#[0-9a-fA-F]{3,8}\b|rgba?\()[^'"`\n]*['"`]/g)].map(
        (m) => `${f}: ${m[0]}`,
      ),
    );
    expect(bad).toEqual([]);
  });
});
