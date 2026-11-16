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
import { classify, type LogLevel } from '@h0/core/console/levels';
import { bytes, percent, uptime } from '@h0/core/format';
import { hue } from '@h0/core/hue';
import { fitLog, pasteLog } from '@h0/core/mclogs';
import { bucketPlayers, readPlayerSamples } from '@h0/core/minecraft/playerHistory';
import { detectSoftware } from '@h0/core/minecraft/software';
import { can } from '@h0/core/permissions';
import { describeStatus, lockReason } from '@h0/core/status';
import { ago } from '@h0/core/time';
import {
  Block,
  Chip,
  ConfirmDialog,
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
import { useParams } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { StoreApi } from 'zustand';
import { getPlayerHistory, type MinecraftStatus, useMinecraftStatus } from '@/api/h0rizon';
import { usePower } from '@/api/queries';
import { classicServerUrl } from '@/app/handoff';
import { address } from '@/features/home/HomePage';
import { healthScore } from './health';
import { axisLabels, type HistPoint, summarise, uptimeStates, weekHeat } from './history';
import { atToday, joinTimes, lastBoot, type PluginError, pluginErrors } from './logFacts';
import { type ConsoleState, useConsole, useServerSocket } from './socket';

const MiB = 1024 * 1024;

function useServer(id: string) {
  return useQuery({
    queryKey: ['server', id],
    queryFn: () =>
      unwrap(api.GET('/api/client/servers/{server}', { params: { path: { server: id } } })).then(
        (d) => d.server as ApiServer,
      ),
    staleTime: 15_000,
  });
}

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
  navigator.clipboard
    ?.writeText(text)
    .then(() => toast({ title: `${what} copied`, tone: 'ok' }))
    .catch(() => toast({ title: 'Couldn’t copy', tone: 'error' }));
}

/* ---------------- header ---------------- */

function PowerGroup({ s, power }: { s: ApiServer; power: PowerState | null }) {
  const m = usePower(s.uuid_short);
  const [ask, setAsk] = useState<'stop' | 'kill' | 'restart' | null>(null);
  const locked = s.is_suspended || lockReason(s) !== null;
  const on = power === 'running' || power === 'starting';
  const run = (action: 'start' | 'stop' | 'restart' | 'kill') =>
    m.mutate(action, {
      onSuccess: () =>
        toast({ title: `${action.charAt(0).toUpperCase()}${action.slice(1)} sent to ${s.name}`, tone: 'ok' }),
      onError: (e) => toast({ title: `Couldn’t ${action} ${s.name}`, description: e.message, tone: 'error' }),
    });
  const text = {
    stop: ['Stop', 'Players are disconnected. The world is saved first.', 'Stop server'],
    restart: ['Restart', 'Players are disconnected for a moment while it restarts.', 'Restart server'],
    kill: [
      'Kill',
      'Kill ends the process at once without saving. Use it only when Stop doesn’t work.',
      'Kill server',
    ],
  } as const;
  return (
    <>
      <div className="pgrp" role="group" aria-label="Power">
        <button
          type="button"
          disabled={locked || on || !can(s, 'control.start') || m.isPending}
          onClick={() => run('start')}
        >
          <Icon name="play" size={14} />
          Start
        </button>
        <button
          type="button"
          disabled={locked || !on || !can(s, 'control.restart') || m.isPending}
          onClick={() => setAsk('restart')}
        >
          <Icon name="refresh" size={14} />
          Restart
        </button>
        <button
          type="button"
          disabled={locked || !on || !can(s, 'control.stop') || m.isPending}
          onClick={() => setAsk('stop')}
        >
          <Icon name="stop" size={14} />
          Stop
        </button>
        <button
          type="button"
          className="kill"
          disabled={locked || power === 'offline' || !can(s, 'control.stop') || m.isPending}
          onClick={() => setAsk('kill')}
        >
          Kill
        </button>
      </div>
      {ask ? (
        <ConfirmDialog
          open
          onOpenChange={(o) => !o && setAsk(null)}
          tone={ask === 'kill' ? 'bad' : 'warn'}
          icon={ask === 'restart' ? 'refresh' : 'stop'}
          title={`${text[ask][0]} ${s.name}?`}
          description={text[ask][1]}
          confirmLabel={text[ask][2]}
          onConfirm={() => {
            run(ask);
            setAsk(null);
          }}
        />
      ) : null}
    </>
  );
}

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

