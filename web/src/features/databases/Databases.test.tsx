// Plan §5: database servers (instances), the read-only explorer, and the private link (tunnel). Neither a database
// agent nor a node tunnel exists on this panel, so the empty states matter as much as the working paths.
import type { ApiServer } from '@h0/core/api/types';
import { Toaster } from '@h0/ds';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { TunnelSection } from '@/features/tunnel/Tunnel';
import { server as fixture } from '@/test/fixtures';
import { server as msw } from '@/test/msw';
import { DbExplorer } from './Explorer';
import { DbInstances } from './Instances';

const T = { timeout: 5000 };
const s = fixture() as unknown as ApiServer;
const INST = '22222222-0000-4000-8000-000000000001';
const TPL = '33333333-0000-4000-8000-000000000001';
const DB = '44444444-0000-4000-8000-000000000001';

function mount(node: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      {node}
      <Toaster />
    </QueryClientProvider>,
  );
}
const rec =
  (calls: { m: string; p: string; body: unknown }[]) =>
  async ({ request }: { request: Request }) => {
    const u = new URL(request.url);
    let body: unknown = null;
    try {
      body = await request.clone().json();
    } catch {}
    calls.push({ m: request.method, p: `${u.pathname}${u.search}`, body });
    return HttpResponse.json({});
  };
const schema = {
  tables: [
    {
      schema: null,
      name: 'players',
      view: false,
      row_estimate: 2,
      columns: [
        {
          name: 'id',
          type_name: 'int',
          nullable: false,
          primary_key: true,
          auto_increment: true,
          generated: false,
          binary: false,
        },
      ],
    },
  ],
  truncated: false,
};
const rows = {
  result: {
    columns: [
      { name: 'id', type_name: 'int', binary: false },
      { name: 'name', type_name: 'text', binary: false },
    ],
    rows: [
      [
        { type: 'text', value: '1', truncated: false },
        { type: 'text', value: 'Steve', truncated: false },
      ],
      [{ type: 'text', value: '2', truncated: false }, { type: 'null' }],
    ],
    rows_affected: 0,
    truncated: false,
  },
};

