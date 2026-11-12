import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { AreaChart } from '@/components/ui/AreaChart';
import { Icon } from '@/components/ui/Icon';
import { PlayerHead } from '@/components/ui/PlayerHead';
import { Sparkline } from '@/components/ui/Sparkline';
import { describeStatus, StatusChip } from '@/components/ui/Status';
import { address } from '@/features/dashboard/ServerCard';
import { at, type GameRoot, useActiveInstanceMeta, useGameRoot } from '@/features/instances/gameRoot';
import { useConsole } from '@/features/servers/socket';
import { parseAnsi } from '@/lib/ansi';
import { api, unwrap } from '@/lib/api/client';
import { getPlayerHistory, type MinecraftStatus } from '@/lib/api/h0rizon';
import type { ApiServer, PowerState, ResourceUsage } from '@/lib/api/types';
import { bootProgress } from '@/lib/console/startup';
import { bytes, percent, uptime } from '@/lib/format';
import { tileColor } from '@/lib/hue';
import { bucketPlayers, readPlayerSamples } from '@/lib/minecraft/playerHistory';
import { type Detected, detectSoftware, EVIDENCE_LABEL, SOFTWARE_KIND } from '@/lib/minecraft/software';
import { can } from '@/lib/permissions';
import { maskAddress, useRedact } from '@/lib/redact';
import { toast } from '@/stores/toast';
import { type Limit, type Point, summarise } from './HistoryPage';

const copy = (text: string, what: string) =>
  navigator.clipboard?.writeText(text).then(() => toast(`${what} copied`));

/* ---------- building blocks (reference: grouped "About" lists, Shockbyte instance tiles) ---------- */

/** A titled group: bold heading outside, a card of label/value rows inside. */
export function Section({
  title,
  action,
  children,
  className,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`ovsec${className ? ` ${className}` : ''}`} aria-label={title}>
      <div className="ovsech">
        <h3>{title}</h3>
        {action}
      </div>
      <div className="card ovlist">{children}</div>
    </section>
  );
}

export function Item({
  label,
  children,
  mono = false,
}: {
  label: string;
  children: ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="ovli">
      <span className="mute">{label}</span>
      <span className={mono ? 'mono ovv' : 'ovv'}>{children}</span>
    </div>
  );
}

/* ---------- data ---------- */

type Variable = { env_variable: string; value: string; default_value?: string | null };

function useStartupVariables(server: ApiServer | undefined) {
  return useQuery({
    queryKey: ['server', server?.uuid ?? '', 'startup', 'variables'],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/startup/variables', {
          params: { path: { server: server?.uuid ?? '' } },
        }),
      ).then((d) => d.variables as Variable[]),
    enabled: !!server && can(server, 'startup.read'),
    staleTime: 60_000,
    retry: false,
  });
}

/** The jar the egg starts: `SERVER_JARFILE` (Pterodactyl/Calagopus Minecraft eggs) or a `-jar x.jar` in the command. */
export function jarName(
  vars: readonly Variable[] | undefined,
  startup: string | null | undefined,
): string | null {
  const v = vars?.find((x) => /^(SERVER_JARFILE|JARFILE|SERVER_JAR)$/i.test(x.env_variable));
  const val = v?.value || v?.default_value;
  if (val) return val;
  const m = /-jar\s+("?)([^\s"{}]+\.jar)\1/.exec(startup ?? '');
  return m?.[2] ?? null;
}

export interface SoftwareInfo {
  detected: Detected;
  jar: string | null;
  game: GameRoot;
  instanceName: string | null;
  java: string;
}

