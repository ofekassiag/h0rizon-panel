// Admin › Servers › a server (design system AdminServerDetail, T2): `.ahd` status header with power and Open in
// panel, `.astrip` live stats, `.tline` tabs (Overview, Build & limits, Startup, then More),
// the Overview's usage chart, owner / node / egg cards, Danger zone, the `.kvl` facts list and a `.savebar`.

import { api, unwrap } from '@h0/core/api/client';
import type { AdminServer } from '@h0/core/api/types';
import { bytes } from '@h0/core/format';
import { hue } from '@h0/core/hue';
import { canAdmin } from '@h0/core/permissions';
import {
  Alert,
  Button,
  ConfirmDialog,
  DialogTileProvider,
  EmptyState,
  Icon,
  IconButton,
  Menu,
  Skeleton,
  TabPanel,
  Tabs,
  TimeSeries,
  ToggleGroup,
  toast,
} from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { useState } from 'react';
import { axisLabels, type HistPoint } from '@/features/server/history';
import { historyQuery } from '@/features/server/queries';
import { ServerIcon } from '@/shell/ServerIcon';
import { useNodesLive } from './api';
import { MoveRow } from './MoveToH0rizon';
import { adminState } from './Overview';
import { ChangeOwnerDialog } from './Picker';
import {
  ServerActivity,
  ServerContent,
  ServerEgg,
  ServerInstances,
  ServerPlayers,
  ServerPreset,
} from './ServerH0Tabs';
import { deleteServer, power, setSuspended } from './ServerList';
import {
  ServerBackups,
  ServerDatabases,
  ServerInstallLog,
  ServerMountsDevices,
  ServerNetwork,
} from './ServerTabs';
import { TransferDialog } from './Transfer';

const ini = (n: string) =>
  n
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(0, 2)
    .toUpperCase() || '?';
const MB = 1048576;
const pct = (a: number, b: number) => (b > 0 ? Math.min(100, Math.round((a / b) * 100)) : 0);
const mtr = (v: number) => (v >= 95 ? 'mtr full' : v >= 80 ? 'mtr hi' : 'mtr');
function dur(ms: number) {
  const m = Math.floor(ms / 60000);
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  return d ? `${d} d ${h} h` : h ? `${h} h ${m % 60} min` : `${m} min`;
}

export function ServerDetail() {
  const { id } = useParams({ strict: false }) as { id: string };
  const q = useQuery({
    queryKey: ['admin', 'server', id],
    queryFn: () =>
      unwrap(api.GET('/api/admin/servers/{server}', { params: { path: { server: id } } })).then(
        (d) => (d as { server: AdminServer }).server,
      ),
    retry: false,
  });
  if (q.isError)
    return (
      <div className="adm2">
        <EmptyState icon="x" title="This server couldn’t be loaded">
          {(q.error as Error).message}
        </EmptyState>
      </div>
    );
  if (!q.data)
    return (
      <div className="adm2" aria-busy="true">
        <Skeleton w={280} h={28} />
        <Skeleton w="100%" h={72} />
        <Skeleton w="100%" h={320} />
      </div>
    );
  return <Detail s={q.data} />;
}

type Tab =
  | 'overview'
  | 'build'
  | 'startup'
  | 'network'
  | 'databases'
  | 'backups'
  | 'instances'
  | 'content'
  | 'egg'
  | 'mounts'
  | 'players'
  | 'log'
  | 'activity'
  | 'preset';

