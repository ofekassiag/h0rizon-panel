import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { settings, user } from '@/test/fixtures';
import { server as msw } from '@/test/msw';
import { renderApp } from '@/test/render';
import { diffSets } from './AllowList';
import { crumbs } from './Assets';
import { parseKv, targetConfigs, targetForm, targetMissing } from './BackupTargetEdit';
import { permWords } from './Devices';
import { configBody, deploymentProblem, matcherProblem, routesProblem } from './EggConfigEdit';
import { describeMatcher } from './EggConfigs';
import { eggPatch, variableBody } from './EggEdit';
import { readEgg } from './EggImport';
import { bulkEggs, newEggBody } from './EggManage';
import { repoCredentials, safeRepo } from './EggRepos';
import { fillPreview, templateBody, templateName } from './EmailTemplates';
import { badPath } from './Mounts';
import { checkRange, checkSettings, rangeState } from './Networking';
import { badNodeUrl, enrollCommand } from './NodeConnect';
import { nodeForm, nodePatch } from './NodeSettings';
import { parsePorts } from './Nodes';
import { describeMatcher as describeRule } from './oauthMatcher';
import { checkConfig } from './SelfServe';
import { providerForm, providerPatch } from './SignInProviderEdit';
import { runTransfer, transferBatches } from './Transfer';
import { badUsername } from './UserCreate';

const T = { timeout: 5000 };
const loc = { uuid: 'l1', name: 'Frankfurt', backup_configuration: null, created: '' };
const node = (n: number) => ({
  uuid: `n${n}`,
  name: `node${n}`,
  location: loc,
  backup_configuration: { uuid: 'b', name: 'S3' },
  maintenance_enabled: false,
  memory: 1,
  disk: 1,
  created: '',
});
const owner = (u: string) => ({
  uuid: `u-${u}`,
  username: u,
  email: `${u}@x.com`,
  admin: false,
  totp_enabled: false,
  created: '',
});
const srv = (i: number, name: string, extra: Record<string, unknown> = {}) => ({
  uuid: `s${i}`,
  uuid_short: `s${i}000000`,
  name,
  node: node(i === 3 ? 2 : 1),
  owner: owner(i === 2 ? 'alex' : 'steve'),
  egg: { name: 'Paper' },
  nest: { name: 'Minecraft' },
  allocation: null,
  status: null,
  is_suspended: false,
  is_transferring: false,
  limits: { cpu: 100, memory: 1024, disk: 1024, swap: 0, memory_overhead: 0 },
  feature_limits: { allocations: 1, databases: 0, backups: 1, schedules: 1 },
  startup: 'java',
  image: 'java_21',
  created: '2026-01-01T00:00:00Z',
  ...extra,
});
const SERVERS = [srv(1, 'survival'), srv(2, 'skyblock'), srv(3, 'lobby', { status: 'install_failed' })];
const page = <T,>(key: string, data: T[]) => ({
  [key]: { total: data.length, per_page: 100, page: 1, data },
});

const card = (id: string, name: string) => ({
  id,
  slug: id,
  name,
  summary: 'An island.',
  tags: [],
  kind: 'preset',
  software: 'paper',
  version: '',
  publisher: { uuid: 'p1', name: 'steve', verified: false },
  downloads: 3,
  rating: { avg: null, count: 0 },
  health: null,
  verified_build: false,
  cover_url: null,
  updated_at: '',
});
const manifest = {
  schema: 'h0preset/1',
  name: 'x',
  version: '1.0.0',
  game: 'minecraft',
  software: { id: 'paper', version: '1.21.4' },
  components: [],
};
const QUEUE = {
  presets: [
    {
      preset: card('pr1', 'Skyblock Classic'),
      version: '1.0.0',
      changelog: '',
      manifest,
      submitted_at: '2026-11-16T10:00:00Z',
    },
    {
      preset: card('pr2', 'Warp Master'),
      version: '2.0.0',
      changelog: '',
      manifest,
      submitted_at: '2026-11-16T11:00:00Z',
    },
  ],
  reports: [
    {
      id: 'rp1',
      target_kind: 'review',
      target_ref: 'rv1',
      reason: 'spam',
      body: 'Buy gold',
      reporter_name: 'alex',
      created_at: '2026-11-16T09:00:00Z',
    },
  ],
};
const SS = {
  enabled: false,
  node_uuid: null,
  egg_uuid: null,
  memory_mb: 4096,
  disk_mb: 20480,
  cpu_percent: 200,
  port_start: 25600,
  port_end: 25699,
  backups: 3,
  schedules: 5,
};
const ANN = {
  uuid: 'an1',
  type: 'warning',
  enabled: true,
  enabled_start: null,
  enabled_end: null,
  dismissible: true,
  dismissible_end: null,
  title: 'Maintenance tonight',
  title_translations: {},
  content: 'Back by **midnight**.',
  content_translations: {},
  locations: [],
  nodes: [],
  backup_configurations: [],
  eggs: [],
  created: '',
};
const ROLE = {
  uuid: 'r1',
  name: 'Support',
  description: null,
  require_two_factor: false,
  admin_permissions: ['servers.read'],
  server_permissions: [],
  created: '',
};
const SMTP_PASS = 'hunter2-smtp-secret';
const ADMIN_SETTINGS = {
  app: {
    name: 'H0rizon',
    url: 'https://panel.example.com',
    language: 'en',
    registration_enabled: true,
    two_factor_requirement: 'none',
  },
  mail_mode: {
    type: 'smtp',
    host: 'smtp.example.com',
    port: 587,
    tls_mode: 'start_tls',
    username: 'mailer',
    password: SMTP_PASS,
    from_address: 'no-reply@example.com',
    from_name: null,
    skip_cert_validation: false,
  },
  captcha_provider: { type: 'none' },
  storage_driver: {
    type: 's3',
    public_url: 'https://cdn.example.com',
    access_key: 'AKIA1',
    secret_key: 'S3-SECRET-VALUE',
    bucket: 'assets',
    region: 'eu-central-1',
    endpoint: 'https://s3.example.com',
    path_style: false,
  },
  ratelimits: { auth_login: { hits: 5, window_seconds: 60 } },
  server: { trash: { retention: 604_800, usage_threshold: 90 }, container_prelude: '' },
  updates: { wings_release_token: 'WINGS-RELEASE-SECRET', db_agent_release_token: null },
};

const NET = {
  settings: {
    firewall: 'none',
    oci_auth: 'instance_principal',
    oci_region: null,
    oci_nsg_id: null,
    source_cidr: '0.0.0.0/0',
  },
  status: { last_sync: null, last_error: null, external_rules: null },
  pools: [
    {
      uuid: 'p1',
      node_uuid: 'n1',
      node_name: 'node1',
      name: 'Game ports',
      ip: '10.0.0.1',
      ip_alias: null,
      start_port: 20000,
      end_port: 30000,
      enabled: true,
      ports: 10001,
      used: 3,
    },
  ],
  exceptions: [],
  rules: [],
  max_rules: 100,
  denied_ports: [22, 80, 443, 2022, 5432, 6379, 8000, 8080],
};

function setup() {
  const calls: { method: string; path: string; body: unknown }[] = [];
  const rec = async ({ request }: { request: Request }) => {
    const text = await request.text();
    calls.push({
      method: request.method,
      path: new URL(request.url).pathname,
      body: text ? JSON.parse(text) : null,
    });
    return HttpResponse.json({});
  };
  msw.use(
    http.get('*/api/settings', () => HttpResponse.json(settings)),
    http.get('*/api/client/account', () => HttpResponse.json({ user: { ...user, admin: true } })),
    http.get('*/api/announcements', () => HttpResponse.json({ announcements: [] })),
    http.get('*/api/client/servers', () => HttpResponse.json(page('servers', []))),
    http.get('*/api/admin/stats/general', () =>
      HttpResponse.json({
        stats: {
          users: 12,
          servers: 3,
          nodes: 2,
          nest_eggs: 4,
          roles: 1,
          locations: 1,
          database_hosts: 0,
          backup_configurations: 1,
        },
      }),
    ),
    http.get('*/api/admin/stats/backups', () => HttpResponse.json({ errors: ['x'] }, { status: 500 })),
    http.get('*/api/admin/servers', () => HttpResponse.json(page('servers', SERVERS))),
    http.get('*/api/admin/h0rizon/servers/status', () =>
      HttpResponse.json({ errors: ['x'] }, { status: 404 }),
    ),
    http.get('*/api/admin/h0rizon/views', () => HttpResponse.json({ errors: ['x'] }, { status: 404 })),
    http.get('*/mcjars.app/api/v2/types', () => HttpResponse.json({ success: true, types: {} })),
    http.get('*/api/admin/servers/:id', () => HttpResponse.json({ server: SERVERS[0] })),
    http.get('*/api/admin/nodes', () => HttpResponse.json(page('nodes', [node(1), node(2)]))),
    http.get('*/api/admin/nodes/n1/system/stats', () =>
      HttpResponse.json({
        stats: { cpu: { used: 10, threads: 4 }, memory: { used: 1, total: 2 }, disk: { used: 1, total: 2 } },
      }),
    ),
    http.get('*/api/admin/nodes/n2/system/stats', () =>
      HttpResponse.json({ errors: ['down'] }, { status: 502 }),
    ),
    http.get('*/api/admin/nodes/:n/servers/resources', () =>
      HttpResponse.json({
        resources: {
          s1: {
            state: 'running',
            memory_bytes: 1,
            disk_bytes: 1,
            cpu_absolute: 1,
            uptime: 1,
            network: { rx_bytes: 0, tx_bytes: 0 },
          },
        },
      }),
    ),
    http.get('*/api/admin/system/overview', () => HttpResponse.json({ version: '1.2.9' })),
    http.get('*/api/admin/system/updates', () => HttpResponse.json({ update_information: null })),
    http.get('*/api/admin/system/updates/nodes', () =>
      HttpResponse.json({ outdated_nodes: page('x', []).x, failed_nodes: 0 }),
    ),
    http.get('*/api/admin/settings', () => HttpResponse.json({ settings: ADMIN_SETTINGS })),
    http.get('*/api/admin/nests', () => HttpResponse.json(page('nests', []))),
    http.get('*/api/admin/h0rizon/market/queue', () => HttpResponse.json(QUEUE)),
    http.get('*/api/client/h0rizon/market/presets/:slug', () =>
      HttpResponse.json({ errors: ['x'] }, { status: 404 }),
    ),
    http.get('*/api/client/h0rizon/market/publishers/:uuid', () =>
      HttpResponse.json({ publisher: { uuid: 'p1', name: 'steve', verified: false }, presets: [{}] }),
    ),
    http.post('*/api/admin/h0rizon/market/*', rec),
    http.get('*/api/admin/activity', () => HttpResponse.json(page('activities', []))),
    http.get('*/api/admin/users', () =>
      HttpResponse.json(
        page('users', [
          {
            ...owner('steve'),
            email_verified: true,
            suspended: false,
            two_factor_methods: ['totp'],
            totp_enabled: true,
          },
        ]),
      ),
    ),
    http.get('*/api/admin/users/:id', () =>
      HttpResponse.json({
        user: {
          ...owner('steve'),
          email_verified: true,
          suspended: false,
          two_factor_methods: ['totp'],
          totp_enabled: true,
          language: 'en',
        },
      }),
    ),
    http.get('*/api/client/servers/:id/h0rizon/minecraft/players/history', () =>
      HttpResponse.json({ errors: ['x'] }, { status: 404 }),
    ),
    http.get('*/api/client/servers/:id/resources/history', () =>
      HttpResponse.json({ history: { points: [] } }),
    ),
    http.patch('*/api/admin/servers/:id', rec),
    http.patch('*/api/admin/roles/:id', rec),
    http.get('*/api/admin/h0rizon/market/flags', () =>
      HttpResponse.json({
        items: [
          {
            provider: 'modrinth',
            project_id: 'badplugin',
            version_id: null,
            level: 'malicious',
            note: 'Steals ops',
          },
        ],
      }),
    ),
    http.put('*/api/admin/h0rizon/market/flags', rec),
    http.get('*/api/admin/h0rizon/market/curseforge', () => HttpResponse.json({ configured: true })),
    http.put('*/api/admin/h0rizon/market/curseforge', rec),
    http.get('*/api/admin/h0rizon/selfserve', () => HttpResponse.json({ config: SS })),
    // Networking (extension 1.7): no pools unless a test adds them
    http.get('*/api/admin/h0rizon/networking/nodes/:id/pick', () =>
      HttpResponse.json({ pools: false, allocation: null }),
    ),
    http.get('*/api/admin/h0rizon/networking', () => HttpResponse.json(NET)),
    http.put('*/api/admin/h0rizon/networking/settings', rec),
    http.post('*/api/admin/h0rizon/networking/pools', rec),
    http.patch('*/api/admin/h0rizon/networking/pools/:id', rec),
    http.delete('*/api/admin/h0rizon/networking/pools/:id', rec),
    http.post('*/api/admin/h0rizon/networking/exceptions', rec),
    http.delete('*/api/admin/h0rizon/networking/exceptions/:id', rec),
    http.post('*/api/admin/h0rizon/networking/sync', () =>
      HttpResponse.json({ ok: true, message: 'ok', added: 2, removed: 0, external: 1 }),
    ),
    http.get('*/api/admin/h0rizon/networking/activity', () =>
      HttpResponse.json({
        events: [
          {
            id: 1,
            created: '2026-11-28T10:00:00Z',
            level: 'info',
            message: 'Opened TCP 20000–30000',
            data: {},
          },
        ],
      }),
    ),
    http.put('*/api/admin/h0rizon/selfserve', rec),
    http.get('*/api/admin/h0rizon/quotas', () =>
      HttpResponse.json({ quotas: [{ user_uuid: 'u-alex', username: 'alex', max_servers: 2, used: 1 }] }),
    ),
    http.put('*/api/admin/h0rizon/quotas/:user', rec),
    http.get('*/api/admin/h0rizon/player-history', () => HttpResponse.json({ enabled: false })),
    http.put('*/api/admin/h0rizon/player-history', rec),
    http.post('*/api/admin/locations', rec),
    http.get('*/api/admin/locations', () =>
      HttpResponse.json(
        page('locations', [
          { uuid: 'l1', name: 'Frankfurt', description: null, backup_configuration: null, created: '' },
        ]),
      ),
    ),
    http.get('*/api/admin/locations/counts', () =>
      HttpResponse.json({ locations: { l1: { location_nodes: 2, location_servers: 3 } } }),
    ),
    http.get('*/api/admin/backup-configurations', () =>
      HttpResponse.json(page('backup_configurations', [{ uuid: 'b1', name: 'S3' }])),
    ),
    http.patch('*/api/admin/announcements/:id', rec),
    http.post('*/api/admin/announcements', async (a) => {
      await rec(a);
      return HttpResponse.json({ announcement: { ...ANN, uuid: 'an2' } });
    }),
    http.get('*/api/admin/announcements', () => HttpResponse.json(page('announcements', [ANN]))),
    http.get('*/api/admin/announcements/:id', () => HttpResponse.json({ announcement: ANN })),
    http.get('*/api/admin/roles', () => HttpResponse.json(page('roles', [ROLE]))),
    http.get('*/api/admin/roles/:id', () => HttpResponse.json({ role: ROLE })),
    http.get('*/api/client/permissions', () =>
      HttpResponse.json({
        user_permissions: {},
        server_permissions: {
          control: { description: '', permissions: { console: 'Send commands', start: 'Start' } },
        },
        admin_permissions: {
          servers: { description: '', permissions: { read: 'View servers', update: 'Edit servers' } },
        },
      }),
    ),
    http.patch('*/api/admin/nodes/:id', rec),
    http.post('*/api/admin/nodes/:id/allocations', rec),
    http.get('*/api/admin/nodes/:id/servers', () => HttpResponse.json(page('servers', [SERVERS[0]]))),
    http.get('*/api/admin/nodes/:id/allocations', () =>
      HttpResponse.json(
        page('allocations', [
          { uuid: 'a1', ip: '10.0.0.1', port: 25565, server: { uuid: 's1', name: 'survival' }, created: '' },
          { uuid: 'a2', ip: '10.0.0.1', port: 25566, server: null, created: '' },
        ]),
      ),
    ),
    http.get('*/api/admin/nodes/:id/system/overview', () =>
      HttpResponse.json({
        version: '1.11.3',
        architecture: 'x86_64',
        kernel_version: '6',
        cpu: { name: 'EPYC', cpu_count: 4 },
      }),
    ),
    http.post('*/api/admin/nodes/:n/servers/power', rec),
    http.put('*/api/admin/settings', rec),
    http.delete('*/api/admin/users/:id/two-factor', rec),
  );
  return calls;
}

