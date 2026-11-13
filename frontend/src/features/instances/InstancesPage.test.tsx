import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DialogHost } from '@/components/ui/Dialog';
import { reportOperation } from '@/features/servers/operations';
import { useToasts } from '@/stores/toast';
import { pickOption } from '@/test/select';
import { activateInstance } from './api';
import { InstancesPage } from './InstancesPage';

type Files = Record<string, string>;
const meta = (o: Record<string, unknown>) => JSON.stringify({ software: 'paper', version: '1.21.4', ...o });

/** A tiny in-memory server volume behind the files API. */
function mockApi(
  o: {
    files?: Files;
    startup?: string;
    status?: string | null;
    perms?: string[];
    image?: string;
    power?: string[];
    backups?: number;
    copyOp?: string;
    copyFails?: boolean;
    sizes?: Record<string, number>;
  } = {},
) {
  const files: Files = { ...(o.files ?? {}) };
  const power = [...(o.power ?? ['offline'])];
  const calls: { method: string; path: string; search: string; body: string }[] = [];
  const server = {
    uuid: 'srv',
    uuid_short: 'a4ed0a21',
    name: 's',
    is_owner: !o.perms,
    is_suspended: false,
    is_transferring: false,
    status: o.status ?? null,
    permissions: o.perms ?? [],
    startup: o.startup ?? 'sh .h0/boot.sh',
    image: o.image ?? 'ghcr.io/ptero-eggs/yolks:java_21',
    egg: {
      docker_images: {
        'Java 25': 'ghcr.io/ptero-eggs/yolks:java_25',
        'Java 21': 'ghcr.io/ptero-eggs/yolks:java_21',
        'Java 17': 'ghcr.io/ptero-eggs/yolks:java_17',
      },
      startup_commands: { Default: 'sh .h0/boot.sh' },
    },
    feature_limits: { backups: o.backups ?? 3, allocations: 1, databases: 0, schedules: 0 },
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: Request) => {
      const u = new URL(input.url);
      const body = input.method === 'GET' ? '' : await input.text();
      calls.push({ method: input.method, path: u.pathname, search: u.search, body });
      const json = (s: number, b: unknown) =>
        new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });
      const P = '/api/client/servers/srv';
      if (u.pathname === P) return json(200, { server });
      if (u.pathname === `${P}/files/list`) {
        const dir = u.searchParams.get('directory') ?? '/';
        const kids = new Set<string>();
        for (const f of Object.keys(files))
          if (f.startsWith(`${dir}/`)) kids.add(f.slice(dir.length + 1).split('/')[0] ?? '');
        if (kids.size === 0) return json(404, { errors: ['not found'] });
        const data = [...kids].map((name) => ({ name, directory: true, file: false }));
        return json(200, { entries: { total: data.length, per_page: 100, page: 1, data } });
      }
      if (u.pathname === `${P}/files/contents`) {
        const f = u.searchParams.get('file') ?? '';
        return f in files ? new Response(files[f]) : json(404, { errors: ['not found'] });
      }
      if (u.pathname === `${P}/files/write`) {
        files[u.searchParams.get('file') ?? ''] = body;
        return json(200, {});
      }
      if (u.pathname === `${P}/files/delete`) {
        const b = JSON.parse(body) as { root: string; files: string[] };
        for (const n of b.files)
          for (const f of Object.keys(files)) if (f.startsWith(`${b.root}/${n}/`)) delete files[f];
        return json(200, {});
      }
      if (u.pathname === `${P}/files/directory-sizes` && o.sizes) {
        const sizes = o.sizes;
        return json(200, {
          directory_sizes: {
            name: 'instances',
            size: 0,
            children: Object.keys(sizes).map((n) => ({ name: n, size: sizes[n], children: [] })),
          },
        });
      }
      if (u.pathname === `${P}/files/copy`) {
        const b = JSON.parse(body) as { path: string; destination: string };
        const parent = b.path.slice(0, b.path.lastIndexOf('/'));
        const dest = `${parent}/${b.destination}`;
        if (Object.keys(files).some((f) => f.startsWith(`${dest}/`)))
          return json(409, { errors: ['a file with that name already exists'] });
        for (const f of Object.keys(files))
          if (f.startsWith(`${b.path}/`)) files[dest + f.slice(b.path.length)] = files[f] as string;
        if (o.copyOp) {
          const op = o.copyOp;
          const r = o.copyFails
            ? { ok: false as const, error: 'not enough disk space' }
            : { ok: true as const };
          setTimeout(() => reportOperation(op, r), 20);
          return json(202, { identifier: op });
        }
        return json(200, { entry: { name: b.destination, directory: true, file: false } });
      }
      if (u.pathname === `${P}/resources`)
        return json(200, { resources: { state: power.length > 1 ? power.shift() : power[0] } });
      if (input.method !== 'GET') return json(200, {});
      return json(404, {});
    }),
  );
  return { calls, files };
}

