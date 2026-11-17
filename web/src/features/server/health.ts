// The server health score (design system HealthScore: start at 100 and subtract), from the facts the app has:
// plugin/mod errors in the console, crashes in the activity log, 24-hour CPU and memory averages, disk use and the
// latest backup. Not scored yet (no source; see docs/DESIGN_GAPS.md): TPS, waiting updates, Java version.
import { ago } from '@h0/core/time';
import type { PluginError } from './logFacts';

export interface HealthFactor {
  key: string;
  label: string;
  /** points this costs now (the fix would add them back) */
  points: number;
  tone: 'bd' | 'wn' | 'ok';
}

export interface HealthInput {
  errors: readonly PluginError[];
  crashes7d: number;
  /** 24-hour averages as a share of the limit (0..1), null = unknown */
  memAvg: number | null;
  cpuAvg: number | null;
  /** disk used / limit (0..1), null = no limit */
  disk: number | null;
  /** latest backup time (ms) or null = none; undefined = can't read backups */
  lastBackup: number | null | undefined;
  now?: number;
}

export function healthScore(i: HealthInput): { score: number; factors: HealthFactor[] } {
  const f: HealthFactor[] = [];
  const errTypes = i.errors.length;
  if (errTypes) {
    const top = i.errors[0];
    f.push({
      key: 'errors',
      label: errTypes === 1 && top ? `${top.plugin} errors` : `Errors from ${errTypes} plugins`,
      points: Math.min(20, errTypes * 4),
      tone: 'bd',
    });
  }
  if (i.crashes7d)
    f.push({
      key: 'crash',
      label: `${i.crashes7d} crash${i.crashes7d === 1 ? '' : 'es'} this week`,
      points: Math.min(15, i.crashes7d * 5),
      tone: 'bd',
    });
  if (i.memAvg != null && i.memAvg > 0.8)
    f.push({ key: 'mem', label: 'Memory near limit', points: i.memAvg > 0.9 ? 10 : 5, tone: 'wn' });
  if (i.cpuAvg != null && i.cpuAvg > 0.8)
    f.push({ key: 'cpu', label: 'CPU near limit', points: i.cpuAvg > 0.95 ? 10 : 5, tone: 'wn' });
  if (i.disk != null && i.disk > 0.9)
    f.push({ key: 'disk', label: 'Disk almost full', points: 5, tone: 'wn' });
  const now = i.now ?? Date.now();
  if (i.lastBackup !== undefined && (i.lastBackup == null || now - i.lastBackup > 48 * 3_600_000))
    f.push({ key: 'backup', label: 'No backup in 48 hours', points: 8, tone: 'wn' });
  const score = Math.max(0, 100 - f.reduce((a, x) => a + x.points, 0));
  return { score, factors: f.sort((a, b) => b.points - a.points) };
}

/** One row of HealthScoreDialog's lists, the same shape the extension's `health` route returns. */
export interface HealthRow {
  key: string;
  title: string;
  evidence: string;
  points: number;
  tone: 'bad' | 'warn' | 'info';
}
export interface HealthView {
  score: number;
  factors: HealthRow[];
  good: { key: string; label: string; value: string }[];
  notCounted: string[];
}

const pct = (v: number) => `${Math.round(v * 100)} %`;

/** The browser-side score as dialog rows (used without the extension). */
export function healthView(i: HealthInput): HealthView {
  const { score, factors } = healthScore(i);
  const top = i.errors[0];
  const evidence: Record<string, string> = {
    errors: top
      ? `${top.kind ? `${top.kind}, ` : ''}${top.count} ${top.count === 1 ? 'time' : 'times'} in the console · ${top.plugin}`
      : '',
    crash: 'From the activity log',
    mem: i.memAvg != null ? `${pct(i.memAvg)} on average` : '',
    cpu: i.cpuAvg != null ? `${pct(i.cpuAvg)} on average` : '',
    disk: i.disk != null ? `${pct(i.disk)} used` : '',
    backup: i.lastBackup ? 'The last one is older than 2 days' : 'This server has no backups yet',
  };
  const keyOf: Record<string, string> = { mem: 'memory' };
  const rows: HealthRow[] = factors.map((f) => ({
    key: keyOf[f.key] ?? f.key,
    title: f.label,
    evidence: evidence[f.key] ?? '',
    points: f.points,
    tone: f.tone === 'bd' ? 'bad' : f.tone === 'wn' ? 'warn' : 'info',
  }));
  const has = (k: string) => factors.some((f) => f.key === k);
  const good: HealthView['good'] = [];
  if (!i.errors.length) good.push({ key: 'errors', label: 'Console', value: 'no plugin errors' });
  if (i.cpuAvg != null && !has('cpu')) good.push({ key: 'cpu', label: 'CPU', value: `${pct(i.cpuAvg)} avg` });
  if (i.memAvg != null && !has('mem'))
    good.push({ key: 'memory', label: 'Memory', value: `${pct(i.memAvg)} avg` });
  if (i.lastBackup && !has('backup'))
    good.push({ key: 'backup', label: 'Backups', value: ago(new Date(i.lastBackup).toISOString(), i.now) });
  if (i.disk != null && !has('disk')) good.push({ key: 'disk', label: 'Disk', value: pct(i.disk) });
  const notCounted = ['tps', 'crash', 'updates', 'java'];
  if (i.memAvg == null) notCounted.push('memory');
  if (i.cpuAvg == null) notCounted.push('cpu');
  if (i.lastBackup === undefined) notCounted.push('backup');
  return { score, factors: rows, good, notCounted };
}
