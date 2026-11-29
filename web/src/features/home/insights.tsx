// Home sections from the HomeOverview preview that combine every server: players now, backups, "Players and
// memory" (all servers), Uptime, When players are online and Coming up. Data per server: the extension's
// minecraft/status and players/history, Calagopus resources/history, backups and schedules [Verified: openapi 1.2.9].
import { api, unwrap } from '@h0/core/api/client';
import type { ApiServer } from '@h0/core/api/types';
import { bytes } from '@h0/core/format';
import { bucketPlayers } from '@h0/core/minecraft/playerHistory';
import { can } from '@h0/core/permissions';
import { backupKeeps } from '@h0/core/schedules/keeps';
import type { Step } from '@h0/core/schedules/model';
import { nextCronRun } from '@h0/core/schedules/next';
import { EmptyState, Icon, Skeleton, TimeSeries } from '@h0/ds';
import { useQueries } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { type CSSProperties, Fragment, useState } from 'react';
import { type MinecraftStatus, mcStatusQuery } from '@/api/h0rizon';
import { axisLabels, blankPoints, type HistPoint, runningShare, weekHeat } from '@/features/server/history';
import { historyQuery, playersQuery } from '@/features/server/queries';
import { Card } from './HomeCard';

const MiB = 1024 * 1024;

/** Live players per server (running servers only); null = extension missing. */
export function usePlayersNow(list: ApiServer[], running: (s: ApiServer) => boolean) {
  const q = useQueries({ queries: list.map((s) => mcStatusQuery(s.uuid_short, running(s))) });
  const byId = new Map<string, MinecraftStatus | null | undefined>(list.map((s, i) => [s.uuid, q[i]?.data]));
  const known = q.some((x) => x.data);
  const total = q.reduce((a, x) => a + (x.data?.reachable ? (x.data.players_online ?? 0) : 0), 0);
  return { byId, known, total };
}

type Backup = { is_successful: boolean; bytes: number; created: string; completed?: string | null };

/** Backups across servers: count, size, the latest, and whether the latest of each server succeeded. */
export function useBackups(list: ApiServer[]) {
  const q = useQueries({
    queries: list.map((s) => ({
      queryKey: ['server', s.uuid_short, 'backups', 'home'],
      queryFn: () =>
        unwrap(
          api.GET('/api/client/servers/{server}/backups', {
            params: { path: { server: s.uuid_short }, query: { page: 1, per_page: 100, ungrouped: false } },
          }),
        ).then((d) => d.backups.data as Backup[]),
      enabled: can(s, 'backups.read') && !s.is_suspended,
      staleTime: 5 * 60_000,
      retry: false,
    })),
  });
  const all = q.flatMap((x) => x.data ?? []);
  const loaded = q.some((x) => x.data);
  const latest = all.reduce<Backup | null>((a, b) => (!a || b.created > a.created ? b : a), null);
  const failed = q.some((x) => {
    const d = x.data ?? [];
    const last = d.reduce<Backup | null>((a, b) => (!a || b.created > a.created ? b : a), null);
    return last != null && !last.is_successful && last.completed != null;
  });
  const limit = list.reduce((a, s) => a + (s.feature_limits?.backups ?? 0), 0);
  return { loaded, count: all.length, size: all.reduce((a, b) => a + b.bytes, 0), latest, failed, limit };
}

const RANGES = [
  { id: '1h', label: 'Last hour', seconds: 3_600 },
  { id: '24h', label: '24 hours', seconds: 86_400 },
  { id: '7d', label: '7 days', seconds: 604_800 },
] as const;
const POINTS = 96;

/** Adds per-slice values across servers; a slice with no server reporting stays null (gap). */
function addUp(rows: (number | null)[][], n: number): (number | null)[] {
  return Array.from({ length: n }, (_, i) => {
    let any = false;
    let t = 0;
    for (const r of rows) {
      const v = r[i];
      if (v != null) {
        any = true;
        t += v;
      }
    }
    return any ? t : null;
  });
}

