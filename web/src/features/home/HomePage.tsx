// Home, laid out as the design system's HomeOverview preview (design-system/components/HomeOverview/preview.html)
// and restyled outside the design system as "Coded" (owner, 2026-11-29; home.css, DESIGN_GAPS): shadcn-style cards,
// coloured by the server page's metric colours (Memory chart-1 blue, CPU chart-2 orange, Players chart-3 green,
// Backups chart-4 violet). Header (greeting, meta), four stat cards, then the .ov-g grid: the memory warning,
// "Your servers" (All/Running/Stopped tabs, Cards/List), the usage chart, Updates and picks on the left; the side
// column with Needs attention, Uptime, When players are online, Coming up, Recent activity and Shared with me.

import { eventLabel } from '@h0/core/activity';
import { api, unwrap } from '@h0/core/api/client';
import type { ApiServer, PowerState, ResourceUsage } from '@h0/core/api/types';
import { serverStatus } from '@h0/core/api/types';
import { bytes, uptime } from '@h0/core/format';
import { hue } from '@h0/core/hue';
import { marketSentence } from '@h0/core/marketActivity';
import { serverTypeLabel } from '@h0/core/minecraft/software';
import { can } from '@h0/core/permissions';
import { platform } from '@h0/core/platform';
import { describeStatus, lockReason } from '@h0/core/status';
import { ago } from '@h0/core/time';
import {
  Alert,
  Button,
  Chip,
  ConfirmDialog,
  EmptyState,
  Icon,
  IconButton,
  type IconName,
  Segmented,
  Skeleton,
  Spark,
  Tile,
  toast,
  useSlider,
} from '@h0/ds';
import { useQueries } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { type CSSProperties, type ReactNode, useState } from 'react';
import { type ExtAttention, useAttention, useSharedOwners } from '@/api/extras';
import type { MinecraftStatus } from '@/api/h0rizon';
import { qk, useAccount, usePower, useServers } from '@/api/queries';
import { Announcements } from '@/shell/Announcements';
import { ServerIcon } from '@/shell/ServerIcon';
import { useBootLine, useMaxPlayers } from './cardFacts';
import { GroupDialogs, GroupMenu, sections, useGroupActions, useGroups } from './groups';
import {
  ComingUp,
  PlayersMemoryCard,
  permissionSummary,
  UptimeAll,
  useBackups,
  useFleetDay,
  useLastRunning,
  usePlayersDay,
  usePlayersNow,
  useServersActivity,
  WhenOnlineAll,
} from './insights';
import { PickedSection, UpdatesSection } from './sections';
import './home.css';

type Filter = 'all' | 'running' | 'stopped';
type Layout = 'cards' | 'list';
export type Res = ResourceUsage | undefined;