describe('Admin area', { timeout: 20_000 }, () => {
  it('shows the overview with what needs attention and servers by state', async () => {
    setup();
    renderApp('/manage');
    expect(await screen.findByText('node2 is unreachable', {}, T)).toBeInTheDocument();
    expect(screen.getByText('Install failed on lobby')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Admin' })).toBeInTheDocument();
    expect(await screen.findByText('Captcha on sign-up', {}, T)).toBeInTheDocument();
  });

  it('admin shell: a section folds open, Ctrl B leaves icons only and a section then opens its first page', async () => {
    localStorage.removeItem('h0:admin-open');
    localStorage.removeItem('h0:admin-mini');
    setup();
    renderApp('/manage');
    const nav = await screen.findByRole('navigation', { name: 'Admin' }, T);
    const users = within(nav).getByRole('button', { name: /^Users/ });
    expect(users).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(users);
    expect(users).toHaveAttribute('aria-expanded', 'true');
    expect(within(nav).getByRole('link', { name: 'Roles' })).toBeInTheDocument();
    const shell = nav.closest('.h0-ai');
    await userEvent.keyboard('{Control>}b{/Control}');
    expect(shell).toHaveAttribute('data-mini');
    await userEvent.click(within(nav).getByRole('button', { name: /^Users/ }));
    const here = screen.getByRole('navigation', { name: 'You are here' });
    await waitFor(() => expect(here).toHaveTextContent('UsersAll users'), T);
    await userEvent.click(screen.getByRole('button', { name: 'Toggle sidebar' }));
    expect(shell).not.toHaveAttribute('data-mini');
  });

  it('filters servers by state and suspends one', async () => {
    const calls = setup();
    renderApp('/manage/servers?state=install_failed');
    expect(await screen.findByRole('row', { name: /lobby/ }, T)).toBeInTheDocument();
    expect(screen.queryByRole('row', { name: /survival/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Remove status filter' }));
    await userEvent.click(await screen.findByRole('button', { name: 'More for skyblock' }, T));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Suspend…' }));
    const d = await screen.findByRole('dialog', { name: 'Suspend skyblock?' });
    await userEvent.click(within(d).getByRole('button', { name: 'Suspend' }));
    await waitFor(
      () => expect(calls.find((c) => c.path.endsWith('/servers/s2'))?.body).toEqual({ suspended: true }),
      T,
    );
  });

  it('All servers: a one-server confirm shows that server\u2019s icon, a multi-server confirm shows none', async () => {
    setup();
    renderApp('/manage/servers');
    await userEvent.click(await screen.findByRole('button', { name: 'More for skyblock' }, T));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Suspend\u2026' }));
    const one = await screen.findByRole('dialog', { name: 'Suspend skyblock?' });
    expect(one.querySelector('.h0d-tile img')).not.toBeNull();
    await userEvent.click(within(one).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Suspend skyblock?' })).toBeNull());
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select skyblock' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select survival' }));
    const bar = screen.getByRole('toolbar', { name: 'Selected servers' });
    await userEvent.click(within(bar).getByRole('button', { name: 'Suspend' }));
    const many = await screen.findByRole('dialog', { name: 'Suspend 2 servers?' });
    expect(many.querySelector('.h0d-tile')).toBeNull();
  });

  it('saves changed limits on a server', async () => {
    const calls = setup();
    renderApp('/manage/servers/s1');
    await userEvent.click(await screen.findByRole('tab', { name: 'Build & limits' }, T));
    const mem = screen.getByRole('textbox', { name: 'Memory' });
    await userEvent.clear(mem);
    await userEvent.type(mem, '2048');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/servers/s1'))).toBe(true), T);
    expect(calls[0]?.body).toMatchObject({ limits: { memory: 2048 } });
  });

  it('sets swap to unlimited (-1), off (0) or a limit on a server', async () => {
    const calls = setup();
    renderApp('/manage/servers/s1');
    await userEvent.click(await screen.findByRole('tab', { name: 'Build & limits' }, T));
    const swap = screen.getByRole('radiogroup', { name: 'Swap' });
    await userEvent.click(within(swap).getByRole('radio', { name: 'Unlimited' }));
    expect(screen.queryByRole('textbox', { name: 'Swap limit' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/servers/s1'))).toBe(true), T);
    expect(calls[0]?.body).toMatchObject({ limits: { swap: -1 } });
    await userEvent.click(within(swap).getByRole('radio', { name: 'Up to' }));
    const lim = screen.getByRole('textbox', { name: 'Swap limit' });
    await userEvent.clear(lim);
    await userEvent.type(lim, '512');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.length).toBe(2), T);
    expect(calls[1]?.body).toMatchObject({ limits: { swap: 512 } });
    // typing never flips the mode; an empty size can't be saved
    await userEvent.clear(lim);
    expect(screen.getByRole('textbox', { name: 'Swap limit' })).toBeInTheDocument();
    expect(screen.getByText('Give swap a size, or pick Off.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    await userEvent.type(lim, '0');
    expect(within(swap).getByRole('radio', { name: 'Up to' })).toHaveAttribute('aria-checked', 'true');
    await userEvent.type(lim, '64');
    await userEvent.click(within(swap).getByRole('radio', { name: 'Off' }));
    await userEvent.click(within(swap).getByRole('radio', { name: 'Up to' }));
    expect(screen.getByRole('textbox', { name: 'Swap limit' })).toHaveValue('064');
  });

  it('turns off a user’s two-step sign-in', async () => {
    const calls = setup();
    renderApp('/manage/users/u-steve');
    await userEvent.click(await screen.findByRole('button', { name: 'Turn off…' }, T));
    const d = await screen.findByRole('dialog', { name: /Turn off two-step/ });
    await userEvent.click(within(d).getByRole('button', { name: 'Turn off' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'DELETE')).toBe(true), T);
  });

  it('saves only the changed settings section', async () => {
    const calls = setup();
    renderApp('/manage/settings/accounts');
    await userEvent.click(await screen.findByRole('switch', { name: 'Anyone can create an account' }, T));
    await userEvent.click(screen.getByRole('radio', { name: 'Admins' }));
    expect(screen.getByText(/Unsaved changes · 2 fields/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true), T);
    expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({
      app: { registration_enabled: false, two_factor_requirement: 'admins' },
    });
  });

  it('never shows the SMTP password and keeps it unless replaced', async () => {
    const calls = setup();
    const { container } = renderApp('/manage/settings/email');
    expect(await screen.findByRole('button', { name: 'Replace' }, T)).toBeInTheDocument();
    expect(screen.getByText('Set')).toBeInTheDocument();
    expect(container.ownerDocument.body.innerHTML).not.toContain(SMTP_PASS);
    const host = screen.getByRole('textbox', { name: 'Host' });
    await userEvent.clear(host);
    await userEvent.type(host, 'mail.example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true), T);
    expect(calls.find((c) => c.method === 'PUT')?.body).toMatchObject({
      mail_mode: { type: 'smtp', host: 'mail.example.com', password: SMTP_PASS },
    });
    expect(container.ownerDocument.body.innerHTML).not.toContain(SMTP_PASS);
  });

  it('never shows the S3 secret key and keeps it unless replaced', async () => {
    const calls = setup();
    const { container } = renderApp('/manage/settings/storage');
    const bucket = await screen.findByRole('textbox', { name: 'Bucket' }, T);
    expect(container.ownerDocument.body.innerHTML).not.toContain('S3-SECRET-VALUE');
    await userEvent.clear(bucket);
    await userEvent.type(bucket, 'media');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true), T);
    expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({
      storage_driver: { ...ADMIN_SETTINGS.storage_driver, bucket: 'media' },
    });
    expect(container.ownerDocument.body.innerHTML).not.toContain('S3-SECRET-VALUE');
  });

  it('reviews the queue: reject needs a note, approve moves on', async () => {
    const calls = setup();
    renderApp('/manage/market');
    await userEvent.click(await screen.findByRole('button', { name: 'Start reviewing' }, T));
    const d = await screen.findByRole('dialog', { name: 'Skyblock Classic 1.0.0' });
    await userEvent.click(within(d).getByRole('radio', { name: /Reject/ }));
    expect(within(d).getByRole('button', { name: 'Reject and next' })).toBeDisabled();
    await userEvent.click(within(d).getByRole('button', { name: 'Not original' }));
    await userEvent.click(within(d).getByRole('button', { name: 'Reject and next' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/presets/pr1/reject'))).toBe(true), T);
    expect(calls.find((c) => c.path.endsWith('/reject'))?.body).toEqual({ reason: 'Not original.' });
  });

  it('resolves a report', async () => {
    const calls = setup();
    renderApp('/manage/market');
    await userEvent.click(await screen.findByRole('tab', { name: /Reports/ }, T));
    await userEvent.click(await screen.findByRole('button', { name: 'Resolve report rp1' }, T));
    const d = await screen.findByRole('dialog', { name: 'Resolve report' });
    await userEvent.type(within(d).getByRole('textbox'), 'Hid the spam');
    await userEvent.click(within(d).getByRole('checkbox', { name: 'Also hide the review' }));
    await userEvent.click(within(d).getByRole('button', { name: 'Resolve' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/reports/rp1/resolve'))).toBe(true), T);
    expect(calls.find((c) => c.path.endsWith('/reviews/rv1/hide'))?.body).toEqual({ reason: 'Hid the spam' });
  });

  it('creates a server through the stepper', async () => {
    const calls = setup();
    msw.use(
      http.get('*/api/admin/nests', () =>
        HttpResponse.json(page('nests', [{ uuid: 'ns', name: 'Minecraft' }])),
      ),
      http.get('*/api/admin/nests/ns/eggs', () =>
        HttpResponse.json(
          page('eggs', [
            { uuid: 'e1', name: 'Paper' },
            // the owner's H0rizon egg is renamed "Minecraft" live: it's known by its launcher
            { uuid: 'e2', name: 'Minecraft', startup_commands: { Default: 'sh .h0/boot.sh' } },
          ]),
        ),
      ),
      http.get('*/api/admin/nests/ns/eggs/e2', () =>
        HttpResponse.json({
          egg: {
            startup_commands: { Default: 'java -jar server.jar' },
            docker_images: { 'Java 21': 'ghcr.io/x/java:21' },
          },
        }),
      ),
      http.get('*/api/admin/nests/ns/eggs/e2/variables', () =>
        HttpResponse.json({
          variables: [
            { env_variable: 'VERSION', name: 'Version', default_value: 'latest', is_secret: false },
          ],
        }),
      ),
      http.get('*/api/admin/nodes/n1/allocations/available', () =>
        HttpResponse.json(page('allocations', [{ uuid: 'a1', ip: '10.0.0.1', port: 25565, created: '' }])),
      ),
      http.post('*/api/admin/servers', async ({ request }) => {
        calls.push({ method: 'POST', path: '/api/admin/servers', body: await request.json() });
        return HttpResponse.json({ server: { uuid: 's9', name: 'newbie' } });
      }),
      // the H0rizon egg: a preset from the marketplace, its software from MCJars, then the preset job
      http.get('*/api/client/h0rizon/market/presets', () =>
        HttpResponse.json({
          presets: [
            {
              id: 'p1',
              slug: 'skyblock-classic',
              name: 'Skyblock Classic',
              summary: '',
              tags: [],
              kind: 'preset',
              software: 'paper',
              version: '1.21.4',
              publisher: { uuid: 'u1', name: 'steve', verified: true },
              downloads: 1,
              rating: { avg: null, count: 0 },
              health: null,
              verified_build: true,
              cover_url: null,
              updated_at: '',
            },
          ],
          total: 1,
        }),
      ),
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
      http.get('https://mcjars.app/api/v1/build/232', () =>
        HttpResponse.json({
          success: true,
          build: {
            id: 232,
            name: '#232',
            installation: [
              [{ type: 'download', url: 'https://fill-data.papermc.io/p.jar', file: 'server.jar' }],
            ],
          },
        }),
      ),
      http.get('*/api/admin/servers/s9', () => HttpResponse.json({ server: { status: null } })),
      http.post('*/api/client/servers/s9/files/pull', async ({ request }) => {
        calls.push({ method: 'POST', path: '/files/pull', body: await request.json() });
        return HttpResponse.json({});
      }),
      http.post('*/api/client/servers/s9/files/write', () => HttpResponse.json({})),
      http.get('*/api/client/servers/s9/files/contents', () =>
        HttpResponse.json({ errors: ['nf'] }, { status: 404 }),
      ),
      http.get('*/api/client/servers/s9/resources', () =>
        HttpResponse.json({ resources: { state: 'offline' } }),
      ),
      http.post('*/api/client/servers/s9/h0rizon/market/presets/plan', async ({ request }) => {
        calls.push({ method: 'POST', path: '/presets/plan', body: await request.json() });
        return HttpResponse.json({ plan: { sha256: 'x', blocked: null, summary: {} }, diff: {} });
      }),
      http.post('*/api/client/servers/s9/h0rizon/market/jobs', () =>
        HttpResponse.json({ job: { id: 'j', state: 'succeeded' } }),
      ),
    );
    renderApp('/manage/servers');
    await userEvent.click(await screen.findByRole('button', { name: 'Create server' }, T));
    // the Focus wizard (shadcn): one question per screen, the software step in the panel's chosen style
    const d = await screen.findByRole('dialog', { name: 'What should it be called?' });
    await userEvent.type(within(d).getByLabelText('Name'), 'newbie');
    await userEvent.click(within(d).getByRole('button', { name: 'Continue' }));
    // every Minecraft server uses the H0rizon egg: it is picked already, listed first (plan 1.2)
    const h0 = await within(d).findByRole('radio', { name: /^Minecraft/ }, T);
    await waitFor(() => expect(h0).toHaveAttribute('aria-checked', 'true'), T);
    expect(within(d).getAllByRole('radio')[0]).toBe(h0);
    await userEvent.click(within(d).getByRole('button', { name: 'Continue' }));
    // picking an answer moves on by itself
    await userEvent.click(await within(d).findByRole('radio', { name: /steve/ }, T));
    await userEvent.click(await within(d).findByRole('radio', { name: /node1/ }, T));
    // the node's first free address is preselected
    await waitFor(
      () => expect(within(d).getByRole('combobox', { name: 'Address' })).toHaveTextContent('10.0.0.1:25565'),
      T,
    );
    await userEvent.click(within(d).getByRole('button', { name: 'Continue' }));
    // Ruler: start from a preset; the first one is picked
    await userEvent.click(await within(d).findByRole('radio', { name: 'Preset' }, T));
    expect(await within(d).findByRole('option', { name: /Skyblock Classic/ }, T)).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await userEvent.click(within(d).getByRole('button', { name: 'Continue' }));
    // size: Medium unless changed
    expect(within(d).getByRole('radio', { name: /Medium/ })).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(within(d).getByRole('button', { name: 'Continue' }));
    expect(within(d).getByText(/Skyblock Classic \(preset\)/)).toBeInTheDocument();
    await userEvent.click(within(d).getByRole('button', { name: 'Create server' }));
    await waitFor(
      () => expect(calls.some((c) => c.method === 'POST' && c.path === '/api/admin/servers')).toBe(true),
      T,
    );
    expect(calls.find((c) => c.path === '/api/admin/servers')?.body).toMatchObject({
      name: 'newbie',
      egg_uuid: 'e2',
      owner_uuid: 'u-steve',
      node_uuid: 'n1',
      allocation_uuid: 'a1',
      image: 'ghcr.io/x/java:21',
      startup: 'java -jar server.jar',
      variables: [{ env_variable: 'VERSION', value: 'latest' }],
      limits: { memory: 4096, disk: 20480, cpu: 200, swap: 0 },
    });
    expect(await screen.findByRole('link', { name: 'Open server' }, T)).toBeInTheDocument();
    // after the server's install: the first instance from MCJars, then the preset on it
    await waitFor(() => expect(calls.some((c) => c.path === '/presets/plan')).toBe(true), T);
    expect(calls.find((c) => c.path === '/files/pull')?.body).toMatchObject({
      root: '/instances/default',
    });
    expect(calls.find((c) => c.path === '/presets/plan')?.body).toMatchObject({
      preset: 'skyblock-classic',
      target: 'default',
    });
  });

  it('searches admin groups with Ctrl K and lists alerts under the bell', async () => {
    setup();
    renderApp('/manage');
    expect(await screen.findByText('node2 is unreachable', {}, T)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^Alerts, \d+ unread$/ }));
    const pop = await screen.findByRole('dialog', { name: 'Alerts' });
    expect(within(pop).getByText('Install failed on lobby')).toBeInTheDocument();
    await userEvent.click(within(pop).getByRole('button', { name: 'Mark all read' }));
    expect(screen.getByRole('button', { name: 'Alerts' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await userEvent.keyboard('{Control>}k{/Control}');
    const box = await screen.findByRole('combobox', { name: 'Search everything' });
    await userEvent.type(box, 'skyb');
    expect(await screen.findByRole('option', { name: /skyblock/ }, T)).toBeInTheDocument();
    await userEvent.clear(box);
    await userEvent.type(box, 'email');
    expect(
      await screen.findByRole('option', { name: /Settings › Email(?! templates)/ }, T),
    ).toBeInTheDocument();
  });

  it('All servers: the sentence filters, and a server that needs you opens with its one fix', async () => {
    setup();
    renderApp('/manage/servers');
    const sentence = await screen.findByTestId('fleet-sentence', {}, T);
    expect(sentence.textContent?.replace(/\s+/g, ' ')).toContain(
      '3 servers on 2 nodes. 1 is running, 1 is stopped and 1 needs you.',
    );
    await userEvent.click(within(sentence).getByRole('button', { name: /1 needs you/ }));
    expect(within(sentence).getByRole('button', { name: /1 needs you/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.queryByRole('row', { name: /survival/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('row', { name: /lobby/ }));
    const sheet = await screen.findByRole('dialog', { name: 'lobby' }, T);
    expect(within(sheet).getByText('lobby didn’t install.')).toBeInTheDocument();
    expect(within(sheet).getByText(/The install script failed on node2/)).toBeInTheDocument();
    expect(within(sheet).getByRole('button', { name: 'See the log' })).toBeInTheDocument();
    // the sheet is a modal drawer: close it before using the page behind it
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'lobby' })).toBeNull());
    await userEvent.click(within(sentence).getByRole('button', { name: /3 servers/ }));
    expect(await screen.findByRole('row', { name: /survival/ }, T)).toBeInTheDocument();
  });

  it('All servers: groups by node, folds a group and selects a whole group', async () => {
    setup();
    renderApp('/manage/servers');
    await screen.findByRole('checkbox', { name: 'Select survival' }, T);
    // Radix Select by keyboard (jsdom has no pointer capture): open on the selected item (None), down to Node
    screen.getByRole('combobox', { name: 'Group by' }).focus();
    await userEvent.keyboard('{ArrowDown}');
    await screen.findByRole('option', { name: 'Node' }, T);
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{Enter}');
    const g1 = await screen.findByRole('button', { name: /^node1/ }, T);
    expect(g1).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: /^node2/ })).toBeInTheDocument();
    await userEvent.click(g1);
    expect(g1).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select node1' }));
    const bar = screen.getByRole('toolbar', { name: 'Selected servers' });
    expect(within(bar).getByText('2 selected')).toBeInTheDocument();
  });

  it('All servers: the Focus sheet slides over the page as a drawer; the table keeps every column', async () => {
    setup();
    renderApp('/manage/servers');
    await userEvent.click(await screen.findByRole('row', { name: /survival/ }, T));
    const drawer = await screen.findByRole('dialog', { name: 'survival' }, T);
    expect(drawer).toHaveAttribute('data-slot', 'drawer-popup');
    // behind the drawer (hidden from assistive tech while it's open) the table didn't give up Owner and Address
    for (const col of ['Owner', 'Address'])
      expect(screen.getByRole('columnheader', { name: col, hidden: true })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'survival' })).toBeNull());
  });

  it('All servers: the segment bar follows the filter, so every segment opens its server', async () => {
    setup();
    renderApp('/manage/servers');
    const sentence = await screen.findByTestId('fleet-sentence', {}, T);
    await userEvent.click(within(sentence).getByRole('button', { name: /1 needs you/ }));
    const bar = screen.getByRole('group', { name: 'Every server by state' });
    expect(within(bar).queryByRole('button', { name: /survival/ })).toBeNull();
    await userEvent.click(within(bar).getByRole('button', { name: /lobby/ }));
    expect(await screen.findByRole('dialog', { name: 'lobby' }, T)).toBeInTheDocument();
  });

  it('shows the action bar only while servers are selected; Create server sits in the header, Share is gone', async () => {
    setup();
    renderApp('/manage/servers');
    const head = (await screen.findByRole('heading', { name: 'Servers', level: 2 }, T)).closest(
      'header',
    ) as HTMLElement;
    expect(within(head).getByRole('button', { name: 'Create server' })).toBeInTheDocument();
    await screen.findByTestId('fleet-sentence', {}, T);
    expect(within(head).queryByRole('button', { name: 'Share' })).toBeNull();
    expect(screen.queryByRole('toolbar')).toBeNull();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select survival' }));
    const bar = screen.getByRole('toolbar', { name: 'Selected servers' });
    await userEvent.click(within(bar).getByRole('button', { name: 'Clear selection' }));
    expect(screen.queryByRole('toolbar')).toBeNull();
  });

  it('All servers: changing the filter drops selected servers it hides', async () => {
    setup();
    renderApp('/manage/servers');
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Select survival' }, T));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select lobby' }));
    expect(
      within(screen.getByRole('toolbar', { name: 'Selected servers' })).getByText('2 selected'),
    ).toBeInTheDocument();
    const sentence = screen.getByTestId('fleet-sentence');
    await userEvent.click(within(sentence).getByRole('button', { name: /1 needs you/ }));
    expect(
      within(screen.getByRole('toolbar', { name: 'Selected servers' })).getByText('1 selected'),
    ).toBeInTheDocument();
  });

  it('All servers: an empty panel says so instead of blaming the filters', async () => {
    setup();
    msw.use(http.get('*/api/admin/servers', () => HttpResponse.json(page('servers', []))));
    renderApp('/manage/servers');
    expect(await screen.findByText('No servers yet', {}, T)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument();
    // only the AdminStates card: one Create server, no sentence, search or Views
    expect(screen.getAllByRole('button', { name: /Create server/ })).toHaveLength(1);
    expect(screen.queryByTestId('fleet-sentence')).toBeNull();
    expect(screen.queryByRole('searchbox', { name: 'Search servers' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Views' })).toBeNull();
  });

  it('runs bulk power in the progress tray, one row per server', async () => {
    const calls = setup();
    renderApp('/manage/servers');
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Select survival' }, T));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select lobby' }));
    const bar = screen.getByRole('toolbar', { name: 'Selected servers' });
    await userEvent.click(within(bar).getByRole('button', { name: 'Start' }));
    const tray = await screen.findByRole('status', { name: 'Starting 2 servers' }, T);
    await waitFor(() => expect(within(tray).getByText(/2 of 2 · done/)).toBeInTheDocument(), T);
    expect(within(tray).getByText('survival')).toBeInTheDocument();
    const powers = calls.filter((c) => c.path.endsWith('/servers/power'));
    expect(powers).toHaveLength(2);
    // Calagopus wants a ServerSelector, not a bare list (live 400: "expected `uuids` or `all`")
    for (const c of powers)
      expect(c.body).toEqual({ servers: { type: 'uuids', uuids: [expect.any(String)] }, action: 'start' });
    await userEvent.click(within(tray).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('status', { name: 'Starting 2 servers' })).not.toBeInTheDocument();
  });

  it('offers Move to H0rizon in bulk and waits for the H0rizon egg to be imported', async () => {
    setup();
    renderApp('/manage/servers');
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Select survival' }, T));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select lobby' }));
    const bar = screen.getByRole('toolbar', { name: 'Selected servers' });
    await userEvent.click(within(bar).getByRole('button', { name: 'More' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Move to H0rizon…' }, T));
    const d = await screen.findByRole('dialog', { name: 'Move 2 servers to H0rizon' });
    expect(await within(d).findByText('The H0rizon egg isn’t imported yet', {}, T)).toBeInTheDocument();
    expect(within(d).getByRole('button', { name: 'Move 2 servers' })).toBeDisabled();
    expect(within(d).getByText(/Stops it and makes a full backup/)).toBeInTheDocument();
  });

  it('changes a server’s owner with the picker', async () => {
    const calls = setup();
    renderApp('/manage/servers/s1');
    await userEvent.click(await screen.findByRole('button', { name: 'Change owner' }, T));
    const d = await screen.findByRole('dialog', { name: 'Change owner' });
    expect(within(d).queryByRole('radio', { name: /steve/ })).not.toBeInTheDocument();
    msw.use(
      http.get('*/api/admin/users', () =>
        HttpResponse.json(
          page('users', [
            { ...owner('alex'), suspended: false },
            { ...owner('steve'), suspended: false },
          ]),
        ),
      ),
    );
    await userEvent.type(within(d).getByRole('textbox', { name: 'Search users' }), 'al');
    await userEvent.click(await within(d).findByRole('radio', { name: /alex/ }, T));
    await userEvent.click(within(d).getByRole('button', { name: 'Make owner' }));
    await waitFor(
      () => expect(calls.find((c) => c.path.endsWith('/servers/s1'))?.body).toEqual({ owner_uuid: 'u-alex' }),
      T,
    );
  });

  it('lists nodes and puts one in maintenance', async () => {
    const calls = setup();
    renderApp('/manage/nodes');
    expect(await screen.findByText('Unreachable', {}, T)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Actions for node1' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Maintenance…' }));
    const d = await screen.findByRole('dialog', { name: 'Put node1 in maintenance?' });
    await userEvent.click(within(d).getByRole('button', { name: 'Start maintenance' }));
    await waitFor(
      () =>
        expect(calls.find((c) => c.path.endsWith('/nodes/n1'))?.body).toEqual({ maintenance_enabled: true }),
      T,
    );
  });

  it('adds a port range to a node', async () => {
    const calls = setup();
    renderApp('/manage/nodes/n1');
    expect(await screen.findByText('Wings 1.11.3', {}, T)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Allocations' }));
    expect(await screen.findByRole('link', { name: 'survival' }, T)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Add addresses' }));
    const d = await screen.findByRole('dialog', { name: 'Add addresses' });
    await userEvent.type(within(d).getByLabelText('Ports'), '25570-25572, 25580');
    await userEvent.click(within(d).getByRole('button', { name: 'Add 4' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/nodes/n1/allocations'))).toBe(true), T);
    expect(calls.find((c) => c.path.endsWith('/allocations'))?.body).toEqual({
      ip: '10.0.0.1',
      ip_alias: null,
      ports: [25570, 25571, 25572, 25580],
    });
  });

  it('reads port lists and ranges', () => {
    expect(parsePorts('25565, 25570-25572')).toEqual([25565, 25570, 25571, 25572]);
    expect(parsePorts('70000')).toBeNull();
    expect(parsePorts('10-5')).toBeNull();
    expect(parsePorts('abc')).toBeNull();
    expect(parsePorts('')).toBeNull();
  });

  it('edits a role’s permissions with the matrix', async () => {
    const calls = setup();
    renderApp('/manage/roles');
    await userEvent.click(await screen.findByRole('link', { name: 'Support' }, T));
    expect(await screen.findByText('Admin permissions', {}, T)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('switch', { name: 'Require two-step sign-in' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/roles/r1'))).toBe(true), T);
    expect(calls.find((c) => c.path.endsWith('/roles/r1'))?.body).toMatchObject({
      name: 'Support',
      require_two_factor: true,
      admin_permissions: ['servers.read'],
      server_permissions: [],
    });
  });

  it('publishes an announcement and previews it live', async () => {
    const calls = setup();
    renderApp('/manage/announcements/new');
    const title = await screen.findByRole('textbox', { name: 'Title' }, T);
    await userEvent.type(title, 'Hello');
    expect(screen.getAllByText('Hello').length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole('radio', { name: 'Error' }));
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await waitFor(
      () =>
        expect(calls.some((c) => c.method === 'POST' && c.path === '/api/admin/announcements')).toBe(true),
      T,
    );
    expect(calls.find((c) => c.path === '/api/admin/announcements')?.body).toMatchObject({
      type: 'error',
      title: 'Hello',
      enabled: true,
      dismissible: true,
      eggs: [],
    });
  });

  it('saves only the changed announcement fields', async () => {
    const calls = setup();
    renderApp('/manage/announcements');
    await userEvent.click(await screen.findByRole('link', { name: 'Maintenance tonight' }, T));
    await userEvent.click(await screen.findByRole('switch', { name: 'People can dismiss it' }, T));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/announcements/an1'))).toBe(true), T);
    expect(calls.find((c) => c.path.endsWith('/announcements/an1'))?.body).toEqual({ dismissible: false });
  });

  it('creates a location', async () => {
    const calls = setup();
    renderApp('/manage/locations');
    expect(await screen.findByText('Frankfurt', {}, T)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'New location' }));
    const d = await screen.findByRole('dialog', { name: 'New location' });
    await userEvent.type(within(d).getByLabelText('Name'), 'Helsinki');
    await userEvent.click(within(d).getByRole('button', { name: 'Create' }));
    await waitFor(() => expect(calls.some((c) => c.path === '/api/admin/locations')).toBe(true), T);
    expect(calls.find((c) => c.path === '/api/admin/locations')?.body).toEqual({
      name: 'Helsinki',
      description: null,
      backup_configuration_uuid: null,
    });
  });

  it('keeps self-serve off until a node and egg are picked, then saves', async () => {
    const calls = setup();
    renderApp('/manage/selfserve');
    await userEvent.click(await screen.findByRole('switch', { name: 'Self-serve' }, T));
    expect(screen.getByText('Pick a node and an egg before switching it on.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    const mem = screen.getByRole('textbox', { name: 'Memory' });
    await userEvent.clear(mem);
    await userEvent.type(mem, '8192');
    await userEvent.click(screen.getByRole('switch', { name: 'Self-serve' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/h0rizon/selfserve'))).toBe(true), T);
    expect(calls.find((c) => c.path.endsWith('/selfserve'))?.body).toMatchObject({
      enabled: false,
      memory_mb: 8192,
    });
  });

  it('changes a quota and the player history switch', async () => {
    const calls = setup();
    renderApp('/manage/selfserve');
    const quota = await screen.findByRole('textbox', { name: 'Quota for alex' }, T);
    await userEvent.clear(quota);
    await userEvent.type(quota, '5{Enter}');
    await waitFor(
      () => expect(calls.find((c) => c.path.endsWith('/quotas/u-alex'))?.body).toEqual({ max_servers: 5 }),
      T,
    );
  });

  it('turns player history on from Settings', async () => {
    const calls = setup();
    renderApp('/manage/settings/players');
    await userEvent.click(await screen.findByRole('switch', { name: 'Record player counts' }, T));
    await waitFor(
      () => expect(calls.find((c) => c.path.endsWith('/player-history'))?.body).toEqual({ enabled: true }),
      T,
    );
  });

  it('checks a self-serve config like the extension does', () => {
    expect(checkConfig(SS)).toBeNull();
    expect(checkConfig({ ...SS, memory_mb: 100 })).toMatch(/Memory/);
    expect(checkConfig({ ...SS, port_end: 25000 })).toMatch(/ends before/);
    expect(checkConfig({ ...SS, enabled: true })).toMatch(/node and an egg/);
  });

  it('adds a flag and keeps the existing ones', async () => {
    const calls = setup();
    renderApp('/manage/market/flags');
    expect(await screen.findByText('badplugin', {}, T)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Flag a project' }));
    const d = await screen.findByRole('dialog', { name: 'Flag a project' });
    await userEvent.type(within(d).getByLabelText('Project id or slug'), 'oldlib');
    await userEvent.type(within(d).getByLabelText('Note'), 'Has a known exploit');
    await userEvent.click(within(d).getByRole('button', { name: 'Flag' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/market/flags'))).toBe(true), T);
    expect(calls.find((c) => c.path.endsWith('/market/flags'))?.body).toEqual({
      items: [
        {
          provider: 'modrinth',
          project_id: 'badplugin',
          version_id: null,
          level: 'malicious',
          note: 'Steals ops',
        },
        {
          provider: 'modrinth',
          project_id: 'oldlib',
          version_id: null,
          level: 'vulnerable',
          note: 'Has a known exploit',
        },
      ],
    });
  });

  it('removes the CurseForge key without ever showing it', async () => {
    const calls = setup();
    renderApp('/manage/market/sources');
    expect(await screen.findByRole('button', { name: 'Replace' }, T)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Remove' }));
    await waitFor(
      () => expect(calls.find((c) => c.path.endsWith('/curseforge'))?.body).toEqual({ api_key: null }),
      T,
    );
  });

  it('says when CurseForge refuses the stored key', async () => {
    setup();
    msw.use(
      http.get('*/api/admin/h0rizon/market/curseforge', () =>
        HttpResponse.json({ configured: true, accepted: false }),
      ),
    );
    renderApp('/manage/market/sources');
    expect(await screen.findByText('Refused by CurseForge', undefined, T)).toBeInTheDocument();
    expect(screen.queryByText('Set', { selector: '.st' })).toBeNull();
  });

  it('warns when a saved key is refused by CurseForge', async () => {
    setup();
    msw.use(
      http.get('*/api/admin/h0rizon/market/curseforge', () => HttpResponse.json({ configured: false })),
      http.put('*/api/admin/h0rizon/market/curseforge', () =>
        HttpResponse.json({ configured: true, accepted: false }),
      ),
    );
    renderApp('/manage/market/sources');
    await userEvent.click(await screen.findByRole('button', { name: 'Set' }, T));
    await userEvent.type(screen.getByLabelText('API key'), 'abcdefghijklmnopqrstuvwxyz');
    await userEvent.click(screen.getByRole('button', { name: 'Save key' }));
    expect(await screen.findByText('CurseForge refused this key', undefined, T)).toBeInTheDocument();
  });

  it('lists eggs by nest and opens one read-only', async () => {
    setup();
    msw.use(
      http.get('*/api/admin/nests', () =>
        HttpResponse.json(page('nests', [{ uuid: 'ns', name: 'Minecraft' }])),
      ),
      http.get('*/api/admin/nests/ns/eggs', () =>
        HttpResponse.json(
          page('eggs', [
            {
              uuid: 'e2',
              name: 'H0rizon multi-instance',
              author: 'ofek',
              docker_images: { 'Java 21': 'img' },
              startup_commands: {},
              features: [],
              created: '',
            },
          ]),
        ),
      ),
      http.get('*/api/admin/nests/ns/eggs/e2', () =>
        HttpResponse.json({
          egg: {
            uuid: 'e2',
            name: 'H0rizon multi-instance',
            author: 'ofek',
            docker_images: { 'Java 21': 'ghcr.io/x:21' },
            startup_commands: { Default: 'java -jar' },
            features: ['eula'],
            created: '2026-01-01T00:00:00Z',
          },
        }),
      ),
      http.get('*/api/admin/nests/ns/eggs/e2/variables', () =>
        HttpResponse.json({
          variables: [
            {
              name: 'Version',
              env_variable: 'VERSION',
              default_value: 'latest',
              user_viewable: true,
              user_editable: true,
              is_secret: false,
              rules: ['required'],
            },
          ],
        }),
      ),
      http.get('*/api/admin/nests/ns/eggs/e2/servers', () =>
        HttpResponse.json(page('servers', [SERVERS[0]])),
      ),
    );
    renderApp('/manage/eggs');
    await userEvent.click(await screen.findByRole('link', { name: 'H0rizon multi-instance' }, T));
    expect(await screen.findByText('ghcr.io/x:21', {}, T)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: /Variables/ }));
    expect(await screen.findByText('VERSION', {}, T)).toBeInTheDocument();
  });

  it('lists backup targets without showing their storage credentials', async () => {
    setup();
    msw.use(
      http.get('*/api/admin/backup-configurations', () =>
        HttpResponse.json(
          page('backup_configurations', [
            {
              uuid: 'b1',
              name: 'Offsite S3',
              maintenance_enabled: false,
              shared: true,
              backup_disk: 's3',
              backup_configs: { s3: { access_key: 'AKIA-SECRET-KEY', secret_key: 'very-secret' } },
              created: '',
            },
          ]),
        ),
      ),
      http.get('*/api/admin/backup-configurations/b1/stats', () =>
        HttpResponse.json({
          month: { total: 10, successful: 9, successful_bytes: 1, failed: 1, deleted: 0, deleted_bytes: 0 },
          all_time: {
            total: 10,
            successful: 9,
            successful_bytes: 5e9,
            failed: 1,
            deleted: 0,
            deleted_bytes: 0,
          },
          today: {},
          week: {},
        }),
      ),
    );
    const { container } = renderApp('/manage/backups');
    expect(await screen.findByText('9 of 10', {}, T)).toBeInTheDocument();
    expect(screen.getByText('S3 storage')).toBeInTheDocument();
    expect(container.ownerDocument.body.innerHTML).not.toMatch(/AKIA-SECRET-KEY|very-secret/);
  });

  it('shows extensions read-only with their state', async () => {
    setup();
    msw.use(
      http.get('*/api/admin/extensions', () =>
        HttpResponse.json({
          extensions: [
            {
              package_name: 'com.ofekassiag.h0rizon',
              description: 'H0rizon backend',
              authors: ['ofek'],
              version: '0.9.4',
              metadata_toml: {
                package_name: 'com.ofekassiag.h0rizon',
                name: 'H0rizon',
                panel_version: '1.2.9',
              },
            },
          ],
          disabled: [],
          pending_disabled: [],
          failed: {},
          management_disabled: false,
        }),
      ),
    );
    renderApp('/manage/extensions');
    // the sidebar's area switcher says H0rizon too: look inside the page
    const main = await screen.findByRole('main', {}, T);
    expect(await within(main).findByText('H0rizon', { selector: 'b' }, T)).toBeInTheDocument();
    expect(within(main).getByText('0.9.4')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Rebuild|Restart/ })).not.toBeInTheDocument();
  });

  it('offers no add, build or restart in an image with extensions compiled in', async () => {
    setup();
    const manageCalls: string[] = [];
    msw.use(
      http.get('*/api/admin/extensions', () =>
        HttpResponse.json({
          extensions: [
            {
              package_name: 'com.example.tickets',
              description: 'Tickets',
              authors: [],
              version: '1.0.0',
              metadata_toml: { package_name: 'com.example.tickets', name: 'Tickets', panel_version: '1.2.9' },
            },
          ],
          disabled: [],
          pending_disabled: [],
          failed: {},
          management_disabled: false,
        }),
      ),
      http.get('*/api/admin/system/overview', () => HttpResponse.json({ container_type: 'official' })),
      http.all('*/api/admin/extensions/manage/*', ({ request }) => {
        manageCalls.push(request.url);
        return HttpResponse.json({ errors: ['not available'] }, { status: 501 });
      }),
    );
    renderApp('/manage/extensions');
    expect(
      await screen.findByText('Extensions are built into this panel’s image', {}, T),
    ).toBeInTheDocument();
    expect(screen.getByText('Tickets', { selector: 'b' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Add extension|Rebuild|Restart/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Actions for Tickets' })).not.toBeInTheDocument();
    expect(manageCalls).toEqual([]);
  });

  it('shows the system check-up, updates and history, and switches debug logging', async () => {
    const calls = setup();
    msw.use(
      http.get('*/api/admin/system/health/general', () =>
        HttpResponse.json({
          local_time: '2026-11-18T08:00:00Z',
          ntp_offsets: { 'pool.ntp.org': { offset_micros: 1200 } },
          migrations: { total: 40, applied: 40, extensions: { h0: { total: 5, applied: 5 } } },
        }),
      ),
      http.get('*/api/admin/system/health/nodes', () =>
        HttpResponse.json({ desync_nodes: { total: 0, per_page: 50, page: 1, data: [] }, failed_nodes: 0 }),
      ),
      http.get('*/api/admin/system/updates', () =>
        HttpResponse.json({
          update_information: {
            panel_version: '1.2.9',
            latest_panel_version: '1.3.0',
            latest_wings_version: '1.3.0',
            latest_db_agent_version: '0.4.0',
            extensions: {
              'com.ofekassiag.h0rizon': {
                type: 'update_available',
                version: '1.0.0',
                latest_version: '1.1.0',
                changes: ['Faster health'],
              },
            },
          },
        }),
      ),
      http.get('*/api/admin/system/updates/nodes', () =>
        HttpResponse.json({
          outdated_nodes: {
            total: 1,
            per_page: 50,
            page: 1,
            data: [
              {
                current_version: '1.2.9',
                latest_version: '1.3.0',
                update_available: true,
                upgradable: true,
                source: 'daemon',
                node: { uuid: 'n1', name: 'node1' },
              },
            ],
          },
          failed_nodes: 0,
        }),
      ),
      http.get('*/api/admin/system/updates/history', () =>
        HttpResponse.json({
          version_history: {
            panel: [{ version: '1.2.9', timestamp: '2026-11-01T00:00:00Z' }],
            extensions: {},
          },
        }),
      ),
      http.get('*/api/admin/system/debug', () => HttpResponse.json({ enabled: false, default: false })),
      http.post('*/api/admin/system/debug', async ({ request }) => {
        calls.push({ method: 'POST', path: '/api/admin/system/debug', body: await request.json() });
        return HttpResponse.json({});
      }),
      http.get('*/api/admin/system/telemetry', () =>
        HttpResponse.json({ telemetry: { uuid: 'x', panel: { version: '1.2.9' } } }),
      ),
    );
    renderApp('/manage/system');
    expect(await screen.findByText('1.2.9 → 1.3.0 is out', {}, T)).toBeInTheDocument();
    expect(await screen.findByText('In sync (within 1 ms)', {}, T)).toBeInTheDocument();
    expect(screen.getByText('All 40 migrations applied')).toBeInTheDocument();
    expect(await screen.findByText('node1', {}, T)).toBeInTheDocument();
    expect(screen.getByText('com.ofekassiag.h0rizon')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('switch', { name: /Debug logging/ }));
    await waitFor(
      () => expect(calls.find((c) => c.path === '/api/admin/system/debug')?.body).toEqual({ enabled: true }),
      T,
    );
  });

  it('lets the owner build and restart extensions behind a typed confirm', async () => {
    const calls = setup();
    const ext = (name: string, pkg: string) => ({
      package_name: pkg,
      description: name,
      authors: [],
      version: '1.0.0',
      metadata_toml: { package_name: pkg, name, panel_version: '1.2.9' },
    });
    msw.use(
      http.get('*/api/admin/extensions', () =>
        HttpResponse.json({
          extensions: [ext('H0rizon', 'com.ofekassiag.h0rizon'), ext('Tickets', 'com.example.tickets')],
          disabled: [],
          pending_disabled: [],
          failed: {},
          management_disabled: false,
        }),
      ),
      http.get('*/api/admin/system/overview', () => HttpResponse.json({ container_type: 'official_heavy' })),
      http.get('*/api/admin/extensions/manage/status', () =>
        HttpResponse.json({
          is_building: false,
          running_panel_version: '1.2.9',
          supervisor: { state: { type: 'succeeded' }, build_id: 3, log_len: 0 },
          pending_extensions: [],
          removed_extensions: [],
        }),
      ),
      http.get('*/api/admin/extensions/manage/logs', () =>
        HttpResponse.json({ offset: 0, data: '', eof: true }),
      ),
      http.patch('*/api/admin/extensions/:pkg', async ({ request, params }) => {
        calls.push({ method: 'PATCH', path: `/ext/${params.pkg}`, body: await request.json() });
        return HttpResponse.json({ pending_restart: true });
      }),
      http.post('*/api/admin/extensions/manage/restart', () => {
        calls.push({ method: 'POST', path: '/restart', body: null });
        return HttpResponse.json({});
      }),
    );
    renderApp('/manage/extensions');
    expect(await screen.findByText(/Built\. Restart to load it/, {}, T)).toBeInTheDocument();
    // H0rizon itself can't be turned off; another extension can
    await userEvent.click(screen.getByRole('button', { name: 'Actions for Tickets' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Turn off' }));
    await waitFor(
      () =>
        expect(calls.find((c) => c.path === '/ext/com.example.tickets')?.body).toEqual({ enabled: false }),
      T,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Restart panel' }));
    const d = await screen.findByRole('dialog', { name: 'Restart the panel' });
    const go = within(d).getByRole('button', { name: 'Restart panel' });
    expect(go).toBeDisabled();
    await userEvent.type(within(d).getByRole('textbox'), 'restart');
    await userEvent.click(go);
    await waitFor(() => expect(calls.some((c) => c.path === '/restart')).toBe(true), T);
  });

  it('lists database agents, opens one in place and makes a template from key = value lines', async () => {
    const calls = setup();
    msw.use(
      http.get('*/api/admin/database-agent-hosts', () =>
        HttpResponse.json({
          database_agent_hosts: {
            total: 1,
            per_page: 100,
            page: 1,
            data: [
              {
                uuid: 'ag1',
                name: 'db-box',
                deployment_enabled: true,
                maintenance_enabled: false,
                url: 'https://db.example.com',
                memory: 8192,
                disk: 40960,
                types: { postgres: { enabled: true }, redis: { enabled: true } },
                created: '2026-11-01T00:00:00Z',
              },
            ],
          },
        }),
      ),
      http.get('*/api/admin/database-agent-hosts/capacities', () =>
        HttpResponse.json({ allocated: { ag1: { instances: 2, cpu: 100, memory: 2048, disk: 4096 } } }),
      ),
      http.get('*/api/admin/database-agent-hosts/ag1/system/overview', () =>
        HttpResponse.json({
          version: '0.4.0',
          local_time: '',
          container_type: 'official',
          cpu: { name: '', brand: 'x', vendor_id: '', frequency_mhz: 0, cpu_count: 8 },
          memory: {
            total_bytes: 8 * 1024 ** 3,
            free_bytes: 0,
            used_bytes: 2 * 1024 ** 3,
            used_bytes_process: 0,
          },
          instances: { total: 2, online: 2, offline: 0 },
          architecture: 'aarch64',
          kernel_version: '',
        }),
      ),
      http.get('*/api/admin/database-agent-hosts/ag1/capacity', () =>
        HttpResponse.json({
          limits: { memory: 8192, disk: 40960 },
          allocated: { instances: 1, cpu: 50, memory: 1024, disk: 2048 },
          instances: [
            {
              uuid: 'i1',
              name: 'shop-db',
              server_uuid: 's1',
              server_name: 'survival',
              cpu: 50,
              memory: 1024,
              disk: 2048,
            },
          ],
        }),
      ),
      http.get('*/api/admin/database-agent-hosts/ag1/upgrade', () =>
        HttpResponse.json({
          current_version: '0.4.0',
          latest_version: '0.4.0',
          update_available: false,
          upgradable: true,
          source: 'daemon',
        }),
      ),
      http.get('*/api/admin/database-agent-templates', () =>
        HttpResponse.json({ database_agent_templates: { total: 0, per_page: 100, page: 1, data: [] } }),
      ),
      http.post('*/api/admin/database-agent-templates', async ({ request }) => {
        calls.push({ method: 'POST', path: '/templates', body: await request.json() });
        return HttpResponse.json({ database_agent_template: {} });
      }),
    );
    renderApp('/manage/database-agents');
    expect(await screen.findByText('db-box', {}, T)).toBeInTheDocument();
    expect(screen.getByText(/Postgres · Redis · 2 databases/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Open db-box' }));
    expect(await screen.findByText('shop-db', {}, T)).toBeInTheDocument();
    expect(await screen.findByText('8 cores · aarch64', {}, T)).toBeInTheDocument();
    // its backups and its own config (secrets blank, locked paths out) open inside the same row
    msw.use(
      http.get('*/api/admin/database-agent-hosts/ag1/backups', () =>
        HttpResponse.json({
          backups: {
            total: 1,
            per_page: 20,
            page: 1,
            data: [
              {
                uuid: 'b1',
                name: 'shop-db nightly',
                is_successful: true,
                bytes: 5_242_880,
                created: '2026-11-18T03:00:00Z',
                completed: '2026-11-18T03:01:00Z',
              },
            ],
          },
          failed: 2,
          failed_deletions: 0,
        }),
      ),
      http.post('*/api/admin/database-agent-hosts/ag1/backups/delete-failed', () => {
        calls.push({ method: 'POST', path: '/delete-failed', body: null });
        return HttpResponse.json({});
      }),
      http.get('*/api/admin/database-agent-hosts/ag1/config', () =>
        HttpResponse.json({
          config: {
            api: { token: 'SECRET-T', port: 8090 },
            database: { url: 'postgres://x' },
            log_dir: '/var/log',
            limits: { max: 4 },
          },
          locked_paths: ['log_dir', 'api.token'],
        }),
      ),
    );
    await userEvent.click(screen.getByRole('radio', { name: 'Backups' }));
    expect(await screen.findByText('shop-db nightly', {}, T)).toBeInTheDocument();
    expect(screen.getByText('2 backups failed')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Clear failed' }));
    await waitFor(() => expect(calls.some((c) => c.path === '/delete-failed')).toBe(true), T);
    await userEvent.click(screen.getByRole('radio', { name: 'Configuration' }));
    const cfg = (await screen.findByLabelText('Database agent config', {}, T)) as HTMLTextAreaElement;
    expect(cfg.value).toContain('max: 4');
    expect(cfg.value).not.toContain('SECRET-T');
    expect(cfg.value).not.toContain('postgres://');
    expect(cfg.value).not.toContain('log_dir');
    await userEvent.click(screen.getByRole('tab', { name: 'Templates' }));
    await userEvent.click(await screen.findByRole('button', { name: 'New template' }, T));
    const d = await screen.findByRole('dialog', { name: 'New database template' });
    await userEvent.type(within(d).getByLabelText('Name'), 'Postgres 17');
    const images = within(d).getByLabelText('Images');
    await userEvent.clear(images);
    await userEvent.type(images, 'Postgres 17 = postgres:17-alpine');
    await userEvent.type(within(d).getByLabelText('Socket path'), '/var/run/postgresql');
    await userEvent.click(within(d).getByRole('button', { name: 'Make template' }));
    await waitFor(() => expect(calls.some((c) => c.path === '/templates')).toBe(true), T);
    expect(calls.find((c) => c.path === '/templates')?.body).toMatchObject({
      name: 'Postgres 17',
      type: 'postgres',
      docker_images: { 'Postgres 17': 'postgres:17-alpine' },
      socket_path: '/var/run/postgresql',
    });
  });

  it('shows backup policies as cards with the last run and runs one now', async () => {
    const calls = setup();
    const policy = {
      uuid: 'bp1',
      backup_configuration: { uuid: 'bc1', name: 'S3 bucket' },
      name: 'Nightly nodes',
      enabled: true,
      kind: 'server',
      cron: '0 0 3 * * *',
      retention: { count: 7, days: 0, daily: 0, weekly: 4, monthly: 0, yearly: 0 },
      parallelism: 2,
      total_nodes: 2,
      total_database_agent_hosts: 0,
      total_locations: 0,
      total_servers: 0,
      total_backups: 31,
      created: '2026-11-01T00:00:00Z',
    };
    const policyRun = {
      uuid: 'r1',
      manual: false,
      occurrence: '',
      total_targets: 4,
      pending_targets: 0,
      running_targets: 0,
      successful_targets: 3,
      failed_targets: 1,
      skipped_targets: 0,
      cancelled: null,
      completed: '2026-11-18T03:10:00Z',
      created: '2026-11-18T03:00:00Z',
    };
    msw.use(
      http.get('*/api/admin/system-backup-policies', () =>
        HttpResponse.json({ system_backup_policies: { total: 1, per_page: 100, page: 1, data: [policy] } }),
      ),
      http.get('*/api/admin/system-backup-policies/latest-runs', () =>
        HttpResponse.json({
          latest_runs: {
            bp1: policyRun,
          },
        }),
      ),
      http.post('*/api/admin/system-backup-policies/bp1/trigger', () => {
        calls.push({ method: 'POST', path: '/trigger', body: null });
        return HttpResponse.json({});
      }),
    );
    renderApp('/manage/backup-policies');
    const card = await screen.findByRole('region', { name: 'Nightly nodes' }, T);
    expect(within(card).getByText('Daily at 03:00')).toBeInTheDocument();
    expect(within(card).getByText('last 7 · 4 weekly')).toBeInTheDocument();
    expect(within(card).getByText('2 nodes')).toBeInTheDocument();
    expect(within(card).getByRole('img', { name: '3 done, 1 failed' })).toBeInTheDocument();
    await userEvent.click(within(card).getByRole('button', { name: 'Run now' }));
    await waitFor(() => expect(calls.some((c) => c.path === '/trigger')).toBe(true), T);

    // a run opens in place: each target, failures first, with the reason in words
    msw.use(
      http.get('*/api/admin/system-backup-policies/bp1/runs', () =>
        HttpResponse.json({ runs: { total: 1, per_page: 10, page: 1, data: [policyRun] } }),
      ),
      http.get('*/api/admin/system-backup-policies/bp1/runs/r1/targets', () =>
        HttpResponse.json({
          targets: {
            total: 2,
            per_page: 100,
            page: 1,
            data: [
              {
                uuid: 't1',
                server: { uuid: 's1', name: 'Lobby' },
                status: 'dispatched',
                server_backup_successful: true,
                reason: null,
                updated: '',
              },
              {
                uuid: 't2',
                server: { uuid: 's2', name: 'Survival' },
                status: 'failed',
                server_backup_successful: null,
                reason: 'server_busy',
                updated: '',
              },
            ],
          },
        }),
      ),
      http.get('*/api/admin/servers', () =>
        HttpResponse.json(page('servers', [{ uuid: 's9', name: 'Creative' }])),
      ),
      http.get('*/api/admin/system-backup-policies/bp1/servers', () =>
        HttpResponse.json({ servers: { total: 0, per_page: 100, page: 1, data: [] } }),
      ),
      http.post('*/api/admin/system-backup-policies/bp1/servers', async ({ request }) => {
        calls.push({ method: 'POST', path: '/cover-server', body: await request.json() });
        return HttpResponse.json({});
      }),
    );
    await userEvent.click(within(card).getByRole('button', { name: 'Runs' }));
    await userEvent.click(await within(card).findByRole('button', { name: /3\/4 done/ }, T));
    const tg = await within(card).findByRole('list', { name: 'What this run backed up' }, T);
    const rows = within(tg).getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent('SurvivalFailed: the server was busy');
    expect(rows[1]).toHaveTextContent('LobbyBacked up');

    // single servers can be ticked in What it covers
    await userEvent.click(within(card).getByRole('button', { name: 'Actions for Nightly nodes' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: /What it covers/ }, T));
    const dlg = await screen.findByRole('dialog', { name: 'What Nightly nodes covers' }, T);
    await userEvent.click(await within(dlg).findByRole('checkbox', { name: /Creative/ }, T));
    await waitFor(
      () => expect(calls.find((c) => c.path === '/cover-server')?.body).toEqual({ server_uuid: 's9' }),
      T,
    );
  });

  it('sends a whole rate limit when one number changes', async () => {
    const calls = setup();
    renderApp('/manage/settings/ratelimits');
    const tries = await screen.findByRole('textbox', { name: 'Sign-in: tries' }, T);
    await userEvent.clear(tries);
    await userEvent.type(tries, '10');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true), T);
    expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({
      ratelimits: { auth_login: { hits: 10, window_seconds: 60 } },
    });
  });

  it('switches a sign-in provider without showing its secret', async () => {
    const calls = setup();
    msw.use(
      http.get('*/api/admin/oauth-providers', () =>
        HttpResponse.json(
          page('oauth_providers', [
            {
              uuid: 'o1',
              name: 'Discord',
              enabled: true,
              login_viewable: true,
              login_only: false,
              login_bypass_two_factor: false,
              user_manageable: true,
              auth_url: 'https://discord.com/oauth2/authorize',
              client_id: '123',
              client_secret: 'discord-client-secret',
            },
          ]),
        ),
      ),
      http.patch('*/api/admin/oauth-providers/:id', async ({ request }) => {
        calls.push({ method: 'PATCH', path: new URL(request.url).pathname, body: await request.json() });
        return HttpResponse.json({});
      }),
    );
    const { container } = renderApp('/manage/sign-in-providers');
    await userEvent.click(await screen.findByRole('switch', { name: 'Show Discord on the sign-in page' }, T));
    await waitFor(
      () =>
        expect(calls.find((c) => c.path.endsWith('/oauth-providers/o1'))?.body).toEqual({
          login_viewable: false,
        }),
      T,
    );
    expect(container.ownerDocument.body.innerHTML).not.toContain('discord-client-secret');
  });
  it('checks mount paths', () => {
    expect(badPath('/srv/maps')).toBeNull();
    expect(badPath('srv/maps')).toMatch(/absolute/);
    expect(badPath('/srv/../etc')).toMatch(/\.\./);
  });

  it('creates a mount', async () => {
    const calls = setup();
    msw.use(
      http.get('*/api/admin/mounts', () => HttpResponse.json(page('mounts', []))),
      http.post('*/api/admin/mounts', async ({ request }) => {
        calls.push({ method: 'POST', path: new URL(request.url).pathname, body: await request.json() });
        return HttpResponse.json({});
      }),
    );
    renderApp('/manage/mounts');
    await userEvent.click(await screen.findByRole('button', { name: 'New mount' }, T));
    const dlg = await screen.findByRole('dialog', {}, T);
    await userEvent.type(within(dlg).getByLabelText('Name'), 'Maps');
    await userEvent.type(within(dlg).getByLabelText('Folder on the node'), '/srv/maps');
    await userEvent.type(within(dlg).getByLabelText('Where servers see it'), '/home/container/maps');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Create' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST')).toBeTruthy(), T);
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      name: 'Maps',
      description: null,
      source: '/srv/maps',
      target: '/home/container/maps',
      read_only: true,
      user_mountable: false,
    });
  });

  it('switches a database host without showing its credentials', async () => {
    const calls = setup();
    msw.use(
      http.get('*/api/admin/database-hosts', () =>
        HttpResponse.json(
          page('database_hosts', [
            {
              uuid: 'd1',
              name: 'db-main',
              type: 'mysql',
              deployment_enabled: true,
              maintenance_enabled: false,
              public_host: 'db.example.com',
              public_port: 3306,
              credentials: { host: '10.0.0.5', username: 'root', password: 'db-root-password' },
            },
          ]),
        ),
      ),
      http.patch('*/api/admin/database-hosts/:id', async ({ request }) => {
        calls.push({ method: 'PATCH', path: new URL(request.url).pathname, body: await request.json() });
        return HttpResponse.json({});
      }),
    );
    const { container } = renderApp('/manage/databases');
    await userEvent.click(await screen.findByRole('switch', { name: 'db-main in maintenance' }, T));
    await waitFor(
      () =>
        expect(calls.find((c) => c.path.endsWith('/database-hosts/d1'))?.body).toEqual({
          maintenance_enabled: true,
        }),
      T,
    );
    const html = container.ownerDocument.body.innerHTML;
    expect(html).not.toContain('db-root-password');
    expect(html).not.toContain('10.0.0.5');
  });
  it('words device permissions and hides repository passwords', () => {
    expect(permWords('rwm')).toBe('Read, write, make');
    expect(permWords('mr')).toBe('Read, make');
    expect(permWords('')).toBe('None');
    expect(safeRepo('https://bob:hunter2@github.com/acme/eggs.git')).toBe('github.com/acme/eggs');
    expect(safeRepo('git@github.com:acme/eggs.git')).toBe('github.com:acme/eggs');
  });

  it('creates a device with only read and write', async () => {
    const calls = setup();
    msw.use(
      http.get('*/api/admin/devices', () => HttpResponse.json(page('devices', []))),
      http.post('*/api/admin/devices', async ({ request }) => {
        calls.push({ method: 'POST', path: new URL(request.url).pathname, body: await request.json() });
        return HttpResponse.json({});
      }),
    );
    renderApp('/manage/devices');
    await userEvent.click(await screen.findByRole('button', { name: 'New device' }, T));
    const dlg = await screen.findByRole('dialog', {}, T);
    await userEvent.type(within(dlg).getByLabelText('Name'), 'GPU');
    await userEvent.type(within(dlg).getByLabelText('Device on the node'), '/dev/dri/card0');
    await userEvent.type(within(dlg).getByLabelText('Where servers see it'), '/dev/dri/card0');
    await userEvent.click(within(dlg).getByRole('switch', { name: 'Make device files' }));
    await userEvent.click(within(dlg).getByRole('button', { name: 'Create' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST')).toBeTruthy(), T);
    expect(calls.find((c) => c.method === 'POST')?.body).toMatchObject({
      name: 'GPU',
      permissions: 'rw',
      user_attachable: false,
    });
  });

  it('syncs an egg repository without showing its credentials', async () => {
    const calls = setup();
    msw.use(
      http.get('*/api/admin/egg-repositories', () =>
        HttpResponse.json(
          page('egg_repositories', [
            {
              uuid: 'g1',
              name: 'Acme eggs',
              git_repository: 'https://bob:repo-password@github.com/acme/eggs.git',
              credentials: { type: 'password', username: 'bob', password: 'cred-password' },
              auto_sync: false,
              last_synced: null,
              created: '',
            },
          ]),
        ),
      ),
      http.get('*/api/admin/egg-repositories/counts', () =>
        HttpResponse.json({ egg_repositories: { g1: { egg_repository_eggs: 12 } } }),
      ),
      http.post('*/api/admin/egg-repositories/:id/sync', ({ request }) => {
        calls.push({ method: 'POST', path: new URL(request.url).pathname, body: null });
        return HttpResponse.json({ found: 12 });
      }),
    );
    const { container } = renderApp('/manage/egg-repositories');
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for Acme eggs' }, T));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Sync now' }, T));
    await waitFor(
      () => expect(calls.some((c) => c.path.endsWith('/egg-repositories/g1/sync'))).toBe(true),
      T,
    );
    expect(await screen.findByText(/12 eggs found/, {}, T)).toBeTruthy();
    const html = container.ownerDocument.body.innerHTML;
    expect(html).not.toContain('repo-password');
    expect(html).not.toContain('cred-password');
    expect(html).toContain('Private');
  });
  it('edits an egg repository without showing or resending its sign-in', async () => {
    const calls = setup();
    msw.use(
      http.get('*/api/admin/egg-repositories', () =>
        HttpResponse.json(
          page('egg_repositories', [
            {
              uuid: 'g1',
              name: 'Acme eggs',
              description: null,
              git_repository: 'https://bob:repo-password@github.com/acme/eggs.git',
              credentials: { type: 'password' },
              auto_sync: false,
              last_synced: null,
              created: '',
            },
          ]),
        ),
      ),
      http.get('*/api/admin/egg-repositories/counts', () => HttpResponse.json({ egg_repositories: {} })),
      http.patch('*/api/admin/egg-repositories/:id', async ({ request }) => {
        calls.push({ method: 'PATCH', path: new URL(request.url).pathname, body: await request.json() });
        return HttpResponse.json({});
      }),
    );
    const { container } = renderApp('/manage/egg-repositories');
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for Acme eggs' }, T));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit…' }, T));
    const name = await screen.findByDisplayValue('Acme eggs', {}, T);
    expect(container.ownerDocument.body.innerHTML).not.toContain('repo-password');
    await userEvent.clear(name);
    await userEvent.type(name, 'Acme');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')).toBeTruthy(), T);
    const body = calls.find((c) => c.method === 'PATCH')?.body as Record<string, unknown>;
    expect(body).toMatchObject({ name: 'Acme' });
    expect(body).not.toHaveProperty('credentials');
    expect(body).not.toHaveProperty('git_repository');
  });
  it('shows the databases on a host without their passwords and deletes one', async () => {
    const calls = setup();
    msw.use(
      http.get('*/api/admin/database-hosts/h1', () =>
        HttpResponse.json({
          database_host: {
            uuid: 'h1',
            name: 'MySQL A',
            type: 'mysql',
            deployment_enabled: true,
            maintenance_enabled: false,
            credentials: { password: 'host-secret' },
          },
        }),
      ),
      http.get('*/api/admin/database-hosts/h1/version', () => HttpResponse.json({ version: '8.4.2' })),
      http.get('*/api/admin/database-hosts/h1/databases', () =>
        HttpResponse.json({
          databases: {
            total: 1,
            per_page: 100,
            page: 1,
            data: [
              {
                uuid: 'd1',
                name: 's1_world',
                is_locked: false,
                username: 'u_s1',
                password: 'db-secret',
                created: '2026-11-01T00:00:00Z',
                server: { uuid: 's1', name: 'Survival' },
              },
            ],
          },
        }),
      ),
      http.get('*/api/admin/database-hosts/h1/databases/sizes', () =>
        HttpResponse.json({ databases: [{ uuid: 'd1', name: 's1_world', server: {}, size: 2048 }] }),
      ),
      http.delete('*/api/admin/database-hosts/h1/databases/d1', async ({ request }) => {
        calls.push({ method: 'DELETE', path: new URL(request.url).pathname, body: await request.json() });
        return HttpResponse.json({});
      }),
    );
    const { container } = renderApp('/manage/databases/h1');
    expect(await screen.findByText('s1_world', {}, T)).toBeTruthy();
    expect(await screen.findByText(/Version 8\.4\.2/, {}, T)).toBeTruthy();
    const html = container.ownerDocument.body.innerHTML;
    expect(html).not.toContain('db-secret');
    expect(html).not.toContain('host-secret');
    await userEvent.click(screen.getByRole('button', { name: 'Delete s1_world' }));
    await userEvent.type(await screen.findByRole('textbox', {}, T), 's1_world');
    await userEvent.click(screen.getByRole('button', { name: 'Delete database' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'DELETE')?.body).toEqual({ force: false }), T);
  });
  it('links a database host to a location', async () => {
    const calls = setup();
    msw.use(
      http.get('*/api/admin/locations/l1', () =>
        HttpResponse.json({ location: { uuid: 'l1', name: 'Frankfurt', description: null } }),
      ),
      http.get('*/api/admin/locations/l1/nodes', () => HttpResponse.json(page('nodes', []))),
      http.get('*/api/admin/locations/l1/database-hosts', () =>
        HttpResponse.json(page('database_hosts', [])),
      ),
      http.get('*/api/admin/database-hosts', () =>
        HttpResponse.json(page('database_hosts', [{ uuid: 'h1', name: 'MySQL A', type: 'mysql' }])),
      ),
      http.post('*/api/admin/locations/l1/database-hosts', async ({ request }) => {
        calls.push({ method: 'POST', path: new URL(request.url).pathname, body: await request.json() });
        return HttpResponse.json({});
      }),
    );
    renderApp('/manage/locations/l1');
    await userEvent.click(await screen.findByRole('tab', { name: 'Database hosts' }, T));
    (await screen.findByRole('combobox', { name: 'Link a database host' }, T)).focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(await screen.findByRole('option', { name: 'MySQL A' }, T));
    await waitFor(
      () => expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ database_host_uuid: 'h1' }),
      T,
    );
  });
  it('browses, uploads into and deletes from assets', async () => {
    const calls = setup();
    expect(crumbs('images/logos')).toEqual([
      ['images', 'images'],
      ['logos', 'images/logos'],
    ]);
    msw.use(
      http.get('*/api/admin/assets', ({ request }) => {
        const dir = new URL(request.url).searchParams.get('directory') ?? '';
        const data = dir
          ? [
              {
                name: 'images/logo.png',
                url: '/assets/images/logo.png',
                size: 2048,
                is_directory: false,
                created: '2026-11-01T00:00:00Z',
              },
            ]
          : [
              {
                name: 'images',
                url: '/assets/images',
                size: 0,
                is_directory: true,
                created: '1970-01-01T00:00:00Z',
              },
            ];
        return HttpResponse.json({ assets: { total: data.length, per_page: 100, page: 1, data } });
      }),
      http.put('*/api/admin/assets', async ({ request }) => {
        const form = await request.formData();
        // jsdom's FormData drops the file name (a browser keeps it); check the part is a file
        const f = form.get('files') as File;
        calls.push({ method: 'PUT', path: new URL(request.url).search, body: f?.name });
        return HttpResponse.json({ assets: [] });
      }),
      http.post('*/api/admin/assets/delete', async ({ request }) => {
        calls.push({ method: 'POST', path: new URL(request.url).pathname, body: await request.json() });
        return HttpResponse.json({ deleted: 1 });
      }),
    );
    renderApp('/manage/assets');
    await userEvent.click(await screen.findByRole('button', { name: 'images' }, T));
    expect(await screen.findByText('logo.png', {}, T)).toBeTruthy();
    await userEvent.upload(
      screen.getByLabelText('Files to upload'),
      new File(['x'], 'banner.png', { type: 'image/png' }),
    );
    await waitFor(
      () =>
        expect(calls.find((c) => c.method === 'PUT')).toEqual({
          method: 'PUT',
          path: '?directory=images',
          body: expect.any(String),
        }),
      T,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Actions for logo.png' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete…' }, T));
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }, T));
    await waitFor(
      () => expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ names: ['images/logo.png'] }),
      T,
    );
  });
  it('pages through assets past the first 100', async () => {
    setup();
    const pages: string[] = [];
    msw.use(
      http.get('*/api/admin/assets', ({ request }) => {
        const page = Number(new URL(request.url).searchParams.get('page'));
        pages.push(String(page));
        const data = [
          {
            name: `file-${page}.png`,
            url: `/assets/file-${page}.png`,
            size: 1,
            is_directory: false,
            created: '2026-11-01T00:00:00Z',
          },
        ];
        return HttpResponse.json({ assets: { total: 250, per_page: 100, page, data } });
      }),
    );
    renderApp('/manage/assets');
    expect(await screen.findByText('file-1.png', {}, T)).toBeTruthy();
    expect(screen.getByText('Showing 1–100 of 250')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Next page' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Next page' }, T));
    expect(await screen.findByText('file-3.png', {}, T)).toBeTruthy();
    expect(screen.getByText('Showing 201–250 of 250')).toBeInTheDocument();
    expect(screen.getByText('Page 3 of 3')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled();
    expect(pages).toEqual(['1', '2', '3']);
  });
  it('goes back a page when the last page of assets empties', async () => {
    setup();
    let total = 101;
    msw.use(
      http.get('*/api/admin/assets', ({ request }) => {
        const page = Number(new URL(request.url).searchParams.get('page'));
        const data =
          page === 1
            ? [
                {
                  name: 'a.png',
                  url: '/assets/a.png',
                  size: 1,
                  is_directory: false,
                  created: '2026-11-01T00:00:00Z',
                },
              ]
            : page === 2 && total > 100
              ? [
                  {
                    name: 'z.png',
                    url: '/assets/z.png',
                    size: 1,
                    is_directory: false,
                    created: '2026-11-01T00:00:00Z',
                  },
                ]
              : [];
        return HttpResponse.json({ assets: { total, per_page: 100, page, data } });
      }),
      http.post('*/api/admin/assets/delete', () => {
        total = 100;
        return HttpResponse.json({ deleted: 1 });
      }),
    );
    renderApp('/manage/assets');
    await userEvent.click(await screen.findByRole('button', { name: 'Next page' }, T));
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for z.png' }, T));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete…' }, T));
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }, T));
    expect(await screen.findByText('a.png', {}, T)).toBeTruthy();
  });
  it('describes egg configuration matchers in words', () => {
    expect(describeMatcher({ type: 'all' })).toBe('All servers');
    expect(describeMatcher({ type: 'eggs', eggs: ['a', 'b'] })).toBe('2 eggs');
    expect(
      describeMatcher({
        type: 'and',
        matchers: [
          { type: 'nodes', nodes: ['n'] },
          { type: 'not', matcher: { type: 'locations', locations: ['l'] } },
        ],
      }),
    ).toBe('1 node and not 1 location');
    expect(describeMatcher({ type: 'not', matcher: { type: 'all' } })).toBe('No servers');
  });
  it('adds a node, then shows its enrollment command once', async () => {
    const calls = setup();
    expect(badNodeUrl('https://n.example.com:8080')).toBeNull();
    expect(badNodeUrl('n.example.com')).toMatch(/full address/);
    expect(enrollCommand('https://p.example.com', 'abc')).toBe(
      'calagopus-wings configure --panel-url https://p.example.com --enroll abc',
    );
    msw.use(
      http.get('*/api/admin/locations', () => HttpResponse.json(page('locations', [loc]))),
      http.post('*/api/admin/nodes', async ({ request }) => {
        calls.push({ method: 'POST', path: '/api/admin/nodes', body: await request.json() });
        return HttpResponse.json({ node: { ...node(1), name: 'node9' } });
      }),
      http.post('*/api/admin/nodes/:id/enrollment', () =>
        HttpResponse.json({
          code: 'ENROLL-CODE-1',
          expires: new Date(Date.now() + 30 * 60_000).toISOString(),
        }),
      ),
    );
    renderApp('/manage/nodes');
    await userEvent.click(await screen.findByRole('button', { name: 'Add node' }, T));
    const dlg = await screen.findByRole('dialog', {}, T);
    await userEvent.type(within(dlg).getByLabelText('Name'), 'node9');
    await userEvent.type(within(dlg).getByLabelText('Wings address'), 'https://node9.example.com:8080');
    await userEvent.type(within(dlg).getByLabelText('Memory, GiB'), '8');
    await userEvent.type(within(dlg).getByLabelText('Disk, GiB'), '100');
    await waitFor(() => expect(within(dlg).getByRole('button', { name: 'Add node' })).toBeEnabled(), T);
    await userEvent.click(within(dlg).getByRole('button', { name: 'Add node' }));
    await waitFor(() => expect(calls.find((c) => c.path === '/api/admin/nodes')).toBeTruthy(), T);
    expect(calls.find((c) => c.path === '/api/admin/nodes')?.body).toMatchObject({
      name: 'node9',
      location_uuid: 'l1',
      url: 'https://node9.example.com:8080',
      sftp_port: 2022,
      memory: 8192,
      disk: 102400,
    });
    const connect = await screen.findByRole('dialog', { name: /Connect Wings/ }, T);
    await userEvent.click(within(connect).getByRole('button', { name: 'Make command' }));
    const shown = await screen.findByRole('dialog', { name: /Enrollment command/ }, T);
    expect(within(shown).getByText(/--enroll ENROLL-CODE-1/)).toBeInTheDocument();
    const done = within(shown).getByRole('button', { name: 'Done' });
    expect(done).toBeDisabled();
    await userEvent.click(within(shown).getByRole('checkbox', { name: 'I’ve saved it' }));
    expect(done).toBeEnabled();
  });
  it('saves only the changed node fields', async () => {
    const f = nodeForm({ ...node(1), url: 'https://n1:8080', sftp_port: 2022 } as never);
    expect(nodePatch(f, { ...f, memory: '2', sftp_host: ' ', name: 'n1b ' })).toEqual({
      memory: 2048,
      name: 'n1b',
    });
    const calls = setup();
    renderApp('/manage/nodes/n1');
    expect(await screen.findByText('Wings 1.11.3', {}, T)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Settings' }));
    const disk = await screen.findByRole('textbox', { name: 'Disk in GiB' }, T);
    await userEvent.clear(disk);
    await userEvent.type(disk, '50');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(
      () => expect(calls.find((c) => c.path.endsWith('/nodes/n1'))?.body).toEqual({ disk: 51200 }),
      T,
    );
  });
  it('creates a user who gets a setup email', async () => {
    expect(badUsername('steve_2')).toBeNull();
    expect(badUsername('st')).toMatch(/3 to 15/);
    expect(badUsername('steve!')).toMatch(/3 to 15/);
    const calls = setup();
    msw.use(
      http.post('*/api/admin/users', async ({ request }) => {
        calls.push({ method: 'POST', path: '/api/admin/users', body: await request.json() });
        return HttpResponse.json({ user: owner('mia') });
      }),
    );
    renderApp('/manage/users');
    await userEvent.click(await screen.findByRole('button', { name: 'Create user' }, T));
    const dlg = await screen.findByRole('dialog', {}, T);
    await userEvent.type(within(dlg).getByLabelText('Username'), 'mia');
    await userEvent.type(within(dlg).getByLabelText('Email'), 'mia@example.com');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Create user' }));
    await waitFor(() => expect(calls.find((c) => c.path === '/api/admin/users')).toBeTruthy(), T);
    expect(calls.find((c) => c.path === '/api/admin/users')?.body).toEqual({
      username: 'mia',
      email: 'mia@example.com',
      role_uuid: null,
      admin: false,
      password: null,
      send_email: true,
      language: 'en',
    });
  });
  it('imports an egg, and updates the existing one on a name clash', async () => {
    expect(() => readEgg('{nope')).toThrow(/valid JSON/);
    const { load } = await import('js-yaml');
    expect(readEgg('name: Paper\nauthor: a@b\ndocker_images:\n  Java 21: img\n', { load }).sum).toEqual({
      name: 'Paper',
      author: 'a@b',
      images: 1,
      variables: 0,
    });
    expect(() => readEgg('{"author":"x"}')).toThrow(/no name/);
    expect(
      readEgg(
        JSON.stringify({ name: 'Paper', author: 'a@b', docker_images: { a: 'x', b: 'y' }, variables: [{}] }),
      ).sum,
    ).toEqual({ name: 'Paper', author: 'a@b', images: 2, variables: 1 });
    const calls = setup();
    msw.use(
      http.get('*/api/admin/nests', () =>
        HttpResponse.json(page('nests', [{ uuid: 'ns', name: 'Minecraft' }])),
      ),
      http.get('*/api/admin/nests/ns/eggs', () =>
        HttpResponse.json(page('eggs', [{ uuid: 'e1', name: 'Paper', author: 'x' }])),
      ),
      http.post('*/api/admin/nests/:nest/eggs/:egg/update/import', async ({ request }) => {
        calls.push({ method: 'POST', path: new URL(request.url).pathname, body: await request.json() });
        return HttpResponse.json({});
      }),
    );
    renderApp('/manage/eggs');
    await userEvent.click(await screen.findByRole('button', { name: 'Import egg' }, T));
    const dlg = await screen.findByRole('dialog', {}, T);
    await userEvent.click(within(dlg).getByRole('radio', { name: 'Paste' }));
    const egg = { name: 'Paper', author: 'parker', docker_images: { j: 'java' }, variables: [] };
    // userEvent.type treats { and [ as key syntax; paste the JSON instead
    within(dlg).getByLabelText('Egg JSON or YAML').focus();
    await userEvent.paste(JSON.stringify(egg));
    expect(await within(dlg).findByText(/An egg named Paper already exists/, {}, T)).toBeInTheDocument();
    await userEvent.click(within(dlg).getByRole('button', { name: 'Update Paper' }));
    await waitFor(
      () => expect(calls.find((c) => c.path.endsWith('/eggs/e1/update/import'))?.body).toEqual(egg),
      T,
    );
  });
  it('transfers servers per source node and follows them in the tray', async () => {
    const o = {
      target: { uuid: 'n2', name: 'node2' },
      ports: 'preserve_ports' as const,
      backups: false,
      deleteSource: true,
    };
    const b = transferBatches(SERVERS as never, o);
    expect(b.map((x) => x.source)).toEqual(['n1']);
    expect(b[0]?.body).toMatchObject({
      servers: { type: 'uuids', uuids: ['s1', 's2'] },
      node_uuid: 'n2',
      allocation_mode: 'preserve_ports',
      transfer_backups: false,
      delete_source_backups: false,
      archive_format: 'tar_zstd',
    });
    const calls = setup();
    let polls = 0;
    msw.use(
      http.post('*/api/admin/nodes/:n/servers/transfer', async ({ request }) => {
        calls.push({ method: 'POST', path: new URL(request.url).pathname, body: await request.json() });
        return HttpResponse.json({ affected: 2 });
      }),
      http.get('*/api/admin/nodes/:n/transfers', () => {
        polls++;
        return HttpResponse.json({
          transfers:
            polls < 3
              ? {
                  s1: {
                    network_bytes_processed: 50,
                    archive_bytes_processed: 50,
                    bytes_total: 100,
                    files_processed: 1,
                  },
                }
              : {},
        });
      }),
      http.get('*/api/admin/servers/:id', ({ params }) =>
        HttpResponse.json({
          server: { ...SERVERS[0], uuid: params.id, node: node(2), is_transferring: false },
        }),
      ),
    );
    renderApp('/manage/servers');
    await screen.findByRole('checkbox', { name: 'Select survival' }, T);
    const failed = await runTransfer(SERVERS.slice(0, 2) as never, o, 5);
    expect(failed).toEqual([]);
    expect(calls.filter((c) => c.path.endsWith('/nodes/n1/servers/transfer'))).toHaveLength(1);
    const tray = await screen.findByRole('status', { name: 'Transferring 2 servers to node2' }, T);
    expect(within(tray).getByText('100 B')).toBeInTheDocument();
    expect(within(tray).getByText('Moved')).toBeInTheDocument();
  });
  it('server Network tab makes an address primary; Databases never shows passwords', async () => {
    const calls = setup();
    msw.use(
      http.get('*/api/admin/servers/:id/allocations', () =>
        HttpResponse.json(
          page('allocations', [
            {
              uuid: 'a1',
              ip: '10.0.0.1',
              ip_alias: null,
              port: 25565,
              notes: null,
              is_primary: true,
              created: '',
            },
            {
              uuid: 'a2',
              ip: '10.0.0.1',
              ip_alias: null,
              port: 25566,
              notes: 'Voice',
              is_primary: false,
              created: '',
            },
          ]),
        ),
      ),
      http.patch('*/api/admin/servers/:id/allocations/:a', async ({ request }) => {
        calls.push({ method: 'PATCH', path: new URL(request.url).pathname, body: await request.json() });
        return HttpResponse.json({});
      }),
      http.get('*/api/admin/servers/:id/databases', () =>
        HttpResponse.json(
          page('databases', [
            {
              uuid: 'd1',
              name: 's1_main',
              type: 'mysql',
              host: 'db.example.com',
              port: 3306,
              username: 'u1_x',
              password: 'db-user-password',
              is_locked: false,
              created: '2026-11-01T00:00:00Z',
            },
          ]),
        ),
      ),
    );
    const { container } = renderApp('/manage/servers/s1');
    await userEvent.click(await screen.findByRole('tab', { name: 'Network' }, T));
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for 10.0.0.1:25566' }, T));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Make primary' }, T));
    await waitFor(
      () => expect(calls.find((c) => c.path.endsWith('/allocations/a2'))?.body).toEqual({ primary: true }),
      T,
    );
    await userEvent.click(screen.getByRole('tab', { name: 'More tabs' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Databases' }, T));
    expect(await screen.findByText('s1_main', {}, T)).toBeInTheDocument();
    expect(container.ownerDocument.body.innerHTML).not.toContain('db-user-password');
  });
  it('attaches a mount to a server and shows the install log', async () => {
    const calls = setup();
    const m = {
      uuid: 'm1',
      name: 'Maps',
      source: '/srv/maps',
      target: '/home/container/maps',
      read_only: true,
    };
    msw.use(
      http.get('*/api/admin/servers/:id/mounts', () => HttpResponse.json(page('mounts', []))),
      http.get('*/api/admin/servers/:id/devices', () => HttpResponse.json(page('devices', []))),
      http.get('*/api/admin/servers/:id/mounts/available', () =>
        HttpResponse.json(page('mounts', [{ mount: m, created: '' }])),
      ),
      http.post('*/api/admin/servers/:id/mounts', async ({ request }) => {
        calls.push({ method: 'POST', path: new URL(request.url).pathname, body: await request.json() });
        return HttpResponse.json({});
      }),
      http.get(
        '*/api/admin/servers/:id/logs/install',
        () => new HttpResponse('Downloading paper.jar\nDone', { headers: { 'Content-Type': 'text/plain' } }),
      ),
    );
    renderApp('/manage/servers/s1');
    await userEvent.click(await screen.findByRole('tab', { name: 'More tabs' }, T));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Mounts & devices' }, T));
    await userEvent.click(await screen.findByRole('button', { name: 'Attach mount' }, T));
    const dlg = await screen.findByRole('dialog', { name: 'Attach a mount' }, T);
    (await within(dlg).findByRole('combobox', { name: 'Mounts' }, T)).focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(await screen.findByRole('option', { name: /Maps/ }, T));
    await userEvent.click(within(dlg).getByRole('button', { name: 'Attach' }));
    await waitFor(
      () =>
        expect(calls.find((c) => c.path.endsWith('/servers/s1/mounts'))?.body).toEqual({ mount_uuid: 'm1' }),
      T,
    );
    await userEvent.click(screen.getByRole('tab', { name: /Mounts & devices, more tabs/ }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Install log' }, T));
    expect(await screen.findByText('Downloading paper.jar', {}, T)).toBeInTheDocument();
  });
  it('server Egg tab saves only changed variables and never shows secret values', async () => {
    const calls = setup();
    msw.use(
      http.get('*/api/admin/servers/:id/variables', () =>
        HttpResponse.json({
          variables: [
            {
              name: 'Jar',
              env_variable: 'SERVER_JARFILE',
              value: 'server.jar',
              default_value: 'server.jar',
              is_editable: true,
              is_secret: false,
              rules: [],
            },
            {
              name: 'RCON password',
              env_variable: 'RCON_PASS',
              value: 'rcon-secret-value',
              default_value: '',
              is_editable: false,
              is_secret: true,
              rules: [],
            },
          ],
        }),
      ),
      http.put('*/api/admin/servers/:id/variables', async ({ request }) => {
        calls.push({ method: 'PUT', path: new URL(request.url).pathname, body: await request.json() });
        return HttpResponse.json({});
      }),
    );
    const { container } = renderApp('/manage/servers/s1');
    await userEvent.click(await screen.findByRole('tab', { name: 'More tabs' }, T));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Egg' }, T));
    const jar = await screen.findByRole('textbox', { name: 'Jar' }, T);
    expect(container.ownerDocument.body.innerHTML).not.toContain('rcon-secret-value');
    await userEvent.clear(jar);
    await userEvent.type(jar, 'paper.jar');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(
      () =>
        expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({
          variables: [{ env_variable: 'SERVER_JARFILE', value: 'paper.jar' }],
        }),
      T,
    );
  });
  it('adds a database host, tests it, and forgets the password', async () => {
    const calls = setup();
    msw.use(
      http.get('*/api/admin/database-hosts', () => HttpResponse.json(page('database_hosts', []))),
      http.post('*/api/admin/database-hosts', async ({ request }) => {
        calls.push({ method: 'POST', path: '/api/admin/database-hosts', body: await request.json() });
        return HttpResponse.json({ database_host: { uuid: 'd9', name: 'db-new' } });
      }),
      http.post('*/api/admin/database-hosts/:id/test', ({ request }) => {
        calls.push({ method: 'POST', path: new URL(request.url).pathname, body: null });
        return HttpResponse.json({});
      }),
    );
    const { container } = renderApp('/manage/databases');
    await userEvent.click(await screen.findByRole('button', { name: 'Add database host' }, T));
    const dlg = await screen.findByRole('dialog', {}, T);
    await userEvent.type(within(dlg).getByLabelText('Name'), 'db-new');
    await userEvent.click(within(dlg).getByRole('radio', { name: 'Postgres' }));
    await userEvent.type(within(dlg).getByLabelText('Host'), '10.0.0.9');
    await userEvent.type(within(dlg).getByLabelText('Username'), 'panel');
    await userEvent.type(within(dlg).getByLabelText('Password'), 'pg-admin-pass');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Add and test' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/database-hosts/d9/test'))).toBe(true), T);
    expect(calls.find((c) => c.path === '/api/admin/database-hosts')?.body).toEqual({
      name: 'db-new',
      type: 'postgres',
      deployment_enabled: true,
      maintenance_enabled: false,
      public_host: null,
      public_port: null,
      credentials: {
        type: 'details',
        host: '10.0.0.9',
        port: 5432,
        username: 'panel',
        password: 'pg-admin-pass',
      },
    });
    expect(container.ownerDocument.body.innerHTML).not.toContain('pg-admin-pass');
  });
  it('allows a mount on a node and stops allowing it for an egg', async () => {
    expect(diffSets(new Set(['a', 'b']), new Set(['b', 'c']))).toEqual({ add: ['c'], remove: ['a'] });
    const calls = setup();
    const rec = async ({ request }: { request: Request }) => {
      const t = await request.text();
      calls.push({
        method: request.method,
        path: new URL(request.url).pathname,
        body: t ? JSON.parse(t) : null,
      });
      return HttpResponse.json({});
    };
    msw.use(
      http.get('*/api/admin/mounts', () =>
        HttpResponse.json(
          page('mounts', [
            { uuid: 'm1', name: 'Maps', source: '/a', target: '/b', read_only: true, user_mountable: false },
          ]),
        ),
      ),
      http.get('*/api/admin/nests', () =>
        HttpResponse.json(page('nests', [{ uuid: 'ns', name: 'Minecraft' }])),
      ),
      http.get('*/api/admin/nests/ns/eggs', () =>
        HttpResponse.json(page('eggs', [{ uuid: 'e1', name: 'Paper' }])),
      ),
      http.get('*/api/admin/mounts/m1/nodes', () => HttpResponse.json(page('node_mounts', []))),
      http.get('*/api/admin/mounts/m1/nest-eggs', () =>
        HttpResponse.json(
          page('nest_egg_mounts', [{ nest: { uuid: 'ns' }, nest_egg: { uuid: 'e1' }, created: '' }]),
        ),
      ),
      http.post('*/api/admin/nodes/:n/mounts', rec),
      http.delete('*/api/admin/nests/:nest/eggs/:egg/mounts/:m', rec),
    );
    renderApp('/manage/mounts');
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for Maps' }, T));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Nodes and eggs…' }, T));
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Allow on node node1' }, T));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Allow for egg Paper' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.filter((c) => /mounts/.test(c.path))).toHaveLength(2), T);
    expect(calls).toEqual(
      expect.arrayContaining([
        { method: 'POST', path: '/api/admin/nodes/n1/mounts', body: { mount_uuid: 'm1' } },
        { method: 'DELETE', path: '/api/admin/nests/ns/eggs/e1/mounts/m1', body: null },
      ]),
    );
  });
  it('builds private repository credentials and installs eggs from a repository', async () => {
    const base = {
      name: 'x',
      git_repository: 'git@h:x',
      description: '',
      auto_sync: true,
      username: '',
      password: '',
      private_key: '',
      passphrase: '',
    };
    expect(repoCredentials({ ...base, access: 'none' })).toEqual({ type: 'none' });
    expect(repoCredentials({ ...base, access: 'password', username: ' bob ', password: 'tok' })).toEqual({
      type: 'password',
      username: 'bob',
      password: 'tok',
    });
    expect(repoCredentials({ ...base, access: 'private_key', private_key: ' KEY ' })).toEqual({
      type: 'private_key',
      username: 'git',
      private_key: 'KEY',
      passphrase: null,
    });
    const calls = setup();
    msw.use(
      http.get('*/api/admin/egg-repositories', () =>
        HttpResponse.json(
          page('egg_repositories', [
            {
              uuid: 'g1',
              name: 'Acme',
              git_repository: 'https://g/a.git',
              credentials: { type: 'none' },
              auto_sync: false,
              default_nest: { uuid: 'ns', name: 'Minecraft' },
              created: '',
            },
          ]),
        ),
      ),
      http.get('*/api/admin/egg-repositories/counts', () => HttpResponse.json({ egg_repositories: {} })),
      http.get('*/api/admin/nests', () =>
        HttpResponse.json(page('nests', [{ uuid: 'ns', name: 'Minecraft' }])),
      ),
      http.get('*/api/admin/egg-repositories/g1/eggs', () =>
        HttpResponse.json(
          page('egg_repository_eggs', [
            { uuid: 're1', path: 'paper/egg.json', exported_egg: { name: 'Paper', author: 'p' } },
            { uuid: 're2', path: 'fabric/egg.json', exported_egg: { name: 'Fabric', author: 'f' } },
          ]),
        ),
      ),
      http.post('*/api/admin/egg-repositories/g1/eggs/install', async ({ request }) => {
        calls.push({ method: 'POST', path: new URL(request.url).pathname, body: await request.json() });
        return HttpResponse.json({ installed: 1 });
      }),
    );
    renderApp('/manage/egg-repositories');
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for Acme' }, T));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Eggs and install…' }, T));
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Install Fabric' }, T));
    await userEvent.click(screen.getByRole('button', { name: 'Install 1' }));
    await waitFor(
      () =>
        expect(calls.find((c) => c.path.endsWith('/eggs/install'))?.body).toEqual({
          egg_uuids: ['re2'],
          nest_uuid: 'ns',
        }),
      T,
    );
  });
  it('edits an egg configuration and keeps what the form does not cover', async () => {
    const cfg = {
      uuid: 'c1',
      name: 'Modded',
      description: null,
      order: 10,
      matcher: { type: 'eggs' as const, eggs: ['e1'] },
      config_allocations: { deployment: { dedicated: false, additional: [] } },
      config_startup: null,
      config_routes: { order: [] },
      config_features: { firewall: null, private_network: false },
    };
    const f = {
      name: 'Modded',
      description: '',
      order: '10',
      scope: 'eggs' as const,
      ids: ['e1', 'e2'],
      startup: 'on' as const,
      firewall: 'inherit' as const,
      privnet: 'off' as const,
      self: true,
      selfStart: '25600',
      selfEnd: '25610',
      selfPrimary: true,
      matcherJson: '',
      deployJson: JSON.stringify({ dedicated: false, additional: [] }, null, 2),
      routesJson: '[]',
    };
    expect(configBody(f, cfg)).toEqual({
      name: 'Modded',
      description: null,
      order: 10,
      matcher: { type: 'eggs', eggs: ['e1', 'e2'] },
      config_allocations: {
        deployment: { dedicated: false, additional: [] },
        user_self_assign: {
          enabled: true,
          require_primary_allocation: true,
          start_port: 25600,
          end_port: 25610,
        },
      },
      config_startup: { allow_custom_startup_command: true },
      config_features: { firewall: null, private_network: false },
    });
    const nested = {
      ...cfg,
      matcher: { type: 'not' as const, matcher: { type: 'nodes' as const, nodes: ['n1'] } },
    };
    expect(
      configBody({ ...f, self: false, scope: 'custom', matcherJson: JSON.stringify(nested.matcher) }, nested)
        .matcher,
    ).toEqual(nested.matcher);
    expect(configBody({ ...f, self: false }, cfg).config_allocations).toEqual({
      deployment: { dedicated: false, additional: [] },
    });
    // no deployment and no self-assign: allocations removed; page order cleared → null, changed → sent
    expect(configBody({ ...f, self: false, deployJson: '' }, cfg).config_allocations).toBeNull();
    expect(configBody({ ...f, routesJson: '' }, cfg).config_routes).toBeNull();
    expect(configBody({ ...f, routesJson: '[{"type":"route","path":"/files"}]' }, cfg).config_routes).toEqual(
      {
        order: [{ type: 'route', path: '/files' }],
      },
    );
    expect(
      matcherProblem({ type: 'or', matchers: [{ type: 'nodes', nodes: ['n1'] }, { type: 'all' }] }),
    ).toBeNull();
    expect(matcherProblem({ type: 'and' })).toMatch(/matchers/);
    expect(matcherProblem({ type: 'not', matcher: { type: 'eggs', eggs: 'x' } })).toMatch(/list of ids/);
    expect(matcherProblem({ type: 'servers' })).toMatch(/Unknown/);
    expect(deploymentProblem('{"dedicated": true}')).toMatch(/additional/);
    expect(deploymentProblem('')).toBeNull();
    expect(routesProblem('[{"type":"page"}]')).toMatch(/route, divider or redirect/);
    const calls = setup();
    msw.use(
      http.get('*/api/admin/egg-configurations', () => HttpResponse.json(page('egg_configurations', [cfg]))),
      http.get('*/api/admin/nests', () =>
        HttpResponse.json(page('nests', [{ uuid: 'ns', name: 'Minecraft' }])),
      ),
      http.get('*/api/admin/nests/ns/eggs', () =>
        HttpResponse.json(
          page('eggs', [
            { uuid: 'e1', name: 'Paper' },
            { uuid: 'e2', name: 'Fabric' },
          ]),
        ),
      ),
      http.patch('*/api/admin/egg-configurations/:id', async ({ request }) => {
        calls.push({ method: 'PATCH', path: new URL(request.url).pathname, body: await request.json() });
        return HttpResponse.json({});
      }),
    );
    renderApp('/manage/egg-configurations');
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for Modded' }, T));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit…' }, T));
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Fabric' }, T));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(
      () =>
        expect(calls.find((c) => c.method === 'PATCH')?.body).toMatchObject({
          matcher: { type: 'eggs', eggs: ['e1', 'e2'] },
        }),
      T,
    );
  });
  it('egg settings send only changes; a new variable sends the full body', async () => {
    const base = {
      name: 'Paper',
      author: 'p',
      description: '',
      starts: [['Default', 'java -jar s.jar']] as [string, string][],
      images: [['Java 21', 'img:21']] as [string, string][],
      stopType: 'command',
      stopValue: 'stop',
      separate: false,
      outgoing: false,
      scriptContainer: 'c',
      scriptEntry: 'bash',
      script: 'echo',
      done: 'Done (',
      stripAnsi: false,
      features: 'eula',
      denylist: '',
      files: '',
    };
    expect(
      eggPatch(base, {
        ...base,
        done: 'Done (\n For help',
        features: 'eula\njava_version',
        files: '[{"file":"a","parser":"yaml","replace":[]}]',
      }),
    ).toEqual({
      config_startup: { done: ['Done (', 'For help'], strip_ansi: false },
      features: ['eula', 'java_version'],
      config_files: [{ file: 'a', parser: 'yaml', replace: [] }],
    });
    expect(eggPatch(base, { ...base, images: [...base.images, ['Java 17', 'img:17'], ['', '']] })).toEqual({
      docker_images: { 'Java 21': 'img:21', 'Java 17': 'img:17' },
    });
    expect(eggPatch(base, { ...base, stopValue: 'end', name: ' Paper ' })).toEqual({
      config_stop: { type: 'command', value: 'end' },
    });
    expect(
      variableBody(
        {
          name: 'Jar',
          description: '',
          env: 'SERVER_JARFILE',
          def: 'server.jar',
          rules: 'required| string',
          viewable: false,
          editable: true,
          secret: false,
        },
        3,
      ),
    ).toEqual({
      name: 'Jar',
      name_translations: {},
      description: null,
      description_translations: {},
      order: 3,
      env_variable: 'SERVER_JARFILE',
      default_value: 'server.jar',
      user_viewable: false,
      user_editable: false,
      secret: false,
      rules: ['required', 'string'],
    });
  });
  it('puts a node on the private network', async () => {
    const calls = setup();
    msw.use(
      http.get('*/api/admin/nodes/:n/tunnel', () =>
        HttpResponse.json({ tunnel: null, status: { supported: true, connected: false } }),
      ),
      http.post('*/api/admin/nodes/:n/tunnel', async ({ request }) => {
        calls.push({ method: 'POST', path: new URL(request.url).pathname, body: await request.json() });
        return HttpResponse.json({ tunnel: { host: 'n1.example.com', port: 51820, created: '' } });
      }),
    );
    renderApp('/manage/nodes/n1');
    expect(await screen.findByText('Wings 1.11.3', {}, T)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Settings' }));
    await userEvent.type(await screen.findByRole('textbox', { name: 'Tunnel host' }, T), 'n1.example.com');
    await userEvent.type(screen.getByRole('textbox', { name: 'Tunnel port' }), '51820');
    await userEvent.click(screen.getByRole('button', { name: 'Join the network' }));
    await waitFor(
      () =>
        expect(calls.find((c) => c.path.endsWith('/nodes/n1/tunnel'))?.body).toEqual({
          host: 'n1.example.com',
          port: 51820,
        }),
      T,
    );
  });
  it('edits a database host without loading or resending its credentials', async () => {
    const { dbHostPatch } = await import('./DbHostCreate');
    const h = { uuid: 'd1', name: 'db', type: 'mysql', public_host: null, public_port: null };
    const d = {
      name: 'db-main',
      type: 'mysql' as const,
      host: '',
      port: '3306',
      username: '',
      password: '',
      public_host: 'db.example.com',
      public_port: '',
    };
    expect(dbHostPatch(d, h, false)).toEqual({ name: 'db-main', public_host: 'db.example.com' });
    expect(dbHostPatch({ ...d, host: 'h', username: 'u', password: 'p' }, h, true).credentials).toEqual({
      type: 'details',
      host: 'h',
      port: 3306,
      username: 'u',
      password: 'p',
    });
  });
  it('edits Wings’ config.yml without the token, and makes a new token shown once', async () => {
    const calls = setup();
    msw.use(
      http.get('*/api/admin/nodes/:n/config', () =>
        HttpResponse.json({
          config: {
            uuid: 'n1-uuid',
            token_id: 'tid-1',
            token: 'live-node-token',
            api: { host: '0.0.0.0', port: 8080, upload_limit: 100 },
            docker: { registries: { 'ghcr.io': { username: 'al', password: 'reg-secret' } } },
          },
          locked_paths: ['uuid', 'token', 'token_id', 'api.host', 'api.port'],
        }),
      ),
      http.patch('*/api/admin/nodes/:n/config', async ({ request }) => {
        calls.push({ method: 'PATCH', path: new URL(request.url).pathname, body: await request.json() });
        return HttpResponse.json({ applied: true });
      }),
      http.post('*/api/admin/nodes/:n/reset-token', () =>
        HttpResponse.json({ token_id: 'tid-2', token: 'fresh-token' }),
      ),
    );
    const { container } = renderApp('/manage/nodes/n1');
    expect(await screen.findByText('Wings 1.11.3', {}, T)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Configuration' }));
    const ed = (await screen.findByRole('textbox', { name: 'Wings config.yml' }, T)) as HTMLTextAreaElement;
    const html = () => container.ownerDocument.body.innerHTML;
    expect(html()).not.toContain('live-node-token');
    expect(html()).not.toContain('reg-secret');
    expect(ed.value).toContain('upload_limit: 100');
    const orig = ed.value;
    await userEvent.clear(ed);
    await userEvent.click(ed);
    await userEvent.paste(orig.replace('upload_limit: 100', 'upload_limit: 300'));
    await waitFor(() => expect(screen.getByText(/api\.upload_limit/)).toBeInTheDocument(), T);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(
      () => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ api: { upload_limit: 300 } }),
      T,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Make a new token…' }));
    await userEvent.type(await screen.findByRole('textbox', { name: /to confirm/ }, T), 'node1');
    await userEvent.click(screen.getByRole('button', { name: 'Make a new token' }));
    expect(await screen.findByText(/token: fresh-token/, {}, T)).toBeInTheDocument();
    const done = screen.getByRole('button', { name: 'Done' });
    expect(done).toBeDisabled();
    await userEvent.click(screen.getByRole('checkbox', { name: /I’ve saved it/ }));
    expect(done).toBeEnabled();
  });
  it('server Preset tab shows the applied preset and its drift', async () => {
    setup();
    msw.use(
      http.get('*/api/client/servers/:id/h0rizon/market/presets/applied', () =>
        HttpResponse.json({
          applied: {
            preset_id: 'p',
            preset_slug: 'cozy',
            preset_name: 'Cozy Survival',
            version: '2.0.1',
            latest_version: '2.1.0',
            update: true,
            applied_at: '',
            drift: [
              { path: 'server.properties', state: 'edited' },
              { path: 'bukkit.yml', state: 'unchanged' },
              { path: 'plugins/x.yml', state: 'missing' },
            ],
          },
        }),
      ),
    );
    renderApp('/manage/servers/s1');
    await userEvent.click(await screen.findByRole('tab', { name: 'Preset' }, T));
    expect(await screen.findByText('Preset · Cozy Survival 2.0.1', {}, T)).toBeInTheDocument();
    expect(screen.getByText('2 files changed since it was applied')).toBeInTheDocument();
    expect(screen.getByText('Update · 2.1.0')).toBeInTheDocument();
    expect(screen.getByText('Missing')).toBeInTheDocument();
  });
  it('saves nested settings, lists and release tokens without showing the token', async () => {
    const calls = setup();
    const { container } = renderApp('/manage/settings/servers');
    const days = await screen.findByRole('textbox', { name: 'Keep deleted files: days' }, T);
    await userEvent.clear(days);
    await userEvent.type(days, '14');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(
      () =>
        expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({
          server: { trash: { retention: 14 * 86_400, usage_threshold: 90 } },
        }),
      T,
    );
    calls.length = 0;
    renderApp('/manage/settings/ratelimits');
    const ips = await screen.findByRole('textbox', { name: 'IP addresses' }, T);
    await userEvent.type(ips, '10.0.0.1{enter}10.0.0.0/8');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(
      () =>
        expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({
          ratelimits: { exempt_ips: ['10.0.0.1', '10.0.0.0/8'] },
        }),
      T,
    );
    calls.length = 0;
    renderApp('/manage/settings/updates');
    expect(await screen.findByRole('button', { name: 'Remove' }, T)).toBeInTheDocument();
    expect(container.ownerDocument.body.innerHTML).not.toContain('WINGS-RELEASE-SECRET');
    await userEvent.click(screen.getByRole('button', { name: 'Remove' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(
      () =>
        expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({
          updates: { wings_release_token: null },
        }),
      T,
    );
  });
  it('edits an email template: only changes, default text goes back as null', async () => {
    expect(templateName('password_reset')).toBe('Password reset');
    expect(
      fillPreview(
        '<h1>{{ settings.app.name }}</h1>{% if x %}<p>{{ vars.greeting }} {{ reset_link }}</p>{% endif %}',
        { greeting: 'Hi' },
        { 'settings.app.name': 'H0' },
      ),
    ).toBe('<h1>H0</h1><p>Hi [reset_link]</p>');
    const tpl = {
      available_variables: ['reset_link'],
      default_enabled: true,
      enabled: true,
      default_subject: 'Reset your password',
      subject: 'Custom subject',
      default_content: '<p>default</p>',
      content: null,
    };
    expect(
      templateBody(tpl, { subject: 'Reset your password', content: '<p>new</p>', enabled: true }),
    ).toEqual({
      subject: null,
      content: '<p>new</p>',
    });
    const calls = setup();
    msw.use(
      http.get('*/api/admin/system/email/templates', () =>
        HttpResponse.json({
          email_templates: [{ identifier: 'password_reset', available_variables: ['reset_link'] }],
        }),
      ),
      http.get('*/api/admin/system/email/templates/:id', () => HttpResponse.json({ email_template: tpl })),
      http.get('*/api/admin/system/email/templates/:id/variables', () =>
        HttpResponse.json({
          email_variables: [
            {
              name: 'greeting',
              system: true,
              default_value: 'Hello',
              value: null,
              default_translations: {},
              value_translations: {},
            },
          ],
        }),
      ),
      http.get('*/api/admin/system/email/variables', () => HttpResponse.json({ email_variables: [] })),
      http.put('*/api/admin/system/email/templates/:id', async ({ request }) => {
        calls.push({ method: 'PUT', path: new URL(request.url).pathname, body: await request.json() });
        return HttpResponse.json({});
      }),
    );
    renderApp('/manage/settings/email-templates');
    expect(await screen.findByRole('heading', { name: 'Password reset' }, T)).toBeInTheDocument();
    expect(screen.getByTitle('Password reset preview')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('switch', { name: 'Send this email' }));
    await userEvent.click(screen.getByRole('button', { name: 'Use the built-in email' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(
      () => expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({ enabled: false, subject: null }),
      T,
    );
  });
  it('clears a stuck server’s state', async () => {
    const calls = setup();
    msw.use(
      http.post('*/api/admin/servers/:id/clear-state', ({ request }) => {
        calls.push({ method: 'POST', path: new URL(request.url).pathname, body: null });
        return HttpResponse.json({});
      }),
    );
    renderApp('/manage/servers/s1');
    await userEvent.click(await screen.findByRole('button', { name: 'Clear state…' }, T));
    const d = await screen.findByRole('dialog', { name: /Clear the state of/ });
    await userEvent.click(within(d).getByRole('button', { name: 'Clear state' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/servers/s1/clear-state'))).toBe(true), T);
  });
  it('links a sign-in account and keeps Delete off while the user owns servers', async () => {
    const calls = setup();
    msw.use(
      http.get('*/api/admin/users/:id/oauth-links', () =>
        HttpResponse.json({ oauth_links: { total: 0, per_page: 100, page: 1, data: [] } }),
      ),
      http.get('*/api/admin/oauth-providers', () =>
        HttpResponse.json({
          oauth_providers: { total: 1, per_page: 100, page: 1, data: [{ uuid: 'op1', name: 'Discord' }] },
        }),
      ),
      http.post('*/api/admin/users/:id/oauth-links', async ({ request }) => {
        calls.push({ method: 'POST', path: new URL(request.url).pathname, body: await request.json() });
        return HttpResponse.json({ oauth_link: {} });
      }),
    );
    renderApp('/manage/users/u-steve');
    expect(await screen.findByText(/Move or delete their/, {}, T)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete…' })).toBeDisabled();
    await userEvent.click(screen.getByRole('tab', { name: 'Sign-in links' }));
    expect(await screen.findByText('No sign-in links', {}, T)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Link an account' }));
    const d = await screen.findByRole('dialog', { name: /Link an account/ });
    const sel = await within(d).findByRole('combobox', {}, T);
    sel.focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(await screen.findByRole('option', { name: 'Discord' }, T));
    await userEvent.type(within(d).getByRole('textbox', { name: 'Account id' }), '123456789');
    await userEvent.click(within(d).getByRole('button', { name: 'Link' }));
    await waitFor(
      () =>
        expect(calls.find((c) => c.path.endsWith('/oauth-links'))?.body).toEqual({
          oauth_provider_uuid: 'op1',
          identifier: '123456789',
        }),
      T,
    );
  });
  it('edits a backup target, keeping its secret key unless replaced', async () => {
    const saved = {
      s3: {
        access_key: 'AK',
        secret_key: 'very-secret',
        bucket: 'a',
        region: 'r',
        endpoint: 'e',
        path_style: false,
        part_size: 0,
      },
    };
    const f = {
      ...targetForm({
        uuid: 'b1',
        name: 'x',
        maintenance_enabled: false,
        shared: true,
        backup_disk: 's3',
        backup_configs: saved,
      }),
      cfg: { bucket: 'b' },
    };
    expect((targetConfigs(saved, f).s3 as Record<string, unknown>).secret_key).toBe('very-secret');
    expect(targetMissing(null, { ...targetForm(null), backup_disk: 'kopia' })).toEqual([
      'url',
      'username',
      'password',
    ]);
    expect(parseKv('A=1\n B = two=2 \nnoeq')).toEqual({ A: '1', B: 'two=2' });
    const calls = setup();
    const target = {
      uuid: 'b1',
      name: 'Offsite S3',
      maintenance_enabled: false,
      shared: true,
      backup_disk: 's3',
      backup_configs: saved,
      created: '',
    };
    msw.use(
      http.get('*/api/admin/backup-configurations', () =>
        HttpResponse.json(page('backup_configurations', [target])),
      ),
      http.get('*/api/admin/backup-configurations/b1/stats', () => HttpResponse.json({})),
      http.patch('*/api/admin/backup-configurations/:id', async ({ request }) => {
        calls.push({ method: 'PATCH', path: new URL(request.url).pathname, body: await request.json() });
        return HttpResponse.json({});
      }),
    );
    const { container } = renderApp('/manage/backups');
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for Offsite S3' }, T));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit…' }, T));
    const d = await screen.findByRole('dialog', { name: 'Edit Offsite S3' });
    expect(container.ownerDocument.body.innerHTML).not.toContain('very-secret');
    const bucket = within(d).getByRole('textbox', { name: 'Bucket' });
    await userEvent.clear(bucket);
    await userEvent.type(bucket, 'media');
    await userEvent.click(within(d).getByRole('button', { name: 'Save' }));
    await waitFor(
      () =>
        expect(calls.find((c) => c.method === 'PATCH')?.body).toMatchObject({
          backup_disk: 's3',
          backup_configs: { s3: { bucket: 'media', secret_key: 'very-secret', access_key: 'AK' } },
        }),
      T,
    );
  });
  it('reads and builds role-mapping rules', () => {
    const m = {
      type: 'and' as const,
      matchers: [
        { type: 'field_contains' as const, path: '$.groups', contains: 'admins', source: null },
        { type: 'not' as const, matcher: { type: 'field_exists' as const, path: '$.banned', source: null } },
      ],
    };
    expect(describeRule(m)).toBe('$.groups contains “admins” and $.banned is missing');
    expect(describeRule({ type: 'none' })).toBe('Everyone');
    expect(describeRule({ type: 'or', matchers: [m, { type: 'scopes', scopes: ['guilds'] }] })).toBe(
      '($.groups contains “admins” and $.banned is missing) or Scope guilds was granted',
    );
  });
  it('edits a sign-in provider without showing or resending its secret, and adds a role mapping', async () => {
    const prov = {
      ...providerForm({
        name: 'Discord',
        client_id: 'cid',
        auth_url: 'https://d/a',
        token_url: 'https://d/t',
        info_url: 'https://d/i',
        identifier_path: '$.id',
        scopes: ['identify'],
      }),
      uuid: 'op1',
      client_secret: 'OAUTH-CLIENT-SECRET',
    };
    expect(providerPatch(prov, { ...providerForm(prov), name: 'Discord!' })).toEqual({ name: 'Discord!' });
    expect(providerPatch(prov, { ...providerForm(prov), secret: null })).toEqual({ client_secret: null });
    const calls = setup();
    msw.use(
      http.get('*/api/admin/oauth-providers/:id', () => HttpResponse.json({ oauth_provider: prov })),
      http.get('*/api/admin/oauth-providers/:id/mappings', () =>
        HttpResponse.json(page('oauth_mappings', [])),
      ),
      http.get('*/api/admin/roles', () =>
        HttpResponse.json(page('roles', [{ uuid: 'r1', name: 'Moderators' }])),
      ),
      http.patch('*/api/admin/oauth-providers/:id', async ({ request }) => {
        calls.push({ method: 'PATCH', path: new URL(request.url).pathname, body: await request.json() });
        return HttpResponse.json({});
      }),
      http.post('*/api/admin/oauth-providers/:id/mappings', async ({ request }) => {
        calls.push({ method: 'POST', path: new URL(request.url).pathname, body: await request.json() });
        return HttpResponse.json({});
      }),
    );
    const { container } = renderApp('/manage/sign-in-providers/op1');
    const name = await screen.findByRole('textbox', { name: 'Name' }, T);
    expect(container.ownerDocument.body.innerHTML).not.toContain('OAUTH-CLIENT-SECRET');
    expect(screen.getByText(/api\/auth\/oauth\/op1/)).toBeInTheDocument();
    await userEvent.type(name, '!');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(
      () => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ name: 'Discord!' }),
      T,
    );
    await userEvent.click(screen.getByRole('tab', { name: 'Role mappings' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Add mapping' }, T));
    const d = await screen.findByRole('dialog', { name: 'New mapping' });
    const when = within(d).getByRole('combobox', { name: 'When' });
    expect(when).toHaveTextContent('Everyone');
    when.focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(await screen.findByRole('option', { name: 'Field is' }, T));
    await userEvent.type(within(d).getByRole('textbox', { name: 'When field' }), '$.roles');
    await userEvent.type(within(d).getByRole('textbox', { name: 'When value' }), 'staff');
    const role = within(d).getByRole('combobox', { name: 'Role' });
    role.focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(await screen.findByRole('option', { name: 'Moderators' }, T));
    await userEvent.click(within(d).getByRole('button', { name: 'Save' }));
    await waitFor(
      () =>
        expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
          matcher: { type: 'field_equals', path: '$.roles', equals: 'staff', source: null },
          mapping: { type: 'role', role_uuid: 'r1', revoke_unmatched: false },
        }),
      T,
    );
  });
  it('edits a nested role-mapping rule in place and sends the whole tree', async () => {
    const prov = {
      ...providerForm({
        name: 'Discord',
        client_id: 'cid',
        auth_url: 'https://d/a',
        token_url: 'https://d/t',
        info_url: 'https://d/i',
        identifier_path: '$.id',
        scopes: ['identify'],
      }),
      uuid: 'op1',
      info_urls: { guild: 'https://d/g' },
    };
    const nested = {
      type: 'or',
      matchers: [
        {
          type: 'and',
          matchers: [
            { type: 'field_contains', path: '$.roles', contains: '111', source: 'guild' },
            { type: 'not', matcher: { type: 'field_exists', path: '$.banned', source: null } },
          ],
        },
        { type: 'scopes', scopes: ['guilds'] },
      ],
    };
    const calls = setup();
    msw.use(
      http.get('*/api/admin/oauth-providers/:id', () => HttpResponse.json({ oauth_provider: prov })),
      http.get('*/api/admin/oauth-providers/:id/mappings', () =>
        HttpResponse.json(
          page('oauth_mappings', [
            {
              uuid: 'mp1',
              matcher: nested,
              mapping: { type: 'role', role_uuid: 'r1', revoke_unmatched: true },
              created: '2026-01-01T00:00:00Z',
            },
          ]),
        ),
      ),
      http.get('*/api/admin/roles', () =>
        HttpResponse.json(page('roles', [{ uuid: 'r1', name: 'Moderators' }])),
      ),
      http.patch('*/api/admin/oauth-providers/:id/mappings/:m', async ({ request }) => {
        calls.push({ method: 'PATCH', path: new URL(request.url).pathname, body: await request.json() });
        return HttpResponse.json({});
      }),
    );
    renderApp('/manage/sign-in-providers/op1');
    await userEvent.click(await screen.findByRole('tab', { name: 'Role mappings' }, T));
    expect(
      await screen.findByText(
        '($.roles (from guild) contains “111” and $.banned is missing) or Scope guilds was granted',
        {},
        T,
      ),
    ).toBeInTheDocument();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Actions for the mapping to Role Moderators' }, T),
    );
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit…' }, T));
    const d = await screen.findByRole('dialog', { name: 'Edit mapping' });
    expect(d).not.toHaveTextContent(/classic/i);
    expect(within(d).getByRole('combobox', { name: 'Rule 1.1 read from' })).toHaveTextContent('guild');
    expect(within(d).getByRole('textbox', { name: 'Rule 1.2.1 field' })).toHaveValue('$.banned');
    const v = within(d).getByRole('textbox', { name: 'Rule 1.1 value' });
    await userEvent.clear(v);
    await userEvent.type(v, '222');
    await userEvent.click(within(d).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')).toBeTruthy(), T);
    const sent = calls.find((c) => c.method === 'PATCH')?.body as { matcher: unknown };
    expect(sent.matcher).toEqual({
      ...nested,
      matchers: [
        {
          type: 'and',
          matchers: [
            { type: 'field_contains', path: '$.roles', contains: '222', source: 'guild' },
            { type: 'not', matcher: { type: 'field_exists', path: '$.banned', source: null } },
          ],
        },
        { type: 'scopes', scopes: ['guilds'] },
      ],
    });
  });
  it('adds a nest, bulk-moves eggs per source nest, and builds a new egg', async () => {
    expect(
      newEggBody({
        name: ' Paper ',
        author: 'me',
        imageName: '',
        image: 'img:21',
        startup: 'java -jar s.jar',
      }),
    ).toMatchObject({
      name: 'Paper',
      docker_images: { Default: 'img:21' },
      startup_commands: { Default: 'java -jar s.jar' },
      config_stop: { type: 'command', value: 'stop' },
    });
    const calls = setup();
    msw.use(
      http.get('*/api/admin/nests', () =>
        HttpResponse.json(page('nests', [{ uuid: 'ns', name: 'Minecraft', author: 'x' }])),
      ),
      http.get('*/api/admin/nests/ns/eggs', () =>
        HttpResponse.json(
          page('eggs', [
            {
              uuid: 'e1',
              name: 'Paper',
              author: 'a',
              docker_images: {},
              startup_commands: {},
              features: [],
              created: '',
            },
          ]),
        ),
      ),
      http.post('*/api/admin/nests', async ({ request }) => {
        calls.push({ method: 'POST', path: new URL(request.url).pathname, body: await request.json() });
        return HttpResponse.json({ nest: { uuid: 'n2' } });
      }),
      http.post('*/api/admin/nests/:n/eggs/move', async ({ request }) => {
        calls.push({ method: 'POST', path: new URL(request.url).pathname, body: await request.json() });
        return HttpResponse.json({ moved: 2 });
      }),
    );
    expect(
      await bulkEggs(
        [
          { nest: 'a', uuid: '1' },
          { nest: 'a', uuid: '2' },
          { nest: 'b', uuid: '3' },
        ],
        { move: 'b' },
      ),
    ).toBe(2);
    expect(calls.filter((c) => c.path.endsWith('/eggs/move')).map((c) => c.path)).toEqual([
      '/api/admin/nests/a/eggs/move',
    ]);
    renderApp('/manage/eggs');
    await userEvent.click(await screen.findByRole('button', { name: 'New nest' }, T));
    const d = await screen.findByRole('dialog', { name: 'New nest' });
    await userEvent.type(within(d).getByRole('textbox', { name: 'Name' }), 'Rust');
    await userEvent.type(within(d).getByRole('textbox', { name: 'Author' }), 'me@x');
    await userEvent.click(within(d).getByRole('button', { name: 'Add nest' }));
    await waitFor(
      () =>
        expect(calls.find((c) => c.path === '/api/admin/nests')?.body).toEqual({
          name: 'Rust',
          author: 'me@x',
        }),
      T,
    );
    expect(await screen.findByRole('checkbox', { name: 'Select Paper' }, T)).toBeInTheDocument();
  });
  it('targets an announcement at a node, adds a Hebrew translation, and duplicates a mount', async () => {
    const calls = setup();
    msw.use(
      http.get('*/api/admin/locations', () => HttpResponse.json(page('locations', []))),
      http.get('*/api/admin/backup-configurations', () =>
        HttpResponse.json(page('backup_configurations', [])),
      ),
      http.get('*/api/admin/nests', () => HttpResponse.json(page('nests', []))),
      http.get('*/api/admin/mounts', () =>
        HttpResponse.json(
          page('mounts', [
            {
              uuid: 'm1',
              name: 'Maps',
              source: '/srv/maps',
              target: '/home/container/maps',
              read_only: true,
              user_mountable: false,
              created: '',
            },
          ]),
        ),
      ),
      http.post('*/api/admin/mounts/:id/duplicate', async ({ request }) => {
        calls.push({ method: 'POST', path: new URL(request.url).pathname, body: await request.json() });
        return HttpResponse.json({ mount: {} });
      }),
    );
    renderApp('/manage/announcements');
    await userEvent.click(await screen.findByRole('link', { name: 'Maintenance tonight' }, T));
    await userEvent.click(await screen.findByRole('button', { name: 'Choose…' }, T));
    const d = await screen.findByRole('dialog', { name: 'Who sees it' });
    await userEvent.click(await within(d).findByRole('checkbox', { name: 'Nodes: node1' }, T));
    await userEvent.click(within(d).getByRole('button', { name: 'Use these' }));
    const add = screen.getByRole('combobox', { name: 'Add a language' });
    add.focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(await screen.findByRole('option', { name: 'Hebrew' }, T));
    await userEvent.type(screen.getByRole('textbox', { name: 'Title in Hebrew' }), 'תחזוקה');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(
      () =>
        expect(calls.find((c) => c.path.endsWith('/announcements/an1'))?.body).toEqual({
          nodes: ['n1'],
          title_translations: { he: 'תחזוקה' },
          content_translations: { he: '' },
        }),
      T,
    );
    renderApp('/manage/mounts');
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for Maps' }, T));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Duplicate…' }, T));
    const dd = await screen.findByRole('dialog', { name: 'Duplicate Maps' });
    const src = within(dd).getByRole('textbox', { name: 'Source on the node' });
    await userEvent.clear(src);
    await userEvent.type(src, '/srv/maps2');
    await userEvent.click(within(dd).getByRole('button', { name: 'Duplicate' }));
    await waitFor(
      () =>
        expect(calls.find((c) => c.path.endsWith('/mounts/m1/duplicate'))?.body).toEqual({
          name: 'Maps (copy)',
          source: '/srv/maps2',
          target: '/home/container/maps',
        }),
      T,
    );
  });
  it('restores a node backup without wiping the server, and reads Wings logs', async () => {
    const calls = setup();
    msw.use(
      http.get('*/api/admin/nodes/:n/backups', () =>
        HttpResponse.json({
          backups: page('x', [
            {
              uuid: 'k1',
              name: 'Nightly',
              kind: 'server',
              server: { uuid: 's1', name: 'survival' },
              is_successful: true,
              is_locked: false,
              is_browsable: true,
              bytes: 1e9,
              files: 10,
              completed: '2026-01-01T00:00:00Z',
              created: '2026-01-01T00:00:00Z',
            },
          ]).x,
          failed: 0,
          failed_deletions: 0,
        }),
      ),
      http.post('*/api/admin/nodes/:n/backups/:b/restore', async ({ request }) => {
        calls.push({ method: 'POST', path: new URL(request.url).pathname, body: await request.json() });
        return HttpResponse.json({});
      }),
      http.get('*/api/admin/nodes/:n/system/logs', () =>
        HttpResponse.json({
          log_files: [{ name: 'wings.log', size: 2048, last_modified: '', compression_type: 'none' }],
        }),
      ),
      http.get('*/api/admin/nodes/:n/system/logs/:f', () => HttpResponse.text('INFO booted\nWARN disk 91%')),
    );
    renderApp('/manage/nodes/n1');
    expect(await screen.findByText('Wings 1.11.3', {}, T)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Backups' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for Nightly' }, T));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Restore to a server…' }, T));
    const d = await screen.findByRole('dialog', { name: 'Restore Nightly' });
    await userEvent.click(within(d).getByRole('button', { name: 'Restore' }));
    await waitFor(
      () =>
        expect(calls.find((c) => c.path.endsWith('/backups/k1/restore'))?.body).toEqual({
          server_uuid: 's1',
          truncate_directory: false,
          restore_startup: false,
        }),
      T,
    );
    await userEvent.click(screen.getByRole('tab', { name: 'Logs' }));
    expect(await screen.findByText('WARN disk 91%', {}, T)).toBeInTheDocument();
  });

  it('edits badges in the workbench and saves the whole list', async () => {
    const calls = setup();
    const badges = [
      {
        slug: 'staff-pick',
        name: 'Staff pick',
        color: 'accent',
        icon: 'star',
        builtin: true,
        position: 0,
        items: [],
      },
      {
        slug: 'verified',
        name: 'Verified',
        color: 'ok',
        icon: 'check',
        builtin: true,
        position: 1,
        items: [],
      },
    ];
    msw.use(
      http.get('*/api/admin/h0rizon/market/badges', () => HttpResponse.json({ badges })),
      http.put('*/api/admin/h0rizon/market/badges', async ({ request }) => {
        const body = (await request.json()) as { badges: unknown[] };
        calls.push({ method: 'PUT', path: '/badges', body });
        return HttpResponse.json({ badges });
      }),
      http.get('*/api/client/h0rizon/market/modrinth/projects/essentialsx', () =>
        HttpResponse.json({ project_id: 'essx', title: 'EssentialsX' }),
      ),
    );
    renderApp('/manage/market/badges');
    const name = await screen.findByLabelText('Name', {}, T);
    expect(name).toHaveValue('Staff pick');
    // built-ins can't be removed, and nothing is dirty yet
    expect(screen.queryByRole('button', { name: 'Remove this badge' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Unsaved changes' })).toBeNull();
    await userEvent.click(screen.getByRole('radio', { name: 'Pink' }));
    await userEvent.click(screen.getByRole('radio', { name: 'Bolt' }));
    await userEvent.type(screen.getByLabelText('Project id or slug'), 'essentialsx{Enter}');
    // the catalog title replaces the typed id in the list (the preview card says EssentialsX too)
    await waitFor(() => expect(screen.getAllByText('EssentialsX')).toHaveLength(2), T);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.find((c) => c.path === '/badges')).toBeTruthy(), T);
    const sent = calls.find((c) => c.path === '/badges')?.body as { badges: Record<string, unknown>[] };
    expect(sent.badges[0]).toEqual({
      slug: 'staff-pick',
      name: 'Staff pick',
      color: 'pink',
      icon: 'bolt',
      items: [{ provider: 'modrinth', project_id: 'essentialsx' }],
    });
    expect(sent.badges).toHaveLength(2);
  });

  it('reorders, renames and hides home shelves', async () => {
    const calls = setup();
    msw.use(
      http.get('*/api/admin/h0rizon/market/layout', () =>
        HttpResponse.json({
          layout: { shelves: [{ kind: 'featured' }, { kind: 'new' }], hero: { off: false } },
        }),
      ),
      http.put('*/api/admin/h0rizon/market/layout', async ({ request }) => {
        const body = await request.json();
        calls.push({ method: 'PUT', path: '/layout', body });
        return HttpResponse.json({ layout: body });
      }),
    );
    renderApp('/manage/market/layout');
    // shelves an older layout leaves out are listed too, after the saved ones
    expect(await screen.findByLabelText('Title for Recently updated', {}, T)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Move New up' }));
    await userEvent.type(screen.getByLabelText('Title for New'), 'Just out');
    await userEvent.click(screen.getByRole('switch', { name: 'Show Popular' }));
    await userEvent.click(screen.getByRole('switch', { name: 'Show the featured slideshow' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.find((c) => c.path === '/layout')).toBeTruthy(), T);
    const sent = calls.find((c) => c.path === '/layout')?.body as {
      shelves: { kind: string; title: string | null; hidden: boolean }[];
      hero: { off: boolean };
    };
    expect(sent.hero.off).toBe(true);
    expect(sent.shelves.map((x) => x.kind)).toEqual([
      'new',
      'featured',
      'trending',
      'popular',
      'presets',
      'updated',
    ]);
    expect(sent.shelves[0]?.title).toBe('Just out');
    expect(sent.shelves.find((x) => x.kind === 'popular')?.hidden).toBe(true);
  });

  it('makes an official preset from scratch: software, a plugin at a fitting version, settings', async () => {
    const calls = setup();
    msw.use(
      http.get('https://mcjars.app/api/v2/builds/PAPER', () =>
        HttpResponse.json({
          success: true,
          builds: {
            '1.21.4': {
              type: 'RELEASE',
              supported: true,
              java: 21,
              builds: 2,
              created: '2024-12-03T00:00:00',
              latest: { id: 1 },
            },
          },
        }),
      ),
      http.get('*/api/client/h0rizon/market/presets', () => HttpResponse.json({ presets: [], total: 0 })),
      http.get('*/api/client/h0rizon/market/modrinth/search', () =>
        HttpResponse.json({
          hits: [
            {
              project_id: 'ess',
              slug: 'essentialsx',
              title: 'EssentialsX',
              author: 'ess',
              description: '',
              downloads: 9,
              provider: 'modrinth',
            },
          ],
          total_hits: 1,
          offset: 0,
        }),
      ),
      http.get('*/api/client/h0rizon/market/modrinth/projects/ess/versions', () =>
        HttpResponse.json({
          versions: [
            {
              id: 'v-old',
              name: '',
              version_number: '2.20',
              version_type: 'release',
              game_versions: ['1.21.4'],
              loaders: ['paper'],
              date_published: '2025-01-01',
              files: [],
            },
            {
              id: 'v-new',
              name: '',
              version_number: '2.21',
              version_type: 'release',
              game_versions: ['1.21.4'],
              loaders: ['paper'],
              date_published: '2026-01-01',
              files: [],
            },
          ],
        }),
      ),
      http.post('*/api/client/h0rizon/market/presets', async ({ request }) => {
        calls.push({ method: 'POST', path: '/presets', body: await request.json() });
        return HttpResponse.json({ preset: { id: 'np', slug: 'cozy', status: 'draft' } }, { status: 201 });
      }),
      http.post('*/api/client/h0rizon/market/presets/np/submit', () =>
        HttpResponse.json({ preset: { id: 'np', slug: 'cozy', status: 'pending' } }),
      ),
      http.post('*/api/admin/h0rizon/market/presets/np/:action', ({ params }) => {
        calls.push({ method: 'POST', path: `/moderate/${params.action}`, body: null });
        return HttpResponse.json({});
      }),
    );
    renderApp('/manage/market/presets');
    await userEvent.click(await screen.findByRole('radio', { name: /Start from scratch/ }, T));
    await userEvent.type(screen.getByLabelText('Name'), 'Cozy');
    await userEvent.click(await screen.findByRole('button', { name: 'Add EssentialsX' }, T));
    expect(await screen.findByRole('button', { name: 'Remove EssentialsX' }, T)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Publish as Official' }));
    await waitFor(() => expect(calls.some((c) => c.path === '/moderate/official')).toBe(true), T);
    const sent = calls.find((c) => c.path === '/presets')?.body as {
      visibility: string;
      manifest: { software: unknown; components: { project: string; version: string }[]; java: unknown };
    };
    expect(sent.visibility).toBe('public');
    expect(sent.manifest.software).toEqual({ id: 'paper', version: '1.21.4' });
    expect(sent.manifest.java).toEqual({ min: 21 });
    expect(sent.manifest.components).toMatchObject([{ project: 'ess', version: 'v-new' }]);
    expect(calls.filter((c) => c.path.startsWith('/moderate/')).map((c) => c.path)).toEqual([
      '/moderate/approve',
      '/moderate/official',
    ]);
  });
});

describe('Admin › Networking', () => {
  it('preselects a free pool port in Create server, even past the first page of free addresses', async () => {
    setup();
    msw.use(
      http.get('*/api/admin/nests', () =>
        HttpResponse.json(page('nests', [{ uuid: 'ns', name: 'Minecraft' }])),
      ),
      http.get('*/api/admin/nests/ns/eggs', () =>
        HttpResponse.json(
          page('eggs', [{ uuid: 'e2', name: 'Minecraft', startup_commands: { Default: 'sh .h0/boot.sh' } }]),
        ),
      ),
      http.get('*/api/admin/nests/ns/eggs/e2', () =>
        HttpResponse.json({ egg: { startup_commands: { Default: 'x' }, docker_images: { J: 'j' } } }),
      ),
      http.get('*/api/admin/nests/ns/eggs/e2/variables', () => HttpResponse.json({ variables: [] })),
      http.get('*/api/admin/nodes/n1/allocations/available', () =>
        HttpResponse.json(page('allocations', [{ uuid: 'a1', ip: '10.0.0.1', port: 25565, created: '' }])),
      ),
      http.get('*/api/admin/h0rizon/networking/nodes/n1/pick', () =>
        HttpResponse.json({
          pools: true,
          allocation: { uuid: 'a7', ip: '10.0.0.1', ip_alias: null, port: 24123 },
        }),
      ),
    );
    renderApp('/manage/servers');
    await userEvent.click(await screen.findByRole('button', { name: 'Create server' }, T));
    const d = await screen.findByRole('dialog', { name: 'What should it be called?' });
    await userEvent.type(within(d).getByLabelText('Name'), 'newbie');
    await userEvent.click(within(d).getByRole('button', { name: 'Continue' }));
    const h0 = await within(d).findByRole('radio', { name: /^Minecraft/ }, T);
    await waitFor(() => expect(h0).toHaveAttribute('aria-checked', 'true'), T);
    await userEvent.click(within(d).getByRole('button', { name: 'Continue' }));
    await userEvent.click(await within(d).findByRole('radio', { name: /steve/ }, T));
    await userEvent.click(await within(d).findByRole('radio', { name: /node1/ }, T));
    await waitFor(
      () => expect(within(d).getByRole('combobox', { name: 'Address' })).toHaveTextContent('10.0.0.1:24123'),
      T,
    );
    expect(within(d).getByText(/free port from the node’s pool/)).toBeInTheDocument();
  }, 20_000);

  it('checks ranges, settings and rule states like the extension does', () => {
    const denied = NET.denied_ports;
    expect(checkRange(20000, 30000, denied)).toBeNull();
    expect(checkRange(30000, 20000, denied)).toMatch(/ends before/);
    expect(checkRange(1000, 2000, denied)).toMatch(/1024/);
    expect(checkRange(7000, 9000, denied)).toMatch(/8000/);
    expect(checkRange(10000, 40000, denied)).toMatch(/20000 ports/);
    const s = NET.settings as Parameters<typeof checkSettings>[0];
    expect(checkSettings(s)).toBeNull();
    expect(checkSettings({ ...s, firewall: 'oci' })).toMatch(/OCID/);
    expect(
      checkSettings({
        ...s,
        firewall: 'oci',
        oci_nsg_id: 'ocid1.networksecuritygroup.oc1.il-jerusalem-1.aaaa',
      }),
    ).toBeNull();
    expect(checkSettings({ ...s, oci_nsg_id: 'ocid1.vcn.oc1..x' })).toMatch(/networksecuritygroup/);
    expect(checkSettings({ ...s, oci_region: 'Jerusalem' })).toMatch(/region/);
    expect(checkSettings({ ...s, source_cidr: 'everyone' })).toMatch(/CIDR/);
    const rule = (protocol: 'tcp' | 'udp', status: 'pending' | 'active' | 'failed') => ({
      uuid: protocol,
      protocol,
      port_start: 20000,
      port_end: 30000,
      source_cidr: '0.0.0.0/0',
      status,
      last_error: null,
      external_id: null,
      updated: '',
    });
    expect(rangeState([], 20000, 30000)).toBe('none');
    expect(rangeState([rule('tcp', 'active')], 20000, 30000)).toBe('pending');
    expect(rangeState([rule('tcp', 'active'), rule('udp', 'active')], 20000, 30000)).toBe('active');
    expect(rangeState([rule('tcp', 'active'), rule('udp', 'failed')], 20000, 30000)).toBe('failed');
  });

  it('makes a pool with the node’s IP prefilled', async () => {
    const calls = setup();
    renderApp('/manage/networking');
    await userEvent.click(await screen.findByRole('tab', { name: /Pools/ }, T));
    expect(await screen.findByText('20000–30000', {}, T)).toBeInTheDocument();
    expect(screen.getByText('3 of 10001')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'New pool' }));
    const dlg = await screen.findByRole('dialog', {}, T);
    await waitFor(() => expect(within(dlg).getByLabelText('IP')).toHaveValue('10.0.0.1'), T);
    const first = within(dlg).getByRole('textbox', { name: 'First port' });
    const last = within(dlg).getByRole('textbox', { name: 'Last port' });
    await userEvent.clear(last);
    await userEvent.type(last, '9000');
    await userEvent.clear(first);
    await userEvent.type(first, '7000');
    expect(within(dlg).getByText(/includes port 8000/)).toBeInTheDocument();
    expect(within(dlg).getByRole('button', { name: 'Create' })).toBeDisabled();
    await userEvent.clear(last);
    await userEvent.type(last, '40999');
    await userEvent.clear(first);
    await userEvent.type(first, '40000');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Create' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/networking/pools'))).toBe(true), T);
    expect(calls.find((c) => c.path.endsWith('/networking/pools'))?.body).toEqual({
      node_uuid: 'n1',
      name: 'Game ports',
      ip: '10.0.0.1',
      ip_alias: null,
      start_port: 40000,
      end_port: 40999,
    });
  }, 20_000);

  it('refuses an exception inside a pool or on a panel port', async () => {
    const calls = setup();
    renderApp('/manage/networking');
    await userEvent.click(await screen.findByRole('tab', { name: /Exceptions/ }, T));
    await userEvent.click(await screen.findByRole('button', { name: 'Open a port' }, T));
    const dlg = await screen.findByRole('dialog', {}, T);
    const port = within(dlg).getByLabelText('Port');
    await userEvent.clear(port);
    await userEvent.type(port, '25000');
    expect(within(dlg).getByText(/in the pool “Game ports”/)).toBeInTheDocument();
    await userEvent.clear(port);
    await userEvent.type(port, '8080');
    expect(within(dlg).getByText(/belongs to the panel/)).toBeInTheDocument();
    expect(within(dlg).getByRole('button', { name: 'Open' })).toBeDisabled();
    await userEvent.clear(port);
    await userEvent.type(port, '35000');
    await waitFor(() => expect(within(dlg).getByRole('button', { name: 'Open' })).toBeEnabled(), T);
    await userEvent.click(within(dlg).getByRole('button', { name: 'Open' }));
    await waitFor(
      () =>
        expect(calls.find((c) => c.path.endsWith('/networking/exceptions'))?.body).toEqual({
          node_uuid: 'n1',
          ip: '10.0.0.1',
          port: 35000,
          reason: null,
        }),
      T,
    );
  }, 20_000);

  it('switches the OCI firewall on only with an NSG, and runs the read-only test', async () => {
    const calls = setup();
    msw.use(
      http.post('*/api/admin/h0rizon/networking/test', async (a) => {
        await (async () => calls.push({ method: 'POST', path: '/test', body: await a.request.json() }))();
        return HttpResponse.json({
          ok: false,
          steps: [{ name: 'Sign in', ok: false, detail: 'the instance metadata service didn’t answer' }],
        });
      }),
    );
    renderApp('/manage/networking');
    await userEvent.click(await screen.findByRole('switch', { name: 'Manage the OCI firewall' }, T));
    expect(screen.getByText(/Paste the NSG’s OCID/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    await userEvent.type(
      screen.getByRole('textbox', { name: 'Network security group OCID' }),
      'ocid1.networksecuritygroup.oc1.il-jerusalem-1.aaaa',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Test' }));
    expect(await screen.findByText('the instance metadata service didn’t answer', {}, T)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(
      () =>
        expect(calls.find((c) => c.path.endsWith('/networking/settings'))?.body).toMatchObject({
          firewall: 'oci',
          oci_nsg_id: 'ocid1.networksecuritygroup.oc1.il-jerusalem-1.aaaa',
          oci_region: null,
          source_cidr: '0.0.0.0/0',
        }),
      T,
    );
  }, 20_000);

  it('shows the activity log', async () => {
    setup();
    renderApp('/manage/networking');
    await userEvent.click(await screen.findByRole('tab', { name: /Activity/ }, T));
    expect(await screen.findByText('Opened TCP 20000–30000', {}, T)).toBeInTheDocument();
  });
});