export function PlayersMemoryCard({ list }: { list: ApiServer[] }) {
  const [range, setRange] = useState<(typeof RANGES)[number]['id']>('24h');
  const [hidden, setHidden] = useState<Record<string, boolean>>({});
  const r = RANGES.find((x) => x.id === range) ?? RANGES[1];
  const hist = useQueries({
    queries: list.map((s) => historyQuery(s.uuid_short, r.seconds, POINTS, !s.is_suspended)),
  });
  const pl = useQueries({
    queries: list.map((s) => playersQuery(s.uuid_short, r.seconds, POINTS, !s.is_suspended)),
  });
  const found = hist.find((h) => h.data?.points.length)?.data;
  const pending = hist.some((h) => h.isPending) && !found;
  // no history anywhere: draw the range as 0 (owner, 2026-11-17)
  const now = Date.now();
  const base = found ?? {
    start: now - r.seconds * 1000,
    end: now,
    points: blankPoints(now - r.seconds * 1000, now, POINTS),
  };
  const starts = base ? base.points.map((p) => new Date(p.start).getTime()) : [];
  const n = starts.length;
  const memLimit = list.reduce((a, s) => a + s.limits.memory * MiB, 0);
  const memBytes = addUp(
    hist.map((h) =>
      (h.data?.points ?? []).map((p) =>
        p.states && p.states.running + p.states.starting === 0 ? null : (p.memory_average_bytes ?? null),
      ),
    ),
    n,
  );
  const players = addUp(
    pl.map((q) =>
      q.data
        ? bucketPlayers(
            q.data.map((p) => ({ t: new Date(p.start).getTime(), n: p.players, max: p.max_players })),
            starts,
          )
        : [],
    ),
    n,
  );
  const slots = Math.max(1, ...players.map((v) => v ?? 0));
  const memPct = memBytes.map((v) => (v == null || !memLimit ? null : (v / memLimit) * 100));
  // CPU: the average across the servers that report a slice (each server's own %), like the server page's CPU line
  const cpuRows = hist.map((h) =>
    (h.data?.points ?? []).map((p) =>
      p.states && p.states.running + p.states.starting === 0 ? null : (p.cpu_average ?? null),
    ),
  );
  const cpu = Array.from({ length: n }, (_, i) => {
    const vs = cpuRows.map((r) => r[i]).filter((v): v is number => v != null);
    return vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null;
  });
  const cpuSeen = cpu.filter((v): v is number => v != null);
  const cpuAvg = cpuSeen.length ? cpuSeen.reduce((a, b) => a + b, 0) / cpuSeen.length : null;
  const peak = players.some((v) => v != null) ? Math.max(...players.map((v) => v ?? 0)) : null;
  const memPeak = memBytes.some((v) => v != null) ? Math.max(...memBytes.map((v) => v ?? 0)) : null;
  let run = 0;
  let all = 0;
  for (const h of hist)
    for (const p of h.data?.points ?? []) {
      const s = p.states;
      if (!s) continue;
      run += s.running;
      all += s.running + s.offline + s.starting + s.stopping;
    }
  const online = all ? run / all : null;
  // the server page's colours: Memory blue (chart-1), CPU orange (chart-2), Players green dashed (chart-3)
  const series = [
    {
      key: 'mem',
      name: 'Memory',
      c: 1,
      values: memPct,
      kind: 'area' as const,
      fill: 1,
      // scaled to its own peak (like the prototype), so a fleet at 30 % still reads as a shape; the tooltip says the %
      max: Math.min(100, Math.max(10, ...memPct.map((v) => v ?? 0)) * 1.3),
      fmt: (v: number) => `Memory ${Math.round(v)} %`,
    },
    {
      key: 'cpu',
      name: 'CPU',
      c: 2,
      values: cpu,
      kind: 'area' as const,
      fill: 1,
      max: Math.max(100, ...cpuSeen),
      fmt: (v: number) => `CPU ${Math.round(v)} %`,
    },
    {
      key: 'pl',
      name: 'Players',
      c: 3,
      values: players,
      kind: 'dash' as const,
      max: Math.ceil(slots * 1.1),
      fmt: (v: number) => `${Math.round(v)} players`,
    },
  ];
  const visible = series.filter((x) => !hidden[x.key]);
  const times = starts.map((t) =>
    new Date(t).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }),
  );
  const said = { '1h': 'last hour', '24h': 'last 24 hours', '7d': 'last 7 days' }[range];
  return (
    <Card
      title="Usage and players"
      label="Usage and players"
      desc={`All servers, ${said}`}
      action={
        <div className="hx-toggle" role="radiogroup" aria-label="Range">
          {RANGES.map((x) => (
            <button
              key={x.id}
              type="button"
              role="radio"
              aria-checked={range === x.id}
              onClick={() => setRange(x.id)}
            >
              {x.label}
            </button>
          ))}
        </div>
      }
    >
      <div className="hx-figs">
        <div>
          <span className="hx-d">Player peak</span>
          <b>{peak ?? '—'}</b>
        </div>
        <div>
          <span className="hx-d">Memory peak</span>
          <b>{memPeak == null ? '—' : bytes(memPeak)}</b>
        </div>
        <div>
          <span className="hx-d">CPU average</span>
          <b>{cpuAvg == null ? '—' : `${Math.round(cpuAvg)} %`}</b>
        </div>
        <div>
          <span className="hx-d">Online</span>
          <b>{online == null ? '—' : `${Math.round(online * 100)} %`}</b>
        </div>
        <div className="hx-chips">
          {series.map((x) => (
            <button
              key={x.key}
              type="button"
              aria-pressed={!hidden[x.key]}
              style={{ '--mc': `var(--chart-${x.c})` } as CSSProperties}
              onClick={() => setHidden((h) => ({ ...h, [x.key]: !h[x.key] }))}
            >
              <i className={x.kind === 'dash' ? 'dash' : undefined} aria-hidden="true" />
              {x.name}
            </button>
          ))}
        </div>
      </div>
      {pending ? (
        <Skeleton w="100%" h={200} />
      ) : visible.length ? (
        <TimeSeries
          height={200}
          label={`Memory, CPU and players across all servers, ${said}`}
          series={visible}
          labels={axisLabels(base.start, base.end)}
          times={times}
        />
      ) : (
        <EmptyState icon="gauge" small title="Every series is hidden" />
      )}
    </Card>
  );
}