/** Software, versions, jar, instance and Java for the overview, from the strongest evidence available. */
export function useSoftware(s: ApiServer | undefined, mc: MinecraftStatus | null | undefined): SoftwareInfo {
  const game = useGameRoot(s);
  const meta = useActiveInstanceMeta(s, game);
  const vars = useStartupVariables(s);
  const lines = useConsole((x) => x.lines);
  // boot lines are near the start of a run: the first 400 held lines are enough and keep this cheap
  const head = useMemo(
    () =>
      lines.slice(0, 400).map((l) =>
        parseAnsi(l.text)
          .map((x) => x.text)
          .join(''),
      ),
    [lines],
  );
  const jar = jarName(vars.data, s?.startup);
  const images = Object.entries(s?.egg.docker_images ?? {}) as [string, string][];
  const imageLabel = images.find(([, img]) => img === s?.image)?.[0] ?? null;
  const detected = detectSoftware({
    instance: meta.data
      ? { software: meta.data.software, version: meta.data.version, build: meta.data.build }
      : null,
    consoleLines: head,
    pingVersion: mc?.reachable ? mc.version : null,
    jar: game.multi ? null : jar,
    eggName: s?.egg.name,
  });
  const javaFromImage = /java[_:-]?(\d+)/i.exec(s?.image ?? '')?.[1];
  return {
    detected,
    jar: game.multi ? null : jar,
    game,
    instanceName: game.multi ? (meta.data?.name ?? game.instance) : null,
    java: meta.data?.java
      ? `Java ${meta.data.java}`
      : (imageLabel ?? (javaFromImage ? `Java ${javaFromImage}` : 'Custom image')),
  };
}

/** Minecraft's own `server-icon.png` (64×64), shared cache with Properties; a data: URL (CSP: no blob: images). */
function useServerIcon(s: ApiServer, root: string | null) {
  const enabled = !!root && can(s, 'files.read-content') && !s.is_suspended;
  const icon = useQuery({
    queryKey: ['server', s.uuid, 'files', 'server-icon', root ?? '/'],
    queryFn: async () => {
      const r = await api.GET('/api/client/servers/{server}/files/contents', {
        params: { path: { server: s.uuid }, query: { file: at(root ?? '/', '/server-icon.png') } },
        parseAs: 'blob',
      });
      const b = r.data as Blob | undefined;
      if (!r.response.ok || !b || typeof b.size !== 'number' || b.size < 8) return null;
      // only a real PNG (signature 89 50 4E 47) becomes the header icon
      const sig = new Uint8Array(await b.slice(0, 4).arrayBuffer());
      return sig[0] === 0x89 && sig[1] === 0x50 && sig[2] === 0x4e && sig[3] === 0x47 ? b : null;
    },
    enabled,
    retry: false,
    staleTime: 300_000,
  });
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!icon.data || typeof FileReader === 'undefined') return setUrl(null);
    let live = true;
    const r = new FileReader();
    r.onload = () => {
      if (live && typeof r.result === 'string' && r.result.startsWith('data:image/')) setUrl(r.result);
    };
    r.readAsDataURL(new Blob([icon.data], { type: 'image/png' }));
    return () => {
      live = false;
    };
  }, [icon.data]);
  return url;
}

/* ---------- header ---------- */

export function ServerHeader({
  server: s,
  state,
  software,
  connBadge,
  actions,
}: {
  server: ApiServer;
  state: PowerState | null | undefined;
  software: SoftwareInfo;
  connBadge: ReactNode;
  actions: ReactNode;
}) {
  const redact = useRedact((x) => x.on);
  const iconUrl = useServerIcon(s, software.game.root);
  const [broken, setBroken] = useState<string | null>(null);
  const icon = iconUrl && iconUrl !== broken ? iconUrl : null;
  const addr = address(s);
  const d = software.detected;
  return (
    <header className="ovhead">
      {icon ? (
        <img className="ovicon" src={icon} alt="" width={64} height={64} onError={() => setBroken(icon)} />
      ) : (
        <span className="ovicon" style={{ background: tileColor(s.name) }} aria-hidden>
          {s.name
            .replace(/[^A-Za-z0-9]/g, '')
            .slice(0, 2)
            .toUpperCase() || '?'}
        </span>
      )}
      <div className="ovtitle">
        <h2>{s.name}</h2>
        <p className="mute">
          {d.name}
          {d.mc ? ` ${d.mc}` : ''} · {s.node_name} · {connBadge}
        </p>
        {s.description ? <p className="mute ovdesc">{s.description}</p> : null}
      </div>
      <div className="ovacts">
        <StatusChip info={describeStatus(s, state)} />
        {addr ? (
          <button
            type="button"
            className="pbtn ol ovaddr"
            title="Copy the address players join with"
            onClick={() => copy(addr, 'Address')}
          >
            <Icon name="copy" size={14} />
            <span className="mono">{redact ? maskAddress(addr) : addr}</span>
          </button>
        ) : null}
        {actions}
      </div>
    </header>
  );
}

