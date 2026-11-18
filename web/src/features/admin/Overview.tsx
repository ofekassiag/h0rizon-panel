// Admin Overview (design system AdminOverview, T4): Needs attention, KPI tiles, servers by state, Players online
// (the extension's player history summed over servers), Backup runs, Node health (used vs allocated), Recent admin
// activity, the Setup checklist and Updates.
import { eventActor, eventDetail, eventLabel } from '@h0/core/activity';
import { api, unwrap } from '@h0/core/api/client';
import type { AdminServer } from '@h0/core/api/types';
import { bytes } from '@h0/core/format';
import { canAdmin } from '@h0/core/permissions';
import { ago } from '@h0/core/time';
import { Button, Icon, Skeleton, TimeSeries, ToggleGroup, toast } from '@h0/ds';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { CLASSIC } from '@/app/handoff';
import { axisLabels } from '@/features/server/history';
import { playersQuery } from '@/features/server/queries';
import { AttentionRows } from './Alerts';
import { useAlerts } from './alerts';
import {
  adminKey,
  type NodeLive,
  recheckUpdates,
  useAdminServers,
  useAdminSettings,
  useAdminStats,
  useBackupStats,
  useEggNames,
  useMarketQueue,
  useNodesLive,
  useSystem,
  useUpdates,
} from './api';

const pct = (a: number, b: number) => (b > 0 ? Math.min(100, Math.round((a / b) * 100)) : 0);
const mtr = (v: number) => (v >= 95 ? 'mtr full' : v >= 80 ? 'mtr hi' : 'mtr');

/** A server's state for the admin lists: a condition replaces the power state (AdminStatusBadges). */
export function adminState(s: AdminServer, power?: string): { key: string; label: string; dot: string } {
  if (s.status === 'installing') return { key: 'installing', label: 'Installing', dot: 'prog' };
  if (s.status === 'install_failed') return { key: 'install_failed', label: 'Install failed', dot: 'error' };
  if (s.status === 'restoring_backup') return { key: 'restoring', label: 'Restoring', dot: 'prog' };
  if (s.status === 'backup_restore_failed')
    return { key: 'restore_failed', label: 'Restore failed', dot: 'error' };
  if (s.is_suspended) return { key: 'suspended', label: 'Suspended', dot: 'susp' };
  if (s.is_transferring) return { key: 'transferring', label: 'Transferring', dot: 'prog' };
  if (power === 'running') return { key: 'running', label: 'Running', dot: 'running' };
  if (power === 'starting') return { key: 'starting', label: 'Starting', dot: 'starting' };
  if (power === 'stopping') return { key: 'stopping', label: 'Stopping', dot: 'starting' };
  return { key: 'offline', label: power ? 'Offline' : 'Unknown', dot: '' };
}

/** uuid → power state, from every node's resources. */
export function powerMap(nodes: NodeLive[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const n of nodes) for (const [k, v] of Object.entries(n.resources)) m.set(k, v.state);
  return m;
}