type Day = 'up' | 'part' | 'down' | null;

/** Uptime across all servers, one bar per day (as the prototype): green when every sampled server ran all day,
 *  amber when one restarted or stopped for part of it, red when none ran, grey with no history. */
export function UptimeAll({ list }: { list: ApiServer[] }) {
  const q = useQueries({
    queries: list.map((s) => historyQuery(s.uuid_short, 30 * 86_400, 30, !s.is_suspended)),
  });
  const per = q.map((h) => h.data?.points ?? []);
  const sampled = per
    .flat()
    .map(runningShare)
    .filter((v): v is number => v != null);
  const days: Day[] = Array.from({ length: 30 }, (_, i) => {
    const shares = per
      .map((pts) => (pts[i] ? runningShare(pts[i] as HistPoint) : null))
      .filter((v): v is number => v != null);
    if (!shares.length) return null;
    const low = Math.min(...shares);
    return low >= 0.99 ? 'up' : shares.some((v) => v > 0) ? 'part' : 'down';
  });
  const share = sampled.length ? sampled.reduce((a, b) => a + b, 0) / sampled.length : 0;
  const pending = q.some((h) => h.isPending) && !sampled.length;
  const word = { up: 'online all day', part: 'restarted or stopped for a while', down: 'offline' };
  return (
    <Card
      title="Uptime"
      label="Uptime"
      desc={
        sampled.length
          ? `Last 30 days · ${(share * 100).toFixed(1)} %`
          : pending
            ? 'Last 30 days'
            : 'No history yet'
      }
    >
      {pending ? (
        <Skeleton w="100%" h={30} />
      ) : (
        <>
          <div
            className="hx-uptime"
            role="img"
            aria-label={
              sampled.length
                ? `Uptime across all servers, last 30 days: ${(share * 100).toFixed(1)} %`
                : 'Uptime across all servers: no history yet'
            }
          >
            {days.map((d, k) => (
              <i
                // biome-ignore lint/suspicious/noArrayIndexKey: one bar per day, fixed
                key={k}
                className={d === 'part' ? 'r' : d === 'down' ? 'd' : d == null ? 'n' : undefined}
                title={`${30 - k} ${30 - k === 1 ? 'day' : 'days'} ago: ${d ? word[d] : 'no history'}`}
              />
            ))}
          </div>
          {sampled.length ? (
            <div className="hx-legend" aria-hidden="true">
              <span>
                <i style={{ background: 'var(--ok)' }} />
                Online
              </span>
              <span>
                <i style={{ background: 'var(--warn)' }} />
                Restarted
              </span>
              {days.includes('down') ? (
                <span>
                  <i style={{ background: 'var(--bad)' }} />
                  Offline
                </span>
              ) : null}
            </div>
          ) : null}
        </>
      )}
    </Card>
  );
}

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const WEEKDAYS_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const HOURS = ['00', '', '', '06', '', '', '12', '', '', '18', '', ''];