/* ---------- live stat strip ---------- */

export function StatStrip({
  server: s,
  r,
  state,
  samples,
}: {
  server: ApiServer;
  r: ResourceUsage | null | undefined;
  state: PowerState | null | undefined;
  samples: { cpu: number; mem: number }[];
}) {
  const memLimit = r?.memory_limit_bytes || s.limits.memory * 1024 * 1024;
  const diskLimit = s.limits.disk * 1024 * 1024;
  return (
    <div className="ovstats">
      <div className="card ovstat">
        <small>CPU</small>
        <b>{r ? `${r.cpu_absolute.toFixed(1)}%` : '—'}</b>
        <Sparkline values={samples.map((x) => x.cpu)} max={s.limits.cpu || 100} />
        <div className="bar">
          <i style={{ width: `${r ? percent(r.cpu_absolute, s.limits.cpu || 100) : 0}%` }} />
        </div>
      </div>
      <div className="card ovstat">
        <small>Memory</small>
        <b>{r ? `${bytes(r.memory_bytes)} / ${bytes(memLimit, 0)}` : '—'}</b>
        <Sparkline values={samples.map((x) => x.mem)} max={memLimit} />
        <div className="bar">
          <i style={{ width: `${r ? percent(r.memory_bytes, memLimit) : 0}%` }} />
        </div>
      </div>
      <div className="card ovstat">
        <small>Disk</small>
        <b>{r ? `${bytes(r.disk_bytes)}${diskLimit ? ` / ${bytes(diskLimit, 0)}` : ''}` : '—'}</b>
        <div className="bar">
          <i style={{ width: `${r && diskLimit ? percent(r.disk_bytes, diskLimit) : 0}%` }} />
        </div>
      </div>
      <div className="card ovstat">
        <small>Uptime</small>
        <b>
          {state === 'running' && r && r.uptime > 0
            ? uptime(r.uptime)
            : state === 'running'
              ? '—'
              : 'Offline'}
        </b>
      </div>
    </div>
  );
}

/* ---------- side sections ---------- */

const KIND_LABEL = {
  plugins: 'Plugin server',
  mods: 'Modded server',
  proxy: 'Proxy',
  vanilla: 'Vanilla server',
  hybrid: 'Mods + plugins',
} as const;

export function SoftwareSection({ server: s, software }: { server: ApiServer; software: SoftwareInfo }) {
  const d = software.detected;
  const kind = d.id ? SOFTWARE_KIND[d.id] : null;
  const multi = software.game.multi;
  return (
    <Section
      title={multi ? 'Active instance' : 'Software'}
      action={
        multi ? (
          <Link to={`/servers/${s.uuid}/instances`}>View all</Link>
        ) : can(s, 'startup.read') ? (
          <Link to={`/servers/${s.uuid}/startup`}>Startup</Link>
        ) : null
      }
    >
      <div className="ovsw">
        <span className="ovswicon" style={{ background: tileColor(d.name) }} aria-hidden>
          {d.name.slice(0, 1).toUpperCase()}
        </span>
        <div className="grow" style={{ minWidth: 0 }}>
          <b className="ell">{multi ? (software.instanceName ?? 'No active instance') : d.name}</b>
          <small className="mute ell">
            {multi ? `${d.name} ` : ''}
            {d.mc ? `Minecraft ${d.mc}` : 'Version unknown'}
            {d.build ? ` · ${d.build}` : ''}
          </small>
        </div>
        {kind ? <span className="chip">{KIND_LABEL[kind]}</span> : null}
      </div>
      {!multi ? (
        <Item label="Jar" mono>
          {software.jar ?? '—'}
        </Item>
      ) : (
        <Item label="Folder" mono>
          {software.game.root ?? '—'}
        </Item>
      )}
      <Item label="Java">{software.java}</Item>
      <Item label="Egg">{s.egg.name}</Item>
      <Item label="Detected">
        <span className="mute">{EVIDENCE_LABEL[d.from]}</span>
      </Item>
    </Section>
  );
}

