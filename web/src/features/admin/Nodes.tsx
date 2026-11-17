// Admin › Nodes, built from the admin templates (D-031: sections without their own screen use T1/T2): the list
// (T1 `.acard.atb`: state, name and location, address, servers, CPU, memory and disk meters, row menu) and a node
// (T2: `.ahd` header, `.astrip` live stats, `.tline` tabs Overview and Allocations, `.kvl` facts).
// Core routes [Verified: openapi 1.2.9]: GET /api/admin/nodes, /nodes/{node}, /system/stats, /system/overview,
// /servers/resources, /nodes/{node}/servers, /nodes/{node}/allocations (?assigned), POST /allocations {ip, ip_alias,
// ports}, DELETE /allocations {selector: {type: 'uuids', uuids}}, PATCH /nodes/{node} {maintenance_enabled}.
import { api, unwrap } from '@h0/core/api/client';
import type { AdminNode, AdminServer } from '@h0/core/api/types';
import { bytes } from '@h0/core/format';
import { canAdmin } from '@h0/core/permissions';
import {
  Button,
  Checkbox,
  ConfirmDialog,
  EmptyState,
  Field,
  Icon,
  IconButton,
  Input,
  Menu,
  RichDialog,
  Skeleton,
  TabPanel,
  Tabs,
  toast,
} from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { lazy, Suspense, useState } from 'react';
import { CLASSIC } from '@/app/handoff';
import { adminKey, all, type NodeLive, useNodesLive } from './api';
import { DuplicateDialog, type DupTarget, dupSimple } from './Duplicate';
import { ConnectWingsDialog, NewNodeDialog } from './NodeConnect';
import { NodeBackups, NodeDatabases, NodeLogs, useBandwidth, useCapacities } from './NodeExtras';
import { NodeSettings } from './NodeSettings';

// the config editor brings a YAML parser; load it only when the tab opens
const BulkConfigDialog = lazy(() => import('./NodeConfig').then((m) => ({ default: m.BulkConfigDialog })));
const NodeConfiguration = lazy(() => import('./NodeConfig').then((m) => ({ default: m.NodeConfiguration })));

const pct = (u: number, t: number) => (t ? Math.min(100, Math.round((u / t) * 100)) : 0);
const mtr = (v: number) => (v >= 95 ? 'mtr full' : v >= 80 ? 'mtr hi' : 'mtr');
const host = (url: string | undefined) => {
  try {
    return new URL(url ?? '').host;
  } catch {
    return url ?? '';
  }
};

export function nodeState(n: NodeLive) {
  if (!n.stats) return { label: 'Unreachable', dot: 'error' };
  if (n.node.maintenance_enabled) return { label: 'Maintenance', dot: 'starting' };
  return { label: 'Online', dot: 'running' };
}

async function setMaintenance(node: AdminNode, on: boolean) {
  await unwrap(
    api.PATCH('/api/admin/nodes/{node}', {
      params: { path: { node: node.uuid } },
      body: { maintenance_enabled: on } as never,
    }),
  );
}

function Meter({ used, total, label }: { used: number; total: number; label: string }) {
  const v = pct(used, total);
  return (
    <span className={mtr(v)} style={{ ['--v' as string]: `${v}%` }} role="img" aria-label={`${label} ${v} %`}>
      <i />
      {bytes(used, 0)} / {bytes(total, 0)}
    </span>
  );
}

