// The server's main page, built to the design system's ServerOverview preview (design-system/components/
// ServerOverview): header (icon, name, software · node · live, status, address, power group, More), four stat tiles,
// the console card with level tabs and the command line, the "Usage and players" chart, and the side column
// (Instance, Players, Uptime, When players are online, Recent events).
// Data: GET /api/client/servers/{s}, the Wings socket (console, live stats), resources/history [Verified: openapi
// 1.2.9], the extension's minecraft/status and players/history (v0.1, v0.3), and the server activity log.
// Not shown yet: the Health card (needs the health score, REBUILD_PLAN M7) and per-player online time (the ping
// doesn't report it).
import { eventLabel } from '@h0/core/activity';
import { parseAnsi } from '@h0/core/ansi';
import { api, unwrap } from '@h0/core/api/client';
import type { ApiServer, PowerState } from '@h0/core/api/types';
import { bytes, percent, uptime } from '@h0/core/format';
import { hue } from '@h0/core/hue';
import { at } from '@h0/core/minecraft/gameRoot';
import { bucketPlayers, readPlayerSamples } from '@h0/core/minecraft/playerHistory';
import { detectSoftware } from '@h0/core/minecraft/software';
import { can } from '@h0/core/permissions';
import { platform } from '@h0/core/platform';
import { describeStatus } from '@h0/core/status';
import { ago } from '@h0/core/time';
import {
  Block,
  Chip,
  EmptyState,
  Head,
  HealthGauge,
  Heat,
  Icon,
  IconButton,
  Menu,
  RichDialog,
  Skeleton,
  Spark,
  TimeSeries,
  toast,
  UptimeStrip,
  useSlider,
} from '@h0/ds';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from '@tanstack/react-router';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { getPlayerHistory, type MinecraftStatus, useMinecraftStatus } from '@/api/h0rizon';
import { classicServerUrl } from '@/app/handoff';
import { address } from '@/features/home/HomePage';
import { Announcements } from '@/shell/Announcements';
import { Console } from './console/Console';
import { openConsolePopout } from './console/popout';
import { healthScore } from './health';
import { axisLabels, type HistPoint, summarise, uptimeStates, weekHeat } from './history';
import { atToday, joinTimes, lastBoot, type PluginError, pluginErrors } from './logFacts';
import { PowerGroup } from './PowerGroup';
import { readText, useGameRoot, useServer } from './queries';
import { EulaPrompt, JavaPrompt, LockBanner, useServerStore } from './ServerLayout';
import { type ConsoleState, useConsole } from './socket';

const MiB = 1024 * 1024;

function useHistory(id: string, seconds: number, points: number, enabled = true) {
  return useQuery({
    queryKey: ['server', id, 'resources', 'history', seconds, points],
    queryFn: () => {
      const end = new Date();
      const start = new Date(end.getTime() - seconds * 1000);
      return unwrap(
        api.GET('/api/client/servers/{server}/resources/history', {
          params: {
            path: { server: id },
            query: { start: start.toISOString(), end: end.toISOString(), points },
          },
        }),
      ).then((d) => ({
        start: start.getTime(),
        end: end.getTime(),
        points: d.history.points as HistPoint[],
      }));
    },
    enabled,
    retry: false,
    staleTime: 60_000,
    refetchInterval: Math.max(60_000, (seconds / points) * 1000),
  });
}

function copy(text: string, what: string) {
  platform()
    .copy(text)
    .then(() => toast({ title: `${what} copied`, tone: 'ok' }))
    .catch(() => toast({ title: 'Couldn’t copy', tone: 'error' }));
}

/* ---------------- header ---------------- */

function Header({
  s,
  power,
  conn,
  software,
}: {
  s: ApiServer;
  power: PowerState | null;
  conn: string;
  software: string;
}) {
  const status = describeStatus(s, power);
  const addr = address(s);
  return (
    <div className="ov-h">
      <span className="srvic" aria-hidden="true">
        <Block size={56} />
      </span>
      <div className="grow">
        <h2>{s.name}</h2>
        <div className="meta">
          {software} · {s.node_name} ·{' '}
          {conn === 'live' ? (
            <span className="live">Live</span>
          ) : (
            <span>
              {conn === 'reconnecting'
                ? 'Reconnecting…'
                : conn === 'denied'
                  ? 'No console access'
                  : 'Connecting…'}
            </span>
          )}
        </div>
      </div>
      <Chip tone={status.tone}>{status.label}</Chip>
      {addr ? (
        <button
          type="button"
          className="addr"
          aria-label={`Copy address ${addr}`}
          onClick={() => copy(addr, 'Address')}
        >
          <Icon name="copy" size={14} />
          {addr}
        </button>
      ) : null}
      <PowerGroup s={s} power={power} />
      <Menu
        trigger={<IconButton icon="dots" label="More" />}
        items={[
          { label: 'Pop out console', icon: 'panel', onSelect: () => openConsolePopout(s.uuid_short) },
          { label: 'Copy server ID', icon: 'copy', onSelect: () => copy(s.uuid, 'Server ID') },
          {
            label: 'Open in classic panel',
            icon: 'out',
            onSelect: () => location.assign(classicServerUrl(s.uuid_short, 'console')),
          },
        ]}
      />
    </div>
  );
}

