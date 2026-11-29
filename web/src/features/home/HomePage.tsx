// Home, restyled outside the design system as "Coded" (owner, 2026-11-29; D-044, home.css, DESIGN_GAPS) and built
// one-to-one to that prototype: a greeting with Marketplace and New server, four stat cards (Servers online, Players
// now, Memory, Backups), then two columns. Left: the memory warning, "Your servers" (All/Running/Stopped tabs, New
// group, Cards/List), the usage chart and Updates. Right: Needs attention, Uptime, When players are online, Coming
// up, Recent activity and Shared with me. Every card is the prototype's shadcn-style card (`.hx-card`).

import { eventLabel, eventTone } from '@h0/core/activity';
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
import { Button, ConfirmDialog, EmptyState, Icon, type IconName, Skeleton, Spark, Tile, toast } from '@h0/ds';
import { useQueries } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { type CSSProperties, type ReactNode, useState } from 'react';
import { type ExtAttention, useAttention, useSharedOwners } from '@/api/extras';
import { type MinecraftStatus, useSelfServeQuota } from '@/api/h0rizon';
import { qk, useAccount, usePower, useServers } from '@/api/queries';
import { Announcements } from '@/shell/Announcements';
import { ServerIcon } from '@/shell/ServerIcon';
import { useBootLine, useMaxPlayers } from './cardFacts';
import { GroupDialogs, GroupMenu, sections, useGroupActions, useGroups } from './groups';
import { Card } from './HomeCard';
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
import { Block, type BlockId, LayoutProvider, useHomeLayout, Zone } from './layout';
import { MarketShelf, Spotlight } from './market';
import { openNewServer } from './NewServerDialog';
import { UpdatesSection, useFleetUpdates } from './sections';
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
/** bytes() without a trailing ".0" ("4 GiB", "10 GiB"), as the prototype writes limits. */
const short = (n: number) => bytes(n).replace(/\.0 /, ' ');

function pair(used: number | null, limit: number): string {
  if (used == null) return limit ? `— / ${short(limit)}` : '—';
  const a = bytes(used);
  if (!limit) return a;
  const b = short(limit);
  const ua = a.split(' ')[1];
  return ua && ua === b.split(' ')[1] ? `${a.split(' ')[0]} / ${b}` : `${a} / ${b}`;
}

/** "6.6" + "of 22 GiB" for a stat card when both share a unit, else "6.6 GiB" + "of 1.0 TiB". */
function ofLimit(used: number, limit: number): [string, string] {
  const a = bytes(used);
  if (!limit) return [a, 'no limit'];
  const b = short(limit);
  const [n, u] = a.split(' ');
  return u && u === b.split(' ')[1] ? [n ?? a, `of ${b}`] : [a, `of ${b}`];
}

/** A meter in the server page's metric colour (chart slot 1-5); amber over 85 % of memory, as in the prototype. */
function Meter({
  label,
  pct,
  text,
  c,
  warn,
}: {
  label: string;
  pct: number;
  text: string;
  c: number;
  warn?: boolean;
}) {
  const w = Math.max(0, Math.min(100, pct));
  return (
    <div style={{ '--mc': warn ? 'var(--warn)' : `var(--chart-${c})` } as CSSProperties}>
      <div className="hx-ml">
        <span>
          <i aria-hidden="true" />
          {label}
        </span>
        <b>{text}</b>
      </div>
      <span className="hx-prog" role="img" aria-label={`${label} ${text}`}>
        <i style={{ width: `${w}%` }} />
      </span>
    </div>
  );
}

/** The footer caption: uptime while running, else what the server is doing. */
function caption(s: ApiServer, r: Res, lastRan?: number): string {
  const st = describeStatus(s, (r?.state ?? null) as PowerState | null);
  if (serverStatus(s) === 'installing') return 'Setting up the server';
  if (r?.state === 'running') return `Up ${uptime(r.uptime)}`;
  if (st.label === 'Offline')
    return lastRan === 0
      ? 'Stopped recently'
      : lastRan
        ? `Stopped ${ago(new Date(lastRan).toISOString())}`
        : 'Stopped';
  return `${st.label}…`;
}