function greeting(d = new Date()) {
  const h = d.getHours();
  return h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

export function address(s: ApiServer): string | null {
  const a = s.allocation;
  if (!a) return null;
  return `${a.ip_alias || a.ip}:${a.port}`;
}

const MiB = 1024 * 1024;
export const memLimitOf = (s: ApiServer, r: Res) => s.limits.memory * MiB || r?.memory_limit_bytes || 0;
export const memPct = (s: ApiServer, r: Res) => {
  const lim = memLimitOf(s, r);
  return r && lim ? (r.memory_bytes / lim) * 100 : 0;
};
export const isOn = (r: Res) => r?.state === 'running' || r?.state === 'starting';

export function copyAddress(addr: string) {
  platform()
    .copy(addr)
    .then(() => toast({ title: 'Address copied', tone: 'ok' }))
    .catch(() => toast({ title: 'Couldn’t copy', tone: 'error' }));
}

/** "3.7 GiB / 4.0 GiB" → "3.7 / 4.0 GiB" when both share a unit, so it fits beside the meter's label. */
function pair(used: number, limit: number): string {
  const a = bytes(used);
  if (!limit) return a;
  const b = bytes(limit);
  const ua = a.split(' ')[1];
  return ua && ua === b.split(' ')[1] ? `${a.split(' ')[0]} / ${b}` : `${a} / ${b}`;
}

/** A meter in the server's metric colour (chart slot 1-5, as on the server page). */
function Meter({ label, pct, text, c }: { label: string; pct: number; text: string; c: number }) {
  const w = Math.max(0, Math.min(100, pct));
  return (
    <div style={{ '--mc': `var(--chart-${c})` } as CSSProperties}>
      <small>
        <span className="mk">
          <i aria-hidden="true" />
          {label}
        </span>
        <em>{text}</em>
      </small>
      <span className="mtr2" role="img" aria-label={`${label} ${text}`}>
        <i className={w > 90 ? 'wn' : undefined} style={{ width: `${w}%` }} />
      </span>
    </div>
  );
}

/** The footer caption: uptime while running, else what the server is doing. */
function caption(s: ApiServer, r: Res, lastRan?: number): string {
  const st = describeStatus(s, (r?.state ?? null) as PowerState | null);
  if (r?.state === 'running') return `Up ${uptime(r.uptime)}`;
  if (st.label === 'Offline')
    return lastRan === 0
      ? 'Stopped recently'
      : lastRan
        ? `Stopped ${ago(new Date(lastRan).toISOString())}`
        : 'Stopped';
  return st.label;
}

/** Start or Stop, as the preview: plain Stop (confirmed), accent Start; nothing while locked or without permission. */
export function PowerButton({ s, r }: { s: ApiServer; r: Res }) {
  const power = usePower(s.uuid_short);
  const [confirmStop, setConfirmStop] = useState(false);
  const locked = s.is_suspended || lockReason(s) !== null;
  const running = isOn(r);
  const run = (action: 'start' | 'stop') =>
    power.mutate(action, {
      onSuccess: () =>
        toast({ title: action === 'start' ? `Starting ${s.name}` : `Stopping ${s.name}`, tone: 'ok' }),
      onError: (e) => toast({ title: `Couldn’t ${action} ${s.name}`, description: e.message, tone: 'error' }),
    });
  if (locked) return null;
  if (running) {
    if (!can(s, 'control.stop')) return null;
    return (
      <>
        <Button
          icon="stop"
          busy={power.isPending}
          disabled={r?.state === 'starting'}
          onClick={() => setConfirmStop(true)}
        >
          Stop
        </Button>
        <ConfirmDialog
          open={confirmStop}
          onOpenChange={setConfirmStop}
          tone="warn"
          tile={<ServerIcon id={s.uuid_short} name={s.name} decorative />}
          title={`Stop ${s.name}?`}
          description="Players are disconnected. The world is saved first."
          confirmLabel="Stop server"
          onConfirm={() => {
            setConfirmStop(false);
            run('stop');
          }}
        />
      </>
    );
  }
  if (!can(s, 'control.start')) return null;
  return (
    <Button variant="accent" icon="play" busy={power.isPending} onClick={() => run('start')}>
      Start
    </Button>
  );
}

function ServerCard({
  s,
  r,
  mc,
  lastRan,
}: {
  s: ApiServer;
  r: Res;
  mc?: MinecraftStatus | null;
  lastRan?: number;
}) {
  const status = describeStatus(s, (r?.state ?? null) as PowerState | null);
  const boot = useBootLine(s, r?.state === 'starting');
  const pinged = !!mc?.reachable && isOn(r);
  // a stopped or starting server doesn't answer the ping: its slots come from server.properties (0 / 20)
  const slots = useMaxPlayers(s, !!r && !pinged);
  const players = pinged
    ? { n: mc?.players_online ?? 0, max: mc?.players_max ?? 0 }
    : slots
      ? { n: 0, max: slots }
      : null;
  const addr = address(s);
  const memLimit = memLimitOf(s, r);
  const diskLimit = s.limits.disk * MiB;
  const cpuOf = s.limits.cpu || 100;
  return (
    <article className={`hsc${isOn(r) ? '' : ' off'}`}>
      <div className="hsc-h">
        <span className={`hm-av ${status.tone}`}>
          <Tile name={s.name} hue={hue(s.name)} />
        </span>
        <div className="grow">
          <Link to="/servers/$id" params={{ id: s.uuid_short }} className="h0-cardlink">
            <b>{s.name}</b>
          </Link>
          <small>
            {serverTypeLabel(s.egg?.name)} · {s.node_name}
          </small>
        </div>
        <Chip tone={status.tone}>{status.label}</Chip>
      </div>
      <div className="hsc-m">
        {players ? (
          <Meter
            label="Players"
            c={3}
            pct={players.max ? (players.n / players.max) * 100 : 0}
            text={`${players.n} / ${players.max}`}
          />
        ) : null}
        <Meter
          label="CPU"
          c={2}
          pct={r ? (r.cpu_absolute / cpuOf) * 100 : 0}
          text={r ? `${Math.round(r.cpu_absolute)} %` : '–'}
        />
        <Meter label="Memory" c={1} pct={memPct(s, r)} text={r ? pair(r.memory_bytes, memLimit) : '–'} />
        {players ? null : (
          <Meter
            label="Disk"
            c={4}
            pct={r && diskLimit ? (r.disk_bytes / diskLimit) * 100 : 0}
            text={r ? pair(r.disk_bytes, diskLimit) : '–'}
          />
        )}
      </div>
      <div className="hsc-f">
        <span className="cap" aria-live="polite">
          {boot ?? caption(s, r, lastRan)}
        </span>
        <span className="grow" />
        <Link
          to="/servers/$id"
          params={{ id: s.uuid_short }}
          className="ib"
          aria-label={`Open ${s.name} console`}
        >
          <Icon name="list" size={16} />
        </Link>
        {addr ? (
          <IconButton icon="copy" label={`Copy ${s.name} address`} onClick={() => copyAddress(addr)} />
        ) : null}
        <PowerButton s={s} r={r} />
      </div>
    </article>
  );
}

function ServerRow({ s, r, lastRan }: { s: ApiServer; r: Res; lastRan?: number }) {
  const status = describeStatus(s, (r?.state ?? null) as PowerState | null);
  return (
    <div className="irow sm">
      <Tile name={s.name} hue={hue(s.name)} />
      <span className="irow-c">
        <Link to="/servers/$id" params={{ id: s.uuid_short }} className="h0-cardlink">
          <b>{s.name}</b>
        </Link>
        <small>
          {serverTypeLabel(s.egg?.name)} · {s.node_name} · {caption(s, r, lastRan)}
        </small>
      </span>
      <span className="irow-a">
        <Chip tone={status.tone}>{status.label}</Chip>
        <PowerButton s={s} r={r} />
      </span>
    </div>
  );
}

interface Attention {
  key: string;
  tone: 'bad' | 'warn';
  icon: IconName;
  title: string;
  sub: string;
  id: string;
}

/** What needs the user, from facts we have: failed installs/restores, suspension, memory over 90 %, maintenance. */
export function attentionItems(list: ApiServer[], byId: Map<string, Res>): Attention[] {
  const out: Attention[] = [];
  for (const s of list) {
    const r = byId.get(s.uuid);
    const st = serverStatus(s);
    const id = s.uuid_short;
    if (st === 'install_failed' || st === 'backup_restore_failed')
      out.push({
        key: `${id}-st`,
        tone: 'bad',
        icon: 'x',
        title: st === 'install_failed' ? 'Install failed' : 'Restore failed',
        sub: `${s.name} · locked until it’s fixed`,
        id,
      });
    if (s.is_suspended)
      out.push({ key: `${id}-sus`, tone: 'bad', icon: 'shield', title: 'Suspended', sub: s.name, id });
    const pct = memPct(s, r);
    if (r && isOn(r) && pct > 90)
      out.push({
        key: `${id}-mem`,
        tone: 'warn',
        icon: 'gauge',
        title: `Memory at ${Math.round(pct)} %`,
        sub: `${s.name} · ${bytes(r.memory_bytes)} of ${bytes(memLimitOf(s, r))}`,
        id,
      });
    if (r?.state === 'starting' && r.uptime > 180_000)
      out.push({
        key: `${id}-slow`,
        tone: 'warn',
        icon: 'clock',
        title: 'Slow start',
        sub: `${s.name} · starting for ${Math.round(r.uptime / 60_000)} min`,
        id,
      });
    if (s.node_maintenance_enabled)
      out.push({
        key: `${id}-mt`,
        tone: 'warn',
        icon: 'clock',
        title: 'Node maintenance',
        sub: `${s.name} · ${s.node_name}`,
        id,
      });
  }
  return out;
}

/** The extension's health results (v1.2 `attention`): plugin errors first ("Plugin error in Shops"), then the bad
 *  and warn factors the browser can't see (crashes, updates, Java, backups). Memory stays the browser's own line. */
export function extAttentionItems(
  list: ApiServer[],
  ext: ExtAttention | null | undefined,
  have: Attention[],
) {
  const out: Attention[] = [];
  for (const x of ext?.servers ?? []) {
    const s = list.find((v) => v.uuid === x.server_uuid);
    if (!s) continue;
    const id = s.uuid_short;
    for (const e of x.plugin_errors.slice(0, 2))
      out.push({
        key: `${id}-pe-${e.plugin}`,
        tone: 'bad',
        icon: 'x',
        title: `Plugin error in ${e.plugin}`,
        sub: `${s.name} · ${e.count} ${e.count === 1 ? 'error' : 'errors'}${e.kind ? ` · ${e.kind}` : ''}`,
        id,
      });
    for (const f of x.factors) {
      if (f.key === 'errors' || f.key === 'memory' || f.key === 'mem') continue;
      if (have.some((h) => h.key === `${id}-${f.key}`)) continue;
      out.push({
        key: `${id}-${f.key}`,
        tone: f.tone,
        icon:
          f.key === 'crash'
            ? 'refresh'
            : f.key === 'backup'
              ? 'archive'
              : f.key === 'updates'
                ? 'up'
                : 'gauge',
        title: f.title,
        sub: f.evidence ? `${s.name} · ${f.evidence}` : s.name,
        id,
      });
    }
  }
  return out;
}

function SideColumn({ list, byId }: { list: ApiServer[]; byId: Map<string, Res> }) {
  const local = attentionItems(list, byId);
  const ext = useAttention(list.length > 0);
  const items = [...local, ...extAttentionItems(list, ext.data, local)].sort((a, b) =>
    a.tone === b.tone ? 0 : a.tone === 'bad' ? -1 : 1,
  );
  const shared = list.filter((s) => !s.is_owner);
  const owners = useSharedOwners(shared.length > 0).data;
  const activity = useServersActivity(list);
  // each section is a card (home.css .hcard); a section that has nothing to show renders nothing and its card hides
  return (
    <div className="hm-side">
      <section className="hcard">
        <div className="side-h">
          <h3>Needs attention</h3>
          {items.length ? <span className="hk-b">{items.length}</span> : null}
        </div>
        {items.length ? (
          <div className="igrp">
            {items.map((a) => (
              <Link key={a.key} to="/servers/$id" params={{ id: a.id }} className="irow sm">
                <span className={`irow-m ${a.tone}`}>
                  <Icon name={a.icon} size={16} />
                </span>
                <span className="irow-c">
                  <b>{a.title}</b>
                  <small>{a.sub}</small>
                </span>
                <span className="irow-a">
                  <Icon name="chevr" size={16} />
                </span>
              </Link>
            ))}
          </div>
        ) : (
          <EmptyState icon="check" small title="Nothing needs you" />
        )}
      </section>

      {list.length ? (
        <>
          <section className="hcard">
            <UptimeAll list={list} />
          </section>
          <section className="hcard">
            <WhenOnlineAll list={list} />
          </section>
          <section className="hcard">
            <ComingUp list={list} />
          </section>
        </>
      ) : null}

      <section className="hcard">
        <div className="side-h">
          <h3>Recent activity</h3>
          <Link to="/me" hash="set-activity">
            Activity
          </Link>
        </div>
        {activity.pending && !activity.items.length ? (
          <Skeleton w="100%" h={48} />
        ) : !activity.items.length ? (
          <EmptyState icon="clock" small title="No recent activity" />
        ) : (
          <div className="kvl">
            {activity.items.map((a) => (
              <div key={`${a.server.uuid}-${a.created}-${a.event}`} className="ev">
                <span
                  className={`dot ${/crash|fail|error|kill/.test(a.event) ? 'error' : 'running'}`}
                  aria-hidden="true"
                />
                <div className="grow">
                  {marketSentence(a.event, a.data, a.user?.username) ??
                    `${a.user?.username ? `${a.user.username}: ` : ''}${eventLabel(a.event)}`}
                  <small>{a.server.name}</small>
                </div>
                <time dateTime={a.created}>{ago(a.created)}</time>
              </div>
            ))}
          </div>
        )}
      </section>

      {shared.length ? (
        <section className="hcard">
          <div className="side-h">
            <h3>Shared with me</h3>
          </div>
          <div className="kvl">
            {shared.map((s) => {
              const st = describeStatus(s, (byId.get(s.uuid)?.state ?? null) as PowerState | null);
              return (
                <div key={s.uuid} className="hm-sh">
                  <Tile name={s.name} hue={hue(s.name)} />
                  <div className="grow">
                    <Link to="/servers/$id" params={{ id: s.uuid_short }} className="h0-cardlink">
                      <b>{s.name}</b>
                    </Link>
                    <small>
                      {owners?.[s.uuid] ? `by ${owners[s.uuid]?.username} · ` : ''}
                      {permissionSummary(s.permissions)}
                    </small>
                  </div>
                  <Chip tone={st.tone}>{st.label}</Chip>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}
    </div>
  );
}

/** 03:00 today, else "Mon 03:00", else a date. */
function shortWhen(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const hm = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false });
  if (d.toDateString() === now.toDateString()) return hm;
  if (now.getTime() - d.getTime() < 6 * 86_400_000)
    return `${d.toLocaleDateString(undefined, { weekday: 'short' })} ${hm}`;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function sum(list: Res[], k: 'memory_bytes' | 'disk_bytes') {
  return list.reduce((a, r) => a + (r?.[k] ?? 0), 0);
}

type BadgeTone = '' | 'ok' | 'warn' | 'bad' | 'info';

/** One of the four stat cards: colour key and label, a badge, the big number, two lines, then a picture. */
function Kpi({
  label,
  c,
  badge,
  value,
  unit,
  strong,
  mute,
  children,
}: {
  label: string;
  c: string;
  badge?: { tone: BadgeTone; text: string; icon?: IconName } | null;
  value: ReactNode;
  unit?: string;
  strong?: ReactNode;
  mute?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className="hk" aria-label={label}>
      <div className="hk-h">
        <span className="hk-l">
          <i style={{ background: c }} aria-hidden="true" />
          {label}
        </span>
        {badge ? (
          <span className={`hk-b ${badge.tone}`}>
            {badge.icon ? <Icon name={badge.icon} size={12} /> : null}
            {badge.text}
          </span>
        ) : null}
      </div>
      <b className="hk-v">
        {value}
        {unit ? <small>{unit}</small> : null}
      </b>
      <div className="hk-f">
        {strong ? <span className="hk-s">{strong}</span> : null}
        {mute ? <span>{mute}</span> : null}
      </div>
      {children ? <div className="hk-x">{children}</div> : null}
    </section>
  );
}

/** A row of blocks, one per server or backup slot, each in its state's colour; a title on each for hover. */
function Blocks({ items, label }: { items: { tone: string; title: string }[]; label: string }) {
  return (
    <div className="hk-blocks" role="img" aria-label={label}>
      {items.map((b, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: fixed slots, never reordered
        <i key={i} className={b.tone ? `t-${b.tone}` : undefined} title={b.title} />
      ))}
    </div>
  );
}

export function HomePage() {
  const account = useAccount();
  const servers = useServers('', false);
  const [filter, setFilter] = useState<Filter>('all');
  const [layout, setLayout] = useState<Layout>('cards');
  const groups = useGroups();
  const ga = useGroupActions();
  const filterSlide = useSlider<HTMLDivElement>(filter);
  const list = servers.data ?? [];
  const res = useQueries({
    queries: list.map((s) => ({
      queryKey: qk.resources(s.uuid_short),
      queryFn: () =>
        unwrap(
          api.GET('/api/client/servers/{server}/resources', { params: { path: { server: s.uuid_short } } }),
        ).then((d) => d.resources as ResourceUsage),
      refetchInterval: 10_000,
      refetchIntervalInBackground: false,
      retry: 1,
      enabled: !s.is_suspended,
    })),
  });
  const byId = new Map<string, Res>(list.map((s, i) => [s.uuid, res[i]?.data]));
  const on = (s: ApiServer) => isOn(byId.get(s.uuid));
  const online = list.filter(on).length;
  const shown = list.filter((s) => (filter === 'all' ? true : filter === 'running' ? on(s) : !on(s)));
  const all = list.map((s) => byId.get(s.uuid));
  const memLimit = list.reduce((a, s) => a + s.limits.memory * MiB, 0);
  const diskLimit = list.reduce((a, s) => a + s.limits.disk * MiB, 0);
  const memUsed = sum(all, 'memory_bytes');
  const diskUsed = sum(all, 'disk_bytes');
  const nodes = new Set(list.map((s) => s.node_uuid)).size;
  const players = usePlayersNow(list, (s) => byId.get(s.uuid)?.state === 'running');
  const backups = useBackups(list);
  const day = usePlayersDay(list);
  const fleetDay = useFleetDay(list);
  const lastRan = useLastRunning(list);
  const name = account.data?.name_first || account.data?.username || '';
  const admin = account.data?.admin ?? false;
  const stopped = list.filter((s) => {
    const r = byId.get(s.uuid);
    return !s.is_suspended && serverStatus(s) == null && (!r || r.state === 'offline');
  });
  const busy = list.filter((s) => {
    const st = describeStatus(s, (byId.get(s.uuid)?.state ?? null) as PowerState | null);
    return st.tone === 'starting' || st.tone === 'stopping';
  }).length;
  const busyLabel = list.some((s) => serverStatus(s) === 'installing') ? 'installing' : 'busy';
  const fullest = list
    .map((s) => ({ s, pct: memPct(s, byId.get(s.uuid)) }))
    .filter((x) => on(x.s))
    .sort((a, b) => b.pct - a.pct)[0];
  const hot = list
    .map((s) => ({ s, pct: memPct(s, byId.get(s.uuid)) }))
    .filter((x) => on(x.s) && x.pct > 90)
    .sort((a, b) => b.pct - a.pct)[0];

  return (
    <div className="hm">
      <div className="hm-h">
        <div className="grow">
          <h1 className="h0-h2">
            {greeting()}
            {name ? `, ${name}` : ''}
          </h1>
          <div className="meta">
            <span className={`dot${online ? ' running' : ''}`} aria-hidden="true" />
            {online} of {list.length} servers online
            {players.known ? (
              <>
                <span aria-hidden="true">·</span>
                {players.total} {players.total === 1 ? 'player' : 'players'} now
              </>
            ) : null}
            {nodes ? (
              <>
                <span aria-hidden="true">·</span>
                {nodes} {nodes === 1 ? 'node' : 'nodes'}
              </>
            ) : null}
          </div>
        </div>
        <Link className="pbtn ol" to="/market">
          <Icon name="store" size={14} />
          Marketplace
        </Link>
        {/* New server sits at the end of the Variant 9 tab bar (shell, owner 2026-11-28) */}
      </div>

      <Announcements />

      {list.length ? (
        <div className="tiles4">
          <Kpi
            label="Servers online"
            c="var(--ok)"
            badge={busy ? { tone: 'info', text: `${busy} ${busyLabel}` } : null}
            value={online}
            unit={`of ${list.length}`}
            strong={
              stopped.length
                ? `${stopped
                    .slice(0, 2)
                    .map((s) => s.name)
                    .join(', ')}${stopped.length > 2 ? ` and ${stopped.length - 2} more` : ''} stopped`
                : list.length
                  ? 'Every server is running'
                  : 'No servers yet'
            }
            mute={nodes ? `On ${nodes} ${nodes === 1 ? 'node' : 'nodes'}` : undefined}
          >
            {list.length ? (
              <Blocks
                label={`${online} of ${list.length} servers online`}
                items={list.map((s) => {
                  const r = byId.get(s.uuid);
                  const st = describeStatus(s, (r?.state ?? null) as PowerState | null);
                  const tone =
                    st.tone === 'running'
                      ? memPct(s, r) > 90
                        ? 'warn'
                        : 'ok'
                      : st.tone === 'error'
                        ? 'bad'
                        : st.tone === 'idle'
                          ? 'off'
                          : 'info';
                  return { tone, title: `${s.name}: ${st.label.toLowerCase()}` };
                })}
              />
            ) : null}
          </Kpi>
          {players.known ? (
            <Kpi
              label="Players now"
              c="var(--chart-3)"
              badge={
                day?.trend != null
                  ? {
                      tone: '',
                      icon: day.trend >= 0 ? 'up' : 'chev',
                      text: `${day.trend >= 0 ? '+' : ''}${day.trend} %`,
                    }
                  : null
              }
              value={players.total}
              strong={
                day?.peak != null && day.peakAt
                  ? `Peak ${day.peak} at ${day.peakAt}`
                  : `On ${online} running ${online === 1 ? 'server' : 'servers'}`
              }
              mute="Across all servers, last 24 h"
            >
              {day ? (
                <div className="sp">
                  <Spark values={day.spark} c={3} />
                </div>
              ) : null}
            </Kpi>
          ) : null}
          <Kpi
            label="Memory"
            c="var(--chart-1)"
            badge={
              memLimit
                ? { tone: hot ? 'warn' : '', text: `${Math.round((memUsed / memLimit) * 100)} %` }
                : null
            }
            value={bytes(memUsed)}
            unit={memLimit ? `of ${bytes(memLimit)}` : 'no limit'}
            strong={
              fullest ? (
                <>
                  {fullest.s.name} at{' '}
                  <span className={fullest.pct > 90 ? 'wn' : undefined}>{Math.round(fullest.pct)} %</span>
                </>
              ) : (
                'Nothing running'
              )
            }
            mute={fullest ? 'The fullest server right now' : undefined}
          >
            {fleetDay?.mem ? (
              <div className="sp">
                <Spark values={fleetDay.mem} c={1} />
              </div>
            ) : (
              <div className="hk-bar">
                <i style={{ width: `${memLimit ? Math.min(100, (memUsed / memLimit) * 100) : 0}%` }} />
              </div>
            )}
          </Kpi>
          {backups.loaded ? (
            <Kpi
              label="Backups"
              c="var(--chart-4)"
              badge={
                backups.failed
                  ? { tone: 'bad', icon: 'x', text: 'Failed' }
                  : backups.limit && backups.count >= backups.limit * 0.9
                    ? { tone: 'warn', text: `${backups.count} / ${backups.limit}` }
                    : backups.count
                      ? { tone: 'ok', icon: 'check', text: 'OK' }
                      : null
              }
              value={backups.count}
              strong={`${bytes(backups.size)}${backups.latest ? ` · last ${shortWhen(backups.latest.created)}` : ''}`}
              mute={
                backups.limit
                  ? backups.count >= backups.limit
                    ? 'Every slot is used'
                    : `${backups.limit - backups.count} of ${backups.limit} slots free`
                  : 'No backup limit'
              }
            >
              {backups.limit && backups.limit <= 40 ? (
                <Blocks
                  label={`${backups.count} of ${backups.limit} backup slots used`}
                  items={Array.from({ length: backups.limit }, (_, k) => ({
                    tone: k < backups.count ? 'bk' : '',
                    title: k < backups.count ? `Backup ${k + 1}` : 'Free slot',
                  }))}
                />
              ) : backups.limit ? (
                <div className="hk-bar t-bk">
                  <i style={{ width: `${Math.min(100, (backups.count / backups.limit) * 100)}%` }} />
                </div>
              ) : null}
            </Kpi>
          ) : null}
          {players.known && backups.loaded ? null : (
            <Kpi
              label="Disk"
              c="var(--chart-5)"
              badge={diskLimit ? { tone: '', text: `${Math.round((diskUsed / diskLimit) * 100)} %` } : null}
              value={bytes(diskUsed)}
              unit={diskLimit ? `of ${bytes(diskLimit)}` : 'no limit'}
              strong="Across all servers"
            >
              <div className="hk-bar t-dk">
                <i style={{ width: `${diskLimit ? Math.min(100, (diskUsed / diskLimit) * 100) : 0}%` }} />
              </div>
            </Kpi>
          )}
          {!players.known && !backups.loaded ? (
            <Kpi label="Nodes" c="var(--mute)" value={nodes} unit="in use" />
          ) : null}
        </div>
      ) : null}

      <div className="ov-g">
        <div>
          {hot ? (
            <Alert
              tone="warn"
              title={`${hot.s.name} is using ${Math.round(hot.pct)} % of its memory`}
              action={
                admin ? (
                  <Link to="/manage/servers/$id" params={{ id: hot.s.uuid }} className="pbtn ol">
                    Add memory
                  </Link>
                ) : (
                  <Link to="/servers/$id" params={{ id: hot.s.uuid_short }} className="pbtn ol">
                    Open server
                  </Link>
                )
              }
            >
              It may lag when more players join. Add memory or restart it at a quiet time.
            </Alert>
          ) : null}

          <div className="hm-sec">
            <h2 className="h0-h3">Your servers</h2>
            <div
              ref={filterSlide}
              className="tabs"
              role="radiogroup"
              aria-label="Filter servers"
              hidden={!list.length}
            >
              {(
                [
                  ['all', 'All', list.length],
                  ['running', 'Running', online],
                  ['stopped', 'Stopped', list.length - online],
                ] as const
              ).map(([v, label, n]) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={filter === v}
                  className={`tab${filter === v ? ' on' : ''}`}
                  onClick={() => setFilter(v)}
                >
                  {v === 'all' ? null : (
                    <span className={`dot${v === 'running' ? ' running' : ''}`} aria-hidden="true" />
                  )}
                  {label} <small>{n}</small>
                </button>
              ))}
            </div>
            <span className="grow" />
            {list.length > 1 ? (
              <Button
                variant="ghost"
                size="sm"
                icon="folderplus"
                aria-label="New group"
                onClick={() => ga.setEdit('new')}
              >
                <span className="lbx">New group</span>
              </Button>
            ) : null}
            {list.length ? (
              <Segmented
                label="Layout"
                value={layout}
                onChange={setLayout}
                options={[
                  { value: 'cards', label: 'Cards' },
                  { value: 'list', label: 'List' },
                ]}
              />
            ) : null}
          </div>

          {servers.isPending ? (
            <div className="hm-srv" aria-busy="true">
              {[0, 1].map((i) => (
                <div key={i} className="hsc">
                  <Skeleton w="60%" h={16} />
                  <Skeleton w="100%" h={40} />
                </div>
              ))}
            </div>
          ) : servers.isError ? (
            <EmptyState
              icon="x"
              title="Couldn’t load your servers"
              actions={
                <Button variant="primary" onClick={() => servers.refetch()}>
                  Try again
                </Button>
              }
            >
              {servers.error.message}
            </EmptyState>
          ) : list.length === 0 ? (
            <EmptyState icon="box" accent title="No servers yet">
              {admin
                ? 'Create one in the admin area. It shows up here right away.'
                : 'Ask an administrator to give you a server, or to add you to one.'}
            </EmptyState>
          ) : shown.length === 0 ? (
            <EmptyState
              icon="search"
              small
              title={filter === 'running' ? 'No servers running' : 'Every server is running'}
            />
          ) : (
            sections(groups.data ?? [], shown).map(({ group, servers: inIt }, _k, all) => (
              <section
                key={group?.uuid ?? 'rest'}
                aria-label={group?.name ?? (all.length > 1 ? 'Other servers' : undefined)}
              >
                {all.length > 1 ? (
                  <div className="hm-sec">
                    <h3 className="h0-h3">{group?.name ?? 'Other servers'}</h3>
                    <span className="hint">{inIt.length}</span>
                    <span className="grow" />
                    {group ? (
                      <GroupMenu
                        g={group}
                        onEdit={() => ga.setEdit(group)}
                        onDelete={() => ga.setDel(group)}
                      />
                    ) : null}
                  </div>
                ) : null}
                {!inIt.length ? (
                  <p className="mute" style={{ margin: '0 0 16px' }}>
                    {group?.server_order.length ? 'None of them match this filter.' : 'No servers in it yet.'}
                  </p>
                ) : layout === 'cards' ? (
                  <div key={`cards-${filter}-${group?.uuid ?? 'rest'}`} className="hm-srv h0-in-up">
                    {inIt.map((s) => (
                      <ServerCard
                        key={s.uuid}
                        s={s}
                        r={byId.get(s.uuid)}
                        mc={players.byId.get(s.uuid)}
                        lastRan={lastRan.get(s.uuid)}
                      />
                    ))}
                  </div>
                ) : (
                  <div key={`list-${filter}-${group?.uuid ?? 'rest'}`} className="igrp h0-in-up">
                    {inIt.map((s) => (
                      <ServerRow key={s.uuid} s={s} r={byId.get(s.uuid)} lastRan={lastRan.get(s.uuid)} />
                    ))}
                  </div>
                )}
              </section>
            ))
          )}
          <GroupDialogs list={list} a={ga} />
          {list.length ? <PlayersMemoryCard list={list} /> : null}
          <section className="hcard">
            <UpdatesSection list={list} />
          </section>
          <section className="hcard">
            <PickedSection list={list} />
          </section>
        </div>
        <SideColumn list={list} byId={byId} />
      </div>
    </div>
  );
}