function Detail({ s }: { s: AdminServer }) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const [ownerOpen, setOwnerOpen] = useState(false);
  const [moving, setMoving] = useState(false);
  const nodes = useNodesLive().data ?? [];
  const node = nodes.find((n) => n.node.uuid === s.node.uuid);
  const r = node?.resources[s.uuid];
  const offline = !!node && !node.stats;
  const st = adminState(s, r?.state);
  const [tab, setTab] = useState<Tab>('overview');
  const [confirm, setConfirm] = useState<
    'delete' | 'suspend' | 'kill' | 'reinstall' | 'clear' | 'cancel' | null
  >(null);
  const [busy, setBusy] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin'] });
  const act = async (label: string, f: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await f();
      toast({ title: label, tone: 'ok' });
      setConfirm(null);
      await refresh();
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const L = s.limits as { cpu: number; memory: number; disk: number; swap: number };
  const running = r?.state === 'running' || r?.state === 'starting';
  const cpuV = r ? pct(r.cpu_absolute, L.cpu || 100 * (node?.stats?.cpu.threads ?? 1)) : 0;
  const memV = r ? pct(r.memory_bytes, L.memory * MB) : 0;
  const diskV = r ? pct(r.disk_bytes, L.disk * MB) : 0;
  const addr = s.allocation ? `${s.allocation.ip_alias ?? s.allocation.ip}:${s.allocation.port}` : null;
  return (
    <DialogTileProvider tile={<ServerIcon id={s.uuid} name={s.name} decorative />}>
      <div className="adm2">
        <nav className="crumb" aria-label="Breadcrumb">
          <Link className="cr" to="/manage/servers">
            Servers
          </Link>
          <Icon name="chevr" size={14} />
          <span>{s.name}</span>
        </nav>
        <div className="ahd">
          <span className="tile" style={{ background: `hsl(${hue(s.name)} 50% 50% / .22)` }}>
            {ini(s.name)}
          </span>
          <div className="grow">
            <h2>
              {s.name}
              <span className="chip">
                <span className={`dot ${st.dot}`} />
                {st.label}
              </span>
              {/h0rizon/i.test(s.egg.name) ? (
                <span className="atag">
                  <Icon name="layers" size={12} />
                  Instances
                </span>
              ) : null}
            </h2>
            <div className="meta">
              <span className="mono">{s.uuid_short}</span>
              <span className="who">
                <Icon name="at" size={13} />
                {s.owner.username}
              </span>
              <span>
                <Icon name="panel" size={13} />
                {s.node.name} · {s.node.location.name}
              </span>
              {addr ? <span className="mono">{addr}</span> : null}
            </div>
          </div>
          <div className="acts">
            <span className="bgrp ol">
              {running ? (
                <>
                  <button
                    type="button"
                    className="pbtn"
                    onClick={() => void act('Restarting', () => power([s], 'restart'))}
                  >
                    <Icon name="refresh" size={14} />
                    Restart
                  </button>
                  <button
                    type="button"
                    className="pbtn"
                    onClick={() => void act('Stopping', () => power([s], 'stop'))}
                  >
                    <Icon name="stop" size={14} />
                    Stop
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="pbtn"
                  onClick={() => void act('Starting', () => power([s], 'start'))}
                >
                  <Icon name="play" size={14} />
                  Start
                </button>
              )}
              <Menu
                trigger={
                  <button
                    type="button"
                    className="pbtn"
                    aria-label="More power actions"
                    style={{ padding: '0 8px' }}
                  >
                    <Icon name="chev" size={14} />
                  </button>
                }
                items={[
                  {
                    label: 'Start',
                    icon: 'play',
                    onSelect: () => void act('Starting', () => power([s], 'start')),
                  },
                  {
                    label: 'Restart',
                    icon: 'refresh',
                    onSelect: () => void act('Restarting', () => power([s], 'restart')),
                  },
                  {
                    label: 'Stop',
                    icon: 'stop',
                    onSelect: () => void act('Stopping', () => power([s], 'stop')),
                  },
                  { kind: 'separator' },
                  { label: 'Kill', icon: 'x', danger: true, onSelect: () => setConfirm('kill') },
                ]}
              />
            </span>
            <Link className="pbtn ol" to="/servers/$id" params={{ id: s.uuid_short }}>
              <Icon name="out" size={14} />
              Open in panel
            </Link>
            <Menu
              trigger={<IconButton icon="dots" label="More" />}
              items={[
                {
                  label: 'Copy UUID',
                  icon: 'copy',
                  onSelect: () => void navigator.clipboard?.writeText(s.uuid),
                },
              ]}
            />
          </div>
        </div>
        {offline ? (
          <Alert tone="warn" icon="panel" title={`${s.node.name} isn’t answering`}>
            Live values are missing until it’s back.
          </Alert>
        ) : null}
        <div className="astrip">
          <div>
            <small>CPU</small>
            <b>
              {r && running ? `${Math.round(r.cpu_absolute)} %` : '—'}{' '}
              <span>of {L.cpu ? `${L.cpu} %` : 'no limit'}</span>
            </b>
            <span className={mtr(cpuV)} style={{ ['--v' as string]: `${cpuV}%` }}>
              <i />
            </span>
          </div>
          <div>
            <small>Memory</small>
            <b>
              {r && running ? bytes(r.memory_bytes) : '—'}{' '}
              <span>of {L.memory ? bytes(L.memory * MB, 0) : 'no limit'}</span>
            </b>
            <span className={mtr(memV)} style={{ ['--v' as string]: `${memV}%` }}>
              <i />
            </span>
          </div>
          <div>
            <small>Disk</small>
            <b>
              {r ? bytes(r.disk_bytes) : '—'} <span>of {L.disk ? bytes(L.disk * MB, 0) : 'no limit'}</span>
            </b>
            <span className={mtr(diskV)} style={{ ['--v' as string]: `${diskV}%` }}>
              <i />
            </span>
          </div>
          <div>
            <small>Network</small>
            <b>
              {r ? bytes(r.network.rx_bytes) : '—'} <span>in</span>
            </b>
            <small className="mute">{r ? `${bytes(r.network.tx_bytes)} out` : ' '}</small>
          </div>
          <div>
            <small>Uptime</small>
            <b>{r && running ? dur(r.uptime) : '—'}</b>
            <span className="stale">
              <Icon name="refresh" size={12} />
              live
            </span>
          </div>
        </div>
        <Tabs
          label="Server sections"
          value={tab}
          onChange={setTab}
          items={[
            { value: 'overview', label: 'Overview' },
            { value: 'build', label: 'Build & limits' },
            { value: 'startup', label: 'Startup' },
            { value: 'network', label: 'Network' },
            { value: 'backups', label: 'Backups' },
            ...(/h0rizon/i.test(s.egg.name) ? [{ value: 'instances' as const, label: 'Instances' }] : []),
            { value: 'content', label: 'Content' },
            { value: 'preset', label: 'Preset' },
          ]}
          more={[
            { value: 'databases', label: 'Databases' },
            { value: 'egg', label: 'Egg' },
            { value: 'mounts', label: 'Mounts & devices' },
            { value: 'players', label: 'Players' },
            { value: 'log', label: 'Install log' },
            { value: 'activity', label: 'Activity' },
          ]}
        >
          <TabPanel value="overview">
            <div className="ag2" style={{ gridTemplateColumns: 'minmax(0,1fr) 300px' }}>
              <div className="acol">
                <Usage s={s} />
                <div className="ag3">
                  <div className="acard acard-b">
                    <small className="cap">Owner</small>
                    <div className="who" style={{ marginTop: 6 }}>
                      <span className="ava">{ini(s.owner.username)}</span>
                      <Link to="/manage/users/$id" params={{ id: s.owner.uuid }} className="h0-plain">
                        <b>{s.owner.username}</b>
                      </Link>
                    </div>
                    <small className="cap">
                      {s.owner.email} · 2FA {s.owner.totp_enabled ? 'on' : 'off'}
                    </small>
                    {canAdmin('servers.update') ? (
                      <>
                        <Button
                          variant="ghost"
                          size="sm"
                          style={{ alignSelf: 'flex-start', marginTop: 6 }}
                          onClick={() => setOwnerOpen(true)}
                        >
                          Change owner
                        </Button>
                        <ChangeOwnerDialog server={s} open={ownerOpen} onOpenChange={setOwnerOpen} />
                        <TransferDialog servers={[s]} open={moving} onOpenChange={setMoving} />
                      </>
                    ) : null}
                  </div>
                  <div className="acard acard-b">
                    <small className="cap">Node</small>
                    <div style={{ marginTop: 6 }}>
                      <b>{s.node.name}</b>
                    </div>
                    {node?.stats ? (
                      <span
                        className={mtr(pct(node.stats.memory.used, node.stats.memory.total))}
                        style={{
                          ['--v' as string]: `${pct(node.stats.memory.used, node.stats.memory.total)}%`,
                        }}
                      >
                        <i />
                        {bytes(node.stats.memory.used, 0)} / {bytes(node.stats.memory.total, 0)} used
                      </span>
                    ) : (
                      <small className="cap">{node ? 'Not answering' : '…'}</small>
                    )}
                  </div>
                  <div className="acard acard-b">
                    <small className="cap">Egg</small>
                    <div style={{ marginTop: 6 }}>
                      <b>{s.egg.name}</b>
                    </div>
                    <small className="cap">
                      Nest {s.nest.name} · {s.image.split('/').pop()}
                    </small>
                    {canAdmin('servers.update') ? <MoveRow s={s} /> : null}
                  </div>
                </div>
                <div className="danger">
                  <div className="dh">
                    <Icon name="shield" size={16} />
                    Danger zone
                  </div>
                  {canAdmin('servers.update') ? (
                    <div className="arow">
                      <div className="grow">
                        <b>{s.is_suspended ? 'Unsuspend' : 'Suspend'}</b>
                        <small>
                          {s.is_suspended
                            ? 'Owners and users can open and start it again.'
                            : 'Stops it and locks owners and users out until you unsuspend it.'}
                        </small>
                      </div>
                      <Button
                        variant="danger-outline"
                        size="sm"
                        onClick={() =>
                          s.is_suspended
                            ? void act('Unsuspended', () => setSuspended(s, false))
                            : setConfirm('suspend')
                        }
                      >
                        {s.is_suspended ? 'Unsuspend' : 'Suspend…'}
                      </Button>
                    </div>
                  ) : null}
                  {s.is_transferring ? (
                    <div className="arow">
                      <div className="grow">
                        <b>Transfer in progress</b>
                        <small>Cancel it and the server stays on {s.node.name}.</small>
                      </div>
                      <Button variant="danger-outline" size="sm" onClick={() => setConfirm('cancel')}>
                        Cancel transfer…
                      </Button>
                    </div>
                  ) : (
                    <div className="arow">
                      <div className="grow">
                        <b>Transfer to another node</b>
                        <small>The server can’t run while its files move.</small>
                      </div>
                      <Button variant="outline" size="sm" icon="arrr" onClick={() => setMoving(true)}>
                        Transfer…
                      </Button>
                    </div>
                  )}
                  {canAdmin('servers.update') ? (
                    <div className="arow">
                      <div className="grow">
                        <b>Clear state</b>
                        <small>
                          Unsticks a server left installing, restoring or mid-transfer, so it can be used
                          again.
                        </small>
                      </div>
                      <Button variant="danger-outline" size="sm" onClick={() => setConfirm('clear')}>
                        Clear state…
                      </Button>
                    </div>
                  ) : null}
                  {canAdmin('servers.delete') ? (
                    <div className="arow">
                      <div className="grow">
                        <b>Delete server</b>
                        <small>Removes its files and allocations for good. Backups stay.</small>
                      </div>
                      <Button variant="danger-outline" size="sm" onClick={() => setConfirm('delete')}>
                        Delete…
                      </Button>
                    </div>
                  ) : null}
                </div>
              </div>
              <dl className="kvl" style={{ margin: 0 }}>
                <div>
                  <dt>UUID</dt>
                  <dd className="mono" style={{ fontSize: 12 }} title={s.uuid}>
                    {s.uuid.slice(0, 18)}…
                  </dd>
                </div>
                <div>
                  <dt>External id</dt>
                  <dd className={s.external_id ? undefined : 'mute'}>{s.external_id ?? 'None'}</dd>
                </div>
                <div>
                  <dt>Created</dt>
                  <dd>
                    {new Date(s.created).toLocaleDateString(undefined, {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </dd>
                </div>
                <div>
                  <dt>Backups</dt>
                  <dd>
                    {s.backup_configuration?.name ?? s.node.backup_configuration?.name ?? 'Node default'}
                  </dd>
                </div>
                <div>
                  <dt>Feature limits</dt>
                  <dd>
                    {(s.feature_limits as { backups: number }).backups} backups ·{' '}
                    {(s.feature_limits as { databases: number }).databases} DBs
                  </dd>
                </div>
              </dl>
            </div>
          </TabPanel>
          <TabPanel value="build">
            <Build s={s} onSaved={refresh} />
          </TabPanel>
          <TabPanel value="startup">
            <div className="acard">
              <div className="acard-h">
                <div className="grow">
                  <h3>Startup</h3>
                  <small>
                    The command and image this server runs with. Edit variables in the panel’s Settings.
                  </small>
                </div>
                <Link
                  className="pbtn ol btn-sm"
                  to="/servers/$id/settings"
                  params={{ id: s.uuid_short }}
                  hash="set-startup"
                >
                  Open settings
                </Link>
              </div>
              <div className="frow">
                <div className="fl2">
                  <b>Command</b>
                </div>
                <div className="ctl">
                  <code className="mono" style={{ fontSize: 12, wordBreak: 'break-all' }}>
                    {s.startup}
                  </code>
                </div>
              </div>
              <div className="frow">
                <div className="fl2">
                  <b>Image</b>
                </div>
                <div className="ctl">
                  <code className="mono" style={{ fontSize: 12 }}>
                    {s.image}
                  </code>
                </div>
              </div>
              <div className="frow">
                <div className="fl2">
                  <b>Time zone</b>
                </div>
                <div className="ctl">{s.timezone ?? 'Panel default'}</div>
              </div>
            </div>
          </TabPanel>
          <TabPanel value="network">
            <ServerNetwork server={s.uuid} node={s.node.uuid} limit={s.feature_limits.allocations} />
          </TabPanel>
          <TabPanel value="databases">
            <ServerDatabases server={s.uuid} limit={s.feature_limits.databases} />
          </TabPanel>
          <TabPanel value="backups">
            <ServerBackups server={s.uuid} limit={s.feature_limits.backups} />
          </TabPanel>
          <TabPanel value="mounts">
            <ServerMountsDevices server={s.uuid} />
          </TabPanel>
          <TabPanel value="log">
            <ServerInstallLog server={s.uuid} />
          </TabPanel>
          <TabPanel value="instances">
            <ServerInstances s={s} />
          </TabPanel>
          <TabPanel value="content">
            <ServerContent s={s} />
          </TabPanel>
          <TabPanel value="preset">
            <ServerPreset s={s} />
          </TabPanel>
          <TabPanel value="egg">
            <ServerEgg s={s} />
          </TabPanel>
          <TabPanel value="players">
            <ServerPlayers s={s} />
          </TabPanel>
          <TabPanel value="activity">
            <ServerActivity s={s} />
          </TabPanel>
        </Tabs>
        <ConfirmDialog
          open={!!confirm}
          onOpenChange={(o) => !o && setConfirm(null)}
          tone={confirm === 'delete' ? 'bad' : 'warn'}
          icon={confirm ? CONFIRM[confirm].icon : 'lock'}
          title={confirm ? `${CONFIRM[confirm].verb} ${s.name}?` : ''}
          description={confirm ? CONFIRM[confirm].text : ''}
          typeToConfirm={confirm === 'delete' ? s.name : undefined}
          confirmLabel={confirm ? CONFIRM[confirm].label : ''}
          busy={busy}
          onConfirm={() => {
            if (confirm === 'delete')
              void act(`${s.name} deleted`, async () => {
                await deleteServer(s);
                await nav({ to: '/manage/servers' });
              });
            else if (confirm === 'kill') void act('Killed', () => power([s], 'kill'));
            else if (confirm === 'clear')
              void act('State cleared', () =>
                unwrap(
                  api.POST('/api/admin/servers/{server}/clear-state', {
                    params: { path: { server: s.uuid } },
                  } as never),
                ),
              );
            else if (confirm === 'cancel')
              void act('Transfer cancelled', () =>
                unwrap(
                  api.POST('/api/admin/servers/{server}/transfer/cancel', {
                    params: { path: { server: s.uuid } },
                  } as never),
                ),
              );
            else void act('Suspended', () => setSuspended(s, true));
          }}
        />
      </div>
    </DialogTileProvider>
  );
}

const CONFIRM = {
  delete: {
    verb: 'Delete',
    icon: 'trash',
    label: 'Delete server',
    text: 'Its files are removed from the node. Backups stay. This can’t be undone.',
  },
  kill: {
    verb: 'Kill',
    icon: 'x',
    label: 'Kill',
    text: 'The process ends at once, without saving the world.',
  },
  suspend: {
    verb: 'Suspend',
    icon: 'lock',
    label: 'Suspend',
    text: 'Owners and users can’t open or start it until you unsuspend it.',
  },
  reinstall: { verb: 'Reinstall', icon: 'refresh', label: 'Reinstall', text: '' },
  clear: {
    verb: 'Clear the state of',
    icon: 'refresh',
    label: 'Clear state',
    text: 'Its install, restore or transfer status is reset. A half-done transfer is dropped from the other node.',
  },
  cancel: {
    verb: 'Cancel the transfer of',
    icon: 'x',
    label: 'Cancel transfer',
    text: 'The node stops sending its files and the server stays where it is.',
  },
} as const;

function Usage({ s }: { s: AdminServer }) {
  const [range, setRange] = useState<'24h' | '7d'>('24h');
  const secs = range === '24h' ? 86_400 : 7 * 86_400;
  const h = useQuery(historyQuery(s.uuid_short, secs, range === '24h' ? 96 : 84));
  const L = s.limits as { cpu: number; memory: number };
  const pts: HistPoint[] = h.data?.points ?? [];
  const cpu = pts.map((p) =>
    p.cpu_average == null ? null : L.cpu ? (p.cpu_average / L.cpu) * 100 : p.cpu_average,
  );
  const mem = pts.map((p) =>
    p.memory_average_bytes == null
      ? null
      : L.memory
        ? (p.memory_average_bytes / (L.memory * MB)) * 100
        : null,
  );
  const cpuAvg = cpu.filter((v): v is number => v != null);
  const memPeak = Math.max(0, ...pts.map((p) => p.memory_max_bytes ?? 0));
  return (
    <div className="acard chc">
      <div className="acard-h">
        <div className="grow">
          <h3>Usage</h3>
          <small>
            {range === '24h' ? 'Last 24 hours' : 'Last 7 days'}, as a share of this server’s limits
          </small>
        </div>
        <ToggleGroup
          label="Range"
          outline
          small
          value={range}
          onChange={setRange}
          options={[
            { value: '24h', label: '24 h' },
            { value: '7d', label: '7 days' },
          ]}
        />
      </div>
      <div className="acard-b">
        <div className="figs3">
          <div>
            <small>CPU average</small>
            <b>
              {cpuAvg.length ? `${Math.round(cpuAvg.reduce((a, b) => a + b, 0) / cpuAvg.length)} %` : '—'}
            </b>
          </div>
          <div>
            <small>Memory peak</small>
            <b>{memPeak ? bytes(memPeak) : '—'}</b>
          </div>
          <span className="grow" />
        </div>
        <div className="chw">
          {h.isPending ? (
            <Skeleton w="100%" h={180} />
          ) : !pts.length ? (
            <EmptyState icon="gauge" small title="No usage recorded yet">
              Calagopus records usage while the server runs.
            </EmptyState>
          ) : (
            <TimeSeries
              height={180}
              label={`CPU and memory of ${s.name}`}
              series={[
                { name: 'CPU', values: cpu, kind: 'area', max: 100, fmt: (v) => `${Math.round(v)} %`, c: 1 },
                {
                  name: 'Memory',
                  values: mem,
                  kind: 'line',
                  max: 100,
                  fmt: (v) => `${Math.round(v)} %`,
                  c: 2,
                },
              ]}
              labels={h.data ? axisLabels(h.data.start, h.data.end, 5) : []}
            />
          )}
        </div>
      </div>
    </div>
  );
}

/** Calagopus limits.swap: -1 = unlimited, 0 = off, else MiB (openapi AdminApiServerLimits.swap minimum -1). */
const swapMode = (v: string) => (v === '-1' ? 'unlimited' : v === '0' ? 'off' : 'limit');
const swapLabel = (v: string) => (v === '-1' ? 'Unlimited' : v === '0' ? 'Off' : `${v} MiB`);

const Num = ({
  label,
  unit,
  value,
  onChange,
}: {
  label: string;
  unit: string;
  value: string;
  onChange: (v: string) => void;
}) => (
  <div className="ig2" style={{ flex: '0 0 160px' }}>
    <input
      aria-label={label}
      inputMode="numeric"
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))}
    />
    <span>{unit}</span>
  </div>
);