/** Start or Stop: Stop (confirmed) outlined, Start filled. `small` is the Home card's size. Nothing while locked or
 *  without permission; "Installing" with a spinner while the server installs. */
export function PowerButton({ s, r, small }: { s: ApiServer; r: Res; small?: boolean }) {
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
  if (small && serverStatus(s) === 'installing')
    return (
      <button type="button" className="hx-btn sm" disabled>
        <span className="hx-spin" aria-hidden="true" />
        Installing
      </button>
    );
  if (locked) return null;
  const confirm = (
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
  );
  if (running) {
    if (!can(s, 'control.stop')) return null;
    return small ? (
      <>
        <button
          type="button"
          className="hx-btn sm"
          disabled={power.isPending || r?.state === 'starting'}
          onClick={() => setConfirmStop(true)}
        >
          {power.isPending ? <span className="hx-spin" aria-hidden="true" /> : <Icon name="stop" size={14} />}
          Stop
        </button>
        {confirm}
      </>
    ) : (
      <>
        <Button
          icon="stop"
          busy={power.isPending}
          disabled={r?.state === 'starting'}
          onClick={() => setConfirmStop(true)}
        >
          Stop
        </Button>
        {confirm}
      </>
    );
  }
  if (!can(s, 'control.start')) return null;
  return small ? (
    <button type="button" className="hx-btn sm pri" disabled={power.isPending} onClick={() => run('start')}>
      {power.isPending ? <span className="hx-spin" aria-hidden="true" /> : <Icon name="play" size={14} />}
      Start
    </button>
  ) : (
    <Button variant="accent" icon="play" busy={power.isPending} onClick={() => run('start')}>
      Start
    </Button>
  );
}

/** Two lucide glyphs the design system's icon set has no match for: a terminal prompt and trend arrows. */
const GLYPHS = {
  term: <path d="m4 17 6-6-6-6M12 19h8" />,
  down: <path d="m22 17-8.5-8.5-5 5L2 7M16 17h6v-6" />,
  up: <path d="m22 7-8.5 8.5-5-5L2 17M16 7h6v6" />,
};
export function Glyph({ d, size = 16 }: { d: keyof typeof GLYPHS; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {GLYPHS[d]}
    </svg>
  );
}

type Tone = 'ok' | 'warn' | 'err' | 'info' | 'off';

/** The prototype's status colour: green running (amber at 85 % memory or more), grey offline, red failed, blue busy. */
function toneOf(s: ApiServer, r: Res): Tone {
  const st = describeStatus(s, (r?.state ?? null) as PowerState | null);
  if (st.tone === 'running') return memPct(s, r) >= 85 ? 'warn' : 'ok';
  if (st.tone === 'error') return 'err';
  if (st.tone === 'idle') return 'off';
  return 'info';
}