/* ---------------- stat tiles ---------------- */

/** Pressing a tile highlights its measure in the usage chart below (and dims the others); press again to undo. */
function TileFocus({
  k,
  name,
  focus,
  onFocus,
}: {
  k: Exclude<Focus, null>;
  name: string;
  focus: Focus;
  onFocus: (f: Focus) => void;
}) {
  return (
    <button
      type="button"
      className="h0-st-hit"
      aria-pressed={focus === k}
      aria-label={`Highlight ${name} in the usage chart`}
      onClick={() => {
        onFocus(focus === k ? null : k);
        if (focus !== k)
          document.getElementById('h0-usage')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }}
    />
  );
}

function Tiles({
  s,
  st,
  samples,
  day,
  focus,
  onFocus,
}: {
  s: ApiServer;
  st: ConsoleState['stats'];
  samples: ConsoleState['samples'];
  day: HistPoint[] | undefined;
  focus: Focus;
  onFocus: (f: Focus) => void;
}) {
  const cpuLimit = s.limits.cpu;
  const memLimit = s.limits.memory * MiB || st?.memory_limit_bytes || 0;
  const diskLimit = s.limits.disk * MiB;
  const running = st?.state === 'running';
  const dayStates = day ? uptimeStates(day) : [];
  const dayShare = day ? summarise(day).online : null;
  const since = running && st ? new Date(Date.now() - st.uptime) : null;
  return (
    <div className="tiles4">
      <div className={`st2 h0-st${focus === 'cpu' ? ' on' : ''}`}>
        <TileFocus k="cpu" name="CPU" focus={focus} onFocus={onFocus} />
        <div className="top2">
          CPU<span className="trend">live</span>
        </div>
        <b>
          {st ? `${st.cpu_absolute.toFixed(1)} %` : '—'}
          <small>{cpuLimit ? `of ${cpuLimit} %` : 'no limit'}</small>
        </b>
        <div className="sp">
          <Spark values={samples.map((x) => x.cpu)} c={2} />
        </div>
      </div>
      <div className={`st2 h0-st${focus === 'mem' ? ' on' : ''}`}>
        <TileFocus k="mem" name="memory" focus={focus} onFocus={onFocus} />
        <div className="top2">
          Memory<span className="trend">live</span>
        </div>
        <b>
          {st ? bytes(st.memory_bytes) : '—'}
          <small>{memLimit ? `of ${bytes(memLimit, 0)}` : 'no limit'}</small>
        </b>
        <div className="sp">
          <Spark values={samples.map((x) => x.mem)} c={1} />
        </div>
      </div>
      <div className={`st2 pad h0-st${focus === 'disk' ? ' on' : ''}`}>
        <TileFocus k="disk" name="disk" focus={focus} onFocus={onFocus} />
        <div className="top2">
          Disk<span>{st && diskLimit ? `${Math.round(percent(st.disk_bytes, diskLimit))} %` : ''}</span>
        </div>
        <b>
          {st ? bytes(st.disk_bytes) : '—'}
          <small>{diskLimit ? `of ${bytes(diskLimit, 0)}` : 'no limit'}</small>
        </b>
        <div className="bar">
          <i style={{ width: `${st && diskLimit ? percent(st.disk_bytes, diskLimit) : 0}%` }} />
        </div>
      </div>
      <div className="st2 pad">
        <div className="top2">
          Uptime<span>{dayShare == null ? '' : `${(dayShare * 100).toFixed(1)} % today`}</span>
        </div>
        <b>
          {running && st ? uptime(st.uptime) : st ? 'Offline' : '—'}
          {since ? (
            <small>
              since{' '}
              {since.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false })}
            </small>
          ) : null}
        </b>
        <div style={{ marginTop: 'auto' }}>
          {dayStates.length ? <UptimeStrip states={dayStates} small label="Last 24 hours" /> : null}
        </div>
      </div>
    </div>
  );
}

/* ---------------- usage chart ---------------- */

/**
 * Ranges: the design's UsageChart range control (2–4 ranges; its RangeControl example is "Last 3 months · Last 30
 * days · Last 7 days"). Longer history lives here instead of a separate view (owner, 2026-11-16); the live tiles
 * cover the last minutes, so "Last hour" gave way to 30 days and 3 months.
 */
const RANGES = [
  { id: '24h', label: 'Last 24 hours', seconds: 86_400 },
  { id: '7d', label: 'Last 7 days', seconds: 7 * 86_400 },
  { id: '30d', label: 'Last 30 days', seconds: 30 * 86_400 },
  { id: '90d', label: 'Last 3 months', seconds: 90 * 86_400 },
] as const;
type RangeId = (typeof RANGES)[number]['id'];
const POINTS = 96;

/** A measure the stat tiles can highlight in the chart. */
export type Focus = 'cpu' | 'mem' | 'disk' | null;
type Key = 'mem' | 'cpu' | 'pl' | 'net' | 'disk';
const FOCUS_KEY: Record<Exclude<Focus, null>, Key> = { cpu: 'cpu', mem: 'mem', disk: 'disk' };