describe('Database servers', { timeout: 20_000 }, () => {
  it('says it isn’t available when the panel has no database agent', async () => {
    msw.use(
      http.get('*/api/client/servers/:id/databases/instances', () =>
        HttpResponse.json({ instances: { total: 0, per_page: 100, page: 1, data: [] } }),
      ),
      http.get('*/api/client/servers/:id/databases/instances/templates', () =>
        HttpResponse.json({ templates: [] }),
      ),
    );
    mount(<DbInstances s={s} />);
    expect(await screen.findByText('Not available on this panel yet', {}, T)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'New database server' })).not.toBeInTheDocument();
  });

  it('creates one from a template, then lists its databases and users', async () => {
    const calls: { m: string; p: string; body: unknown }[] = [];
    msw.use(
      http.get('*/api/client/servers/:id/databases/instances', () =>
        HttpResponse.json({
          instances: {
            total: 1,
            per_page: 100,
            page: 1,
            data: [
              {
                uuid: INST,
                update_available: false,
                type: 'postgres',
                host: 'db.example.com',
                port: 5432,
                name: 'stats',
                is_locked: false,
                status: null,
                memory: 512,
                swap: 0,
                disk: 1024,
                cpu: 100,
                created: '2026-11-01T00:00:00Z',
              },
            ],
          },
        }),
      ),
      http.get('*/api/client/servers/:id/databases/instances/templates', () =>
        HttpResponse.json({
          templates: [
            {
              uuid: TPL,
              name: 'Small',
              description: 'Good for one plugin',
              type: 'postgres',
              docker_images: {},
              memory: 512,
              swap: 0,
              disk: 1024,
              cpu: 100,
              version: 1,
              created: '2026-11-01T00:00:00Z',
            },
          ],
        }),
      ),
      http.post('*/api/client/servers/:id/databases/instances', rec(calls)),
      http.get('*/api/client/servers/:id/databases/instances/:i', () =>
        HttpResponse.json({
          instance: {},
          live: {
            suspended: false,
            utilization: {
              memory_bytes: 1,
              memory_limit_bytes: 2,
              disk_bytes: 1,
              state: 'running',
              cpu_absolute: 1,
              uptime: 10,
            },
          },
        }),
      ),
      http.get('*/api/client/servers/:id/databases/instances/:i/databases', () =>
        HttpResponse.json({ databases: [{ uuid: DB, name: 'luckperms', created: '2026-11-01T00:00:00Z' }] }),
      ),
      http.get('*/api/client/servers/:id/databases/instances/:i/users', () =>
        HttpResponse.json({
          users: [
            {
              uuid: 'u1',
              username: 'plugin',
              password: 'hunter2',
              databases: [{ database_uuid: DB, permission: 'read_write', created: '2026-11-01T00:00:00Z' }],
            },
          ],
        }),
      ),
      http.post('*/api/client/servers/:id/databases/instances/:i/power', rec(calls)),
      http.get('*/api/client/servers/:id/databases/instances/:i/databases/:db/explorer/schema', () =>
        HttpResponse.json(schema),
      ),
      http.post('*/api/client/servers/:id/databases/instances/:i/databases/:db/explorer/rows', rec(calls)),
    );
    mount(<DbInstances s={s} />);
    expect(await screen.findByText('stats', {}, T)).toBeInTheDocument();
    expect(await screen.findByText('Running', {}, T)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'New database server' }));
    const dlg = await screen.findByRole('dialog', { name: 'New database server' });
    await userEvent.type(within(dlg).getByRole('textbox', { name: 'Name' }), 'economy');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Create' }));
    await waitFor(() => expect(calls.find((c) => c.m === 'POST' && c.p.endsWith('/instances'))).toBeTruthy());
    expect(calls.find((c) => c.p.endsWith('/instances'))?.body).toMatchObject({
      template_uuid: TPL,
      name: 'economy',
    });

    await userEvent.click(screen.getByRole('button', { name: 'Stop' }));
    await waitFor(() => expect(calls.find((c) => c.p.endsWith('/power'))?.body).toEqual({ action: 'stop' }));

    await userEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(await screen.findByText('luckperms', {}, T)).toBeInTheDocument();
    expect(screen.getByText(/plugin · ••••/)).toBeInTheDocument();
    expect(screen.getByText('luckperms (read and write)')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Show' }));
    expect(screen.getByText('plugin · hunter2')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Browse tables' }));
    const ex = await screen.findByRole('dialog', { name: 'Browse luckperms' });
    expect(await within(ex).findByRole('button', { name: /players/ }, T)).toBeInTheDocument();
    await waitFor(() =>
      expect(calls.find((c) => c.p.endsWith('/explorer/rows'))?.body).toMatchObject({
        table: 'players',
        limit: 50,
        offset: 0,
      }),
    );
  });
});

describe('Browse tables', { timeout: 20_000 }, () => {
  it('shows a classic database’s rows read-only, and runs SQL only as read-only', async () => {
    const calls: { m: string; p: string; body: unknown }[] = [];
    msw.use(
      http.get('*/api/client/servers/:id/databases/:db/explorer/schema', () => HttpResponse.json(schema)),
      http.post('*/api/client/servers/:id/databases/:db/explorer/rows', () => HttpResponse.json(rows)),
      http.post('*/api/client/servers/:id/databases/:db/explorer/query', async (x) => {
        await rec(calls)(x);
        return HttpResponse.json({ results: [rows.result] });
      }),
    );
    mount(
      <DbExplorer
        target={{ kind: 'classic', server: 'a4ed0a21', database: DB, name: 's12_luckperms' }}
        canQuery
        onClose={() => {}}
      />,
    );
    const dlg = await screen.findByRole('dialog', { name: 'Browse s12_luckperms' });
    expect(await within(dlg).findByText('Steve', {}, T)).toBeInTheDocument();
    expect(within(dlg).getByText('NULL')).toBeInTheDocument();
    expect(within(dlg).getByText('Rows 1–2')).toBeInTheDocument();

    await userEvent.click(within(dlg).getByRole('radio', { name: 'SQL' }));
    await userEvent.type(within(dlg).getByRole('textbox'), 'SELECT * FROM players');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Run' }));
    await waitFor(() =>
      expect(calls[0]?.body).toMatchObject({ query: 'SELECT * FROM players', read_only: true }),
    );
    expect(await within(dlg).findByText('Steve', {}, T)).toBeInTheDocument();
  });
});