export function WhenOnlineAll({ list }: { list: ApiServer[] }) {
  const q = useQueries({
    queries: list.map((s) => playersQuery(s.uuid_short, 7 * 86_400, 7 * 24, !s.is_suspended)),
  });
  const samples: [number, number][] = q.flatMap((x) =>
    (x.data ?? []).map((p): [number, number] => [new Date(p.start).getTime(), p.players]),
  );
  const rows = weekHeat(samples) ?? Array.from({ length: 7 }, () => new Array<number>(12).fill(0));
  const top = Math.max(1, ...rows.flat());
  return (
    <Card title="When players are online" label="When players are online" desc="Average over the last week">
      <div className="hx-heat" role="img" aria-label="Players by weekday and hour, all servers">
        {rows.map((row, r) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: seven fixed weekdays
          <Fragment key={r}>
            <span>{WEEKDAYS[r]}</span>
            {row.map((v, c) => (
              <i
                // biome-ignore lint/suspicious/noArrayIndexKey: twelve fixed 2-hour slots
                key={c}
                style={{ opacity: Math.max(0.08, Math.min(1, v / top)) }}
                title={`${WEEKDAYS_LONG[r]} ${String(c * 2).padStart(2, '0')}:00 · ${Math.round(v * 10) / 10} players on average`}
              />
            ))}
          </Fragment>
        ))}
        <span />
        {HOURS.map((t, k) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed hour labels
          <span key={k} className="h">
            {t}
          </span>
        ))}
      </div>
    </Card>
  );
}

type Schedule = {
  uuid: string;
  name: string;
  enabled: boolean;
  triggers: { type: string; schedule?: string }[];
};