function Tiles({
  s,
  st,
  samples,
  day,
}: {
  s: ApiServer;
  st: ConsoleState['stats'];
  samples: ConsoleState['samples'];
  day: HistPoint[] | undefined;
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
      <div className="st2">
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
      <div className="st2">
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
      <div className="st2 pad">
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

/* ---------------- console ---------------- */

const LEVEL_TABS: { id: LogLevel | 'all'; label: string; dot?: 'error' | 'starting' }[] = [
  { id: 'all', label: 'All' },
  { id: 'error', label: 'Errors', dot: 'error' },
  { id: 'warn', label: 'Warnings', dot: 'starting' },
  { id: 'info', label: 'Info' },
  { id: 'chat', label: 'Chat' },
];
const LINE_CLASS: Partial<Record<LogLevel, string>> = { error: 'e', warn: 'w', system: 'm' };

function ConsoleCard({ s, store }: { s: ApiServer; store: StoreApi<ConsoleState> }) {
  const lines = useConsole(store, (x) => x.lines);
  const socket = useConsole(store, (x) => x.socket);
  const conn = useConsole(store, (x) => x.conn);
  const [level, setLevel] = useState<LogLevel | 'all'>('all');
  const levelSlide = useSlider<HTMLDivElement>(level);
  const [filter, setFilter] = useState('');
  const [cmd, setCmd] = useState('');
  const [hist, setHist] = useState<string[]>([]);
  const [hi, setHi] = useState(-1);
  const [share, setShare] = useState(false);
  const [sharing, setSharing] = useState(false);
  const term = useRef<HTMLDivElement>(null);
  const plain = useMemo(
    () =>
      lines.map((l) => {
        const text = parseAnsi(l.text)
          .map((x) => x.text)
          .join('');
        return { id: l.id, text, level: classify(text, l.sys) };
      }),
    [lines],
  );
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: plain.length };
    for (const l of plain) c[l.level] = (c[l.level] ?? 0) + 1;
    return c;
  }, [plain]);
  const q = filter.trim().toLowerCase();
  const shown = plain.filter(
    (l) => (level === 'all' || l.level === level) && (!q || l.text.toLowerCase().includes(q)),
  );
  const stick = useRef(true);
  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll when new lines arrive
  useEffect(() => {
    const el = term.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [shown.length]);
  const canSend = can(s, 'control.console') && conn === 'live';
  const send = () => {
    const c = cmd.trim();
    if (!c || !socket) return;
    if (socket.send('send command', c)) {
      setHist((h) => [c, ...h.filter((x) => x !== c)].slice(0, 50));
      setCmd('');
      setHi(-1);
    } else toast({ title: 'The console isn’t connected', tone: 'error' });
  };
  const doShare = async () => {
    setSharing(true);
    try {
      const r = await pasteLog(fitLog(plain.map((l) => l.text).join('\n')).text);
      copy(r.url, 'Log link');
      window.open(r.url, '_blank', 'noopener');
    } catch (e) {
      toast({ title: 'Couldn’t share the log', description: (e as Error).message, tone: 'error' });
    } finally {
      setSharing(false);
      setShare(false);
    }
  };
  return (
    <div className="con cmdb">
      <div className="con-t">
        <div ref={levelSlide} className="tabs" role="tablist" aria-label="Log level">
          {LEVEL_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={level === t.id}
              className={`tab${level === t.id ? ' on' : ''}`}
              onClick={() => setLevel(t.id)}
            >
              {t.dot ? <span className={`dot ${t.dot}`} /> : null}
              {t.label} <small>{counts[t.id] ?? 0}</small>
            </button>
          ))}
        </div>
        <span className="grow" />
        <div className="spill">
          <Icon name="search" size={16} />
          <input
            placeholder="Filter output"
            aria-label="Filter output"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </div>
        <button type="button" className="pbtn ol" disabled={!plain.length} onClick={() => setShare(true)}>
          <Icon name="upload" size={16} />
          Share
        </button>
        <Menu
          trigger={<IconButton icon="dots" label="More" />}
          items={[
            {
              label: 'Copy log',
              icon: 'copy',
              onSelect: () => copy(plain.map((l) => l.text).join('\n'), 'Log'),
            },
            { label: 'Clear view', icon: 'x', onSelect: () => store.setState({ lines: [] }) },
          ]}
        />
      </div>
      <div
        className="term"
        ref={term}
        role="log"
        aria-label="Console output"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: the log scrolls; keyboard users need to reach it
        tabIndex={0}
        style={{ overflowY: 'auto' }}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
        }}
      >
        {shown.length ? (
          shown.map((l) => (
            <div key={l.id} className={LINE_CLASS[l.level]}>
              {l.text || ' '}
            </div>
          ))
        ) : (
          <div className="m">
            {conn === 'live'
              ? plain.length
                ? 'No lines match.'
                : 'Nothing in the console yet.'
              : conn === 'denied'
                ? 'You don’t have access to this console.'
                : 'Connecting to the console…'}
          </div>
        )}
      </div>
      <form
        className="cmd"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <span className="pr">›</span>
        <input
          placeholder={
            canSend
              ? 'Type a command…'
              : can(s, 'control.console')
                ? 'Console not connected'
                : 'No permission to send commands'
          }
          aria-label="Command"
          value={cmd}
          disabled={!canSend}
          onChange={(e) => setCmd(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowUp' && hist.length) {
              e.preventDefault();
              const n = Math.min(hi + 1, hist.length - 1);
              setHi(n);
              setCmd(hist[n] ?? '');
            } else if (e.key === 'ArrowDown' && hi >= 0) {
              e.preventDefault();
              const n = hi - 1;
              setHi(n);
              setCmd(n < 0 ? '' : (hist[n] ?? ''));
            }
          }}
        />
        <span className="kbdg" aria-hidden="true">
          <kbd>↑</kbd>
          <kbd>↓</kbd>
        </span>
        <button className="send" type="submit" aria-label="Send" disabled={!canSend || !cmd.trim()}>
          <Icon name="up" size={16} />
        </button>
      </form>
      <ConfirmDialog
        open={share}
        onOpenChange={setShare}
        icon="upload"
        title="Share this log?"
        description="The log is uploaded to mclo.gs, a public log viewer for Minecraft. Anyone with the link can read it."
        confirmLabel="Upload and copy link"
        busy={sharing}
        onConfirm={() => void doShare()}
      />
    </div>
  );
}

