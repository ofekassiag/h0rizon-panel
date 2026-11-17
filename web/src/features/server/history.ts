// Turns Calagopus resource history (GET /api/client/servers/{s}/resources/history [Verified: openapi 1.2.9]) and the
// extension's player history (h0rizon/minecraft/players/history, v0.3) into what the ServerOverview charts draw.
import type { UptimeState } from '@h0/ds';

export type HistPoint = {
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

const sampled = (p: HistPoint) => {
  const s = p.states;
  return s ? s.offline + s.starting + s.stopping + s.running : 0;
};

/** Share of the slice the server was running (0..1), or null when nothing was sampled. */
export function runningShare(p: HistPoint): number | null {
  const total = sampled(p);
  return total > 0 ? (p.states?.running ?? 0) / total : null;
}

/** One uptime segment per slice: up (≥ 99 % running), part (some), down (none), null (no samples). */
export function uptimeStates(points: readonly HistPoint[]): UptimeState[] {
  return points.map((p) => {
    const r = runningShare(p);
    return r == null ? null : r >= 0.99 ? 'up' : r > 0 ? 'part' : 'down';
  });
}

/** Running share over all sampled slices, or null. */
export function onlineShare(points: readonly HistPoint[]): number | null {
  let run = 0;
  let all = 0;
  for (const p of points) {
    all += sampled(p);
    run += p.states?.running ?? 0;
  }
  return all > 0 ? run / all : null;
}

export function summarise(points: readonly HistPoint[]) {
  const cpu = points.map((p) => p.cpu_average).filter((v): v is number => v != null);
  const mem = points
    .map((p) => p.memory_max_bytes ?? p.memory_average_bytes)
    .filter((v): v is number => v != null);
  return {
    online: onlineShare(points),
    cpuAvg: cpu.length ? cpu.reduce((a, b) => a + b, 0) / cpu.length : null,
    memPeak: mem.length ? Math.max(...mem) : null,
  };
}

/**
 * When players are online: 7 weekday rows (Mon first) × 12 two-hour columns, each the mean player count in that
 * slot over the samples, scaled 0..1 by the busiest slot. `samples`: [time ms, players].
 */
export function weekHeat(samples: readonly [number, number][]): number[][] | null {
  const sum = Array.from({ length: 7 }, () => new Array<number>(12).fill(0));
  const cnt = Array.from({ length: 7 }, () => new Array<number>(12).fill(0));
  for (const [t, n] of samples) {
    const d = new Date(t);
    const row = (d.getDay() + 6) % 7;
    const col = Math.floor(d.getHours() / 2);
    const sr = sum[row] as number[];
    const cr = cnt[row] as number[];
    sr[col] = (sr[col] ?? 0) + n;
    cr[col] = (cr[col] ?? 0) + 1;
  }
  const mean = sum.map((r, i) =>
    r.map((v, j) => {
      const c = cnt[i]?.[j] ?? 0;
      return c ? v / c : 0;
    }),
  );
  const top = Math.max(...mean.flat());
  if (!(top > 0)) return null;
  return mean.map((r) => r.map((v) => v / top));
}

/** n evenly spaced axis labels (HH:MM, or weekday for multi-day ranges) between start and end. */
export function axisLabels(startMs: number, endMs: number, n = 7): string[] {
  const span = endMs - startMs;
  const days = span > 2 * 86_400_000;
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(startMs + (span * i) / (n - 1));
    return span > 10 * 86_400_000
      ? d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
      : days
        ? d.toLocaleDateString(undefined, { weekday: 'short' })
        : d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false });
  });
}

/** n empty slices between start and end: charts draw them as 0 when a node keeps no history (owner, 2026-11-17). */
export function blankPoints(startMs: number, endMs: number, n: number): HistPoint[] {
  const step = (endMs - startMs) / n;
  return Array.from({ length: n }, (_, i) => ({ start: new Date(startMs + i * step).toISOString() }));
}