export function AdminOverview() {
  const stats = useAdminStats();
  const servers = useAdminServers();
  const nodes = useNodesLive();
  const sys = useSystem().data;
  const eggs = useEggNames().data;
  const qc = useQueryClient();
  const list = servers.data ?? [];
  const live = nodes.data ?? [];
  const power = powerMap(live);
  const states = list.map((s) => adminState(s, power.get(s.uuid)));
  const count = (k: string) => states.filter((x) => x.key === k).length;
  const down = live.filter((n) => !n.stats).length;
  const st = stats.data;
  const updated = Math.max(servers.dataUpdatedAt, nodes.dataUpdatedAt);
  return (
    <div className="adm2">
      <div className="scr-h">
        <div className="grow">
          <h2>Overview</h2>
          <p>
            Calagopus {sys?.version ?? '…'} · {live.length} {live.length === 1 ? 'node' : 'nodes'}
          </p>
        </div>
        <button
          type="button"
          className="stale h0-plainbtn"
          onClick={() => void qc.invalidateQueries({ queryKey: ['admin'] })}
          title="Refresh"
        >
          <Icon name="refresh" size={13} />
          {updated ? `Updated ${ago(new Date(updated).toISOString())}` : 'Loading…'}
        </button>
        <a className="pbtn ol" href={`${CLASSIC}/admin`}>
          <Icon name="out" size={14} />
          Open in classic admin
        </a>
      </div>
      <Attention />
      <div className="kpis" style={{ gridTemplateColumns: 'repeat(4,minmax(0,1fr))' }}>
        <Kpi
          label="Users"
          value={st?.users}
          sub={`${st?.roles ?? 0} ${st?.roles === 1 ? 'role' : 'roles'}`}
        />
        <Kpi label="Servers" value={st?.servers} sub={`${count('running')} running`} />
        <Kpi label="Nodes" value={st?.nodes} sub={down ? `${down} unreachable` : 'all reachable'} />
        <Kpi
          label="Eggs"
          value={eggs?.eggs.length ?? st?.nest_eggs}
          sub={eggs ? `in ${eggs.nests} ${eggs.nests === 1 ? 'nest' : 'nests'}` : ' '}
        />
      </div>
      <div className="sts">
        {(
          [
            ['running', 'Running', 'running'],
            ['offline', 'Offline', ''],
            ['installing', 'Installing', 'prog'],
            ['install_failed', 'Install failed', 'error'],
            ['suspended', 'Suspended', 'susp'],
            ['transferring', 'Transferring', 'prog'],
          ] as const
        ).map(([k, label, dot]) => (
          <Link key={k} to="/manage/servers" search={{ state: k } as never}>
            <span>
              <span className={`dot ${dot}`} />
              {label}
            </span>
            <b>
              {servers.isPending ? '…' : k === 'offline' ? count('offline') + count('stopping') : count(k)}
            </b>
          </Link>
        ))}
      </div>
      <div className="ag2">
        <Players servers={list} />
        <BackupRuns />
      </div>
      <div className="ag2">
        <div className="acol">
          <NodeHealth live={live} servers={list} pending={nodes.isPending} />
          {canAdmin('activity.read') ? <RecentActivity /> : null}
        </div>
        <div className="acol">
          <Checklist />
          <UpdatesCard />
        </div>
      </div>
    </div>
  );
}

function Kpi({ label, value, sub }: { label: string; value?: number; sub: string }) {
  return (
    <div className="kpi">
      <div className="top2">{label}</div>
      <b>{value ?? '…'}</b>
      <small>{sub}</small>
    </div>
  );
}

function Attention() {
  const a = useAlerts();
  const open = a.items.filter((i) => !a.read.has(i.id));
  return (
    <div className="acard">
      <div className="acard-h">
        <span className={open.length ? 'aic warn' : 'aic'}>
          <Icon name="bell" size={16} />
        </span>
        <div className="grow">
          <h3>Needs attention</h3>
          <small>
            {open.length ? `${open.length} open ${open.length === 1 ? 'item' : 'items'}` : 'Nothing open'}
          </small>
        </div>
        {open.length ? (
          <Button variant="ghost" size="sm" onClick={a.markAll}>
            Mark all read
          </Button>
        ) : null}
      </div>
      <AttentionRows items={open} />
    </div>
  );
}

const RANGES = {
  '24h': { s: 86_400, n: 96, label: 'last 24 hours' },
  '30d': { s: 30 * 86_400, n: 120, label: 'last 30 days' },
  '90d': { s: 90 * 86_400, n: 90, label: 'last 90 days' },
} as const;

