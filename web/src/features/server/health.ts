// The server health score (design system HealthScore: start at 100 and subtract), from the facts the app has:
// plugin/mod errors in the console, crashes in the activity log, 24-hour CPU and memory averages, disk use and the
// latest backup. Not scored yet (no source; see docs/DESIGN_GAPS.md): TPS, waiting updates, Java version.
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