/**
 * Usage and players (design system UsageChart) with two strips on the same time axis under it: Network (in solid
 * chart-4, out dashed chart-5, as NetworkChart) and Disk. One hover line runs through all three and one tooltip lists
 * every value. Legend chips show or hide each measure (at least one stays on); a highlighted tile dims the rest.
 */
function UsageCard({ s, mc, focus }: { s: ApiServer; mc: MinecraftStatus | null | undefined; focus: Focus }) {
  const [range, setRange] = useState<RangeId>('24h');
  const [hidden, setHidden] = useState<Partial<Record<Key, boolean>>>({});
  const [table, setTable] = useState(false);
  const [hv, setHv] = useState<number | null>(null);
  const r = RANGES.find((x) => x.id === range) ?? RANGES[0];
  const rangeSlide = useSlider<HTMLDivElement>(range);
  const hist = useHistory(s.uuid_short, r.seconds, POINTS);
  const players = useQuery({
    queryKey: ['server', s.uuid_short, 'h0rizon', 'players-history', range],
    queryFn: () => {
      const end = Date.now();
      return getPlayerHistory(s.uuid_short, end - r.seconds * 1000, end, POINTS);
    },
    retry: false,
    staleTime: 60_000,
  });
  // a highlighted tile always shows its measure
  const focusKey = focus ? FOCUS_KEY[focus] : null;
  useEffect(() => {
    if (focusKey) setHidden((h) => (h[focusKey] ? { ...h, [focusKey]: false } : h));
  }, [focusKey]);
  const pts = hist.data?.points ?? [];
  const starts = pts.map((p) => new Date(p.start).getTime());
  const samples =
    players.data != null
      ? players.data.map((p) => ({ t: new Date(p.start).getTime(), n: p.players, max: p.max_players }))
      : readPlayerSamples(s.uuid_short);
  const pl = bucketPlayers(samples, starts);
  const slots = Math.max(mc?.players_max ?? 0, ...samples.map((x) => x.max), ...pl.map((v) => v ?? 0), 1);
  const memLimit = s.limits.memory * MiB;
  const cpuLimit = s.limits.cpu || 100;
  const diskLimit = s.limits.disk ? s.limits.disk * MiB : null;
  const offline = (p: HistPoint) => p.states != null && p.states.running + p.states.starting === 0;
  const mem = pts.map((p) =>
    offline(p) || p.memory_average_bytes == null || !memLimit
      ? null
      : (p.memory_average_bytes / memLimit) * 100,
  );
  const cpu = pts.map((p) => (offline(p) || p.cpu_average == null ? null : (p.cpu_average / cpuLimit) * 100));
  const slice = r.seconds / POINTS;
  const rx = pts.map((p) => (p.network_rx_bytes == null ? null : p.network_rx_bytes / slice));
  const tx = pts.map((p) => (p.network_tx_bytes == null ? null : p.network_tx_bytes / slice));
  const netTop = Math.max(1, ...rx.map((v) => v ?? 0), ...tx.map((v) => v ?? 0)) * 1.15;
  const disk = pts.map((p) => p.disk_bytes ?? null);
  const diskTop = diskLimit ?? Math.max(1, ...disk.map((v) => v ?? 0)) * 1.15;
  const totalIn = pts.reduce((a, p) => a + (p.network_rx_bytes ?? 0), 0);
  const totalOut = pts.reduce((a, p) => a + (p.network_tx_bytes ?? 0), 0);
  const diskNow = [...disk].reverse().find((v) => v != null) ?? null;
  const sum = summarise(pts);
  const peak = pl.some((v) => v != null) ? Math.max(...pl.map((v) => v ?? 0)) : null;
  const pctFmt = (v: number) => `${Math.round(v)} %`;
  const rate = (v: number) => `${bytes(v)}/s`;
  const main = [
    { key: 'mem' as Key, name: 'Memory', values: mem, kind: 'area' as const, fill: 1, c: 1, fmt: pctFmt },
    { key: 'cpu' as Key, name: 'CPU', values: cpu, kind: 'area' as const, fill: 0.5, c: 2, fmt: pctFmt },
    {
      key: 'pl' as Key,
      name: 'Players',
      values: pl,
      kind: 'dash' as const,
      max: slots,
      c: 3,
      fmt: (v: number) => `${Math.round(v)} / ${slots}`,
    },
  ];
  const net = [
    { name: 'Network in', values: rx, kind: 'line' as const, c: 4, max: netTop, fmt: rate },
    { name: 'Network out', values: tx, kind: 'dash' as const, c: 5, max: netTop, fmt: rate },
  ];
  const diskSeries = [
    {
      name: 'Disk',
      values: disk,
      kind: 'area' as const,
      fill: 0.5,
      c: 6,
      max: diskTop,
      fmt: (v: number) => bytes(v),
    },
  ];
  const legend: { key: Key; name: string; c: number; dash?: boolean }[] = [
    { key: 'mem', name: 'Memory', c: 1 },
    { key: 'cpu', name: 'CPU', c: 2 },
    { key: 'pl', name: 'Players', c: 3, dash: true },
    { key: 'net', name: 'Network', c: 4 },
    { key: 'disk', name: 'Disk', c: 6 },
  ];
  const on = (k: Key) => !hidden[k];
  const visibleMain = main.filter((x) => on(x.key));
  const dimMain = focusKey ? main.filter((x) => x.key !== focusKey).map((x) => x.name) : [];
  const times = starts.map((t) =>
    new Date(t).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }),
  );
  const labels = hist.data ? axisLabels(hist.data.start, hist.data.end) : [];
  // the one tooltip (on the top chart) also lists the strips below it
  const row = (name: string, c: number, value: string, dash = false) => (
    <div key={name}>
      <i className={`k c${c}${dash ? ' kd' : ''}`} />
      {name}
      <b>{value}</b>
    </div>
  );
  const stripRows = (i: number, skipNet = false) => (
    <>
      {on('net') && !skipNet ? (
        <>
          {row('Network in', 4, rx[i] == null ? 'No data' : rate(rx[i] as number))}
          {row('Network out', 5, tx[i] == null ? 'No data' : rate(tx[i] as number), true)}
        </>
      ) : null}
      {on('disk') ? row('Disk', 6, disk[i] == null ? 'No data' : bytes(disk[i] as number)) : null}
    </>
  );
  const charts: ReactNode[] = [];
  if (visibleMain.length)
    charts.push(
      <TimeSeries
        key="main"
        height={200}
        label={`Memory, CPU and players, ${r.label.toLowerCase()}`}
        series={visibleMain}
        times={times}
        rightAxis={on('pl') ? [String(slots), '0'] : undefined}
        hover={hv}
        onHover={setHv}
        tipRows={(i) => stripRows(i)}
        dim={dimMain}
      />,
    );
  if (on('net'))
    charts.push(
      <div key="net" className={`h0-strip${focusKey && focusKey !== 'net' ? ' dim' : ''}`}>
        <div className="h0-strip-h">
          <span className="k c4" />
          <b>Network</b>
          <span>
            In {bytes(totalIn)} · Out {bytes(totalOut)}
          </span>
        </div>
        <TimeSeries
          height={64}
          compact
          label={`Network in and out, ${r.label.toLowerCase()}`}
          series={net}
          times={times}
          gapLabel=" "
          hover={hv}
          onHover={setHv}
          tip={!visibleMain.length}
          tipRows={visibleMain.length ? undefined : (i) => stripRows(i, true)}
        />
      </div>,
    );
  if (on('disk'))
    charts.push(
      <div key="disk" className={`h0-strip${focusKey === 'disk' ? ' on' : focusKey ? ' dim' : ''}`}>
        <div className="h0-strip-h">
          <span className="k c6" />
          <b>Disk</b>
          <span>
            {bytes(diskNow)}
            {diskLimit ? ` of ${bytes(diskLimit, 0)}` : ''}
          </span>
        </div>
        <TimeSeries
          height={48}
          compact
          label={`Disk use, ${r.label.toLowerCase()}`}
          series={diskSeries}
          times={times}
          gapLabel=" "
          hover={hv}
          onHover={setHv}
          tip={!visibleMain.length && !on('net')}
        />
      </div>,
    );
  // table: every visible measure, one row per slice
  const cols = [
    ...visibleMain.map((x) => ({
      name: x.name,
      v: (i: number) => (x.values[i] == null ? '—' : x.fmt(x.values[i] as number)),
    })),
    ...(on('net')
      ? [
          { name: 'Network in', v: (i: number) => (rx[i] == null ? '—' : rate(rx[i] as number)) },
          { name: 'Network out', v: (i: number) => (tx[i] == null ? '—' : rate(tx[i] as number)) },
        ]
      : []),
    ...(on('disk')
      ? [{ name: 'Disk', v: (i: number) => (disk[i] == null ? '—' : bytes(disk[i] as number)) }]
      : []),
  ];
  return (
    <div className="ccard" id="h0-usage">
      <div className="ccard-h">
        <div className="grow">
          <h3>Usage and players</h3>
          <small>{r.label}, as a share of this server’s limits</small>
        </div>
        <div ref={rangeSlide} className="rng" role="radiogroup" aria-label="Range">
          {RANGES.map((x) => (
            <button
              key={x.id}
              type="button"
              role="radio"
              aria-checked={range === x.id}
              className={range === x.id ? 'on' : undefined}
              onClick={() => setRange(x.id)}
            >
              {x.label}
            </button>
          ))}
        </div>
      </div>
      <div className="ex" style={{ gap: 8 }}>
        <div className="figs">
          <div>
            <small>Online</small>
            <b>{sum.online == null ? '—' : `${Math.round(sum.online * 100)} %`}</b>
          </div>
          <div>
            <small>CPU average</small>
            <b>{sum.cpuAvg == null ? '—' : `${Math.round((sum.cpuAvg / cpuLimit) * 100)} %`}</b>
          </div>
          <div>
            <small>Memory peak</small>
            <b>{sum.memPeak == null ? '—' : bytes(sum.memPeak)}</b>
          </div>
          <div>
            <small>Player peak</small>
            <b>{peak == null ? '—' : `${peak} / ${slots}`}</b>
          </div>
        </div>
        <span className="grow" />
        <div className="lg">
          {legend.map((x) => {
            const last = on(x.key) && legend.filter((l) => on(l.key)).length === 1;
            return (
              <button
                key={x.key}
                type="button"
                aria-pressed={on(x.key)}
                aria-disabled={last || undefined}
                title={last ? 'At least one stays on' : undefined}
                onClick={() => !last && setHidden((h) => ({ ...h, [x.key]: !h[x.key] }))}
              >
                <i className={`k c${x.c}${x.dash ? ' kd' : ''}`} />
                {x.name}
              </button>
            );
          })}
        </div>
        <button type="button" className="pbtn ol" aria-pressed={table} onClick={() => setTable((t) => !t)}>
          {table ? 'Chart' : 'Table'}
        </button>
      </div>
      {hist.isPending ? (
        <Skeleton w="100%" h={200} />
      ) : hist.isError || !pts.length ? (
        <EmptyState icon="gauge" small title="No history yet">
          This node keeps no resource history for this server, or it hasn’t run in this range.
        </EmptyState>
      ) : table ? (
        <div style={{ maxHeight: 300, overflow: 'auto' }}>
          <table className="tbl">
            <thead>
              <tr>
                <th>Time</th>
                {cols.map((c) => (
                  <th key={c.name}>{c.name}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {times.map((t, i) => (
                <tr key={t}>
                  <td>{t}</td>
                  {cols.map((c) => (
                    <td key={c.name}>{c.v(i)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="h0-stack">
          {charts}
          <div className="ch-x">
            {labels.map((l, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: fixed axis labels
              <span key={i}>{l}</span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- side column ---------------- */

function useJar(s: ApiServer) {
  const vars = useQuery({
    queryKey: ['server', s.uuid_short, 'startup', 'variables'],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/startup/variables', {
          params: { path: { server: s.uuid_short } },
        }),
      ).then((d) => d.variables as { env_variable: string; value: string; default_value?: string | null }[]),
    enabled: can(s, 'startup.read'),
    staleTime: 60_000,
    retry: false,
  });
  const v = vars.data?.find((x) => /^(SERVER_JARFILE|JARFILE|SERVER_JAR)$/i.test(x.env_variable));
  return v?.value || v?.default_value || null;
}

type Entry = { name: string; directory: boolean };

function listDir(s: ApiServer, directory: string) {
  return unwrap(
    api.GET('/api/client/servers/{server}/files/list', {
      params: {
        path: { server: s.uuid_short },
        query: { directory, page: 1, per_page: 500, sort: 'name_asc' },
      },
    }),
  ).then((d) => d.entries.data as Entry[]);
}

const NOT_WORLDS =
  /^(plugins|mods|config|logs|libraries|cache|versions|crash-reports|bundler|\..*|defaultconfigs|kubejs|journeymap|resourcepacks|shaderpacks)$/i;

/** "14 plugins · 3 worlds": jars in plugins/ or mods/, and root folders holding a level.dat. */
function useContent(s: ApiServer) {
  // game files sit in the active instance's folder on H0rizon-egg servers (PITFALLS "Instances")
  const game = useGameRoot(s).root;
  return useQuery({
    queryKey: ['server', s.uuid_short, 'files', 'content-counts', game],
    queryFn: async () => {
      const g = game ?? '/';
      const root = await listDir(s, g);
      const has = (n: string) => root.some((e) => e.directory && e.name === n);
      const kind = has('plugins') ? 'plugins' : has('mods') ? 'mods' : null;
      const jars = kind
        ? (await listDir(s, at(g, kind))).filter((e) => !e.directory && /\.jar$/i.test(e.name)).length
        : 0;
      const dirs = root
        .filter((e) => e.directory && !NOT_WORLDS.test(e.name) && e.name !== 'instances')
        .slice(0, 10);
      const worlds = (
        await Promise.all(
          dirs.map((e) =>
            listDir(s, at(g, e.name))
              .then((l) => l.some((x) => x.name === 'level.dat'))
              .catch(() => false),
          ),
        )
      ).filter(Boolean).length;
      return { kind, jars, worlds };
    },
    enabled: can(s, 'files.read') && !s.is_suspended && game !== null,
    staleTime: 5 * 60_000,
    retry: false,
  });
}

function InstanceCard({ s, software, sub }: { s: ApiServer; software: string; sub: string }) {
  const jar = useJar(s);
  const content = useContent(s).data;
  const java = /java[_:-]?(\d+)/i.exec(s.image ?? '')?.[1];
  return (
    <>
      <div className="side-h">
        <h3>Instance</h3>
        <Link to="/servers/$id/settings" params={{ id: s.uuid_short }} hash="set-startup">
          Startup
        </Link>
      </div>
      <dl className="kvl" style={{ margin: 0 }}>
        <div>
          <dt style={{ width: 'auto', color: 'inherit' }}>
            <span
              className="ins-art"
              style={{ ['--h' as string]: hue(software), width: 32, height: 32, borderRadius: 9 }}
              aria-hidden="true"
            >
              <Icon name="globe" size={16} />
            </span>
          </dt>
          <dd className="grow">
            <b>{s.name}</b>
            <div className="hint">{sub}</div>
          </dd>
          <dd>
            <Chip tone="running">Active</Chip>
          </dd>
        </div>
        <div>
          <dt>Folder</dt>
          <dd className="mono">/home/container</dd>
        </div>
        {jar ? (
          <div>
            <dt>Jar</dt>
            <dd className="mono">{jar}</dd>
          </div>
        ) : null}
        <div>
          <dt>Java</dt>
          <dd>{java ? `Java ${java}` : 'Custom image'}</dd>
        </div>
        {content && (content.kind || content.worlds) ? (
          <div>
            <dt>Content</dt>
            <dd>
              {[
                content.kind
                  ? `${content.jars} ${content.kind === 'mods' ? (content.jars === 1 ? 'mod' : 'mods') : content.jars === 1 ? 'plugin' : 'plugins'}`
                  : null,
                content.worlds ? `${content.worlds} ${content.worlds === 1 ? 'world' : 'worlds'}` : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </dd>
          </div>
        ) : null}
        <div>
          <dt>Egg</dt>
          <dd>{s.egg.name}</dd>
        </div>
      </dl>
    </>
  );
}

function useOps(s: ApiServer) {
  const game = useGameRoot(s).root;
  return useQuery({
    queryKey: ['server', s.uuid_short, 'files', 'ops.json', game],
    queryFn: async () => {
      const text = await readText(s.uuid_short, at(game ?? '/', 'ops.json'));
      if (text == null) return new Set<string>();
      try {
        const list = JSON.parse(text || '[]') as { name?: string }[];
        return new Set(list.map((x) => (x.name ?? '').toLowerCase()));
      } catch {
        return new Set<string>();
      }
    },
    enabled: can(s, 'files.read-content') && !s.is_suspended && game !== null,
    staleTime: 5 * 60_000,
    retry: false,
  });
}

function PlayersCard({
  s,
  power,
  mc,
  plain,
}: {
  s: ApiServer;
  power: PowerState | null;
  mc: MinecraftStatus | null | undefined;
  plain: string[];
}) {
  const ops = useOps(s).data;
  const joined = useMemo(() => joinTimes(plain), [plain]);
  const online = power === 'running' && mc?.reachable;
  const names = mc?.sample ?? [];
  const n = mc?.players_online ?? 0;
  const max = mc?.players_max ?? 0;
  return (
    <>
      <div className="side-h">
        <h3>{online ? `Players · ${n} / ${max}` : 'Players'}</h3>
        <Link to="/servers/$id/players" params={{ id: s.uuid_short }}>
          Manage
        </Link>
      </div>
      {online && names.length ? (
        <div className="kvl">
          {names.map((p) => (
            <div key={p.id || p.name} className="pl">
              <Head name={p.name} size={28} />
              <div className="grow">
                <b>{p.name}</b>
                {(() => {
                  const t = joined.get(p.name);
                  const parts = [
                    t != null ? `Online ${uptime(Date.now() - atToday(t).getTime())}` : null,
                    ops?.has(p.name.toLowerCase()) ? 'op' : null,
                  ].filter(Boolean);
                  return parts.length ? <small>{parts.join(' · ')}</small> : null;
                })()}
              </div>
              <span className="cap">Online</span>
            </div>
          ))}
          {n > names.length ? (
            <div className="pl">
              <div className="grow">
                <small>+{n - names.length} more not listed by the server</small>
              </div>
            </div>
          ) : null}
          {max > 0 && max <= 64 ? (
            <div className="slots" aria-hidden="true">
              {Array.from({ length: max }, (_, k) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: one slot per player
                <i key={k} className={k < n ? 'on' : undefined} />
              ))}
            </div>
          ) : null}
        </div>
      ) : (
        <EmptyState
          icon="users"
          small
          title={
            power !== 'running'
              ? 'Start the server to see who’s online'
              : mc === null
                ? 'Live players need the H0rizon extension'
                : !mc?.reachable
                  ? 'Waiting for the server to answer…'
                  : n
                    ? 'The server hides player names'
                    : 'Nobody is online right now'
          }
        />
      )}
    </>
  );
}

function UptimeCard({ s }: { s: ApiServer }) {
  const h = useHistory(s.uuid_short, 30 * 86_400, 30);
  const pts = h.data?.points ?? [];
  const states = uptimeStates(pts);
  const share = summarise(pts).online;
  const titles = pts.map((p) =>
    new Date(p.start).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
  );
  return (
    <>
      <div className="side-h">
        <h3>Uptime</h3>
        <span className="hint">Last 30 days{share == null ? '' : ` · ${(share * 100).toFixed(1)} %`}</span>
      </div>
      {h.isPending ? (
        <Skeleton w="100%" h={24} />
      ) : states.some((x) => x) ? (
        <UptimeStrip
          states={states}
          titles={titles}
          label={`Uptime, last 30 days${share == null ? '' : `: ${(share * 100).toFixed(1)} %`}`}
        />
      ) : (
        <span className="hint">No history on this node yet.</span>
      )}
    </>
  );
}

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const HOURS = ['00', '', '', '06', '', '', '12', '', '', '18', '', ''];

function WhenOnlineCard({ s }: { s: ApiServer }) {
  const q = useQuery({
    queryKey: ['server', s.uuid_short, 'h0rizon', 'players-history', 'week'],
    queryFn: () => {
      const end = Date.now();
      return getPlayerHistory(s.uuid_short, end - 7 * 86_400_000, end, 7 * 24);
    },
    retry: false,
    staleTime: 10 * 60_000,
  });
  const fromServer = q.data != null;
  const samples: [number, number][] = fromServer
    ? (q.data ?? []).map((p) => [new Date(p.start).getTime(), p.players])
    : readPlayerSamples(s.uuid_short).map((p) => [p.t, p.n]);
  const rows = weekHeat(samples);
  return (
    <>
      <div className="side-h">
        <h3>When players are online</h3>
        <span className="hint">{fromServer ? 'Last 7 days' : 'Recorded by this browser'}</span>
      </div>
      {rows ? (
        <Heat rows={rows} rowLabels={WEEKDAYS} colLabels={HOURS} c={3} label="Players by weekday and hour" />
      ) : (
        <span className="hint">No players recorded yet.</span>
      )}
    </>
  );
}

const EVENT_DOT = (event: string) =>
  /crash|fail|error|kill/.test(event) ? 'error' : /power\.start|started/.test(event) ? 'running' : '';

function EventsCard({
  s,
  errors,
  boot,
}: {
  s: ApiServer;
  errors: PluginError[];
  boot: ReturnType<typeof lastBoot>;
}) {
  const q = useQuery({
    queryKey: ['server', s.uuid_short, 'activity', 'overview'],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/activity', {
          params: { path: { server: s.uuid_short }, query: { page: 1, per_page: 3 } },
        }),
      ).then((d) => d.activities.data),
    enabled: can(s, 'activity.read'),
    staleTime: 30_000,
    retry: false,
  });
  // console facts (plugin errors, the last boot) next to the activity log, newest first
  const hm = (t: number) =>
    new Date(t).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false });
  const events = [
    ...errors
      .filter((e) => e.last != null)
      .map((e) => {
        const at = atToday(e.last as number).getTime();
        return {
          key: `err-${e.plugin}`,
          dot: 'error',
          title: `Plugin error in ${e.plugin}`,
          sub: `${e.kind ?? 'Error'} · ${e.count} ${e.count === 1 ? 'time' : 'times'}`,
          at,
          when: hm(at),
        };
      }),
    ...(boot?.at != null
      ? [
          {
            key: 'boot',
            dot: 'running',
            title: (() => {
              // who pressed Start: a power.start in the activity log within 10 minutes before the boot finished
              const bootAt = atToday(boot.at).getTime();
              const who = (q.data ?? []).find(
                (x) =>
                  /power\.start/.test(x.event) &&
                  x.user?.username &&
                  bootAt - new Date(x.created).getTime() < 10 * 60_000 &&
                  bootAt >= new Date(x.created).getTime() - 60_000,
              );
              return who?.user?.username ? `Started by ${who.user.username}` : 'Started';
            })(),
            sub: `Done in ${boot.seconds.toFixed(1)} s`,
            at: atToday(boot.at).getTime(),
            when: hm(atToday(boot.at).getTime()),
          },
        ]
      : []),
    ...(q.data ?? [])
      .filter((a) => !(boot?.at != null && /power\.start/.test(a.event)))
      .map((a) => ({
        key: `${a.event}-${a.created}`,
        dot: EVENT_DOT(a.event),
        title: a.user?.username ? `${eventLabel(a.event)} by ${a.user.username}` : eventLabel(a.event),
        sub: a.user?.username ? 'From the activity log' : 'By the system',
        at: new Date(a.created).getTime(),
        when: ago(a.created),
      })),
  ]
    .sort((a, b) => b.at - a.at)
    .slice(0, 3);
  return (
    <>
      <div className="side-h">
        <h3>Recent events</h3>
        <Link to="/servers/$id/activity" params={{ id: s.uuid_short }}>
          Activity
        </Link>
      </div>
      {events.length ? (
        <div className="kvl">
          {events.map((e) => (
            <div key={e.key} className="ev">
              <span className={`dot ${e.dot}`} />
              <div className="grow">
                {e.title}
                <small>{e.sub}</small>
              </div>
              <time dateTime={new Date(e.at).toISOString()}>{e.when}</time>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState
          icon="clock"
          small
          title={q.isPending && can(s, 'activity.read') ? 'Loading…' : 'No recent events'}
        />
      )}
    </>
  );
}

function HealthCard({
  s,
  errors,
  stats,
  day,
}: {
  s: ApiServer;
  errors: PluginError[];
  stats: ConsoleState['stats'];
  day: HistPoint[] | undefined;
}) {
  const [open, setOpen] = useState(false);
  const backups = useQuery({
    queryKey: ['server', s.uuid_short, 'backups', 'home'],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/backups', {
          params: { path: { server: s.uuid_short }, query: { page: 1, per_page: 100, ungrouped: false } },
        }),
      ).then((d) => d.backups.data as { created: string; is_successful: boolean }[]),
    enabled: can(s, 'backups.read') && !s.is_suspended,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const sum = day ? summarise(day) : null;
  const memLimit = s.limits.memory * MiB;
  const memAvg = (() => {
    const v = (day ?? []).map((p) => p.memory_average_bytes).filter((x): x is number => x != null);
    return v.length && memLimit ? v.reduce((a, b) => a + b, 0) / v.length / memLimit : null;
  })();
  const ok = (backups.data ?? []).filter((b) => b.is_successful).map((b) => new Date(b.created).getTime());
  const { score, factors } = healthScore({
    errors,
    crashes7d: 0,
    memAvg,
    cpuAvg: sum?.cpuAvg != null ? sum.cpuAvg / (s.limits.cpu || 100) : null,
    disk: stats && s.limits.disk ? stats.disk_bytes / (s.limits.disk * MiB) : null,
    lastBackup: backups.data ? (ok.length ? Math.max(...ok) : null) : undefined,
  });
  const fine = ['CPU', 'memory', 'backups', 'disk'].filter(
    (w) => !factors.some((f) => f.label.toLowerCase().includes(w.toLowerCase())),
  );
  const top = factors.slice(0, 2);
  return (
    <>
      <div className="side-h">
        <h3>Health · {score}</h3>
        <button type="button" className="h0-side-link" onClick={() => setOpen(true)}>
          Details
        </button>
      </div>
      <button type="button" className="hs-card" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <HealthGauge score={score} />
        <span className="hs-t">
          <b>
            {factors.length
              ? `${factors.length} ${factors.length === 1 ? 'thing' : 'things'} to fix`
              : 'All good'}
          </b>
          {top.map((f) => (
            <span key={f.key} className="hs-f">
              <i className={f.tone} />
              <span>{f.label}</span>
              <em>+{f.points}</em>
            </span>
          ))}
          {fine.length ? (
            <span className="hs-f">
              <i className="ok" />
              <span>{fine.join(', ')} fine</span>
            </span>
          ) : null}
        </span>
        <Icon name="chevr" size={16} />
      </button>
      <RichDialog
        open={open}
        onOpenChange={setOpen}
        title={`Health · ${score}`}
        description="Starts at 100; each problem below takes points off. Recalculated from the console, the last 24 hours and your backups."
        icon="gauge"
        size="sm"
      >
        <div style={{ display: 'grid', placeItems: 'center', padding: '8px 0 16px' }}>
          <HealthGauge score={score} size={160} />
        </div>
        <div className="kvl">
          {factors.length ? (
            factors.map((f) => (
              <div key={f.key} className="hs-f">
                <i className={f.tone} />
                <span className="grow">{f.label}</span>
                <em>+{f.points}</em>
              </div>
            ))
          ) : (
            <div>Nothing to fix.</div>
          )}
        </div>
        <p className="hint" style={{ marginTop: 12 }}>
          Not counted yet: TPS, waiting updates and the Java version.
        </p>
      </RichDialog>
    </>
  );
}

/* ---------------- page ---------------- */

export function ServerOverview() {
  const { id } = useParams({ strict: false }) as { id: string };
  const server = useServer(id);
  const s = server.data;
  const store = useServerStore();
  const [focus, setFocus] = useState<Focus>(null);
  const conn = useConsole(store, (x) => x.conn);
  const power = useConsole(store, (x) => x.power);
  const stats = useConsole(store, (x) => x.stats);
  const samples = useConsole(store, (x) => x.samples);
  const lines = useConsole(store, (x) => x.lines);
  const mc = useMinecraftStatus(id, power === 'running');
  const day = useHistory(id, 86_400, 24, !!s);
  const plain = useMemo(
    () =>
      lines
        .filter((l) => !l.kind)
        .map((l) =>
          parseAnsi(l.text)
            .map((x) => x.text)
            .join(''),
        ),
    [lines],
  );
  const head = useMemo(() => plain.slice(0, 400), [plain]);
  const errors = useMemo(() => pluginErrors(plain), [plain]);
  const boot = useMemo(() => lastBoot(plain), [plain]);
  if (server.isError)
    return (
      <EmptyState icon="x" title="Couldn’t open this server">
        <span>{server.error.message}</span>
      </EmptyState>
    );
  if (!s) return <Skeleton w="100%" h={480} style={{ margin: 24 }} />;
  const d = detectSoftware({
    consoleLines: head,
    pingVersion: mc.data?.reachable ? mc.data.version : null,
    eggName: s.egg.name,
  });
  const software = `${d.name}${d.mc ? ` ${d.mc}` : ''}`;
  const sub = `${software}${d.build ? ` · ${d.build}` : ''}`;
  return (
    <div className="ov">
      <Header s={s} power={power} conn={conn} software={software} />
      <Announcements server={s.uuid} />
      <LockBanner s={s} />
      <EulaPrompt s={s} power={power} />
      <JavaPrompt s={s} power={power} />
      <Tiles s={s} st={stats} samples={samples} day={day.data?.points} focus={focus} onFocus={setFocus} />
      <div className="ov-g">
        <div>
          <Console s={s} store={store} />
          <UsageCard s={s} mc={mc.data} focus={focus} />
        </div>
        <div>
          <InstanceCard s={s} software={d.name} sub={sub} />
          <HealthCard s={s} errors={errors} stats={stats} day={day.data?.points} />
          <PlayersCard s={s} power={power} mc={mc.data} plain={plain} />
          <UptimeCard s={s} />
          <WhenOnlineCard s={s} />
          <EventsCard s={s} errors={errors} boot={boot} />
        </div>
      </div>
    </div>
  );
}