/* ---------------- usage chart ---------------- */

const RANGES = [
  { id: '1h', label: 'Last hour', seconds: 3_600 },
  { id: '24h', label: 'Last 24 hours', seconds: 86_400 },
  { id: '7d', label: 'Last 7 days', seconds: 604_800 },
] as const;
type RangeId = (typeof RANGES)[number]['id'];
const POINTS = 96;

function UsageCard({ s, mc }: { s: ApiServer; mc: MinecraftStatus | null | undefined }) {
  const [range, setRange] = useState<RangeId>('24h');
  const [hidden, setHidden] = useState<Record<string, boolean>>({});
  const [table, setTable] = useState(false);
  const r = RANGES.find((x) => x.id === range) ?? RANGES[1];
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
  const offline = (p: HistPoint) => p.states != null && p.states.running + p.states.starting === 0;
  const mem = pts.map((p) =>
    offline(p) || p.memory_average_bytes == null || !memLimit
      ? null
      : (p.memory_average_bytes / memLimit) * 100,
  );
  const cpu = pts.map((p) => (offline(p) || p.cpu_average == null ? null : (p.cpu_average / cpuLimit) * 100));
  const sum = summarise(pts);
  const peak = pl.some((v) => v != null) ? Math.max(...pl.map((v) => v ?? 0)) : null;
  const series = [
    {
      key: 'mem',
      name: 'Memory',
      values: mem,
      kind: 'area' as const,
      fill: 1,
      c: 1,
      fmt: (v: number) => `${Math.round(v)} %`,
    },
    {
      key: 'cpu',
      name: 'CPU',
      values: cpu,
      kind: 'area' as const,
      fill: 0.5,
      c: 2,
      fmt: (v: number) => `${Math.round(v)} %`,
    },
    {
      key: 'pl',
      name: 'Players',
      values: pl,
      kind: 'dash' as const,
      max: slots,
      c: 3,
      fmt: (v: number) => `${Math.round(v)} / ${slots}`,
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
  return (
    <div className="ccard">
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
          {series.map((x) => (
            <button
              key={x.key}
              type="button"
              aria-pressed={!hidden[x.key]}
              onClick={() => setHidden((h) => ({ ...h, [x.key]: !h[x.key] }))}
            >
              <i className={`k c${x.c}${x.kind === 'dash' ? ' kd' : ''}`} />
              {x.name}
            </button>
          ))}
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
        <div style={{ maxHeight: 240, overflow: 'auto' }}>
          <table className="tbl">
            <thead>
              <tr>
                <th>Time</th>
                {visible.map((x) => (
                  <th key={x.key}>{x.name}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {times.map((t, i) => (
                <tr key={t}>
                  <td>{t}</td>
                  {visible.map((x) => {
                    const v = x.values[i];
                    return <td key={x.key}>{v == null ? '—' : x.fmt(v)}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : visible.length ? (
        <TimeSeries
          height={200}
          label={`Memory, CPU and players, ${r.label.toLowerCase()}`}
          series={visible}
          labels={axisLabels(hist.data.start, hist.data.end)}
          times={times}
          rightAxis={hidden.pl ? undefined : [String(slots), '0']}
        />
      ) : (
        <EmptyState icon="gauge" small title="Every series is hidden" />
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
  return useQuery({
    queryKey: ['server', s.uuid_short, 'files', 'content-counts'],
    queryFn: async () => {
      const root = await listDir(s, '/');
      const has = (n: string) => root.some((e) => e.directory && e.name === n);
      const kind = has('plugins') ? 'plugins' : has('mods') ? 'mods' : null;
      const jars = kind
        ? (await listDir(s, `/${kind}`)).filter((e) => !e.directory && /\.jar$/i.test(e.name)).length
        : 0;
      const dirs = root.filter((e) => e.directory && !NOT_WORLDS.test(e.name)).slice(0, 10);
      const worlds = (
        await Promise.all(
          dirs.map((e) =>
            listDir(s, `/${e.name}`)
              .then((l) => l.some((x) => x.name === 'level.dat'))
              .catch(() => false),
          ),
        )
      ).filter(Boolean).length;
      return { kind, jars, worlds };
    },
    enabled: can(s, 'files.read') && !s.is_suspended,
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
        <a href={classicServerUrl(s.uuid_short, 'startup')}>Startup</a>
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
  return useQuery({
    queryKey: ['server', s.uuid_short, 'files', 'ops.json'],
    queryFn: async () => {
      const r = await api.GET('/api/client/servers/{server}/files/contents', {
        params: { path: { server: s.uuid_short }, query: { file: '/ops.json' } },
        parseAs: 'text',
      });
      if (!r.response.ok) return new Set<string>();
      try {
        const list = JSON.parse(String(r.data ?? '[]')) as { name?: string }[];
        return new Set(list.map((x) => (x.name ?? '').toLowerCase()));
      } catch {
        return new Set<string>();
      }
    },
    enabled: can(s, 'files.read-content') && !s.is_suspended,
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
        <a href={classicServerUrl(s.uuid_short, 'files')}>Manage</a>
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
        <a href={classicServerUrl(s.uuid_short, 'activity')}>Activity</a>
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
  const store = useServerSocket(id, !!s && !s.is_suspended);
  const conn = useConsole(store, (x) => x.conn);
  const power = useConsole(store, (x) => x.power);
  const stats = useConsole(store, (x) => x.stats);
  const samples = useConsole(store, (x) => x.samples);
  const lines = useConsole(store, (x) => x.lines);
  const mc = useMinecraftStatus(id, power === 'running');
  const day = useHistory(id, 86_400, 24, !!s);
  const plain = useMemo(
    () =>
      lines.map((l) =>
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
      <Tiles s={s} st={stats} samples={samples} day={day.data?.points} />
      <div className="ov-g">
        <div>
          <ConsoleCard s={s} store={store} />
          <UsageCard s={s} mc={mc.data} />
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