/** The status badge: Running (green dot), Offline (grey dot), or a spinner while it starts, stops or installs. */
function StatusBadge({ s, r }: { s: ApiServer; r: Res }) {
  const st = describeStatus(s, (r?.state ?? null) as PowerState | null);
  if (st.tone === 'running')
    return (
      <span className="hx-badge green">
        <span className="hx-dot" aria-hidden="true" />
        {st.label}
      </span>
    );
  if (st.tone === 'error') return <span className="hx-badge red">{st.label}</span>;
  if (st.tone === 'idle')
    return (
      <span className="hx-badge">
        <span className="hx-dot" style={{ color: 'var(--mute)' }} aria-hidden="true" />
        {st.label}
      </span>
    );
  return (
    <span className="hx-badge blue">
      <span className="hx-spin xs" aria-hidden="true" />
      {st.label}
    </span>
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
  const boot = useBootLine(s, r?.state === 'starting');
  const on = isOn(r);
  const pinged = !!mc?.reachable && on;
  // a starting server doesn't answer the ping yet: its slots come from server.properties (0 / 20). A stopped one
  // shows CPU, Memory and Disk instead, as the prototype.
  const slots = useMaxPlayers(s, on && !pinged);
  const players = pinged
    ? { n: mc?.players_online ?? 0, max: mc?.players_max ?? 0 }
    : slots
      ? { n: 0, max: slots }
      : null;
  const addr = address(s);
  const memLimit = memLimitOf(s, r);
  const diskLimit = s.limits.disk * MiB;
  const cpuOf = s.limits.cpu || 100;
  const mp = memPct(s, r);
  const cpu = (
    <Meter
      key="cpu"
      label="CPU"
      c={2}
      pct={on && r ? (r.cpu_absolute / cpuOf) * 100 : 0}
      text={`${on && r ? Math.round(r.cpu_absolute) : 0} %`}
    />
  );
  const mem = (
    <Meter
      key="mem"
      label="Memory"
      c={1}
      warn={on && mp >= 85}
      pct={on ? mp : 0}
      text={pair(on && r ? r.memory_bytes : null, memLimit)}
    />
  );
  // running: Players, CPU, Memory (as the prototype); otherwise CPU, Memory, Disk
  const meters =
    on && players
      ? [
          <Meter
            key="pl"
            label="Players"
            c={3}
            pct={players.max ? (players.n / players.max) * 100 : 0}
            text={`${players.n} / ${players.max}`}
          />,
          cpu,
          mem,
        ]
      : [
          cpu,
          mem,
          <Meter
            key="disk"
            label="Disk"
            c={5}
            pct={r && diskLimit ? (r.disk_bytes / diskLimit) * 100 : 0}
            text={r ? pair(r.disk_bytes, diskLimit) : pair(null, diskLimit)}
          />,
        ];
  return (
    <article className="hx-card hx-srv">
      <div className="hx-ch">
        <span className={`hx-av ${toneOf(s, r)}`}>
          <Tile name={s.name} hue={hue(s.name)} />
        </span>
        <div style={{ minWidth: 0 }}>
          <h3 className="hx-t">
            <Link to="/servers/$id" params={{ id: s.uuid_short }}>
              {s.name}
            </Link>
          </h3>
          <div className="hx-d">
            {serverTypeLabel(s.egg?.name)} · {s.node_name}
          </div>
        </div>
        <StatusBadge s={s} r={r} />
      </div>
      <div className="hx-meters">{meters}</div>
      <div className="hx-sf">
        <span className="cap" aria-live="polite">
          {boot ?? caption(s, r, lastRan)}
        </span>
        <Link
          to="/servers/$id"
          params={{ id: s.uuid_short }}
          className="hx-btn sm icon ghost"
          aria-label={`Open ${s.name} console`}
          title="Console"
        >
          <Glyph d="term" size={15} />
        </Link>
        {addr ? (
          <button
            type="button"
            className="hx-btn sm icon ghost"
            aria-label={`Copy ${s.name} address`}
            title={addr}
            onClick={() => copyAddress(addr)}
          >
            <Icon name="copy" size={16} />
          </button>
        ) : null}
        <PowerButton s={s} r={r} small />
      </div>
    </article>
  );
}

function ServerRow({ s, r, lastRan }: { s: ApiServer; r: Res; lastRan?: number }) {
  return (
    <div className="hx-row">
      <span className={`hx-av ${toneOf(s, r)}`}>
        <Tile name={s.name} hue={hue(s.name)} size={32} />
      </span>
      <span className="grow">
        <Link to="/servers/$id" params={{ id: s.uuid_short }}>
          {s.name}
        </Link>
        <small>
          {serverTypeLabel(s.egg?.name)} · {s.node_name} · {caption(s, r, lastRan)}
        </small>
      </span>
      <StatusBadge s={s} r={r} />
      <PowerButton s={s} r={r} small />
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
  /** where the row goes: the server (default) or its Content page */
  to?: 'content';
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

/** "started the server", "ran say hi", "made a backup": what an activity entry did, after the actor's name. */
function didWhat(event: string, data: unknown): string {
  const [, rest = event] = event.split(':', 2);
  const d = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  const str = (k: string) => (typeof d[k] === 'string' && d[k] ? (d[k] as string) : null);
  const power: Record<string, string> = {
    start: 'started the server',
    stop: 'stopped the server',
    restart: 'restarted the server',
    kill: 'killed the server',
  };
  if (rest.startsWith('power.')) return power[rest.slice(6)] ?? eventLabel(event).toLowerCase();
  if (rest === 'console.command') return str('command') ? `ran ${str('command')}` : 'sent a command';
  if (rest === 'backup.create') return str('name') ? `made a backup (${str('name')})` : 'made a backup';
  if (rest === 'backup.restore') return 'restored a backup';
  if (rest === 'file.write') return str('file') ? `edited ${str('file')?.split('/').pop()}` : 'edited a file';
  const l = eventLabel(event);
  return l.charAt(0).toLowerCase() + l.slice(1);
}

function AttentionCard({ list, byId }: { list: ApiServer[]; byId: Map<string, Res> }) {
  const local = attentionItems(list, byId);
  const ext = useAttention(list.length > 0);
  const ups = useFleetUpdates(list);
  const items = [...local, ...extAttentionItems(list, ext.data, local)].sort((a, b) =>
    a.tone === b.tone ? 0 : a.tone === 'bad' ? -1 : 1,
  );
  // waiting updates are one line, as in the prototype ("3 plugin updates ready", the names under it)
  const upFirst = ups[0]?.servers[0];
  if (ups.length && upFirst && !items.some((x) => x.key.endsWith('-updates')))
    items.push({
      key: 'fleet-updates',
      tone: 'warn',
      icon: 'plug',
      title: `${ups.length} ${ups.length === 1 ? 'update' : 'updates'} ready`,
      sub: ups.map((u) => u.name).join(', '),
      id: upFirst.uuid_short,
      to: 'content',
    });
  return (
    <Card
      title="Needs attention"
      label="Needs attention"
      action={items.length ? <span className="hx-badge sec">{items.length}</span> : null}
    >
      {items.length ? (
        <div className="hx-items">
          {items.map((a) => (
            <Link
              key={a.key}
              to={a.to === 'content' ? '/servers/$id/content' : '/servers/$id'}
              params={{ id: a.id }}
              className="hx-item"
            >
              <span className={`hx-ic ${a.tone === 'bad' ? 'red' : 'amber'}`}>
                <Icon name={a.icon} size={16} />
              </span>
              <span className="grow">
                <div className="t">{a.title}</div>
                <small>{a.sub}</small>
              </span>
              <span className="chev">
                <Icon name="chevr" size={16} />
              </span>
            </Link>
          ))}
        </div>
      ) : (
        <p className="hx-none" style={{ margin: '-4px -12px' }}>
          Nothing needs you.
        </p>
      )}
    </Card>
  );
}

function ActivityCard({ list }: { list: ApiServer[] }) {
  const activity = useServersActivity(list);
  return (
    <Card
      title="Recent activity"
      label="Recent activity"
      action={
        <Link to="/me" hash="set-activity">
          All
        </Link>
      }
    >
      {activity.pending && !activity.items.length ? (
        <Skeleton w="100%" h={48} />
      ) : !activity.items.length ? (
        <p className="hx-none" style={{ margin: '-4px -12px' }}>
          No recent activity.
        </p>
      ) : (
        <div className="hx-items">
          {activity.items.map((a) => {
            const market = marketSentence(a.event, a.data, a.user?.username);
            const tone = eventTone(a.event);
            const dot =
              tone === 'error' ? 'err' : /backup/.test(a.event) ? 'blue' : tone === 'running' ? 'ok' : 'off';
            return (
              <div key={`${a.server.uuid}-${a.created}-${a.event}`} className="hx-item">
                <span className={`hx-dot ${dot}`} aria-hidden="true" />
                <span className="grow">
                  <div>
                    {market ?? (
                      <>
                        <span className="t">{a.user?.username ?? 'Schedule'}</span> {didWhat(a.event, a.data)}
                      </>
                    )}
                  </div>
                  <small>{a.server.name}</small>
                </span>
                <time className="when" dateTime={a.created}>
                  {ago(a.created)}
                </time>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

function SharedCard({ list, byId }: { list: ApiServer[]; byId: Map<string, Res> }) {
  const shared = list.filter((s) => !s.is_owner);
  const owners = useSharedOwners(shared.length > 0).data;
  return shared.length ? (
    <Card title="Shared with me" label="Shared with me">
      <div className="hx-items">
        {shared.map((s) => (
          <Link key={s.uuid} to="/servers/$id" params={{ id: s.uuid_short }} className="hx-item">
            <span className={`hx-av ${toneOf(s, byId.get(s.uuid))}`}>
              <Tile name={s.name} hue={hue(s.name)} size={32} />
            </span>
            <span className="grow">
              <div className="t">{s.name}</div>
              <small>
                {owners?.[s.uuid] ? `by ${owners[s.uuid]?.username} · ` : ''}
                {permissionSummary(s.permissions)}
              </small>
            </span>
            <StatusBadge s={s} r={byId.get(s.uuid)} />
          </Link>
        ))}
      </div>
    </Card>
  ) : null;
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

/** One of the four stat cards, as the prototype: a colour key and label with a badge, the big number, a strong
 *  line and a muted line, then a picture (blocks or a sparkline) when there is one. */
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
  badge?: ReactNode;
  value: ReactNode;
  unit?: string;
  strong?: ReactNode;
  mute?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className={`hx-card hx-k${children ? ' pic' : ''}`} aria-label={label}>
      <div className="hx-ch">
        <div className="hx-d">
          <i style={{ background: c }} aria-hidden="true" />
          {label}
        </div>
        {badge ? <div className="hx-a">{badge}</div> : null}
        <div className="hx-big">
          {value}
          {unit ? <small> {unit}</small> : null}
        </div>
      </div>
      <div className="hx-kf">
        {strong ? <div className="strong">{strong}</div> : null}
        {mute ? <div className="mut">{mute}</div> : null}
      </div>
      {children}
    </section>
  );
}

/** A row of blocks, one per server or backup slot, each in its state's colour; a title on each for hover. */
function Blocks({ items, label }: { items: { tone: string; title: string }[]; label: string }) {
  return (
    <div className="hx-blocks" role="img" aria-label={label}>
      {items.map((b, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: fixed slots, never reordered
        <i key={i} className={b.tone || undefined} title={b.title} />
      ))}
    </div>
  );
}

export function HomePage() {
  const account = useAccount();
  const servers = useServers('', false);
  const navigate = useNavigate();
  const [filter, setFilter] = useState<Filter>('all');
  const [layout, setLayout] = useState<Layout>('cards');
  const groups = useGroups();
  const ga = useGroupActions();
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
  const nodeNames = [...new Set(list.map((s) => s.node_name))];
  const players = usePlayersNow(list, (s) => byId.get(s.uuid)?.state === 'running');
  const backups = useBackups(list);
  const day = usePlayersDay(list);
  const fleetDay = useFleetDay(list);
  const lastRan = useLastRunning(list);
  const name = account.data?.name_first || account.data?.username || '';
  const admin = account.data?.admin ?? false;
  const quota = useSelfServeQuota(!admin);
  const q = quota.data?.enabled ? quota.data : null;
  const canCreate = admin || (!!q && q.used < q.max_servers);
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
  const L = useHomeLayout(admin);
  const stats = list.length ? (
    <div className="hx-kpis">
      <Kpi
        label="Servers online"
        c="var(--ok)"
        badge={busy ? <span className="hx-badge blue">{`${busy} ${busyLabel}`}</span> : null}
        value={online}
        unit={`of ${list.length}`}
        strong={
          <span>
            {stopped.length
              ? `${stopped
                  .slice(0, 2)
                  .map((s) => s.name)
                  .join(', ')}${stopped.length > 2 ? ` and ${stopped.length - 2} more` : ''} stopped`
              : 'Every server is running'}
          </span>
        }
        mute={nodeNames.length === 1 ? `On ${nodeNames[0]}` : `On ${nodeNames.length} nodes`}
      >
        <Blocks
          label={`${online} of ${list.length} servers online`}
          items={list.map((s) => {
            const r = byId.get(s.uuid);
            const st = describeStatus(s, (r?.state ?? null) as PowerState | null);
            return { tone: toneOf(s, r), title: `${s.name}: ${st.label.toLowerCase()}` };
          })}
        />
      </Kpi>
      {players.known ? (
        <Kpi
          label="Players now"
          c="var(--chart-3)"
          badge={
            day?.trend != null ? (
              <span className="hx-badge">
                <Glyph d={day.trend >= 0 ? 'up' : 'down'} size={12} />
                {`${day.trend >= 0 ? '+' : '−'}${Math.abs(day.trend)} %`}
              </span>
            ) : null
          }
          value={players.total}
          strong={
            <>
              <span>
                {day?.peak != null && day.peakAt
                  ? `Peak ${day.peak} at ${day.peakAt}`
                  : `On ${online} running ${online === 1 ? 'server' : 'servers'}`}
              </span>
              <Icon name="users" size={14} />
            </>
          }
          mute="Across all servers, last 24 h"
        >
          {day ? (
            <div className="hx-spark">
              <div className="sp">
                <Spark values={day.spark} c={3} />
              </div>
            </div>
          ) : null}
        </Kpi>
      ) : null}
      <Kpi
        label="Memory"
        c="var(--chart-1)"
        badge={
          memLimit ? (
            <span className={`hx-badge${hot ? ' amber' : ''}`}>
              {Math.round((memUsed / memLimit) * 100)} %
            </span>
          ) : null
        }
        value={ofLimit(memUsed, memLimit)[0]}
        unit={ofLimit(memUsed, memLimit)[1]}
        strong={
          fullest ? (
            <span>
              {fullest.s.name} at{' '}
              <span className={fullest.pct > 90 ? 'wn' : undefined}>{Math.round(fullest.pct)} %</span>
            </span>
          ) : (
            <span>Nothing running</span>
          )
        }
        mute={fullest ? 'The fullest of the servers' : undefined}
      >
        {fleetDay?.mem ? (
          <div className="hx-spark">
            <div className="sp">
              <Spark values={fleetDay.mem} c={1} />
            </div>
          </div>
        ) : (
          <div className="hx-bar">
            <i style={{ width: `${memLimit ? Math.min(100, (memUsed / memLimit) * 100) : 0}%` }} />
          </div>
        )}
      </Kpi>
      {backups.loaded ? (
        <Kpi
          label="Backups"
          c="var(--chart-4)"
          badge={
            backups.failed ? (
              <span className="hx-badge red">
                <Icon name="x" size={12} />
                Failed
              </span>
            ) : backups.limit && backups.count >= backups.limit * 0.9 ? (
              <span className="hx-badge amber">{`${backups.count} / ${backups.limit}`}</span>
            ) : backups.count ? (
              <span className="hx-badge green">
                <Icon name="check" size={12} />
                OK
              </span>
            ) : null
          }
          value={backups.count}
          strong={
            <span>{`${bytes(backups.size)}${backups.latest ? ` · last at ${shortWhen(backups.latest.created)}` : ''}`}</span>
          }
          mute={
            backups.limit
              ? backups.count >= backups.limit
                ? 'Every slot is used'
                : `${backups.limit - backups.count} of ${backups.limit} slots free`
              : 'No backup limit'
          }
        >
          {backups.limit || backups.count ? (
            <Blocks
              label={
                backups.limit
                  ? `${backups.count} of ${backups.limit} backup slots used`
                  : `${backups.count} backups`
              }
              items={Array.from({ length: Math.min(40, backups.limit || backups.count) }, (_, k) => ({
                tone: k < backups.count ? 'bk' : '',
                title: k < backups.count ? `Backup ${k + 1}` : 'Free slot',
              }))}
            />
          ) : null}
        </Kpi>
      ) : null}
      {players.known && backups.loaded ? null : (
        <Kpi
          label="Disk"
          c="var(--chart-5)"
          badge={
            diskLimit ? <span className="hx-badge">{Math.round((diskUsed / diskLimit) * 100)} %</span> : null
          }
          value={ofLimit(diskUsed, diskLimit)[0]}
          unit={ofLimit(diskUsed, diskLimit)[1]}
          strong={<span>Across all servers</span>}
        >
          <div className="hx-bar">
            <i
              style={{
                width: `${diskLimit ? Math.min(100, (diskUsed / diskLimit) * 100) : 0}%`,
                background: 'var(--chart-5)',
              }}
            />
          </div>
        </Kpi>
      )}
      {!players.known && !backups.loaded ? (
        <Kpi label="Nodes" c="var(--mute)" value={nodeNames.length} unit="in use" />
      ) : null}
    </div>
  ) : null;
  const serversBlock = (
    <div>
      {hot ? (
        <div className="hx-alert" role="status">
          <Icon name="gauge" size={18} />
          <b>{`${hot.s.name} is using ${Math.round(hot.pct)} % of its memory`}</b>
          <small>It may lag when more players join. Add memory or restart it at a quiet time.</small>
          {admin ? (
            <Link to="/manage/servers/$id" params={{ id: hot.s.uuid }} className="hx-btn sm">
              Add memory
            </Link>
          ) : (
            <Link to="/servers/$id" params={{ id: hot.s.uuid_short }} className="hx-btn sm">
              Open server
            </Link>
          )}
        </div>
      ) : null}

      <div className="hx-sbar">
        <h2>Your servers</h2>
        {list.length ? (
          <div className="hx-tabs" role="radiogroup" aria-label="Filter servers">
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
                onClick={() => setFilter(v)}
              >
                {v === 'all' ? null : (
                  <span className={`hx-dot ${v === 'running' ? 'on' : 'off'}`} aria-hidden="true" />
                )}
                {label} <span className="n">{n}</span>
              </button>
            ))}
          </div>
        ) : null}
        <span className="grow" />
        {list.length > 1 ? (
          <button type="button" className="hx-btn sm ghost" onClick={() => ga.setEdit('new')}>
            <Icon name="plus" size={14} />
            New group
          </button>
        ) : null}
        {list.length ? (
          <div className="hx-toggle" role="radiogroup" aria-label="Layout">
            {(
              [
                ['cards', 'Cards'],
                ['list', 'List'],
              ] as const
            ).map(([v, label]) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={layout === v}
                onClick={() => setLayout(v)}
              >
                {label}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {servers.isPending ? (
        <div className="hx-scards" aria-busy="true">
          {[0, 1].map((i) => (
            <div key={i} className="hx-card" style={{ padding: 22, gap: 12 }}>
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
            : canCreate
              ? 'Make one with New server. It shows up here right away.'
              : 'Ask an administrator to give you a server, or to add you to one.'}
        </EmptyState>
      ) : shown.length === 0 ? (
        <p className="hx-none">{filter === 'running' ? 'No servers running.' : 'Every server is running.'}</p>
      ) : (
        sections(groups.data ?? [], shown).map(({ group, servers: inIt }, k, all) => (
          <section
            key={group?.uuid ?? 'rest'}
            aria-label={group?.name ?? (all.length > 1 ? 'Other servers' : undefined)}
            style={k ? { marginTop: 22 } : undefined}
          >
            {all.length > 1 ? (
              <div className="hx-sbar">
                <h2>{group?.name ?? 'Other servers'}</h2>
                <span className="hx-badge sec">{inIt.length}</span>
                <span className="grow" />
                {group ? (
                  <GroupMenu g={group} onEdit={() => ga.setEdit(group)} onDelete={() => ga.setDel(group)} />
                ) : null}
              </div>
            ) : null}
            {!inIt.length ? (
              <p className="hx-none">
                {group?.server_order.length ? 'None of them match this filter.' : 'No servers in it yet.'}
              </p>
            ) : layout === 'cards' ? (
              <div key={`cards-${filter}-${group?.uuid ?? 'rest'}`} className="hx-scards h0-in-up">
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
              <div key={`list-${filter}-${group?.uuid ?? 'rest'}`} className="hx-card hx-list h0-in-up">
                {inIt.map((s) => (
                  <ServerRow key={s.uuid} s={s} r={byId.get(s.uuid)} lastRan={lastRan.get(s.uuid)} />
                ))}
              </div>
            )}
          </section>
        ))
      )}
    </div>
  );
  const newServer = () =>
    admin ? void navigate({ to: '/manage/servers', search: { create: '1' } as never }) : openNewServer();

  return (
    <div className="hm">
      <div className="hx-head">
        <h1>
          {greeting()}
          {name ? `, ${name}` : ''}
        </h1>
        {L.editing ? (
          <>
            <button
              type="button"
              className="hx-btn"
              aria-label="Reset layout"
              disabled={L.isDefault}
              onClick={L.reset}
            >
              <Icon name="refresh" size={16} />
              <span className="lbx">Reset layout</span>
            </button>
            <button type="button" className="hx-btn" onClick={() => L.setEditing(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="hx-btn pri"
              disabled={L.saving || !L.changed}
              aria-label="Save layout for everyone"
              onClick={L.save}
            >
              {L.saving ? <span className="hx-spin" aria-hidden="true" /> : <Icon name="check" size={16} />}
              Save
            </button>
          </>
        ) : (
          <>
            {admin ? (
              <button
                type="button"
                className="hx-btn ghost"
                aria-label="Customize"
                disabled={!L.ready}
                onClick={() => L.setEditing(true)}
              >
                <Icon name="edit" size={16} />
                <span className="lbx">Customize</span>
              </button>
            ) : null}
            <Link className="hx-btn" to="/market" aria-label="Marketplace">
              <Icon name="store" size={16} />
              <span className="lbx">Marketplace</span>
            </Link>
          </>
        )}
        {canCreate && !L.editing ? (
          <button type="button" className="hx-btn pri" aria-label="New server" onClick={newServer}>
            <Icon name="plus" size={16} />
            <span className="lbx">New server</span>
          </button>
        ) : null}
      </div>

      <div className="hx-ann">
        <Announcements />
      </div>

      {L.editing ? (
        <p className="hx-edit-hint" role="status">
          {L.error
            ? `Couldn’t save the layout: ${L.error}`
            : 'Drag a section, or use its arrows, to reorder Home. Wide, Main and Side choose where it sits, and Hide takes it off Home. Save sets this Home for everyone.'}
        </p>
      ) : null}

      <LayoutProvider value={L.ctx}>
        <Zone zone="wide" className="hx-wide">
          {L.layout.wide.map((slot) =>
            slot === 'columns' ? (
              <div key="columns" className="hx-main">
                <Zone zone="main" className="hx-col">
                  {L.layout.main.map((id) => (
                    <Block key={id} id={id}>
                      {block(id)}
                    </Block>
                  ))}
                </Zone>
                <Zone zone="side" className="hx-side">
                  {L.layout.side.map((id) => (
                    <Block key={id} id={id}>
                      {block(id)}
                    </Block>
                  ))}
                </Zone>
              </div>
            ) : (
              <Block key={slot} id={slot}>
                {block(slot)}
              </Block>
            ),
          )}
        </Zone>
      </LayoutProvider>
      <GroupDialogs list={list} a={ga} />
    </div>
  );

  function block(id: BlockId): ReactNode {
    switch (id) {
      case 'stats':
        return stats;
      case 'servers':
        return serversBlock;
      case 'usage':
        return list.length ? <PlayersMemoryCard list={list} /> : null;
      case 'spotlight':
        return <Spotlight list={list} />;
      case 'updates':
        return <UpdatesSection list={list} />;
      case 'shelf':
        return <MarketShelf list={list} />;
      case 'attention':
        return <AttentionCard list={list} byId={byId} />;
      case 'uptime':
        return list.length ? <UptimeAll list={list} /> : null;
      case 'heat':
        return list.length ? <WhenOnlineAll list={list} /> : null;
      case 'coming':
        return list.length ? <ComingUp list={list} /> : null;
      case 'activity':
        return <ActivityCard list={list} />;
      case 'shared':
        return <SharedCard list={list} byId={byId} />;
    }
  }
}