export function NodeList() {
  const [bulkCfg, setBulkCfg] = useState(false);
  const [dup, setDup] = useState<DupTarget | null>(null);
  const q = useNodesLive();
  const qc = useQueryClient();
  const nav = useNavigate();
  const [find, setFind] = useState('');
  const [adding, setAdding] = useState(false);
  const [confirm, setConfirm] = useState<AdminNode | null>(null);
  const [busy, setBusy] = useState(false);
  const rows = (q.data ?? [])
    .filter((n) =>
      `${n.node.name} ${n.node.location.name} ${host(n.node.url)}`
        .toLowerCase()
        .includes(find.trim().toLowerCase()),
    )
    .sort((a, b) => a.node.name.localeCompare(b.node.name));
  const toggle = async (node: AdminNode, on: boolean) => {
    setBusy(true);
    try {
      await setMaintenance(node, on);
      toast({
        title: on ? `${node.name} is in maintenance` : `${node.name} takes new servers again`,
        tone: 'ok',
      });
      setConfirm(null);
      await qc.invalidateQueries({ queryKey: adminKey.nodeHealth });
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const write = canAdmin('nodes.update');
  return (
    <div className="adm2">
      <DuplicateDialog key={dup?.url ?? 'none'} target={dup} onOpenChange={(o) => !o && setDup(null)} />
      <nav className="crumb" aria-label="Breadcrumb">
        <span>Infrastructure</span>
        <Icon name="chevr" size={14} />
        <span>Nodes</span>
      </nav>
      <div className="scr-h">
        <div className="grow">
          <h2>
            Nodes <small>{q.data?.length ?? ''}</small>
          </h2>
          <p>The machines servers run on, with their live load.</p>
        </div>
        {canAdmin('nodes.update') && (q.data?.length ?? 0) > 1 ? (
          <Button variant="outline" icon="gear" onClick={() => setBulkCfg(true)}>
            Wings settings…
          </Button>
        ) : null}
        {canAdmin('nodes.create') ? (
          <Button variant="primary" icon="plus" onClick={() => setAdding(true)}>
            Add node
          </Button>
        ) : null}
      </div>
      {bulkCfg ? (
        <Suspense fallback={null}>
          <BulkConfigDialog
            nodes={(q.data ?? []).map((x) => x.node)}
            open={bulkCfg}
            onOpenChange={setBulkCfg}
          />
        </Suspense>
      ) : null}
      <div className="atool">
        <div className="spill" style={{ width: 240 }}>
          <Icon name="search" size={14} />
          <input
            aria-label="Find a node"
            placeholder="Name, location or address"
            value={find}
            onChange={(e) => setFind(e.target.value)}
          />
        </div>
      </div>
      <div
        className="acard atb"
        style={{
          ['--cols' as string]: '28px 120px minmax(140px,1.2fr) minmax(0,1fr) 72px 64px 150px 150px 32px',
        }}
      >
        <div className="r h">
          <span />
          <span>Status</span>
          <span>Name</span>
          <span className="x">Address</span>
          <span className="x">Servers</span>
          <span className="x">CPU</span>
          <span className="x">Memory</span>
          <span className="x">Disk</span>
          <span />
        </div>
        {q.isPending ? (
          [0, 1].map((k) => (
            <div className="r skr" key={k} aria-hidden="true">
              <span className="skel" style={{ width: '70%' }} />
              <span className="skel" style={{ width: '60%' }} />
            </div>
          ))
        ) : q.isError ? (
          <div className="erow">
            <b>The node list isn’t available</b>
            {(q.error as Error).message}
          </div>
        ) : rows.length ? (
          rows.map((n) => {
            const st = nodeState(n);
            const s = n.stats;
            const servers = Object.keys(n.resources ?? {}).length;
            return (
              // biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/noStaticElementInteractions: the name link is the keyboard path; the row click is a shortcut
              <div
                className="r"
                key={n.node.uuid}
                onClick={(e) => {
                  if ((e.target as HTMLElement).closest('button,a,[role=menu]')) return;
                  void nav({ to: '/manage/nodes/$id', params: { id: n.node.uuid } });
                }}
              >
                <span className="tile h0-tile28" style={{ background: 'var(--w2)' }}>
                  <Icon name="panel" size={14} />
                </span>
                <span className="chip">
                  <span className={`dot ${st.dot}`} />
                  {st.label}
                </span>
                <span className="nm">
                  <Link to="/manage/nodes/$id" params={{ id: n.node.uuid }} className="h0-plain">
                    <b>{n.node.name}</b>
                  </Link>
                  <small>{n.node.location.name}</small>
                </span>
                <span className="mono x" style={{ fontSize: 12 }}>
                  {host(n.node.url)}
                </span>
                <span className="x">{s ? servers : '—'}</span>
                <span className="x">{s ? `${Math.round(s.cpu.used)} %` : '—'}</span>
                <span className="x">
                  {s ? <Meter used={s.memory.used} total={s.memory.total} label="Memory" /> : '—'}
                </span>
                <span className="x">
                  {s ? <Meter used={s.disk.used} total={s.disk.total} label="Disk" /> : '—'}
                </span>
                <span className="acts">
                  <Menu
                    trigger={<IconButton icon="dots" label={`Actions for ${n.node.name}`} />}
                    items={[
                      {
                        label: 'Open',
                        icon: 'gauge',
                        onSelect: () => void nav({ to: '/manage/nodes/$id', params: { id: n.node.uuid } }),
                      },
                      ...(write
                        ? [
                            n.node.maintenance_enabled
                              ? {
                                  label: 'End maintenance',
                                  icon: 'play' as const,
                                  onSelect: () => void toggle(n.node, false),
                                }
                              : {
                                  label: 'Maintenance…',
                                  icon: 'lock' as const,
                                  onSelect: () => setConfirm(n.node),
                                },
                          ]
                        : []),
                      ...(canAdmin('nodes.create')
                        ? [
                            {
                              label: 'Duplicate…',
                              icon: 'copy' as const,
                              onSelect: () => setDup(dupSimple('nodes', n.node.uuid, n.node.name, ['admin'])),
                            },
                          ]
                        : []),
                      { kind: 'separator' as const },
                      {
                        label: 'Open in classic admin',
                        icon: 'out',
                        onSelect: () => location.assign(`${CLASSIC}/admin/nodes/${n.node.uuid}`),
                      },
                    ]}
                  />
                </span>
              </div>
            );
          })
        ) : (
          <EmptyState icon="panel" title={find ? 'No node matches' : 'No nodes yet'}>
            {find ? 'Try another name or address.' : 'Add a node to start running servers.'}
          </EmptyState>
        )}
      </div>
      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
        tone="warn"
        icon="lock"
        title={`Put ${confirm?.name} in maintenance?`}
        description="Its servers keep running, but owners can’t open them and no new servers are placed on it."
        confirmLabel="Start maintenance"
        busy={busy}
        onConfirm={() => confirm && void toggle(confirm, true)}
      />
      <NewNodeDialog open={adding} onOpenChange={setAdding} />
    </div>
  );
}

interface Alloc {
  uuid: string;
  ip: string;
  ip_alias?: string | null;
  port: number;
  server?: { uuid: string; name: string } | null;
}

export function NodeDetail() {
  const { id } = useParams({ strict: false }) as { id: string };
  const live = useNodesLive();
  const qc = useQueryClient();
  const [tab, setTab] = useState<
    'overview' | 'allocations' | 'backups' | 'databases' | 'logs' | 'settings' | 'configuration'
  >('overview');
  // a node just added opens on "Connect Wings" (NewNodeDialog navigates with ?connect=1)
  const search = useSearch({ strict: false }) as { connect?: unknown };
  const [connect, setConnect] = useState(!!search.connect);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const n = live.data?.find((x) => x.node.uuid === id);
  const bw = useBandwidth(id, !!n?.stats);
  const cap = useCapacities().data?.[id];
  const sys = useQuery({
    queryKey: ['admin', 'node', id, 'overview'],
    enabled: !!n?.stats,
    queryFn: () =>
      unwrap(
        api.GET('/api/admin/nodes/{node}/system/overview', { params: { path: { node: id } } } as never),
      ) as Promise<{
        version: string;
        architecture: string;
        kernel_version: string;
        cpu: { name: string; cpu_count: number };
      }>,
    retry: false,
  });
  const servers = useQuery({
    queryKey: ['admin', 'node', id, 'servers'],
    queryFn: () => all<AdminServer>(`/api/admin/nodes/${id}/servers`, 'servers'),
  });
  if (live.isPending) return <Skeleton w="100%" h={320} />;
  if (!n)
    return (
      <div className="adm2">
        <EmptyState icon="panel" title="This node doesn’t exist">
          <Link to="/manage/nodes">Back to nodes</Link>
        </EmptyState>
      </div>
    );
  const node = n.node;
  const st = nodeState(n);
  const s = n.stats;
  const write = canAdmin('nodes.update');
  const toggle = async (on: boolean) => {
    setBusy(true);
    try {
      await setMaintenance(node, on);
      toast({
        title: on ? `${node.name} is in maintenance` : `${node.name} takes new servers again`,
        tone: 'ok',
      });
      setConfirm(false);
      await qc.invalidateQueries({ queryKey: adminKey.nodeHealth });
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const running = Object.values(n.resources ?? {}).filter((r) => r.state === 'running').length;
  return (
    <div className="adm2">
      <nav className="crumb" aria-label="Breadcrumb">
        <Link className="cr" to="/manage/nodes">
          Nodes
        </Link>
        <Icon name="chevr" size={14} />
        <span>{node.name}</span>
      </nav>
      <div className="ahd">
        <span className="tile" style={{ background: 'var(--w2)' }}>
          <Icon name="panel" size={18} />
        </span>
        <div className="grow">
          <h2>
            {node.name}
            <span className="chip">
              <span className={`dot ${st.dot}`} />
              {st.label}
            </span>
          </h2>
          <div className="meta">
            <span>
              <Icon name="globe" size={13} />
              {node.location.name}
            </span>
            <span className="mono">{host(node.url)}</span>
            {sys.data ? <span>Wings {sys.data.version}</span> : null}
          </div>
        </div>
        <div className="acts">
          {write ? (
            node.maintenance_enabled ? (
              <Button variant="outline" icon="play" busy={busy} onClick={() => void toggle(false)}>
                End maintenance
              </Button>
            ) : (
              <Button variant="outline" icon="lock" onClick={() => setConfirm(true)}>
                Maintenance
              </Button>
            )
          ) : null}
          {write ? (
            <Button variant="outline" icon="plug" onClick={() => setConnect(true)}>
              Connect Wings
            </Button>
          ) : null}
          <a className="pbtn ol" href={`${CLASSIC}/admin/nodes/${node.uuid}`}>
            <Icon name="out" size={14} />
            Open in classic admin
          </a>
        </div>
      </div>
      <div className="astrip">
        <div>
          <small>CPU</small>
          <b>
            {s ? `${Math.round(s.cpu.used)} %` : '—'}{' '}
            <span>{s ? `of ${s.cpu.threads} threads` : 'not answering'}</span>
          </b>
          <span
            className={mtr(s ? s.cpu.used : 0)}
            style={{ ['--v' as string]: `${s ? Math.round(s.cpu.used) : 0}%` }}
          >
            <i />
          </span>
        </div>
        <div>
          <small>Memory</small>
          <b>
            {s ? bytes(s.memory.used, 1) : '—'} <span>{s ? `of ${bytes(s.memory.total, 0)}` : ''}</span>
          </b>
          <span
            className={mtr(s ? pct(s.memory.used, s.memory.total) : 0)}
            style={{ ['--v' as string]: `${s ? pct(s.memory.used, s.memory.total) : 0}%` }}
          >
            <i />
          </span>
        </div>
        <div>
          <small>Disk</small>
          <b>
            {s ? bytes(s.disk.used, 0) : '—'} <span>{s ? `of ${bytes(s.disk.total, 0)}` : ''}</span>
          </b>
          <span
            className={mtr(s ? pct(s.disk.used, s.disk.total) : 0)}
            style={{ ['--v' as string]: `${s ? pct(s.disk.used, s.disk.total) : 0}%` }}
          >
            <i />
          </span>
        </div>
        <div>
          <small>Servers</small>
          <b>
            {servers.data?.length ?? '—'} <span>{s ? `${running} running` : ''}</span>
          </b>
        </div>
      </div>
      <Tabs
        label="Node"
        value={tab}
        onChange={setTab}
        items={[
          { value: 'overview', label: 'Overview' },
          { value: 'allocations', label: 'Allocations' },
          { value: 'backups', label: 'Backups' },
          { value: 'databases', label: 'Databases' },
          { value: 'logs', label: 'Logs' },
          { value: 'settings', label: 'Settings' },
          { value: 'configuration', label: 'Configuration' },
        ]}
      >
        <TabPanel value="overview">
          <div className="ag2" style={{ gridTemplateColumns: 'minmax(0,1fr) 300px' }}>
            <div className="acard">
              <div className="acard-h">
                <div className="grow">
                  <h3>Servers on {node.name}</h3>
                  <small>{servers.data ? `${servers.data.length} in all` : 'Loading…'}</small>
                </div>
              </div>
              {(servers.data ?? []).length ? (
                <div className="atb" style={{ ['--cols' as string]: 'minmax(0,1.4fr) minmax(0,1fr) 110px' }}>
                  {(servers.data ?? []).map((x) => {
                    const r = n.resources?.[x.uuid];
                    const on = r?.state === 'running';
                    return (
                      <div className="r" key={x.uuid}>
                        <span className="nm">
                          <Link to="/manage/servers/$id" params={{ id: x.uuid }} className="h0-plain">
                            <b>{x.name}</b>
                          </Link>
                          <small>{x.owner.username}</small>
                        </span>
                        <span className="x">{x.egg.name}</span>
                        <span className="chip">
                          <span className={`dot ${on ? 'running' : x.is_suspended ? 'susp' : ''}`} />
                          {on ? bytes(r.memory_bytes, 1) : x.is_suspended ? 'Suspended' : 'Offline'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : servers.data ? (
                <EmptyState icon="box" title="No servers here yet" />
              ) : (
                <Skeleton w="100%" h={120} />
              )}
            </div>
            <dl className="kvl" style={{ margin: 0 }}>
              <div>
                <dt>Location</dt>
                <dd>{node.location.name}</dd>
              </div>
              <div>
                <dt>Address</dt>
                <dd className="mono" style={{ fontSize: 12 }}>
                  {node.url}
                </dd>
              </div>
              <div>
                <dt>SFTP</dt>
                <dd className="mono" style={{ fontSize: 12 }}>
                  {node.sftp_host || host(node.url).split(':')[0]}:{node.sftp_port}
                </dd>
              </div>
              <div>
                <dt>New servers</dt>
                <dd>
                  {node.maintenance_enabled
                    ? 'Paused (maintenance)'
                    : node.deployment_enabled
                      ? 'Allowed'
                      : 'Off'}
                </dd>
              </div>
              <div>
                <dt>Backups go to</dt>
                <dd className={node.backup_configuration ? undefined : 'mute'}>
                  {(node.backup_configuration as { name?: string } | null)?.name ?? 'Nowhere set'}
                </dd>
              </div>
              <div>
                <dt>Given to servers</dt>
                <dd className={cap ? undefined : 'mute'}>
                  {cap
                    ? `${bytes((cap.memory + cap.memory_overhead) * 1048576, 0)} of ${bytes(node.memory * 1048576, 0)} memory · ${bytes(cap.disk * 1048576, 0)} of ${bytes(node.disk * 1048576, 0)} disk`
                    : '—'}
                </dd>
              </div>
              <div>
                <dt>Bandwidth use</dt>
                <dd className={bw.data?.ready ? undefined : 'mute'}>
                  {!bw.data
                    ? '—'
                    : !bw.data.enabled
                      ? 'Not counted'
                      : bw.data.ready
                        ? 'Counted'
                        : `Not ready${bw.data.reason ? `: ${bw.data.reason}` : ''}`}
                </dd>
              </div>
              <div>
                <dt>Limits</dt>
                <dd>
                  {bytes(node.memory * 1048576, 0)} memory · {bytes(node.disk * 1048576, 0)} disk
                </dd>
              </div>
              {sys.data ? (
                <div>
                  <dt>Machine</dt>
                  <dd>
                    {sys.data.cpu.name || 'CPU'} · {sys.data.cpu.cpu_count} threads · {sys.data.architecture}
                  </dd>
                </div>
              ) : null}
            </dl>
          </div>
        </TabPanel>
        <TabPanel value="allocations">
          <Allocations node={node} write={write} />
        </TabPanel>
        <TabPanel value="backups">
          <NodeBackups node={node} />
        </TabPanel>
        <TabPanel value="databases">
          <NodeDatabases node={node} />
        </TabPanel>
        <TabPanel value="logs">
          <NodeLogs node={node} online={!!n.stats} />
        </TabPanel>
        <TabPanel value="settings">
          <NodeSettings key={node.uuid} node={node} online={!!n.stats} />
        </TabPanel>
        <TabPanel value="configuration">
          <Suspense fallback={<Skeleton w="100%" h={240} />}>
            <NodeConfiguration key={node.uuid} node={node} online={!!n.stats} />
          </Suspense>
        </TabPanel>
      </Tabs>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        tone="warn"
        icon="lock"
        title={`Put ${node.name} in maintenance?`}
        description="Its servers keep running, but owners can’t open them and no new servers are placed on it."
        confirmLabel="Start maintenance"
        busy={busy}
        onConfirm={() => void toggle(true)}
      />
      <ConnectWingsDialog node={node} open={connect} onOpenChange={setConnect} />
    </div>
  );
}

/** "25565, 25570-25575" → ports (at most 1000 at once). */
export function parsePorts(v: string): number[] | null {
  const out = new Set<number>();
  for (const part of v.split(/[\s,]+/).filter(Boolean)) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(part);
    if (!m) return null;
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    if (a < 1 || b > 65535 || b < a || b - a > 1000) return null;
    for (let p = a; p <= b; p++) out.add(p);
  }
  return out.size && out.size <= 1000 ? [...out] : null;
}

function Allocations({ node, write }: { node: AdminNode; write: boolean }) {
  const qc = useQueryClient();
  const key = ['admin', 'node', node.uuid, 'allocations'];
  const [show, setShow] = useState<'all' | 'free'>('all');
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState(false);
  const [editIp, setEditIp] = useState('');
  const [editAlias, setEditAlias] = useState('');
  const [adding, setAdding] = useState(false);
  const [ip, setIp] = useState('');
  const [alias, setAlias] = useState('');
  const [ports, setPorts] = useState('');
  const [busy, setBusy] = useState(false);
  const q = useQuery({
    queryKey: key,
    queryFn: () => all<Alloc>(`/api/admin/nodes/${node.uuid}/allocations`, 'allocations'),
  });
  const rows = (q.data ?? []).filter((a) => show === 'all' || !a.server).sort((a, b) => a.port - b.port);
  const parsed = parsePorts(ports);
  const add = async () => {
    if (!parsed) return;
    setBusy(true);
    try {
      await unwrap(
        api.POST('/api/admin/nodes/{node}/allocations', {
          params: { path: { node: node.uuid } },
          body: { ip: ip.trim(), ip_alias: alias.trim() || null, ports: parsed },
        }),
      );
      toast({ title: `${parsed.length} ${parsed.length === 1 ? 'address' : 'addresses'} added`, tone: 'ok' });
      setAdding(false);
      setPorts('');
      await qc.invalidateQueries({ queryKey: key });
    } catch (e) {
      toast({ title: 'Couldn’t add them', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    setBusy(true);
    try {
      await unwrap(
        api.DELETE('/api/admin/nodes/{node}/allocations', {
          params: { path: { node: node.uuid } },
          body: { selector: { type: 'uuids', uuids: [...sel] } } as never,
        }),
      );
      toast({ title: `${sel.size} removed`, tone: 'ok' });
      setSel(new Set());
      await qc.invalidateQueries({ queryKey: key });
    } catch (e) {
      toast({ title: 'Couldn’t remove them', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const ips = [...new Set((q.data ?? []).map((a) => a.ip))];
  const saveEdit = async () => {
    setBusy(true);
    try {
      await unwrap(
        api.PATCH('/api/admin/nodes/{node}/allocations', {
          params: { path: { node: node.uuid } },
          body: {
            selector: { type: 'uuids', uuids: [...sel] },
            ip: editIp.trim(),
            ip_alias: editAlias.trim() || null,
          } as never,
        } as never),
      );
      toast({ title: `${sel.size} updated`, tone: 'ok' });
      setEditing(false);
      setSel(new Set());
      await qc.invalidateQueries({ queryKey: key });
    } catch (e) {
      toast({ title: 'Couldn’t update them', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="atool">
        <div className="tg ol" role="radiogroup" aria-label="Show">
          {(
            [
              ['all', `All ${q.data?.length ?? ''}`],
              ['free', `Free ${(q.data ?? []).filter((a) => !a.server).length}`],
            ] as const
          ).map(([v, l]) => (
            <button key={v} type="button" role="radio" aria-checked={show === v} onClick={() => setShow(v)}>
              {l}
            </button>
          ))}
        </div>
        <span className="grow" style={{ flex: 1 }} />
        {write && sel.size ? (
          <>
            <Button
              variant="outline"
              icon="edit"
              onClick={() => {
                const first = (q.data ?? []).find((a) => sel.has(a.uuid));
                setEditIp(first?.ip ?? '');
                setEditAlias(first?.ip_alias ?? '');
                setEditing(true);
              }}
            >
              Edit {sel.size}…
            </Button>
            <Button
              variant="danger-outline"
              icon="trash"
              busy={busy}
              disabled={(q.data ?? []).some((a) => sel.has(a.uuid) && a.server)}
              title={
                (q.data ?? []).some((a) => sel.has(a.uuid) && a.server)
                  ? 'Some are used by a server'
                  : undefined
              }
              onClick={() => void remove()}
            >
              Remove {sel.size}
            </Button>
          </>
        ) : null}
        {canAdmin('nodes.update') ? (
          <Button
            variant="primary"
            icon="plus"
            onClick={() => {
              setIp(ips[0] ?? '');
              setAdding(true);
            }}
          >
            Add addresses
          </Button>
        ) : null}
      </div>
      <div className="acard atb" style={{ ['--cols' as string]: '28px minmax(0,1fr) 90px minmax(0,1fr)' }}>
        <div className="r h">
          <span />
          <span>Address</span>
          <span>Port</span>
          <span>Used by</span>
        </div>
        {q.isPending ? (
          <Skeleton w="100%" h={120} />
        ) : rows.length ? (
          rows.map((a) => (
            <div className="r" key={a.uuid}>
              {write ? (
                <Checkbox
                  label={`Select ${a.ip}:${a.port}`}
                  checked={sel.has(a.uuid)}
                  onChange={(c) => {
                    const n = new Set(sel);
                    if (c) n.add(a.uuid);
                    else n.delete(a.uuid);
                    setSel(n);
                  }}
                />
              ) : (
                <span />
              )}
              <span className="mono" style={{ fontSize: 12.5 }}>
                {a.ip_alias ? `${a.ip_alias} (${a.ip})` : a.ip}
              </span>
              <span className="mono" style={{ fontSize: 12.5 }}>
                {a.port}
              </span>
              <span>
                {a.server ? (
                  <Link to="/manage/servers/$id" params={{ id: a.server.uuid }} className="h0-plain">
                    {a.server.name}
                  </Link>
                ) : (
                  <span className="mute">Free</span>
                )}
              </span>
            </div>
          ))
        ) : (
          <EmptyState icon="globe" title={show === 'free' ? 'No free addresses' : 'No addresses yet'}>
            Servers need an address (IP and port) on their node.
          </EmptyState>
        )}
      </div>
      <RichDialog
        open={editing}
        onOpenChange={setEditing}
        size="sm"
        icon="globe"
        iconTone="neutral"
        title={`Edit ${sel.size} ${sel.size === 1 ? 'address' : 'addresses'}`}
        description="The IP Wings binds them to, and the address people see instead."
        footer={
          <>
            <Button variant="outline" size="lg" onClick={() => setEditing(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="lg"
              busy={busy}
              disabled={!editIp.trim()}
              onClick={() => void saveEdit()}
            >
              Save
            </Button>
          </>
        }
      >
        <Field label="IP">
          {({ id }) => <Input id={id} mono value={editIp} onChange={(e) => setEditIp(e.target.value)} />}
        </Field>
        <Field label="Shown as" hint="Optional, such as play.example.com. Empty shows the IP.">
          {({ id }) => (
            <Input id={id} mono value={editAlias} onChange={(e) => setEditAlias(e.target.value)} />
          )}
        </Field>
      </RichDialog>
      <RichDialog
        open={adding}
        onOpenChange={setAdding}
        size="sm"
        icon="plus"
        title="Add addresses"
        description={`Ports on ${node.name} that new servers can use.`}
        footer={
          <>
            <Button variant="outline" size="lg" onClick={() => setAdding(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="lg"
              busy={busy}
              disabled={!parsed || !ip.trim()}
              onClick={() => void add()}
            >
              Add {parsed?.length ?? ''}
            </Button>
          </>
        }
      >
        <Field label="IP" hint="The node’s own IP the ports listen on.">
          {({ id }) => (
            <Input id={id} mono value={ip} onChange={(e) => setIp(e.target.value)} placeholder="0.0.0.0" />
          )}
        </Field>
        <Field label="Shown as" hint="Optional: a name or public IP people connect to.">
          {({ id }) => (
            <Input
              id={id}
              mono
              value={alias}
              onChange={(e) => setAlias(e.target.value)}
              placeholder="play.example.com"
            />
          )}
        </Field>
        <Field
          label="Ports"
          hint="Single ports and ranges, like 25565, 25570-25580 (up to 1000)."
          error={ports && !parsed ? 'Use numbers and ranges between 1 and 65535.' : undefined}
        >
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              mono
              aria-describedby={describedBy}
              aria-invalid={invalid}
              value={ports}
              onChange={(e) => setPorts(e.target.value)}
              placeholder="25565-25575"
            />
          )}
        </Field>
      </RichDialog>
    </>
  );
}
