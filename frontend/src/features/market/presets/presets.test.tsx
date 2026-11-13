import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DialogHost } from '@/components/ui/Dialog';
import { compareManifests, findSecrets, type Manifest } from '@/lib/marketPresets';
import { pickOption } from '@/test/select';
import { configRelPath } from '../ConfigSuggestions';
import { PlanReviewHost } from '../engineUi';
import { PresetPage } from './PresetPage';

const json = (s: number, b: unknown) =>
  new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });

const manifest: Manifest = {
  schema: 'h0preset/1',
  name: 'Survival+',
  version: '1.0.0',
  game: 'minecraft-java',
  software: { id: 'paper', version: '1.21.4', versions: ['1.21.4', '1.21.1'] },
  resources: { memory_mb: { min: 3072, recommended: 6144 } },
  properties: { difficulty: 'hard' },
  components: [
    {
      id: 'c1',
      category: 'plugin',
      provider: 'modrinth',
      project: 'ess',
      version: 'v1',
      required: true,
      title: 'EssentialsX',
    },
    {
      id: 'c2',
      category: 'plugin',
      provider: 'hangar',
      project: 'via',
      version: '5',
      required: false,
      title: 'ViaVersion',
    },
  ],
  files: [{ path: 'bukkit.yml', mode: 'merge-yaml', content: 'settings: {}' }],
  world: null,
};
const preset = {
  id: 'pid',
  slug: 'survival-plus',
  name: 'Survival+',
  summary: 'Hard survival with essentials.',
  tags: ['survival'],
  kind: 'preset',
  software: 'paper',
  version: '1.21.4',
  publisher: { uuid: 'u1', name: 'Alex', verified: true },
  downloads: 42,
  rating: { avg: 4.5, count: 10 },
  health: { score: 88, parts: { success_rate: 0.97, crash_rate: 0.01, days_since_update: 3, rating: 4.5 } },
  verified_build: true,
  cover_url: null,
  updated_at: '2026-11-10T00:00:00Z',
  body: 'Great **preset**.',
  gallery: [],
  current_version: '1.0.0',
  versions: [
    {
      id: 'v',
      version: '1.0.0',
      changelog: 'First',
      created_at: '2026-11-10T00:00:00Z',
      status: 'published',
    },
  ],
  manifest,
  based_on: null,
  estimate: { memory_mb_p50: 4096, players_peak_p90: 12, samples: 5 },
  mine: false,
  status: 'published',
  visibility: 'public',
  reject_reason: null,
};
const srv = (uuid: string, name: string, startup: string) => ({
  uuid,
  name,
  is_owner: true,
  permissions: [],
  egg: { name: 'H0rizon' },
  status: null,
  startup,
});

function mockApi() {
  const calls: { method: string; path: string; body: string }[] = [];
  const servers = [srv('multi', 'Network', 'sh .h0/boot.sh')];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (r: Request) => {
      const u = new URL(r.url);
      const body = r.method === 'GET' ? '' : await r.text();
      calls.push({ method: r.method, path: u.pathname, body });
      const p = u.pathname;
      if (p === '/api/client/servers')
        return json(200, { servers: { total: 1, per_page: 100, page: 1, data: servers } });
      if (p === '/api/client/servers/multi/files/list') {
        if (u.searchParams.get('directory') === '/instances')
          return json(200, {
            entries: {
              total: 2,
              per_page: 100,
              page: 1,
              data: [
                { name: 'survival', directory: true, file: false },
                { name: 'mods', directory: true, file: false },
              ],
            },
          });
        return json(404, {});
      }
      if (p === '/api/client/servers/multi/files/contents') {
        const f = u.searchParams.get('file');
        if (f === '/.h0/active') return new Response('survival\n');
        if (f === '/instances/survival/.h0/instance.json')
          return new Response(
            JSON.stringify({ name: 'Survival', software: 'paper', version: '1.21.4', installed: 'x' }),
          );
        if (f === '/instances/mods/.h0/instance.json')
          return new Response(
            JSON.stringify({ name: 'Mods', software: 'fabric', version: '1.21.4', installed: 'x' }),
          );
        return json(404, {});
      }
      if (p === '/api/client/h0rizon/market/presets/survival-plus') return json(200, { preset });
      if (p.endsWith('/h0rizon/market/targets')) return json(200, { targets: [] });
      if (p.endsWith('/presets/plan'))
        return json(200, {
          plan: {
            sha256: 'a'.repeat(64),
            target: { instance: 'survival-2', root: '/instances/survival-2' },
            summary: { download_bytes: 10, adds: 3, replaces: 0, removes: 0, needs_restart: false },
            restore_point: { kind: 'none' },
            ops: [{ op: 'instance_create', path: 'instances/survival-plus' }],
            items: [],
            warnings: [],
            conflicts: [],
            blocked: null,
          },
          diff: {
            software: { from: null, to: 'paper 1.21.4', compatible: true },
            components: [
              { id: 'c1', title: 'EssentialsX', category: 'plugin', action: 'add', required: true },
            ],
            files: [{ path: 'bukkit.yml', action: 'merge', user_edited: false }],
            properties: [{ key: 'difficulty', from: null, to: 'hard' }],
            world: { action: 'keep' },
            kept: ['Your other instances'],
          },
        });
      return json(404, {});
    }),
  );
  return calls;
}