export function PlayersSection({
  server: s,
  state,
  mc,
  mcAvailable,
}: {
  server: ApiServer;
  state: PowerState | null | undefined;
  mc: MinecraftStatus | null | undefined;
  mcAvailable: boolean;
}) {
  const online = state === 'running' && mc?.reachable;
  const names = mc?.sample ?? [];
  const extra = Math.max(0, (mc?.players_online ?? 0) - names.length);
  return (
    <Section
      title={online ? `Players · ${mc?.players_online ?? 0} / ${mc?.players_max ?? 0}` : 'Players'}
      action={can(s, 'files.read') ? <Link to={`/servers/${s.uuid}/players`}>Manage</Link> : null}
    >
      {online && names.length ? (
        <>
          {names.map((p) => (
            <div key={p.id || p.name} className="ovli ovplayer">
              <PlayerHead name={p.name} uuid={p.id} size={28} />
              <b className="grow ell">{p.name}</b>
              <span className="mute">
                <i className="dot running" aria-hidden /> Online
              </span>
            </div>
          ))}
          {extra ? (
            <div className="ovli">
              <span className="mute">+{extra} more not listed by the server</span>
            </div>
          ) : null}
        </>
      ) : (
        <div className="ovempty">
          <Icon name="at" size={20} />
          <span className="mute">
            {state !== 'running'
              ? 'Start the server to see who is online.'
              : !mcAvailable
                ? 'Live players need the H0rizon extension.'
                : !mc?.reachable
                  ? 'Waiting for the server to answer…'
                  : mc?.players_online
                    ? 'The server hides player names.'
                    : 'Nobody is online right now.'}
          </span>
        </div>
      )}
    </Section>
  );
}

/* ---------- Boot progress ---------- */

/** Shown while the server starts: which boot stage the console shows, with a progress bar. */
export function BootCard({ state }: { state: string | null | undefined }) {
  const lines = useConsole((x) => x.lines);
  const p = useMemo(() => bootProgress(lines), [lines]);
  if (state !== 'starting') return null;
  return (
    <section className="card ovc ovboot" aria-label="Server starting">
      <h3>Starting server</h3>
      <p className="mute">The console below shows each step. Players can join once it says Done.</p>
      <div className="ovprog">
        <div
          className="bar"
          role="progressbar"
          aria-label="Boot progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={p.percent}
        >
          <i style={{ width: `${p.percent}%` }} />
        </div>
        <b>{p.label}</b>
      </div>
    </section>
  );
}

/* ---------- Usage chart ---------- */

const RANGES = [
  { id: '7d', label: 'Last 7 days', seconds: 604_800 },
  { id: '24h', label: 'Last 24 hours', seconds: 86_400 },
  { id: '1h', label: 'Last hour', seconds: 3_600 },
] as const;
type RangeId = (typeof RANGES)[number]['id'];
const POINTS = 96;