export function ComingUp({ list }: { list: ApiServer[] }) {
  const q = useQueries({
    queries: list.map((s) => ({
      queryKey: ['server', s.uuid_short, 'schedules', 'home'],
      queryFn: () =>
        unwrap(
          api.GET('/api/client/servers/{server}/schedules', {
            params: { path: { server: s.uuid_short }, query: { page: 1, per_page: 50 } },
          }),
        ).then((d) => d.schedules.data as Schedule[]),
      enabled: can(s, 'schedules.read') && !s.is_suspended,
      staleTime: 5 * 60_000,
      retry: false,
    })),
  });
  const now = new Date();
  const runs = list
    .flatMap((s, i) =>
      (q[i]?.data ?? [])
        .filter((x) => x.enabled)
        .map((x) => {
          const next = x.triggers
            .map((t) => (t.type === 'cron' && t.schedule ? nextCronRun(t.schedule, now) : null))
            .filter((d): d is Date => d != null)
            .sort((a, b) => a.getTime() - b.getTime())[0];
          return next ? { name: x.name, server: s, uuid: x.uuid, next } : null;
        }),
    )
    .filter((x): x is NonNullable<typeof x> => x != null);
  // the same schedule on several servers at the same time is one row ("skyblock, survival-smp")
  const grouped = new Map<
    string,
    { key: string; name: string; servers: ApiServer[]; uuids: string[]; next: Date }
  >();
  for (const r of runs) {
    const k = `${r.name}|${r.next.getTime()}`;
    const g = grouped.get(k);
    if (g) {
      g.servers.push(r.server);
      g.uuids.push(r.uuid);
    } else grouped.set(k, { key: k, name: r.name, servers: [r.server], uuids: [r.uuid], next: r.next });
  }
  const items = [...grouped.values()].sort((a, b) => a.next.getTime() - b.next.getTime()).slice(0, 3);
  // "· keeps 3": the steps of the shown runs only (backup retention, packages/core schedules/keeps)
  const pairs = items.flatMap((x) => x.servers.map((v, k) => ({ s: v, uuid: x.uuids[k] ?? '' })));
  const steps = useQueries({
    queries: pairs.map(({ s, uuid }) => ({
      queryKey: ['server', s.uuid_short, 'schedules', uuid, 'steps'],
      queryFn: () =>
        unwrap(
          api.GET('/api/client/servers/{server}/schedules/{schedule}/steps', {
            params: { path: { server: s.uuid_short, schedule: uuid } },
          }),
        ).then((d) => d.schedule_steps as Step[]),
      staleTime: 5 * 60_000,
      retry: false,
    })),
  });
  const keepsOf = (x: (typeof items)[number]) => {
    const all = x.servers.map((v, k) => {
      const i = pairs.findIndex((p) => p.s === v && p.uuid === x.uuids[k]);
      const st = steps[i]?.data;
      return st ? backupKeeps(st, v.feature_limits?.backups ?? 0) : null;
    });
    return all.length && all.every((n) => n != null && n === all[0]) ? all[0] : null;
  };
  if (!items.length) return null;
  const tomorrow = new Date(now.getTime() + 86_400_000);
  const when = (d: Date) => {
    const hm = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false });
    if (d.toDateString() === now.toDateString()) return `Today ${hm}`;
    if (d.toDateString() === tomorrow.toDateString()) return `Tomorrow ${hm}`;
    return `${d.toLocaleDateString(undefined, { weekday: 'short' })} ${hm}`;
  };
  const first = items[0]?.servers[0];
  return (
    <Card
      title="Coming up"
      label="Coming up"
      action={
        first ? (
          <Link to="/servers/$id/schedules" params={{ id: first.uuid_short }}>
            Schedules
          </Link>
        ) : null
      }
    >
      <div className="hx-items">
        {items.map((x) => (
          <div key={x.key} className="hx-item">
            <span className="hx-ic blue" aria-hidden="true">
              <Icon name="clock" size={16} />
            </span>
            <span className="grow">
              <div className="t">{x.name}</div>
              <small>
                {x.servers.map((v) => v.name).join(', ')}
                {keepsOf(x) != null ? ` · keeps ${keepsOf(x)}` : ''}
              </small>
            </span>
            <time className="when m" dateTime={x.next.toISOString()}>
              {when(x.next)}
            </time>
          </div>
        ))}
      </div>
    </Card>
  );
}

/** Players across all servers over the last 48 h (96 slices a day): today's line, peak, and the change vs. yesterday. */
export function usePlayersDay(list: ApiServer[]) {
  const q = useQueries({
    queries: list.map((s) => playersQuery(s.uuid_short, 2 * 86_400, 2 * POINTS, !s.is_suspended)),
  });
  const rows = q.map((x) => x.data ?? null);
  if (!rows.some((r) => r?.length)) return null;
  const n = 2 * POINTS;
  const total: (number | null)[] = Array.from({ length: n }, (_, i) => {
    let any = false;
    let t = 0;
    for (const r of rows) {
      const p = r?.[i];
      if (p) {
        any = true;
        t += p.players;
      }
    }
    return any ? t : null;
  });
  const startOf = (i: number) => rows.find((r) => r?.[i])?.[i]?.start;
  const today = total.slice(POINTS);
  let peak = -1;
  let peakAt: string | undefined;
  today.forEach((v, i) => {
    if (v != null && v > peak) {
      peak = v;
      peakAt = startOf(POINTS + i);
    }
  });
  let lastI = -1;
  for (let i = today.length - 1; i >= 0; i--)
    if (today[i] != null) {
      lastI = i;
      break;
    }
  const now = lastI >= 0 ? (today[lastI] as number) : null;
  const before = lastI >= 0 ? total[lastI] : null;
  const trend =
    now != null && before != null && before > 0 ? Math.round(((now - before) / before) * 100) : null;
  return {
    spark: today.map((v) => v ?? 0),
    peak: peak >= 0 ? peak : null,
    peakAt: peakAt
      ? new Date(peakAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false })
      : null,
    trend,
  };
}

/** Today across servers (24 hourly slices): the uptime strip (up when every sampled server ran the whole hour) and
 *  the memory in use (sum of the running servers' averages), for the Memory card's line. */