describe('Private link', { timeout: 20_000 }, () => {
  it('says it isn’t available when the node has no tunnel', async () => {
    msw.use(
      http.get('*/api/client/servers/:id/tunnel', () =>
        HttpResponse.json({
          supported: false,
          tunnel: null,
          ports: [],
          allocation_ports: [],
          outgoing: [],
          incoming: [],
        }),
      ),
    );
    mount(<TunnelSection s={s} />);
    expect(await screen.findByText('Not available on this panel yet', {}, T)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Turn on' })).not.toBeInTheDocument();
  });

  it('treats a 417 the same way', async () => {
    msw.use(
      http.get('*/api/client/servers/:id/tunnel', () =>
        HttpResponse.json({ errors: ['tunnels are not supported'] }, { status: 417 }),
      ),
    );
    mount(<TunnelSection s={s} />);
    expect(await screen.findByText('Not available on this panel yet', {}, T)).toBeInTheDocument();
  });

  it('shows the address and links another server', async () => {
    const calls: { m: string; p: string; body: unknown }[] = [];
    msw.use(
      http.get('*/api/client/servers/:id/tunnel', () =>
        HttpResponse.json({
          supported: true,
          tunnel: { name: 'lobby', alias: 'lobby.h0', address: '10.8.0.2', created: '2026-11-01T00:00:00Z' },
          ports: [{ port: 25565, protocols: ['tcp'], created: '2026-11-01T00:00:00Z' }],
          allocation_ports: [25565, 25575],
          outgoing: [],
          incoming: [],
        }),
      ),
      http.get('*/api/client/servers/:id/tunnel/connections/available', () =>
        HttpResponse.json({
          servers: {
            total: 1,
            per_page: 50,
            page: 1,
            data: [
              fixture({ uuid: 'bbbbbbbb-0000-4000-8000-000000000002', name: 'survival', node_name: 'node1' }),
            ],
          },
        }),
      ),
      http.post('*/api/client/servers/:id/tunnel/connections', rec(calls)),
      http.put('*/api/client/servers/:id/tunnel/ports', rec(calls)),
    );
    mount(<TunnelSection s={s} />);
    expect(await screen.findByText('10.8.0.2', {}, T)).toBeInTheDocument();
    expect(screen.getByText('25565 TCP')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Link a server' }));
    const dlg = await screen.findByRole('dialog', { name: 'Link a server' });
    await userEvent.click(await within(dlg).findByRole('button', { name: /survival/ }, T));
    await waitFor(() =>
      expect(calls.find((c) => c.p.endsWith('/connections'))?.body).toEqual({
        server: 'bbbbbbbb-0000-4000-8000-000000000002',
      }),
    );

    await userEvent.click(screen.getByRole('button', { name: 'Change' }));
    const pd = await screen.findByRole('dialog', { name: 'Shared ports' });
    await userEvent.click(within(pd).getByRole('button', { name: '25575' }));
    await userEvent.click(within(pd).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(calls.find((c) => c.p.endsWith('/ports'))?.body).toEqual({
        ports: [
          { port: 25565, protocols: ['tcp'] },
          { port: 25575, protocols: ['tcp'] },
        ],
      }),
    );
  });
});