function Players({ servers }: { servers: AdminServer[] }) {
  const [range, setRange] = useState<keyof typeof RANGES>('30d');
  const r = RANGES[range];
  // the extension samples each server; summed here (capped at 40 servers so the page stays light)
  const ids = servers.filter((s) => !s.is_suspended).slice(0, 40);
  const q = useQueries({ queries: ids.map((s) => playersQuery(s.uuid_short, r.s, r.n)) });
  const ready = q.filter((x) => x.data);
  const sum: number[] = new Array(r.n).fill(0);
  for (const x of ready)
    (x.data ?? []).forEach((p, i) => {
      if (i < r.n) sum[i] = (sum[i] ?? 0) + p.players;
    });
  const has = ready.some((x) => (x.data ?? []).length);
  const now = sum[sum.length - 1] ?? 0;
  const peak = Math.max(0, ...sum);
  const avg = sum.length ? Math.round(sum.reduce((a, b) => a + b, 0) / sum.length) : 0;
  const end = Date.now();
  return (
    <div className="acard chc">
      <div className="acard-h">
        <div className="grow">
          <h3>Players online</h3>
          <small>All servers, {r.label}</small>
        </div>
        <ToggleGroup
          label="Range"
          outline
          small
          value={range}
          onChange={setRange}
          options={[
            { value: '24h', label: '24 h' },
            { value: '30d', label: '30 days' },
            { value: '90d', label: '90 days' },
          ]}
        />
      </div>
      <div className="acard-b">
        <div className="figs3">
          <div>
            <small>Now</small>
            <b>{has ? now : '—'}</b>
          </div>
          <div>
            <small>Peak</small>
            <b>{has ? peak : '—'}</b>
          </div>
          <div>
            <small>Average</small>
            <b>{has ? avg : '—'}</b>
          </div>
          <span className="grow" />
        </div>
        <div className="chw">
          {q.some((x) => x.isPending) && !has ? (
            <Skeleton w="100%" h={190} />
          ) : (
            <TimeSeries
              height={190}
              label={`Players online across all servers, ${r.label}`}
              series={[{ name: 'Players', values: has ? sum : sum.map(() => null), kind: 'area', c: 3 }]}
              labels={axisLabels(end - r.s * 1000, end, 5)}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function BackupRuns() {
  const b = useBackupStats().data;
  // Calagopus keeps running totals (today ⊂ week ⊂ month); the bars show disjoint periods so heights compare
  type Tot = { total: number; successful: number; failed: number };
  const minus = (x: Tot, y: Tot): Tot => ({
    total: Math.max(0, x.total - y.total),
    successful: Math.max(0, x.successful - y.successful),
    failed: Math.max(0, x.failed - y.failed),
  });
  const rows = b
    ? ([
        ['8–30 days ago', minus(b.month, b.week)],
        ['2–7 days ago', minus(b.week, b.today)],
        ['Today', b.today],
      ] as const)
    : [];
  const max = Math.max(1, ...rows.map(([, v]) => v.total));
  return (
    <div className="acard chc">
      <div className="acard-h">
        <div className="grow">
          <h3>Backup runs</h3>
          <small>All servers, last 30 days</small>
        </div>
      </div>
      <div className="acard-b">
        <div className="figs3">
          <div>
            <small>Successful</small>
            <b>{b ? b.month.successful : '—'}</b>
          </div>
          <div>
            <small>Failed</small>
            <b>{b ? b.month.failed : '—'}</b>
          </div>
          <span className="grow" />
          <div className="lgd">
            <span>
              <i />
              Successful
            </span>
            <span>
              <i className="bd" />
              Failed
            </span>
          </div>
        </div>
        <div className="chw">
          <div
            className="bch"
            role="img"
            aria-label={rows
              .map(([l, v]) => `${l}: ${v.successful} successful, ${v.failed} failed`)
              .join('; ')}
          >
            {rows.map(([l, v]) => (
              <div className="bc" key={l} title={`${v.successful} ok, ${v.failed} failed`}>
                <span className="bf" style={{ height: `${(v.failed / max) * 90}%` }} />
                <span className="bo" style={{ height: `${(v.successful / max) * 90}%` }} />
                <small>{l}</small>
              </div>
            ))}
          </div>
        </div>
        <div className="chx" />
      </div>
    </div>
  );
}

function NodeHealth({
  live,
  servers,
  pending,
}: {
  live: NodeLive[];
  servers: AdminServer[];
  pending: boolean;
}) {
  return (
    <div className="acard atb" style={{ ['--cols' as string]: 'minmax(0,.8fr) 120px 90px 1fr 1.2fr 64px' }}>
      <div className="acard-h">
        <div className="grow">
          <h3>Node health</h3>
          <small>Used vs total</small>
        </div>
        <Link className="pbtn ol btn-sm" to="/manage/nodes">
          All nodes
        </Link>
      </div>
      <div className="r h">
        <span>Node</span>
        <span>Status</span>
        <span>CPU</span>
        <span>Memory</span>
        <span>Disk</span>
        <span>Servers</span>
      </div>
      {pending ? (
        <div className="r">
          <Skeleton w="60%" h={14} />
        </div>
      ) : (
        live.map((n) => {
          const s = n.stats;
          const mem = s ? pct(s.memory.used, s.memory.total) : 0;
          const disk = s ? pct(s.disk.used, s.disk.total) : 0;
          return (
            <div className="r" key={n.node.uuid}>
              <span className="nm">
                <b>{n.node.name}</b>
                <small>{n.node.location.name}</small>
              </span>
              <span className="chip">
                <span
                  className={`dot ${!s ? 'error' : n.node.maintenance_enabled ? 'starting' : 'running'}`}
                />
                {!s ? 'Unreachable' : n.node.maintenance_enabled ? 'Maintenance' : 'Online'}
              </span>
              {s ? <span>{Math.round(s.cpu.used)} %</span> : <span className="mute">—</span>}
              {s ? (
                <span className={mtr(mem)} style={{ ['--v' as string]: `${mem}%` }}>
                  <i />
                  {bytes(s.memory.used)} / {bytes(s.memory.total)}
                </span>
              ) : (
                <span className="mute">—</span>
              )}
              {s ? (
                <span className={mtr(disk)} style={{ ['--v' as string]: `${disk}%` }}>
                  <i />
                  {bytes(s.disk.used)} / {bytes(s.disk.total)}
                </span>
              ) : (
                <span className="mute">—</span>
              )}
              <span>{servers.filter((x) => x.node.uuid === n.node.uuid).length}</span>
            </div>
          );
        })
      )}
    </div>
  );
}

function RecentActivity() {
  const q = useQuery({
    queryKey: ['admin', 'activity', 'recent'],
    queryFn: () =>
      unwrap(api.GET('/api/admin/activity', { params: { query: { page: 1, per_page: 5 } } } as never)).then(
        (d) =>
          (d as { activities: { data: Parameters<typeof eventActor>[0][] } }).activities.data as (Parameters<
            typeof eventActor
          >[0] & { event: string; data: unknown; created: string })[],
      ),
    retry: false,
  });
  return (
    <div className="acard">
      <div className="acard-h">
        <div className="grow">
          <h3>Recent admin activity</h3>
        </div>
        <Link className="pbtn gh btn-sm" to="/manage/activity">
          View all
        </Link>
      </div>
      {(q.data ?? []).map((a, i) => {
        const who = eventActor(a);
        const d = eventDetail(a.data);
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: activity rows have no id
          <div className="arow" key={i}>
            <span className="ava">
              {a.user ? who.name.slice(0, 2).toUpperCase() : <Icon name="spark" size={14} />}
            </span>
            <div className="grow">
              <b>
                {who.name}: {eventLabel(a.event)} {d ? <span className="mono">{d}</span> : null}
              </b>
              <small>
                {a.event}
                {who.via ? ` · ${who.via}` : ''}
              </small>
            </div>
            <span className="t">{ago(a.created)}</span>
          </div>
        );
      })}
      {q.data && !q.data.length ? (
        <div className="arow">
          <div className="grow mute">No admin activity yet.</div>
        </div>
      ) : null}
    </div>
  );
}

function Checklist() {
  const settings = useAdminSettings().data as
    | {
        mail_mode?: { type: string };
        captcha_provider?: { type: string };
        app?: { registration_enabled?: boolean };
      }
    | undefined;
  const eggs = useEggNames().data;
  const live = useNodesLive().data ?? [];
  const queue = useMarketQueue();
  const [showDone, setShowDone] = useState(false);
  const items = [
    {
      done: settings?.mail_mode?.type !== 'none',
      title: 'Email (SMTP) configured',
      sub: 'Password resets and sign-in codes need it.',
      fix: '/manage/settings/email',
    },
    {
      done: settings?.captcha_provider?.type !== 'none',
      title: 'Captcha on sign-up',
      sub: 'Bots can register accounts.',
      fix: '/manage/settings/captcha',
    },
    ...live
      .filter((n) => !n.node.backup_configuration && !n.node.location.backup_configuration)
      .map((n) => ({
        done: false,
        title: `Backup configuration on ${n.node.name}`,
        sub: 'Its servers have nowhere to store backups.',
        fix: `/manage/nodes/${n.node.uuid}`,
      })),
    {
      done: !!eggs?.eggs.some((e) => /h0rizon/i.test(e.name)),
      title: 'H0rizon egg imported',
      sub: 'Instances only work on servers using it.',
      fix: '/manage/eggs',
    },
    {
      done: queue.data !== null,
      title: 'H0rizon extension answering',
      sub: 'Marketplace, presets and player history need it.',
      fix: '/manage/extensions',
    },
  ];
  const ready = !!settings;
  const done = items.filter((i) => i.done);
  const todo = items.filter((i) => !i.done);
  const share = Math.round((done.length / items.length) * 100);
  return (
    <div className="acard">
      {/* owner 2026-11-17: the bar sits on the title row, next to "N of M done" */}
      <div className="acard-h h0-chk-h">
        <div>
          <h3>Setup checklist</h3>
          <small>{ready ? `${done.length} of ${items.length} done` : 'Checking…'}</small>
        </div>
        <div className="chkp grow" role="img" aria-label={`${share} % done`}>
          <i style={{ ['--v' as string]: `${share}%` }} />
          <span className="cap">{share} %</span>
        </div>
      </div>
      {todo.map((i) => (
        <div className="chk" key={i.title}>
          <span className="ci" />
          <span className="lbl">
            {i.title}
            <small>{i.sub}</small>
          </span>
          {i.fix.startsWith('/manage') ? (
            <Link className="pbtn ol btn-sm" to={i.fix as never}>
              Fix
            </Link>
          ) : (
            <a className="pbtn ol btn-sm" href={i.fix}>
              Fix
            </a>
          )}
        </div>
      ))}
      {(showDone ? done : done.slice(0, 2)).map((i) => (
        <div className="chk done" key={i.title}>
          <span className="ci">
            <Icon name="check" size={12} />
          </span>
          <span className="lbl">{i.title}</span>
        </div>
      ))}
      {done.length > 2 ? (
        <div className="acard-b" style={{ boxShadow: 'inset 0 1px var(--w1)' }}>
          <Button variant="ghost" size="sm" onClick={() => setShowDone(!showDone)}>
            {showDone ? 'Show less' : `Show ${done.length - 2} more done`}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function UpdatesCard() {
  const u = useUpdates();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const p = u.data?.panel;
  return (
    <div className="acard">
      <div className="acard-h">
        <div className="grow">
          <h3>Updates</h3>
        </div>
        <Button
          variant="ghost"
          size="sm"
          icon="refresh"
          busy={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await recheckUpdates();
              await qc.invalidateQueries({ queryKey: adminKey.updates });
            } catch (e) {
              toast({
                title: 'Couldn’t check for updates',
                description: (e as Error).message,
                tone: 'error',
              });
            } finally {
              setBusy(false);
            }
          }}
        >
          Recheck
        </Button>
      </div>
      <div className="arow">
        <div className="grow">
          <b>Panel</b>
          <small>
            {p
              ? p.latest && p.latest !== p.current
                ? `${p.current} → ${p.latest}`
                : `${p.current} · latest`
              : '…'}
          </small>
        </div>
        {p?.latest && p.latest !== p.current ? (
          <span className="atag">Update</span>
        ) : (
          <span className="cmp ok">
            <Icon name="check" size={13} />
            Up to date
          </span>
        )}
      </div>
      {(u.data?.nodes ?? []).map((n) => (
        <div className="arow" key={n.node.uuid}>
          <div className="grow">
            <b>Wings on {n.node.name}</b>
            <small>
              {n.current} → {n.latest ?? '?'}
            </small>
          </div>
          <span className="atag">Update</span>
        </div>
      ))}
    </div>
  );
}
