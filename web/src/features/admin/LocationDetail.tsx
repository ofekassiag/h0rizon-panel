// Admin › Locations › a location (T2 per D-031, like a backup target's page): header with its description and backup
// target, then Nodes (each opens its node page), Database hosts and Database agents linked to it (link one from a
// Select, unlink from its row). A linked host is offered to servers on the location's nodes (backend
// database_host.rs by_node_uuid: linked to the node or to its location). [Verified: openapi 1.2.9 GET /api/admin/locations/{location}, …/nodes,
// GET/POST …/database-hosts {database_host_uuid}, DELETE …/database-hosts/{database_host}, GET/POST
// …/database-agent-hosts {database_agent_host_uuid}, DELETE …/database-agent-hosts/{database_agent_host};
// GET /api/admin/database-hosts, /api/admin/database-agent-hosts for the choices.]
import { api, unwrap } from '@h0/core/api/client';
import { canAdmin } from '@h0/core/permissions';
import { ago } from '@h0/core/time';
import { EmptyState, Icon, IconButton, Select, Skeleton, TabPanel, Tabs, toast } from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from '@tanstack/react-router';
import { useState } from 'react';
import { all } from './api';
import { dbKind } from './DbHostDetail';

interface Loc {
  uuid: string;
  name: string;
  description?: string | null;
  backup_configuration?: { uuid: string; name: string } | null;
}
interface Item {
  uuid: string;
  name: string;
  type?: string;
}
type Kind = 'database-hosts' | 'database-agent-hosts';
const FIELD: Record<Kind, { list: string; one: string; body: string; label: string; choices: string }> = {
  'database-hosts': {
    list: 'database_hosts',
    one: 'database_host',
    body: 'database_host_uuid',
    label: 'database host',
    choices: '/api/admin/database-hosts',
  },
  'database-agent-hosts': {
    list: 'database_agent_hosts',
    one: 'database_agent_host',
    body: 'database_agent_host_uuid',
    label: 'database agent',
    choices: '/api/admin/database-agent-hosts',
  },
};
const KEY = ['admin', 'locations'] as const;

