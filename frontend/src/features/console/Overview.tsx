import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { AreaChart } from '@/components/ui/AreaChart';
import { Icon } from '@/components/ui/Icon';
import { describeStatus, StatusChip } from '@/components/ui/Status';
import { address } from '@/features/dashboard/ServerCard';
import { useActiveInstanceMeta, useGameRoot } from '@/features/instances/gameRoot';
import { softwareLabel } from '@/features/instances/model';
import { useConsole } from '@/features/servers/socket';
import { api, unwrap } from '@/lib/api/client';
import type { MinecraftStatus } from '@/lib/api/h0rizon';
import type { ApiServer, PowerState } from '@/lib/api/types';
import { bootProgress } from '@/lib/console/startup';
import { bytes, uptime } from '@/lib/format';
import { can } from '@/lib/permissions';
import { maskAddress, useRedact } from '@/lib/redact';
import { toast } from '@/stores/toast';
import { type Limit, type Point, summarise } from './HistoryPage';

const copy = (text: string, what: string) =>
  navigator.clipboard?.writeText(text).then(() => toast(`${what} copied`));

/** Two-letter tile for a name (no third-party head/icon services: player names stay in the panel). */
function Mono({ name, big = false }: { name: string; big?: boolean }) {
  const initials =
    name
      .replace(/[^A-Za-z0-9]/g, '')
      .slice(0, 2)
      .toUpperCase() || '?';
  return (
    <span className={big ? 'ovmono big' : 'ovmono'} aria-hidden>
      {initials}
    </span>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="ovrow">
      <span className="mute">{label}</span>
      <span className="ovval">{children}</span>
    </div>
  );
}

/* ---------- Server ---------- */

export function ServerCard({
  server: s,
  state,
  uptimeMs,
  mc,
}: {
  server: ApiServer;
  state: PowerState | null | undefined;
  uptimeMs: number | null;
  mc: MinecraftStatus | null | undefined;
}) {
  const redact = useRedact((x) => x.on);
  const addr = address(s);
  const live = state === 'running' && mc?.reachable;
  return (
    <section className="card ovc" aria-label="Server">
      <div className="ovh">
        <h3 className="grow">Server</h3>
      </div>
      <div className="ovhero">
        <Mono name={s.name} big />
        <div className="grow" style={{ minWidth: 0 }}>
          <b className="ell">{s.name}</b>
          <StatusChip info={describeStatus(s, state)} />
        </div>
      </div>
      <Row label="Players">
        {live
          ? `${mc?.players_online ?? 0} / ${mc?.players_max ?? 0} online`
          : state === 'running'
            ? '—'
            : 'Offline'}
      </Row>
      <Row label="Address">
        {addr ? (
          <>
            <span className="mono">{redact ? maskAddress(addr) : addr}</span>
            <button
              type="button"
              className="ib"
              aria-label="Copy address"
              title="Copy address"
              onClick={() => copy(addr, 'Address')}
            >
              <Icon name="copy" size={14} />
            </button>
          </>
        ) : (
          <span className="mute">No allocation</span>
        )}
      </Row>
      <Row label="Version">{live && mc?.version ? mc.version : '—'}</Row>
      <Row label="Uptime">{uptimeMs && uptimeMs > 0 ? uptime(uptimeMs) : '—'}</Row>
      <Row label="Node">{s.node_name}</Row>
    </section>
  );
}

/* ---------- Active instance / software ---------- */

type Variable = { env_variable: string; value: string; default_value?: string | null };

function useStartupVariables(server: ApiServer) {
  return useQuery({
    queryKey: ['server', server.uuid, 'startup', 'variables'],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/startup/variables', {
          params: { path: { server: server.uuid } },
        }),
      ).then((d) => d.variables as Variable[]),
    enabled: can(server, 'startup.read'),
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

