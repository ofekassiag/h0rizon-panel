import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { Icon } from '@/components/ui/Icon';
import { LineChart } from '@/components/ui/LineChart';
import { Loading, Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { ApiError, api, unwrap } from '@/lib/api/client';
import { useServer } from '@/lib/api/queries';
import { bytes } from '@/lib/format';

/**
 * Resource History (Calagopus 1.2.9 + Wings 1.2.9, docs /docs/panel/features/server/console#resource-history):
 * `GET resources/history?start&end&points` returns per-slice averages/peaks plus the limits in effect.
 */
const RANGES = {
  '1h': 3600,
  '6h': 21600,
  '24h': 86400,
  '7d': 604800,
  '30d': 2592000,
  '1y': 31536000,
} as const;
type Range = keyof typeof RANGES;
const POINTS = 120;

export type Point = {
  start: string;
  states?: { offline: number; starting: number; stopping: number; running: number } | null;
  sampled_seconds?: number | null;
  cpu_average?: number | null;
  cpu_max?: number | null;
  memory_average_bytes?: number | null;
  memory_max_bytes?: number | null;
  disk_bytes?: number | null;
  network_rx_bytes?: number | null;
  network_tx_bytes?: number | null;
};
export type Limit = { since: string; memory_limit_bytes: number; cpu_limit: number };

/** Limit in effect at time t (limits are change points, newest wins). */
export function limitAt(limits: Limit[], t: number): Limit | null {
  let cur: Limit | null = null;
  for (const l of [...limits].sort((a, b) => a.since.localeCompare(b.since)))
    if (new Date(l.since).getTime() <= t) cur = l;
  return cur;
}

export function summarise(points: Point[]) {
  const st = points.reduce(
    (a, p) =>
      p.states
        ? {
            run: a.run + p.states.running,
            all: a.all + p.states.running + p.states.offline + p.states.starting + p.states.stopping,
          }
        : a,
    { run: 0, all: 0 },
  );
  const running = points.filter((p) => (p.states?.running ?? 0) > 0);
  const avg = (xs: (number | null | undefined)[]) => {
    const v = xs.filter((x): x is number => x != null);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  const max = (xs: (number | null | undefined)[]) => {
    const v = xs.filter((x): x is number => x != null);
    return v.length ? Math.max(...v) : null;
  };
  return {
    uptime: st.all ? st.run / st.all : null,
    cpuAvg: avg(running.map((p) => p.cpu_average)),
    cpuPeak: max(running.map((p) => p.cpu_max)),
    memAvg: avg(running.map((p) => p.memory_average_bytes)),
    memPeak: max(running.map((p) => p.memory_max_bytes)),
    rx: points.reduce((a, p) => a + (p.network_rx_bytes ?? 0), 0),
    tx: points.reduce((a, p) => a + (p.network_tx_bytes ?? 0), 0),
    disk: [...points].reverse().find((p) => p.disk_bytes != null)?.disk_bytes ?? null,
  };
}

export type StateKind = 'running' | 'changing' | 'offline' | 'none';
/** Dominant state in a time slice (`starting` + `stopping` count as one "changing" state). */
export function sliceState(st: Point['states']): StateKind {
  if (!st) return 'none';
  const changing = st.starting + st.stopping;
  const total = st.running + st.offline + changing;
  if (!total) return 'none';
  if (st.running >= st.offline && st.running >= changing) return 'running';
  return changing > st.offline ? 'changing' : 'offline';
}
const STATE_LABEL: Record<StateKind, string> = {
  running: 'Running',
  changing: 'Starting/stopping',
  offline: 'Offline',
  none: 'No data',
};

/** Strip of the server state over the range (stock HistoryStateTimeline); status colours always with a legend. */
function StateTimeline({ points, times }: { points: Point[]; times: Date[] }) {
  const kinds = points.map((p) => sliceState(p.states));
  const share = (k: StateKind) => kinds.filter((x) => x === k).length / Math.max(1, kinds.length);
  const summary = (['running', 'changing', 'offline', 'none'] as const)
    .filter((k) => share(k) > 0)
    .map((k) => `${STATE_LABEL[k]} ${(share(k) * 100).toFixed(0)}%`)
    .join(', ');
  return (
    <section className="card" aria-label="Server state over time">
      <div className="hdr" style={{ margin: '0 0 8px', flexWrap: 'wrap' }}>
        <h3 className="grow" style={{ margin: 0 }}>
          State
        </h3>
        {(['running', 'changing', 'offline', 'none'] as const).map((k) => (
          <small key={k} className="mute" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <i className={`stl ${k}`} aria-hidden /> {STATE_LABEL[k]}
          </small>
        ))}
      </div>
      <div className="stline" role="img" aria-label={`Server state: ${summary || 'no data'}`}>
        {kinds.map((k, i) => (
          <i
            // biome-ignore lint/suspicious/noArrayIndexKey: one slice per time bucket, positional
            key={i}
            className={`stl ${k}`}
            title={`${times[i]?.toLocaleString() ?? ''}: ${STATE_LABEL[k]}`}
          />
        ))}
      </div>
    </section>
  );
}

export function HistoryPage() {
  const { id = '' } = useParams();
  const server = useServer(id);
  const [params, setParams] = useSearchParams();
  const rp = params.get('range') ?? '';
  const range: Range = Object.hasOwn(RANGES, rp) ? (rp as Range) : '24h';
  // ranges stepped back from now; capped so the date stays valid (about 50 years back at most)
  const offset = Math.min(
    Math.max(0, Math.floor(Number(params.get('back')) || 0)),
    Math.floor((50 * 31_536_000) / RANGES[range]),
  );
  const [hover, setHover] = useState<number | null>(null);
  const span = RANGES[range];
  // "now" advances on every live refetch (offset 0), so an open page keeps showing new data
  const [now, setNow] = useState(() => Date.now());
  const end = new Date(now - offset * span * 1000);
  const start = new Date(end.getTime() - span * 1000);
  const hist = useQuery({
    queryKey: ['server', id, 'resources', 'history', range, offset, offset === 0 ? 'live' : now],
    queryFn: () => {
      const n = offset === 0 ? Date.now() : now;
      if (offset === 0 && n - now > 1000) setNow(n);
      const end = new Date(n - offset * span * 1000);
      const start = new Date(end.getTime() - span * 1000);
      return unwrap(
        api.GET('/api/client/servers/{server}/resources/history', {
          params: {
            path: { server: id },
            query: { start: start.toISOString(), end: end.toISOString(), points: POINTS },
          },
        }),
      ).then((d) => d.history as { resolution: number; points: Point[]; limits: Limit[] });
    },
    retry: false,
    refetchInterval: offset === 0 ? Math.max(30_000, (span / POINTS) * 1000) : false,
  });
  const set = (r: Range, back: number) =>
    setParams(back ? { range: r, back: String(back) } : { range: r }, { replace: true });

  if (server.isPending)
    return (
      <Loading label="Loading history">
        <Skeleton h={300} r={14} />
      </Loading>
    );
  if (server.error) return <ErrorState error={server.error} onRetry={() => server.refetch()} />;
  const s = server.data;

  const header = (
    <>
      <div className="hdr">
        <Link className="ib" aria-label="Back to console" to={`/servers/${id}`}>
          <Icon name="back" />
        </Link>
        <div className="grow">
          <h2>Resource history</h2>
          <p className="mute">
            {start.toLocaleString()} – {offset === 0 ? 'now' : end.toLocaleString()}
          </p>
        </div>
        <div className="seg" role="radiogroup" aria-label="Range">
          {(Object.keys(RANGES) as Range[]).map((r) => (
            <button
              key={r}
              type="button"
              role="radio"
              aria-checked={range === r}
              className={range === r ? 'on' : ''}
              onClick={() => set(r, 0)}
            >
              {r}
            </button>
          ))}
        </div>
        <button type="button" className="ib" aria-label="Earlier" onClick={() => set(range, offset + 1)}>
          <Icon name="arrl" size={14} />
        </button>
        <button
          type="button"
          className="ib"
          aria-label="Later"
          disabled={offset === 0}
          onClick={() => set(range, offset - 1)}
        >
          <Icon name="arrr" size={14} />
        </button>
        {offset ? (
          <button type="button" className="pbtn ol" onClick={() => set(range, 0)}>
            Jump to now
          </button>
        ) : null}
      </div>
    </>
  );

  if (hist.isPending)
    return (
      <>
        {header}
        <Skeleton h={300} r={14} />
      </>
    );
  if (hist.error)
    return (
      <>
        {header}
        {hist.error instanceof ApiError && (hist.error.status === 417 || hist.error.status === 404) ? (
          <EmptyState>
            Resource history is unavailable: the node has it turned off or runs a Wings version older than
            1.2.9.
          </EmptyState>
        ) : (
          <ErrorState error={hist.error} onRetry={() => hist.refetch()} />
        )}
      </>
    );

  const { points, limits, resolution } = hist.data;
  const times = points.map((p) => new Date(p.start));
  const sum = summarise(points);
  const lim = (p: Point) => limitAt(limits, new Date(p.start).getTime());
  const slice = Math.max(1, resolution || span / POINTS);
  const pct = (v: number) => `${v.toFixed(v < 10 ? 1 : 0)}%`;
  const rate = (v: number) => `${bytes(v)}/s`;
  const diskLimit = s.limits.disk ? s.limits.disk * 1024 * 1024 : null;

  return (
    <>
      {header}
      <div className="stats">
        <div className="card stat">
          <small>Uptime</small>
          <b>{sum.uptime == null ? '—' : `${(sum.uptime * 100).toFixed(1)}% running`}</b>
        </div>
        <div className="card stat">
          <small>CPU (avg · peak, running)</small>
          <b>{sum.cpuAvg == null ? '—' : `${pct(sum.cpuAvg)} · ${pct(sum.cpuPeak ?? 0)}`}</b>
        </div>
        <div className="card stat">
          <small>Memory (avg · peak)</small>
          <b>{sum.memAvg == null ? '—' : `${bytes(sum.memAvg)} · ${bytes(sum.memPeak ?? 0)}`}</b>
        </div>
        <div className="card stat">
          <small>Network in · out</small>
          <b>
            {bytes(sum.rx)} · {bytes(sum.tx)}
          </b>
        </div>
        <div className="card stat">
          <small>Disk</small>
          <b>{sum.disk == null ? '—' : bytes(sum.disk)}</b>
        </div>
      </div>
      <div style={{ display: 'grid', gap: 12 }}>
        <StateTimeline points={points} times={times} />
        <LineChart
          title="CPU load"
          times={times}
          hover={hover}
          onHover={setHover}
          format={pct}
          series={[
            {
              key: 'avg',
              label: 'Average',
              color: 'var(--series-1)',
              values: points.map((p) => p.cpu_average ?? null),
            },
            {
              key: 'max',
              label: 'Peak',
              color: 'var(--series-1)',
              dashed: true,
              values: points.map((p) => p.cpu_max ?? null),
            },
          ]}
          limit={
            points.some((p) => (lim(p)?.cpu_limit ?? 0) > 0)
              ? points.map((p) => lim(p)?.cpu_limit || null)
              : null
          }
        />
        <LineChart
          title="Memory"
          times={times}
          hover={hover}
          onHover={setHover}
          format={(v) => bytes(v, 0)}
          series={[
            {
              key: 'avg',
              label: 'Average',
              color: 'var(--series-1)',
              values: points.map((p) => p.memory_average_bytes ?? null),
            },
            {
              key: 'max',
              label: 'Peak',
              color: 'var(--series-1)',
              dashed: true,
              values: points.map((p) => p.memory_max_bytes ?? null),
            },
          ]}
          limit={
            points.some((p) => (lim(p)?.memory_limit_bytes ?? 0) > 0)
              ? points.map((p) => lim(p)?.memory_limit_bytes || null)
              : null
          }
        />
        <LineChart
          title="Network"
          times={times}
          hover={hover}
          onHover={setHover}
          format={rate}
          series={[
            {
              key: 'rx',
              label: 'Inbound',
              color: 'var(--series-1)',
              values: points.map((p) => (p.network_rx_bytes == null ? null : p.network_rx_bytes / slice)),
            },
            {
              key: 'tx',
              label: 'Outbound',
              color: 'var(--series-2)',
              values: points.map((p) => (p.network_tx_bytes == null ? null : p.network_tx_bytes / slice)),
            },
          ]}
        />
        <LineChart
          title="Disk usage"
          times={times}
          hover={hover}
          onHover={setHover}
          format={(v) => bytes(v, 0)}
          series={[
            {
              key: 'disk',
              label: 'Stored',
              color: 'var(--series-1)',
              values: points.map((p) => p.disk_bytes ?? null),
            },
          ]}
          limit={diskLimit ? points.map(() => diskLimit) : null}
        />
      </div>
      <p className="cap">
        Recorded by the node. Gaps mean nothing was recorded (server off, or before the node was updated).
      </p>
    </>
  );
}
