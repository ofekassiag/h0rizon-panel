// Helpers for the Schedules page (design system Schedules): runs inside a time window for the timeline lanes, the
// quiet window from player history, the colour slot, the kind (for the filter tabs) and the last result.
// Calagopus keeps only `last_run` and `last_failure` per schedule [Verified: openapi 1.2.9 ApiServerSchedule].
import { type Action, nextCronRuns, type Schedule, type Trigger } from './model';

/** Cron runs of a schedule between `from` and `to` (at most `cap`), in the schedule's time zone. */
export function runsBetween(triggers: Trigger[], from: Date, to: Date, tz: string, cap = 200): Date[] {
  const out: Date[] = [];
  for (const t of triggers) {
    if (t.type !== 'cron') continue;
    for (const d of nextCronRuns(t.schedule, from, cap, tz, to)) {
      if (d >= to) break;
      out.push(d);
    }
  }
  return out.sort((a, b) => a.getTime() - b.getTime()).slice(0, cap);
}

/** Average players per hour of the day (0–23, local to `tz`) from history points. */
export function hourlyAverage(points: { start: string; players: number }[], tz: string): number[] {
  const sum = new Array<number>(24).fill(0);
  const n = new Array<number>(24).fill(0);
  const fmt = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: tz });
  for (const p of points) {
    const h = Number(fmt.format(new Date(p.start))) % 24;
    sum[h] = (sum[h] ?? 0) + p.players;
    n[h] = (n[h] ?? 0) + 1;
  }
  return sum.map((s, i) => (n[i] ? s / (n[i] as number) : 0));
}

/** The `len`-hour window (wrapping past midnight) with the fewest players: its start hour and average. */
export function quietWindow(avg: number[], len = 4): { start: number; avg: number } {
  let best = { start: 0, avg: Number.POSITIVE_INFINITY };
  for (let s = 0; s < 24; s++) {
    let t = 0;
    for (let k = 0; k < len; k++) t += avg[(s + k) % 24] ?? 0;
    if (t / len < best.avg) best = { start: s, avg: t / len };
  }
  return best;
}

/** Colour slot 1–5: the saved choice, else a stable one from the uuid. */
export function colourSlot(uuid: string, saved?: number | null): number {
  if (saved && saved >= 1 && saved <= 5) return saved;
  let h = 0;
  for (const c of uuid) h = (h * 31 + c.charCodeAt(0)) % 9973;
  return (h % 5) + 1;
}

export type Kind = 'restart' | 'backup' | 'command';

/** What a schedule mostly does, for the filter tabs. */
export function kindOf(actions: Action[]): Kind {
  if (actions.some((a) => a.type === 'send_power')) return 'restart';
  if (actions.some((a) => a.type === 'create_backup')) return 'backup';
  return 'command';
}

export type LastResult = 'ok' | 'failed' | 'never';

/** The last run's result: failed when the last failure is the last run (or later). */
export function lastResult(s: Pick<Schedule, 'last_run' | 'last_failure'>): LastResult {
  if (!s.last_run && !s.last_failure) return 'never';
  if (s.last_failure && (!s.last_run || s.last_failure >= s.last_run)) return 'failed';
  return 'ok';
}

/** Total time the Wait steps add up to, in ms. */
export function totalWait(actions: Action[]): number {
  return actions.reduce(
    (t, a) => t + (a.type === 'sleep' ? Number((a as { duration?: number }).duration ?? 0) : 0),
    0,
  );
}

export function durationText(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  if (m < 60) return r ? `${m} min ${r} s` : `${m} min`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
}