function Linked({ loc, kind }: { loc: Loc; kind: Kind }) {
  const f = FIELD[kind];
  const qc = useQueryClient();
  const linked = useQuery({
    queryKey: [...KEY, loc.uuid, kind],
    queryFn: () =>
      all<Record<string, unknown>>(`/api/admin/locations/${loc.uuid}/${kind}`, f.list).then((rows) =>
        rows.map((r) => ({ ...(r[f.one] as Item), linked: r.created as string })),
      ),
  });
  const choices = useQuery({
    queryKey: ['admin', kind, 'choices'],
    enabled: canAdmin('locations.update'),
    queryFn: () => all<Item>(f.choices, f.list),
    retry: false,
  });
  const [busy, setBusy] = useState(false);
  const change = async (method: 'POST' | 'DELETE', it: Item) => {
    setBusy(true);
    try {
      if (method === 'POST')
        await unwrap(
          api.POST(
            `/api/admin/locations/{location}/${kind}` as never,
            {
              params: { path: { location: loc.uuid } },
              body: { [f.body]: it.uuid },
            } as never,
          ),
        );
      else
        await unwrap(
          api.DELETE(
            `/api/admin/locations/{location}/${kind}/{${f.one}}` as never,
            {
              params: { path: { location: loc.uuid, [f.one]: it.uuid } },
            } as never,
          ),
        );
      toast({ title: method === 'POST' ? `${it.name} linked` : `${it.name} unlinked`, tone: 'ok' });
      await qc.invalidateQueries({ queryKey: [...KEY, loc.uuid, kind] });
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const ids = new Set((linked.data ?? []).map((x) => x.uuid));
  const free = (choices.data ?? []).filter((c) => !ids.has(c.uuid));
  const ro = !canAdmin('locations.update');
  return (
    <>
      <div className="acard atb" style={{ ['--cols' as string]: '28px minmax(0,1.6fr) 110px 120px 40px' }}>
        <div className="r h">
          <span />
          <span>Name</span>
          <span className="x">Kind</span>
          <span className="x">Linked</span>
          <span />
        </div>
        {linked.isPending ? (
          <Skeleton w="100%" h={80} />
        ) : linked.isError ? (
          <div className="erow">
            <b>Couldn’t load them</b>
            {(linked.error as Error).message}
          </div>
        ) : linked.data.length ? (
          linked.data.map((it) => (
            <div className="r" key={it.uuid}>
              <span className="tile h0-tile28" style={{ background: 'var(--w2)' }}>
                <Icon name="layers" size={14} />
              </span>
              <span className="nm">
                {kind === 'database-hosts' ? (
                  <Link className="lnk" to="/manage/databases/$id" params={{ id: it.uuid }}>
                    <b>{it.name}</b>
                  </Link>
                ) : (
                  <b>{it.name}</b>
                )}
              </span>
              <span className="x">{it.type ? dbKind(it.type) : '—'}</span>
              <span className="x">{it.linked ? ago(it.linked) : '—'}</span>
              <span className="acts">
                {ro ? null : (
                  <IconButton
                    icon="x"
                    label={`Unlink ${it.name}`}
                    disabled={busy}
                    onClick={() => void change('DELETE', it)}
                  />
                )}
              </span>
            </div>
          ))
        ) : (
          <EmptyState icon="layers" title={`No ${f.label}s linked`} />
        )}
      </div>
      {ro ? null : (
        <div style={{ display: 'flex', gap: 8, marginTop: 12, alignItems: 'center' }}>
          <span className="hint grow">
            {choices.isError
              ? `The ${f.label}s couldn’t be listed.`
              : free.length
                ? `Servers on ${loc.name}'s nodes can use a linked ${f.label}.`
                : `Every ${f.label} is linked already.`}
          </span>
          {free.length ? (
            <Select
              label={`Link a ${f.label}`}
              width={220}
              value=""
              placeholder={`Link a ${f.label}…`}
              onChange={(v) => {
                const it = free.find((c) => c.uuid === v);
                if (it) void change('POST', it);
              }}
              options={free.map((c) => ({ value: c.uuid, label: c.name }))}
            />
          ) : null}
        </div>
      )}
    </>
  );
}

export function LocationDetail() {
  const { id } = useParams({ strict: false }) as { id: string };
  const q = useQuery({
    queryKey: [...KEY, id],
    queryFn: () =>
      unwrap(
        api.GET('/api/admin/locations/{location}', { params: { path: { location: id } } } as never),
      ).then((d) => (d as unknown as { location: Loc }).location),
    retry: false,
  });
  const [tab, setTab] = useState<'nodes' | Kind>('nodes');
  const nodes = useQuery({
    queryKey: [...KEY, id, 'nodes'],
    queryFn: () =>
      all<{ uuid: string; name: string; maintenance_enabled: boolean; url: string }>(
        `/api/admin/locations/${id}/nodes`,
        'nodes',
      ),
  });
  if (q.isError)
    return (
      <div className="adm2">
        <EmptyState icon="x" title="This location couldn’t be loaded">
          {(q.error as Error).message}
        </EmptyState>
      </div>
    );
  const l = q.data;
  if (!l)
    return (
      <div className="adm2" aria-busy="true">
        <Skeleton w={240} h={28} />
        <Skeleton w="100%" h={240} />
      </div>
    );
  return (
    <div className="adm2">
      <nav className="crumb" aria-label="Breadcrumb">
        <Link className="cr" to="/manage/locations">
          Locations
        </Link>
        <Icon name="chevr" size={14} />
        <span>{l.name}</span>
      </nav>
      <div className="ahd">
        <span className="tile" style={{ width: 48, height: 48, borderRadius: 12, background: 'var(--w2)' }}>
          <Icon name="globe" size={20} />
        </span>
        <div className="grow">
          <h2>{l.name}</h2>
          <div className="meta">
            <span>{l.description || 'No description'}</span>
            <span>Backups go to {l.backup_configuration?.name ?? 'each node’s own target'}</span>
          </div>
        </div>
      </div>
      <Tabs
        label="Location sections"
        value={tab}
        onChange={setTab}
        items={[
          { value: 'nodes', label: 'Nodes' },
          { value: 'database-hosts', label: 'Database hosts' },
          { value: 'database-agent-hosts', label: 'Database agents' },
        ]}
      >
        <TabPanel value="nodes">
          <div
            className="acard atb"
            style={{ ['--cols' as string]: '28px minmax(0,1.4fr) minmax(0,1fr) 130px' }}
          >
            <div className="r h">
              <span />
              <span>Node</span>
              <span>Address</span>
              <span className="x">State</span>
            </div>
            {nodes.isPending ? (
              <Skeleton w="100%" h={80} />
            ) : nodes.isError ? (
              <div className="erow">
                <b>Nodes aren’t available</b>
                {(nodes.error as Error).message}
              </div>
            ) : nodes.data.length ? (
              nodes.data.map((n) => (
                <div className="r" key={n.uuid}>
                  <span className="tile h0-tile28" style={{ background: 'var(--w2)' }}>
                    <Icon name="panel" size={14} />
                  </span>
                  <span className="nm">
                    <Link className="lnk" to="/manage/nodes/$id" params={{ id: n.uuid }}>
                      <b>{n.name}</b>
                    </Link>
                  </span>
                  <span className="mono mute" style={{ fontSize: 12 }}>
                    {n.url}
                  </span>
                  <span className="x">{n.maintenance_enabled ? 'Maintenance' : 'In service'}</span>
                </div>
              ))
            ) : (
              <EmptyState icon="panel" title="No nodes here yet" />
            )}
          </div>
        </TabPanel>
        <TabPanel value="database-hosts">
          <Linked loc={l} kind="database-hosts" />
        </TabPanel>
        <TabPanel value="database-agent-hosts">
          <Linked loc={l} kind="database-agent-hosts" />
        </TabPanel>
      </Tabs>
    </div>
  );
}