function Build({ s, onSaved }: { s: AdminServer; onSaved: () => unknown }) {
  const L = s.limits as { cpu: number; memory: number; disk: number; swap: number; memory_overhead: number };
  const F = s.feature_limits as {
    allocations: number;
    databases: number;
    backups: number;
    schedules: number;
  };
  const init = {
    cpu: String(L.cpu),
    memory: String(L.memory),
    disk: String(L.disk),
    swap: String(L.swap),
    allocations: String(F.allocations),
    databases: String(F.databases),
    backups: String(F.backups),
    schedules: String(F.schedules),
  };
  const [v, setV] = useState(init);
  const [busy, setBusy] = useState(false);
  // Swap's mode is its own state so typing (an empty field, a leading 0) never flips it; v.swap holds what is sent
  const initMode = swapMode(init.swap);
  const [mode, setMode] = useState(initMode);
  const [lastLimit, setLastLimit] = useState(Number(init.swap) > 0 ? init.swap : '1024');
  const swapBad = mode === 'limit' && !(Number(v.swap) > 0) ? 'Give swap a size, or pick Off.' : null;
  const changed = (Object.keys(init) as (keyof typeof init)[]).filter((k) => v[k] !== init[k]);
  const set = (k: keyof typeof init) => (x: string) => setV({ ...v, [k]: x });
  const save = async () => {
    setBusy(true);
    try {
      await unwrap(
        api.PATCH('/api/admin/servers/{server}', {
          params: { path: { server: s.uuid } },
          body: {
            limits: { ...L, cpu: +v.cpu, memory: +v.memory, disk: +v.disk, swap: +v.swap },
            feature_limits: {
              allocations: +v.allocations,
              databases: +v.databases,
              backups: +v.backups,
              schedules: +v.schedules,
            },
          } as never,
        }),
      );
      toast({ title: 'Limits saved', description: 'They apply on the next start.', tone: 'ok' });
      await onSaved();
    } catch (e) {
      toast({ title: 'Couldn’t save the limits', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const ro = !canAdmin('servers.update');
  const row = (label: string, hint: string, k: keyof typeof init, unit: string) => (
    <div className="frow" key={k}>
      <div className="fl2">
        <b>{label}</b>
        <small>{hint}</small>
      </div>
      <div className="ctl">
        {ro ? (
          <span>{`${v[k]} ${unit}`}</span>
        ) : (
          <Num label={label} unit={unit} value={v[k]} onChange={set(k)} />
        )}
      </div>
    </div>
  );
  return (
    <>
      <div className="acard">
        <div className="acard-h">
          <div className="grow">
            <h3>Resources</h3>
            <small>0 means no limit. Changes apply on the next start.</small>
          </div>
        </div>
        {row('CPU', '100 % is one core.', 'cpu', '%')}
        {row('Memory', 'What the server may use.', 'memory', 'MiB')}
        <div className="frow">
          <div className="fl2">
            <b>Swap</b>
            <small>
              Disk the server may use as extra memory. Off gives it none. It only applies with a Memory limit
              (Wings ignores swap when Memory is 0).
            </small>
            {swapBad && !ro ? (
              <small className="h0-cb-err" role="alert">
                {swapBad}
              </small>
            ) : null}
          </div>
          <div className="ctl" style={{ gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            {ro ? (
              <span>{swapLabel(v.swap)}</span>
            ) : (
              <>
                <ToggleGroup
                  label="Swap"
                  outline
                  small
                  value={mode}
                  onChange={(m) => {
                    if (m === mode) return;
                    setMode(m);
                    set('swap')(m === 'off' ? '0' : m === 'unlimited' ? '-1' : lastLimit);
                  }}
                  options={[
                    { value: 'off', label: 'Off' },
                    { value: 'limit', label: 'Up to' },
                    { value: 'unlimited', label: 'Unlimited' },
                  ]}
                />
                {mode === 'limit' ? (
                  <Num
                    label="Swap limit"
                    unit="MiB"
                    value={v.swap}
                    onChange={(x) => {
                      set('swap')(x);
                      if (Number(x) > 0) setLastLimit(x);
                    }}
                  />
                ) : null}
              </>
            )}
          </div>
        </div>
        {row('Disk', 'Files, worlds and logs.', 'disk', 'MiB')}
      </div>
      <div className="acard" style={{ marginTop: 16 }}>
        <div className="acard-h">
          <div className="grow">
            <h3>Feature limits</h3>
            <small>How many the owner may create.</small>
          </div>
        </div>
        {row('Ports', 'Extra allocations.', 'allocations', '')}
        {row('Databases', 'MySQL / MariaDB databases.', 'databases', '')}
        {row('Backups', 'Stored backups.', 'backups', '')}
        {row('Schedules', 'Timed tasks.', 'schedules', '')}
      </div>
      {changed.length ? (
        <div className="savebar" role="region" aria-label="Unsaved changes">
          <span className="grow">
            <span className="dot" />
            Unsaved changes · {changed.length} {changed.length === 1 ? 'field' : 'fields'}
          </span>
          <Button
            variant="ghost"
            onClick={() => {
              setV(init);
              setMode(initMode);
            }}
            disabled={busy}
          >
            Discard
          </Button>
          <Button variant="primary" busy={busy} disabled={!!swapBad} onClick={() => void save()}>
            Save
          </Button>
        </div>
      ) : null}
    </>
  );
}