export function UsageCard({ server: s, mc }: { server: ApiServer; mc?: MinecraftStatus | null }) {
  const [range, setRange] = useState<RangeId>('24h');
  const r = RANGES.find((x) => x.id === range) ?? RANGES[1];
  const hist = useQuery({
    queryKey: ['server', s.uuid, 'resources', 'history', 'overview', range],
    queryFn: () => {
      const end = new Date();
      const start = new Date(end.getTime() - r.seconds * 1000);
      return unwrap(
        api.GET('/api/client/servers/{server}/resources/history', {
          params: {
            path: { server: s.uuid },
            query: { start: start.toISOString(), end: end.toISOString(), points: POINTS },
          },
        }),
      ).then((d) => d.history as { points: Point[]; limits: Limit[] });
    },
    retry: false,
    refetchInterval: Math.max(30_000, (r.seconds / POINTS) * 1000),
  });
  const points = hist.data?.points ?? [];
  // buckets: the history's own, or (no history on this node) evenly spaced over the range for the players line
  const starts = useMemo(() => {
    if (points.length) return points.map((p) => new Date(p.start).getTime());
    const end = hist.dataUpdatedAt || hist.errorUpdatedAt || Date.now();
    const step = (r.seconds * 1000) / POINTS;
    return Array.from({ length: POINTS }, (_, i) => end - (POINTS - i) * step);
  }, [points, hist.dataUpdatedAt, hist.errorUpdatedAt, r.seconds]);
  const times = starts.map((t) => new Date(t));
  // re-read the browser's player samples whenever a new status check lands
  // biome-ignore lint/correctness/useExhaustiveDependencies: `mc` changes when a new sample was recorded
  const browserSamples = useMemo(() => readPlayerSamples(s.uuid), [s.uuid, mc]);
  // server-recorded counts (extension v0.3); null = not available, use this browser's recording
  const serverHist = useQuery({
    queryKey: ['server', s.uuid, 'h0rizon', 'players-history', range],
    queryFn: () => {
      const end = Date.now();
      return getPlayerHistory(s.uuid, end - r.seconds * 1000, end, POINTS);
    },
    retry: false,
    staleTime: 60_000,
    refetchInterval: 60_000,
  });
  const fromServer = serverHist.data != null;
  const samples = useMemo(
    () =>
      serverHist.data != null
        ? serverHist.data.map((p) => ({ t: new Date(p.start).getTime(), n: p.players, max: p.max_players }))
        : browserSamples,
    [serverHist.data, browserSamples],
  );
  const players = bucketPlayers(samples, starts);
  const slots = Math.max(
    mc?.players_max ?? 0,
    ...samples.map((x) => x.max),
    ...players.map((v) => v ?? 0),
    1,
  );
  const hasPlayers = players.some((v) => v != null);
  const memLimit = s.limits.memory * 1024 * 1024;
  const cpuLimit = s.limits.cpu || 100;
  const cpu = points.map((p) => (p.cpu_average == null ? null : (p.cpu_average / cpuLimit) * 100));
  const mem = points.map((p) =>
    p.memory_average_bytes == null || !memLimit ? null : (p.memory_average_bytes / memLimit) * 100,
  );
  const sum = summarise(points);
  const peak = hasPlayers ? Math.max(...players.map((v) => v ?? 0)) : null;
  const unavailable = hist.error != null;
  const subtitle =
    (unavailable
      ? 'Resource history is unavailable on this node'
      : sum.uptime == null
        ? `${r.label}`
        : `${r.label}: online ${(sum.uptime * 100).toFixed(sum.uptime > 0.999 ? 1 : 0)}%` +
          (sum.cpuAvg != null ? ` · CPU avg ${sum.cpuAvg.toFixed(0)}%` : '') +
          (sum.memPeak != null ? ` · memory peak ${bytes(sum.memPeak)}` : '')) +
    (peak != null ? ` · ${peak} player${peak === 1 ? '' : 's'} at peak` : '');
  const playersFmt = (v: number) => `${Math.round(v)} / ${slots} player${slots === 1 ? '' : 's'}`;
  return (
    <AreaChart
      className="ovchart"
      height={150}
      title="Usage and players"
      subtitle={subtitle}
      actions={
        <div className="segj sm" role="radiogroup" aria-label="Range">
          {RANGES.map((x) => (
            <button
              key={x.id}
              type="button"
              role="radio"
              aria-checked={range === x.id}
              className={range === x.id ? 'on' : ''}
              onClick={() => setRange(x.id)}
            >
              {x.label}
            </button>
          ))}
        </div>
      }
      times={times}
      series={[
        { key: 'mem', label: 'Memory (% of limit)', values: points.length ? mem : starts.map(() => null) },
        {
          key: 'cpu',
          label: `CPU (% of ${s.limits.cpu ? 'limit' : 'one core'})`,
          values: points.length ? cpu : starts.map(() => null),
        },
        {
          key: 'players',
          label: fromServer ? 'Players' : 'Players (seen by this browser)',
          values: players,
          max: slots,
          line: true,
          format: playersFmt,
        },
      ]}
      max={100}
      format={(v) => `${v.toFixed(0)}%`}
      loading={hist.isPending}
      footer={
        mc === null
          ? 'Players over time need the H0rizon extension.'
          : !hasPlayers
            ? fromServer
              ? 'No players recorded in this range yet.'
              : 'Players are recorded by this browser while the panel is open; nothing seen yet in this range.'
            : undefined
      }
      empty={
        unavailable
          ? 'No history: the node has it turned off or runs an older Wings. Players appear here once seen.'
          : undefined
      }
    />
  );
}