export function useFleetDay(list: ApiServer[]) {
  const q = useQueries({ queries: list.map((s) => historyQuery(s.uuid_short, 86_400, 24, !s.is_suspended)) });
  const per = q.map((h) => h.data?.points ?? []);
  const states: Day[] = Array.from({ length: 24 }, (_, i) => {
    const shares = per
      .map((pts) => (pts[i] ? runningShare(pts[i] as HistPoint) : null))
      .filter((v): v is number => v != null);
    if (!shares.length) return null;
    return Math.min(...shares) >= 0.99 ? 'up' : shares.some((v) => v > 0) ? 'part' : 'down';
  });
  const mem = Array.from({ length: 24 }, (_, i) =>
    per.reduce((a, pts) => {
      const p = pts[i];
      return (
        a +
        (p && !(p.states && p.states.running + p.states.starting === 0) ? (p.memory_average_bytes ?? 0) : 0)
      );
    }, 0),
  );
  return states.some((x) => x) ? { states, mem: mem.some((v) => v > 0) ? mem : null } : null;
}

/**
 * When each server last ran, for "Stopped 3 days ago": the end of its last running slice, from hourly history for
 * the last day (same query as the fleet strip) and daily history before that. A server that ran in the current
 * hour gets `0` (caption "Stopped recently": the exact minute isn't known).
 */
export function useLastRunning(list: ApiServer[]) {
  const daily = useQueries({
    queries: list.map((s) => historyQuery(s.uuid_short, 30 * 86_400, 30, !s.is_suspended)),
  });
  const hourly = useQueries({
    queries: list.map((s) => historyQuery(s.uuid_short, 86_400, 24, !s.is_suspended)),
  });
  const lastEnd = (d: { start: number; end: number; points: HistPoint[] } | undefined) => {
    if (!d) return null;
    const step = (d.end - d.start) / Math.max(1, d.points.length);
    for (let k = d.points.length - 1; k >= 0; k--) {
      const p = d.points[k] as HistPoint;
      if ((p.states?.running ?? 0) > 0)
        return { end: new Date(p.start).getTime() + step, current: k === d.points.length - 1 };
    }
    return null;
  };
  const out = new Map<string, number>();
  list.forEach((s, i) => {
    const h = lastEnd(hourly[i]?.data);
    if (h) {
      out.set(s.uuid, h.current ? 0 : h.end);
      return;
    }
    const d = lastEnd(daily[i]?.data);
    if (d) out.set(s.uuid, d.end);
  });
  return out;
}

type ServerEvent = {
  event: string;
  created: string;
  data?: unknown;
  user?: { username: string } | null;
  server: ApiServer;
};

/** The latest activity across your servers (3 per server, newest first). */
export function useServersActivity(list: ApiServer[]) {
  const shown = list.filter((s) => can(s, 'activity.read') && !s.is_suspended).slice(0, 12);
  const q = useQueries({
    queries: shown.map((s) => ({
      queryKey: ['server', s.uuid_short, 'activity', 'overview'],
      queryFn: () =>
        unwrap(
          api.GET('/api/client/servers/{server}/activity', {
            params: { path: { server: s.uuid_short }, query: { page: 1, per_page: 3 } },
          }),
        ).then((d) => d.activities.data),
      staleTime: 30_000,
      retry: false,
    })),
  });
  const all: ServerEvent[] = q.flatMap((x, i) =>
    (x.data ?? []).map((a) => ({
      event: a.event,
      created: a.created,
      data: a.data,
      user: a.user,
      server: shown[i] as ApiServer,
    })),
  );
  return {
    pending: q.some((x) => x.isPending),
    items: all.sort((a, b) => (a.created < b.created ? 1 : -1)).slice(0, 4),
  };
}

export const PERM_WORDS: [string, string][] = [
  ['control', 'Console'],
  ['files', 'Files'],
  ['backups', 'Backups'],
  ['schedules', 'Schedules'],
  ['startup', 'Startup'],
  ['database', 'Databases'],
  ['allocations', 'Network'],
  ['users', 'Users'],
  ['settings', 'Settings'],
];

/** "Console, Files" from a subuser's permission list (`*` = everything). */
export function permissionSummary(perms: readonly string[]): string {
  if (perms.includes('*')) return 'Full access';
  const words = PERM_WORDS.filter(([p]) => perms.some((x) => x.startsWith(`${p}.`))).map(([, w]) => w);
  return words.length ? words.join(', ') : 'View only';
}