function setup(path = '/market/presets/survival-plus') {
  const router = createMemoryRouter(
    [
      {
        path: '/market/presets/:slug',
        element: (
          <>
            <PresetPage />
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
      <PlanReviewHost />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('preset page', () => {
  it('shows contents, requirements, health and the verified badge', async () => {
    mockApi();
    setup();
    expect(await screen.findByRole('heading', { name: 'Survival+', level: 2 })).toBeInTheDocument();
    expect(screen.getByText('Health 88')).toBeInTheDocument();
    expect(screen.getAllByText('Verified on H0rizon').length).toBeGreaterThan(0);
    expect(screen.getByText(/about 4.0 GB with up to 12 players/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: /Contents/ }));
    expect(screen.getByRole('region', { name: 'Optional' })).toHaveTextContent('ViaVersion');
  });

  it('create new instance: plans under a new slug with the chosen options and shows the diff first', async () => {
    const calls = mockApi();
    setup('/market/presets/survival-plus?mode=create');
    expect(await screen.findByRole('radio', { name: 'Create new instance' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await waitFor(() =>
      expect(screen.getByText(/instances\/survival-2|instances\/survival/)).toBeInTheDocument(),
    );
    await userEvent.click(screen.getByRole('checkbox', { name: /ViaVersion/ }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Show what changes' })).toBeEnabled());
    await userEvent.click(screen.getByRole('button', { name: 'Show what changes' }));
    expect(await screen.findByRole('heading', { name: 'Kept as they are' })).toBeInTheDocument();
    const plan = calls.find((c) => c.path.endsWith('/presets/plan'));
    const b = JSON.parse(plan?.body ?? '{}');
    expect(plan?.path).toBe('/api/client/servers/multi/h0rizon/market/presets/plan');
    expect(b).toMatchObject({ preset: 'survival-plus', mode: 'create', optional: ['c2'], test_boot: false });
    expect(b.new_instance.slug).not.toBe('survival'); // never the existing instance
    expect(b.target).toBeUndefined();
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(
      await screen.findByRole('heading', { name: /Create Survival\+ from Survival\+/ }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  });

  it('replace: refuses a target running other software and offers a new instance instead', async () => {
    mockApi();
    setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Replace an existing instance' }));
    await pickOption(
      userEvent.setup(),
      await screen.findByRole('combobox', { name: 'Instance to replace' }),
      /Mods/,
    );
    expect(await screen.findByText(/needs Paper, and Mods runs Fabric/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show what changes' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Create a new instance instead' }));
    expect(screen.getByRole('radio', { name: 'Create new instance' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });
});

describe('preset helpers', () => {
  it('compares manifests', () => {
    const other: Manifest = {
      ...manifest,
      software: { id: 'purpur', version: '1.21.4' },
      properties: { difficulty: 'easy', pvp: 'false' },
      components: [manifest.components[0] as Manifest['components'][number]],
    };
    const c = compareManifests(manifest, other);
    expect(c.software).toEqual(['paper 1.21.4', 'purpur 1.21.4']);
    expect(c.components.map((x) => [x.title, !!x.a, !!x.b])).toEqual([
      ['EssentialsX', true, true],
      ['ViaVersion', true, false],
    ]);
    expect(c.properties).toEqual([
      { key: 'difficulty', a: 'hard', b: 'easy' },
      { key: 'pvp', a: null, b: 'false' },
    ]);
  });

  it('finds secret-looking lines before publishing', () => {
    expect(
      findSecrets([
        { path: 'a.yml', content: 'name: x\npassword: hunter2hunter\napi_key = abcdef123456\ncolor: red' },
      ]),
    ).toEqual([
      { path: 'a.yml', line: 2 },
      { path: 'a.yml', line: 3 },
    ]);
  });

  it('maps editor paths to config paths', () => {
    expect(configRelPath('/instances/a/plugins/Essentials/config.yml')).toBe('plugins/Essentials/config.yml');
    expect(configRelPath('/config/sodium-options.json')).toBe('config/sodium-options.json');
    expect(configRelPath('/server.properties')).toBeNull();
    expect(configRelPath('/plugins/x.jar')).toBeNull();
  });
});
