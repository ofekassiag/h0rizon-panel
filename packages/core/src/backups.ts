// Backups tab helpers (design system Backups): row state, short checksums, and the "automatic backups" schedule.
// Calagopus has no automatic-backup setting of its own; automatic backups are an ordinary schedule with a cron
// trigger and a create_backup step (stock panel and v1 template "Backup every 6 hours"), so the settings card reads
// and writes that schedule [Verified: openapi 1.2.9 schedules + steps].
import type { components } from './api/schema';
import { nextCronRun } from './schedules/next';

export type Backup = components['schemas']['ApiServerBackup'];

export type BackupState = 'progress' | 'ok' | 'failed' | 'deleting';
export function backupState(b: {
  completed?: string | null;
  is_successful: boolean;
  deletion_status?: string | null;
}): BackupState {
  if (b.deletion_status === 'deleting') return 'deleting';
  if (!b.completed) return 'progress';
  return b.is_successful ? 'ok' : 'failed';
}

export const STATE_CHIP: Record<BackupState, { dot: string; label: string }> = {
  progress: { dot: 'prog', label: 'In progress' },
  ok: { dot: 'running', label: 'Completed' },
  failed: { dot: 'error', label: 'Failed' },
  deleting: { dot: 'prog', label: 'Deleting' },
};

/** "sha256 9f2c…a71e" from "sha256:9f2c…" (or a bare hex sum). */
export function shortSum(sum: string | null | undefined): string | null {
  if (!sum) return null;
  const [type, hex] = sum.includes(':') ? (sum.split(':', 2) as [string, string]) : ['sha256', sum];
  if (!hex || hex.length < 10) return null;
  return `${type} ${hex.slice(0, 4)}…${hex.slice(-4)}`;
}

export type Interval = '1h' | '6h' | '12h' | 'day';
export const INTERVALS: { value: Interval; label: string; cron: string; text: string }[] = [
  { value: '1h', label: '1 h', cron: '0 0 * * * *', text: 'every hour' },
  { value: '6h', label: '6 h', cron: '0 0 */6 * * *', text: 'every 6 h' },
  { value: '12h', label: '12 h', cron: '0 0 */12 * * *', text: 'every 12 h' },
  { value: 'day', label: 'Day', cron: '0 0 4 * * *', text: 'every day' },
];

/** The interval a cron matches, or null when it is a custom schedule (then the card shows it as text). */
export function intervalOf(cron: string): Interval | null {
  const f = cron.trim().split(/\s+/);
  if (f.length !== 6 || f[0] !== '0' || f[1] !== '0') return null;
  if (f[3] !== '*' || f[4] !== '*' || f[5] !== '*') return null;
  if (f[2] === '*') return '1h';
  if (f[2] === '*/6') return '6h';
  if (f[2] === '*/12') return '12h';
  if (/^\d+$/.test(f[2] ?? '')) return 'day';
  return null;
}

interface Sched {
  uuid: string;
  name: string;
  enabled: boolean;
  triggers: { type: string; schedule?: string }[];
}
/** The automatic-backup schedule: has a cron trigger and a create_backup step. Enabled ones win. */
export function pickAutoSchedule<T extends Sched>(
  list: { s: T; steps: { action: { type: string } }[] }[],
): T | null {
  const cands = list.filter(
    (x) =>
      x.s.triggers.some((t) => t.type === 'cron') && x.steps.some((st) => st.action.type === 'create_backup'),
  );
  return (cands.find((x) => x.s.enabled) ?? cands[0])?.s ?? null;
}

/** When the schedule runs next, from its cron triggers. */
export function nextAuto(s: Sched | null, from = new Date()): Date | null {
  if (!s?.enabled) return null;
  let best: Date | null = null;
  for (const t of s.triggers) {
    if (t.type !== 'cron' || !t.schedule) continue;
    const n = nextCronRun(t.schedule, from);
    if (n && (!best || n < best)) best = n;
  }
  return best;
}

/** "2h 14m" until a time. */
export function untilText(to: Date, from = new Date()): string {
  const m = Math.max(0, Math.round((to.getTime() - from.getTime()) / 60_000));
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h ${m % 60}m`;
  return `${Math.round(h / 24)} days`;
}

/** Ignored paths, one per line or comma, trimmed and de-duplicated (Calagopus `ignored_files`). */
export function parseIgnored(text: string): string[] {
  return [
    ...new Set(
      text
        .split(/[\n,]/)
        .map((x) => x.trim())
        .filter(Boolean),
    ),
  ];
}