function setup(entry = '/servers/srv/instances') {
  const router = createMemoryRouter(
    [
      {
        path: '/servers/:id/instances',
        element: (
          <>
            <InstancesPage />
            <DialogHost />
          </>
        ),
      },
    ],
    { initialEntries: [entry] },
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}
const openMenu = async (name: string) => {
  await userEvent.click(await screen.findByRole('button', { name: `Actions for ${name}` }));
  return screen.getByRole('menu');
};
const installed = { installed: '2026-11-12T00:00:00Z', java: 21, build: '232' };

afterEach(() => vi.unstubAllGlobals());

describe('InstancesPage', () => {
  it('explains instances on a server without the multi-instance egg', async () => {
    mockApi({ startup: 'java -jar server.jar' });
    setup();
    expect(await screen.findByText("This server doesn't use instances")).toBeInTheDocument();
    expect(screen.getByText(/Nests → Eggs → Import/)).toBeInTheDocument();
  });

  it('shows an empty state when /instances does not exist yet', async () => {
    mockApi();
    setup();
    expect(await screen.findByText(/Create the first instance/)).toBeInTheDocument();
  });

  it('lists instances with their state', async () => {
    mockApi({
      files: {
        '/.h0/active': 'survival\n',
        '/instances/survival/.h0/instance.json': meta({ name: 'Survival', ...installed }),
        '/instances/creative/.h0/instance.json': meta({
          name: 'Creative',
          software: 'fabric',
          version: '1.20.1',
        }),
        '/instances/odd/server.jar': 'x',
        '/instances/Not_A_Slug/x': 'x',
      },
    });
    setup();
    const list = await screen.findByRole('region', { name: 'Instances' });
    expect(within(list).getByText('Survival')).toBeInTheDocument();
    expect(within(list).getByText(/Paper 1\.21\.4 · build 232 · Java 21/)).toBeInTheDocument();
    expect(within(list).getByText('Active')).toBeInTheDocument();
    expect(within(list).getByText('Not installed')).toBeInTheDocument();
    expect(within(list).getByText('No instance.json')).toBeInTheDocument();
    expect(within(list).queryByText('Not_A_Slug')).toBeNull();
  });

  it('creates an instance: description, queue, active marker, then a non-truncating reinstall', async () => {
    const { calls, files } = mockApi();
    setup();
    await userEvent.click(await screen.findByRole('button', { name: /New instance/ }));
    await userEvent.click(screen.getByRole('button', { name: /Blank server/ }));
    await userEvent.type(screen.getByLabelText('Instance name'), 'My Survival');
    expect(screen.getByLabelText('Folder name')).toHaveValue('my-survival');
    await pickOption(userEvent.setup(), screen.getByRole('combobox', { name: 'Software' }), /purpur/i);
    await userEvent.clear(screen.getByLabelText('Minecraft version'));
    await userEvent.type(screen.getByLabelText('Minecraft version'), '1.21.4');
    await userEvent.click(screen.getByRole('button', { name: 'Create and install' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/settings/install'))).toBe(true));
    const order = calls.filter((c) => c.method === 'POST').map((c) => c.path.split('/').pop() + c.search);
    expect(order).toEqual([
      `write?file=${encodeURIComponent('/instances/my-survival/.h0/instance.json')}`,
      `write?file=${encodeURIComponent('/.h0/install')}`,
      `write?file=${encodeURIComponent('/.h0/active')}`,
      'install',
    ]);
    expect(JSON.parse(calls.find((c) => c.path.endsWith('/settings/install'))?.body ?? '')).toEqual({
      truncate_directory: false,
      start_on_completion: false,
    });
    expect(JSON.parse(files['/instances/my-survival/.h0/instance.json'] ?? '')).toMatchObject({
      name: 'My Survival',
      software: 'purpur',
      version: '1.21.4',
    });
    expect(files['/.h0/install']).toBe('my-survival\n');
  });

  it("doesn't change the active instance when adding a second one", async () => {
    const { calls } = mockApi({
      files: {
        '/.h0/active': 'survival\n',
        '/instances/survival/.h0/instance.json': meta({ name: 'Survival', ...installed }),
      },
    });
    setup();
    await userEvent.click(await screen.findByRole('button', { name: /New instance/ }));
    await userEvent.click(screen.getByRole('button', { name: /Blank server/ }));
    await userEvent.type(screen.getByLabelText('Instance name'), 'Survival');
    expect(screen.getByText(/already exists/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create and install' })).toBeDisabled();
    await userEvent.clear(screen.getByLabelText('Instance name'));
    await userEvent.type(screen.getByLabelText('Instance name'), 'Test');
    await userEvent.click(screen.getByRole('button', { name: 'Create and install' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/settings/install'))).toBe(true));
    expect(
      calls.some((c) => c.search.includes(encodeURIComponent('/.h0/active')) && c.method === 'POST'),
    ).toBe(false);
  });

  it('hides creating without settings.install and disables deleting the active instance', async () => {
    mockApi({
      perms: ['files.read', 'files.read-content', 'files.create', 'files.delete'],
      files: {
        '/.h0/active': 'survival\n',
        '/instances/survival/.h0/instance.json': meta({ name: 'Survival', ...installed }),
      },
    });
    setup();
    expect(await screen.findByText('Survival')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /New instance/ })).toBeNull();
    const menu = await openMenu('Survival');
    expect(within(menu).getByRole('menuitem', { name: /Delete/ })).toHaveAttribute('aria-disabled', 'true');
  });

  it('stops a running server gracefully before the reinstall', async () => {
    const { calls } = mockApi({
      power: ['running', 'running', 'stopping', 'offline'],
      files: {
        '/.h0/active': 'survival\n',
        '/instances/survival/.h0/instance.json': meta({ name: 'Survival', ...installed }),
      },
    });
    setup();
    const menu = await openMenu('Survival');
    await userEvent.click(within(menu).getByRole('menuitem', { name: /Reinstall software/ }));
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Reinstall' }),
    );
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/settings/install'))).toBe(true), {
      timeout: 8000,
    });
    const posts = calls.filter((c) => c.method === 'POST').map((c) => c.path.split('/').pop());
    expect(posts.indexOf('power')).toBeGreaterThanOrEqual(0);
    expect(posts.indexOf('power')).toBeLessThan(posts.indexOf('install'));
    expect(calls.find((c) => c.path.endsWith('/power'))?.body).toBe('{"action":"stop"}');
  }, 15_000);

  it('can delete an instance whose install never finished, dropping the queued install', async () => {
    const { calls, files } = mockApi({
      files: {
        '/.h0/active': 'survival\n',
        '/.h0/install': 'broken-one\n',
        '/instances/survival/.h0/instance.json': meta({ name: 'Survival', ...installed }),
        '/instances/broken-one/.h0/instance.json': meta({ name: 'Broken' }),
      },
    });
    setup();
    expect(await screen.findByText('Not installed yet')).toBeInTheDocument();
    const menu = await openMenu('Broken');
    await userEvent.click(within(menu).getByRole('menuitem', { name: /Delete/ }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(calls.filter((c) => c.path.endsWith('/files/delete'))).toHaveLength(2));
    const bodies = calls.filter((c) => c.path.endsWith('/files/delete')).map((c) => JSON.parse(c.body));
    expect(bodies[0]).toEqual({ root: '/.h0', files: ['install'], permanent: true });
    expect(bodies[1]).toMatchObject({ root: '/instances', files: ['broken-one'] });
    expect(files['/instances/broken-one/.h0/instance.json']).toBeUndefined();
  });

  it('deletes an inactive instance to the trash', async () => {
    const { calls } = mockApi({
      files: {
        '/.h0/active': 'survival\n',
        '/instances/survival/.h0/instance.json': meta({ name: 'Survival', ...installed }),
        '/instances/old/.h0/instance.json': meta({ name: 'Old', ...installed }),
      },
    });
    setup();
    const menu = await openMenu('Old');
    await userEvent.click(within(menu).getByRole('menuitem', { name: /Delete/ }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/files/delete'))).toBe(true));
    expect(JSON.parse(calls.find((c) => c.path.endsWith('/files/delete'))?.body ?? '')).toEqual({
      root: '/instances',
      files: ['old'],
      permanent: false,
    });
  });

  it('backs up one instance by ignoring the other instance folders', async () => {
    const { calls } = mockApi({
      files: {
        '/.h0/active': 'survival\n',
        '/instances/survival/.h0/instance.json': meta({ name: 'Survival', ...installed }),
        '/instances/old/.h0/instance.json': meta({ name: 'Old', ...installed }),
        '/instances/creative/.h0/instance.json': meta({ name: 'Creative', ...installed }),
      },
    });
    setup();
    const menu = await openMenu('Survival');
    await userEvent.click(within(menu).getByRole('menuitem', { name: /Back up this instance/ }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/backups'))).toBe(true));
    const body = JSON.parse(calls.find((c) => c.path.endsWith('/backups'))?.body ?? '');
    expect(body.name).toMatch(/^Survival \(instance\) \d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
    expect([...body.ignored_files].sort()).toEqual([
      '/.h0/active',
      '/.h0/install',
      '/instances/creative/',
      '/instances/old/',
    ]);
  });

  it('renames an instance without touching its folder or installer fields', async () => {
    const { files } = mockApi({
      files: {
        '/.h0/active': 'survival\n',
        '/instances/survival/.h0/instance.json': meta({ name: 'Survival', ...installed }),
      },
    });
    setup();
    const menu = await openMenu('Survival');
    await userEvent.click(within(menu).getByRole('menuitem', { name: /Rename/ }));
    const input = within(await screen.findByRole('dialog')).getByLabelText('Name');
    await userEvent.clear(input);
    await userEvent.type(input, 'Main world');
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Rename' }));
    await waitFor(() =>
      expect(JSON.parse(files['/instances/survival/.h0/instance.json'] ?? '{}')).toMatchObject({
        name: 'Main world',
        software: 'paper',
        build: '232',
        java: 21,
      }),
    );
    expect(files['/.h0/active']).toBe('survival\n');
  });

  it('shows how much disk each instance uses, also when duplicating', async () => {
    const { calls } = mockApi({
      sizes: { survival: 3 * 1024 ** 3, old: 512 * 1024 ** 2 },
      files: {
        '/.h0/active': 'survival\n',
        '/instances/survival/.h0/instance.json': meta({ name: 'Survival', ...installed }),
        '/instances/old/.h0/instance.json': meta({ name: 'Old', ...installed }),
      },
    });
    setup();
    expect(await screen.findByText(/· 3(\.0)? GiB/)).toBeInTheDocument();
    expect(screen.getByText(/· 512(\.0)? MiB/)).toBeInTheDocument();
    expect(calls.find((c) => c.path.endsWith('/directory-sizes'))?.search).toContain(
      'directory=%2Finstances',
    );
    const menu = await openMenu('Old');
    await userEvent.click(within(menu).getByRole('menuitem', { name: /Duplicate/ }));
    expect(await screen.findByRole('dialog')).toHaveTextContent(/uses \(512(\.0)? MiB\)/);
  });

  it('duplicates an instance into a free folder and renames the copy', async () => {
    const { calls, files } = mockApi({
      files: {
        '/.h0/active': 'survival\n',
        '/instances/survival/.h0/instance.json': meta({ name: 'Survival', ...installed }),
        '/instances/survival/world/level.dat': 'L',
        '/instances/survival-copy/.h0/instance.json': meta({ name: 'Old copy', ...installed }),
      },
    });
    setup();
    const menu = await openMenu('Survival');
    await userEvent.click(within(menu).getByRole('menuitem', { name: /Duplicate/ }));
    const dlg = await screen.findByRole('dialog');
    expect(within(dlg).getByLabelText('Name of the copy')).toHaveValue('Survival copy');
    expect(dlg).toHaveTextContent('Folder: instances/survival-copy-2');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Duplicate' }));
    await waitFor(() =>
      expect(files['/instances/survival-copy-2/.h0/instance.json']).toContain('"Survival copy"'),
    );
    expect(files['/instances/survival-copy-2/world/level.dat']).toBe('L');
    expect(JSON.parse(calls.find((c) => c.path.endsWith('/files/copy'))?.body ?? '')).toMatchObject({
      path: '/instances/survival',
      destination: 'survival-copy-2',
      overwrite: false,
    });
    // the copy keeps the software details and never becomes active
    expect(JSON.parse(files['/instances/survival-copy-2/.h0/instance.json'] ?? '')).toMatchObject({
      software: 'paper',
      build: '232',
    });
    expect(files['/.h0/active']).toBe('survival\n');
  });

  it('waits for a background copy before renaming it', async () => {
    const { files } = mockApi({
      copyOp: 'op-1',
      files: {
        '/.h0/active': 'other\n',
        '/instances/other/.h0/instance.json': meta({ name: 'Other', ...installed }),
        '/instances/survival/.h0/instance.json': meta({ name: 'Survival', ...installed }),
      },
    });
    setup();
    const menu = await openMenu('Survival');
    await userEvent.click(within(menu).getByRole('menuitem', { name: /Duplicate/ }));
    const dlg = await screen.findByRole('dialog');
    const input = within(dlg).getByLabelText('Name of the copy');
    await userEvent.clear(input);
    await userEvent.type(input, 'Test world');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Duplicate' }));
    await waitFor(() => expect(files['/instances/test-world/.h0/instance.json']).toContain('"Test world"'));
  });

  it('removes a partial copy when the copy fails', async () => {
    const { calls, files } = mockApi({
      copyOp: 'op-2',
      copyFails: true,
      files: {
        '/.h0/active': 'other\n',
        '/instances/other/.h0/instance.json': meta({ name: 'Other', ...installed }),
        '/instances/survival/.h0/instance.json': meta({ name: 'Survival', ...installed }),
      },
    });
    setup();
    const menu = await openMenu('Survival');
    await userEvent.click(within(menu).getByRole('menuitem', { name: /Duplicate/ }));
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Duplicate' }),
    );
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/files/delete'))).toBe(true));
    expect(JSON.parse(calls.find((c) => c.path.endsWith('/files/delete'))?.body ?? '')).toEqual({
      root: '/instances',
      files: ['survival-copy'],
      permanent: true,
    });
    expect(files['/instances/survival-copy/.h0/instance.json']).toBeUndefined();
    await waitFor(() =>
      expect(
        useToasts.getState().toasts.some((t) => t.kind === 'error' && /not enough disk space/.test(t.text)),
      ).toBe(true),
    );
  });

  it("doesn't duplicate the active instance while the server runs", async () => {
    mockApi({
      power: ['running'],
      files: {
        '/.h0/active': 'survival\n',
        '/instances/survival/.h0/instance.json': meta({ name: 'Survival', ...installed }),
      },
    });
    setup();
    const menu = await openMenu('Survival');
    await waitFor(() => expect(menu).toHaveTextContent('Stop the server first'));
    expect(within(menu).getByRole('menuitem', { name: /Duplicate/ })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('disables backing up an instance when backups are off for the server', async () => {
    mockApi({
      backups: 0,
      files: {
        '/.h0/active': 'survival\n',
        '/instances/survival/.h0/instance.json': meta({ name: 'Survival', ...installed }),
      },
    });
    setup();
    const menu = await openMenu('Survival');
    expect(within(menu).getByRole('menuitem', { name: /Back up this instance/ })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(menu).toHaveTextContent('Backups are turned off for this server');
  });

  it('disables backing up an instance without backups.create', async () => {
    mockApi({
      perms: ['files.read', 'files.read-content', 'settings.install'],
      files: {
        '/.h0/active': 'survival\n',
        '/instances/survival/.h0/instance.json': meta({ name: 'Survival', ...installed }),
      },
    });
    setup();
    const menu = await openMenu('Survival');
    expect(within(menu).getByRole('menuitem', { name: /Back up this instance/ })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('flags an active instance whose Java differs from the server image', async () => {
    mockApi({
      image: 'ghcr.io/ptero-eggs/yolks:java_17',
      files: {
        '/.h0/active': 'survival\n',
        '/instances/survival/.h0/instance.json': meta({ name: 'Survival', ...installed }),
      },
    });
    setup();
    expect(await screen.findByText(/Needs Java 21/)).toBeInTheDocument();
  });
});

describe('activateInstance', () => {
  it('stops, waits for offline, switches the marker and image, waits for the sync, starts', async () => {
    const { calls, files } = mockApi({ power: ['running', 'stopping', 'offline'] });
    const steps: string[] = [];
    await activateInstance(
      'srv',
      {
        slug: 'creative',
        java: 25,
        currentImage: 'ghcr.io/ptero-eggs/yolks:java_21',
        images: ['ghcr.io/ptero-eggs/yolks:java_25'],
        canImage: true,
        start: true,
      },
      (s) => steps.push(s),
      { stop: 5000, sync: 0 },
    );
    expect(files['/.h0/active']).toBe('creative\n');
    const acts = calls.filter((c) => c.method !== 'GET').map((c) => `${c.path.split('/').pop()} ${c.body}`);
    expect(acts[0]).toBe('power {"action":"stop"}');
    expect(acts.at(-2)).toBe('docker-image {"image":"ghcr.io/ptero-eggs/yolks:java_25"}');
    expect(acts.at(-1)).toBe('power {"action":"start"}');
    expect(steps).toEqual([
      'Stopping the server…',
      'Switching instance…',
      'Switching to Java 25…',
      'Starting…',
    ]);
  }, 15_000);

  it("refuses an image the egg doesn't offer, before starting", async () => {
    const { calls } = mockApi();
    await expect(
      activateInstance(
        'srv',
        { slug: 'old', java: 8, currentImage: 'x', images: [], canImage: true, start: true },
        () => {},
        { stop: 10, sync: 0 },
      ),
    ).rejects.toThrow(/needs Java 8/);
    expect(calls.some((c) => c.body.includes('"start"'))).toBe(false);
  });

  it('asks blank or preset first; presets stay disabled until the extension serves them', async () => {
    mockApi();
    setup();
    await userEvent.click(await screen.findByRole('button', { name: /New instance/ }));
    expect(screen.getByRole('button', { name: /Blank server/ })).toBeInTheDocument();
    expect(await screen.findByText(/Presets need the marketplace update/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /From a preset/ })).toBeNull();
  });

  it('opens the blank form prefilled from a marketplace fix-it link', async () => {
    mockApi();
    setup('/servers/srv/instances?new=blank&software=fabric&version=1.21.4&name=Sodium%20test');
    expect(await screen.findByLabelText('Instance name')).toHaveValue('Sodium test');
    expect(screen.getByLabelText('Folder name')).toHaveValue('sodium-test');
    expect(screen.getByLabelText('Minecraft version')).toHaveValue('1.21.4');
    expect(screen.getByRole('combobox', { name: 'Software' })).toHaveTextContent(/fabric/i);
  });
});