export function InstanceCard({ server: s }: { server: ApiServer }) {
  const game = useGameRoot(s);
  const meta = useActiveInstanceMeta(s, game);
  const vars = useStartupVariables(s);
  const images = Object.entries(s.egg.docker_images ?? {}) as [string, string][];
  const imageLabel = images.find(([, img]) => img === s.image)?.[0] ?? 'Custom image';
  const jar = jarName(vars.data, s.startup);

  if (game.multi) {
    const m = meta.data;
    return (
      <section className="card ovc" aria-label="Active instance">
        <div className="ovh">
          <h3 className="grow">Active instance</h3>
          <Link to={`/servers/${s.uuid}/instances`}>View all</Link>
        </div>
        {game.instance ? (
          <div className="ovtile">
            <Icon name="box" size={20} />
            <div className="grow" style={{ minWidth: 0 }}>
              <b className="ell">{m?.name ?? game.instance}</b>
              <small className="mute">
                {m ? `${softwareLabel(m.software)} ${m.version}` : 'Details unavailable'}
                {m?.build ? ` · build ${m.build}` : ''}
              </small>
            </div>
          </div>
        ) : (
          <div className="ovtile">
            <Icon name="box" size={20} />
            <span className="mute">No instance is active yet.</span>
          </div>
        )}
        <Row label="Java">{m?.java ? `Java ${m.java}` : imageLabel}</Row>
        <Row label="Folder">
          <span className="mono">{game.root ?? '—'}</span>
        </Row>
        <Row label="Egg">{s.egg.name}</Row>
      </section>
    );
  }
  return (
    <section className="card ovc" aria-label="Software">
      <div className="ovh">
        <h3 className="grow">Software</h3>
        {can(s, 'startup.read') ? <Link to={`/servers/${s.uuid}/startup`}>Startup</Link> : null}
      </div>
      <div className="ovtile">
        <Icon name="box" size={20} />
        <div className="grow" style={{ minWidth: 0 }}>
          <b className="ell">{s.egg.name}</b>
          <small className="mute">Single setup · instances need the H0rizon egg</small>
        </div>
      </div>
      <Row label="Jar">
        <span className="mono">{jar ?? '—'}</span>
      </Row>
      <Row label="Java">{imageLabel}</Row>
      <Row label="Image">
        <span className="mono ell" title={s.image}>
          {s.image}
        </span>
      </Row>
    </section>
  );
}

/* ---------- Players ---------- */

export function PlayersCard({
  server: s,
  state,
  mc,
  mcAvailable,
}: {
  server: ApiServer;
  state: string | null | undefined;
  mc: MinecraftStatus | null | undefined;
  mcAvailable: boolean;
}) {
  const online = state === 'running' && mc?.reachable;
  const names = mc?.sample ?? [];
  const extra = Math.max(0, (mc?.players_online ?? 0) - names.length);
  return (
    <section className="card ovc" aria-label="Players">
      <div className="ovh">
        <h3 className="grow">Players</h3>
        {can(s, 'files.read') ? <Link to={`/servers/${s.uuid}/players`}>Manage</Link> : null}
      </div>
      {online ? (
        <>
          <div className="ovbig">
            <b>{mc?.players_online ?? 0}</b>
            <span className="mute"> / {mc?.players_max ?? 0} online</span>
          </div>
          <div className="bar" aria-hidden>
            <i
              style={{
                width: `${Math.min(100, ((mc?.players_online ?? 0) / Math.max(1, mc?.players_max ?? 1)) * 100)}%`,
              }}
            />
          </div>
          {names.length ? (
            <ul className="ovplayers" aria-label="Online players">
              {names.map((p) => (
                <li key={p.id || p.name}>
                  <Mono name={p.name} /> {p.name}
                </li>
              ))}
              {extra ? <li className="mute">+{extra} more</li> : null}
            </ul>
          ) : (
            <p className="mute" style={{ margin: '10px 0 0' }}>
              {mc?.players_online ? 'The server hides player names.' : 'Nobody is online right now.'}
            </p>
          )}
        </>
      ) : (
        <p className="mute" style={{ margin: 0 }}>
          {state !== 'running'
            ? 'Start the server to see who is online.'
            : !mcAvailable
              ? 'Live player counts need the H0rizon extension.'
              : 'Waiting for the server to answer…'}
        </p>
      )}
    </section>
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

export function UsageCard({ server: s }: { server: ApiServer }) {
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
  const times = points.map((p) => new Date(p.start));
  const memLimit = s.limits.memory * 1024 * 1024;
  const cpuLimit = s.limits.cpu || 100;
  const cpu = points.map((p) => (p.cpu_average == null ? null : (p.cpu_average / cpuLimit) * 100));
  const mem = points.map((p) =>
    p.memory_average_bytes == null || !memLimit ? null : (p.memory_average_bytes / memLimit) * 100,
  );
  const sum = summarise(points);
  const unavailable = hist.error != null;
  const subtitle = unavailable
    ? 'Resource history is unavailable on this node.'
    : sum.uptime == null
      ? `${r.label}`
      : `${r.label}: online ${(sum.uptime * 100).toFixed(sum.uptime > 0.999 ? 1 : 0)}%` +
        (sum.cpuAvg != null ? ` · CPU avg ${sum.cpuAvg.toFixed(0)}%` : '') +
        (sum.memPeak != null ? ` · memory peak ${bytes(sum.memPeak)}` : '');
  return (
    <AreaChart
      title="Resource usage"
      subtitle={subtitle}
      actions={
        <div className="segj" role="radiogroup" aria-label="Range">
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
        { key: 'mem', label: 'Memory (% of limit)', values: mem },
        { key: 'cpu', label: `CPU (% of ${s.limits.cpu ? 'limit' : 'one core'})`, values: cpu },
      ]}
      max={100}
      format={(v) => `${v.toFixed(0)}%`}
      loading={hist.isPending}
      empty={unavailable ? 'No history: the node has it turned off or runs an older Wings.' : undefined}
    />
  );
}

export { Mono };
