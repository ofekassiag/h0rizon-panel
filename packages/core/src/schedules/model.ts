import type { components } from '../api/schema';

/**
 * Calagopus schedule model (1.2.9). Types come from the generated OpenAPI schema; labels, defaults and
 * semantics follow docs /docs/panel/features/server/schedules [Verified 2026-11-09].
 */
type S = components['schemas'];
export type Schedule = S['ApiServerSchedule'];
export type Step = S['ApiServerScheduleStep'];
export type Trigger = S['ScheduleTrigger'];
export type Condition = S['ScheduleCondition'];
export type Action = S['ScheduleActionInner'];
export type ActionType = Action['type'];
export type TriggerType = Trigger['type'];
export type ConditionType = Condition['type'];
export type Dyn = S['ScheduleDynamicParameter'];
export type Variable = S['ScheduleVariable'];
export type BackupSelector = S['ScheduleBackupSelector'];
export type Comparator = S['ScheduleConditionComparator'];
export type Metric = S['ScheduleResourceMetric'];

export const POWER_ACTIONS = ['start', 'stop', 'restart', 'kill'] as const;
export const SERVER_STATES = ['running', 'offline', 'starting', 'stopping'] as const;
export const BACKUP_STATUSES = ['starting', 'finished', 'failed'] as const;
export const METRICS: Record<Metric, string> = {
  cpu: 'CPU usage',
  memory: 'Memory usage',
  disk: 'Disk usage',
};
export const COMPARATORS: Record<Comparator, string> = {
  smaller_than: 'smaller than',
  smaller_than_or_equals: 'smaller than or equal to',
  equal: 'equal to',
  greater_than_or_equals: 'greater than or equal to',
  greater_than: 'greater than',
};
export const COMPARATOR_SYMBOL: Record<Comparator, string> = {
  smaller_than: '<',
  smaller_than_or_equals: '≤',
  equal: '=',
  greater_than_or_equals: '≥',
  greater_than: '>',
};
export const ARCHIVE_FORMATS = [
  'tar_gz',
  'zip',
  'tar',
  'tar_xz',
  'tar_zstd',
  'tar_bz2',
  'tar_lz4',
  'tar_lzip',
  'seven_zip',
] as const;
export const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete', 'head'] as const;
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// ---------- dynamic parameters ----------
export const isVar = (d: Dyn | null | undefined): d is Variable =>
  typeof d === 'object' && d !== null && 'variable' in d;
export const dynText = (d: Dyn | null | undefined) =>
  d == null ? '' : isVar(d) ? `{{${d.variable}}}` : String(d);
/** The other way: text that is exactly `{{name}}` reads that variable, anything else is plain text. */
export const dynFromText = (t: string): Dyn => {
  const m = /^\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}$/.exec(t.trim());
  return m?.[1] ? { variable: m[1] } : t;
};

// ---------- triggers ----------
export const TRIGGER_LABELS: Record<TriggerType, string> = {
  cron: 'Time interval (cron)',
  power_action: 'Power action',
  server_state: 'Server state',
  backup_status: 'Backup status',
  database_backup_status: 'Database backup status',
  schedule_completion: 'Schedule completion',
  resource_usage: 'Resource usage',
  console_line: 'Console line',
  crash: 'Crash',
};

export function defaultTrigger(type: TriggerType): Trigger {
  switch (type) {
    case 'cron':
      return { type, schedule: '0 0 0 * * *', week_interval: 1 };
    case 'power_action':
      return { type, action: 'start' };
    case 'server_state':
      return { type, state: 'running' };
    case 'backup_status':
    case 'database_backup_status':
      return { type, status: 'finished' };
    case 'schedule_completion':
      return { type, schedule: '', successful: true };
    case 'resource_usage':
      return {
        type,
        metric: 'cpu',
        comparator: 'greater_than',
        value: 90,
        percentage: false,
        for_seconds: 60,
      };
    case 'console_line':
      return { type, contains: '', case_insensitive: false, output_into: null };
    case 'crash':
      return { type };
  }
}

export function metricValue(metric: Metric, value: number, percentage?: boolean) {
  if (percentage) return `${value}% of limit`;
  if (metric === 'cpu') return `${value}%`;
  return formatBytes(value);
}
function formatBytes(n: number) {
  const u = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < u.length - 1) {
    v /= 1024;
    i++;
  }
  return `${Number.isInteger(v) ? v : v.toFixed(1)} ${u[i]}`;
}

export function describeTrigger(t: Trigger, scheduleNames: Record<string, string> = {}): string {
  switch (t.type) {
    case 'cron': {
      const d = describeCron(t.schedule);
      return (t.week_interval ?? 1) > 1 ? `${d}, every ${t.week_interval} weeks` : d;
    }
    case 'power_action':
      return `When a ${t.action} is requested`;
    case 'server_state':
      return `When the server is ${t.state}`;
    case 'backup_status':
      return `When a backup is ${t.status}`;
    case 'database_backup_status':
      return `When a database backup is ${t.status}`;
    case 'schedule_completion':
      return `When “${scheduleNames[t.schedule] ?? 'another schedule'}” ${t.successful ? 'succeeds' : 'fails'}`;
    case 'resource_usage':
      return `When ${METRICS[t.metric].toLowerCase()} ${COMPARATOR_SYMBOL[t.comparator]} ${metricValue(t.metric, t.value, t.percentage)}${t.for_seconds ? ` for ${t.for_seconds}s` : ''}`;
    case 'console_line':
      return `When the console prints “${t.contains}”${t.case_insensitive ? ' (any case)' : ''}${t.output_into ? ` → ${t.output_into.variable}` : ''}`;
    case 'crash':
      return 'When the server crashes';
  }
}

// ---------- cron (Calagopus: seconds first, 5–7 fields accepted) ----------
const DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const pad = (n: number) => String(n).padStart(2, '0');
/** Normalises to 6 fields `sec min hour dom mon dow` (5-field crontab gets sec 0; 7th year field dropped). */
export function cronFields(expr: string): string[] | null {
  const f = expr.trim().split(/\s+/);
  if (f.length === 5) return ['0', ...f];
  if (f.length === 6) return f;
  if (f.length === 7) return f.slice(0, 6);
  return null;
}
const FIELD = /^(\*|\?|\d+(-\d+)?(,\d+(-\d+)?)*)(\/\d+)?$|^[A-Za-z]{3}(-[A-Za-z]{3})?(,[A-Za-z]{3})*$/;
/** croner extras: day-of-month `L`, `L-3`, `15W`, `LW`; weekday `5L` (last Friday), `5#2` (2nd Friday). */
const DOM_EXT = /^(L(-\d{1,2})?|LW|\d{1,2}W)$/i;
const DOW_EXT = /^([0-7]|[A-Za-z]{3})(L|#[1-5])$/i;
/** Whether an expression uses croner extras that the run preview can't compute. */
export const cronHasExtras = (f: string[]) => DOM_EXT.test(f[3] ?? '') || DOW_EXT.test(f[5] ?? '');
export function cronError(expr: string): string | null {
  const f = cronFields(expr);
  if (!f) return 'Use 5–7 space-separated fields (seconds first: sec min hour day month weekday).';
  const ok = f.every((x, i) => FIELD.test(x) || (i === 3 && DOM_EXT.test(x)) || (i === 5 && DOW_EXT.test(x)));
  if (!ok) return 'One of the fields is not valid cron syntax.';
  return null;
}
const num = (s: string) => (/^\d+$/.test(s) ? Number(s) : null);
export function describeCron(expr: string): string {
  const f = cronFields(expr);
  if (!f) return `Cron ${expr}`;
  const [sec = '', min = '', hour = '', dom = '', mon = '', dow = ''] = f;
  const at = num(hour) !== null && num(min) !== null ? `${pad(Number(hour))}:${pad(Number(min))}` : null;
  const any = (x: string) => x === '*' || x === '?';
  if (sec === '0' && /^\*\/\d+$/.test(min) && any(hour) && any(dom) && any(mon) && any(dow))
    return `Every ${min.slice(2)} minutes`;
  if (sec === '0' && min === '*' && any(hour) && any(dom) && any(mon) && any(dow)) return 'Every minute';
  if (sec === '0' && num(min) !== null && /^\*\/\d+$/.test(hour) && any(dom) && any(mon) && any(dow))
    return `Every ${hour.slice(2)} hours at :${pad(Number(min))}`;
  if (sec === '0' && num(min) !== null && any(hour) && any(dom) && any(mon) && any(dow))
    return `Every hour at :${pad(Number(min))}`;
  if (at && sec === '0' && any(dom) && any(mon) && any(dow)) return `Daily at ${at}`;
  if (at && sec === '0' && any(dom) && any(mon) && num(dow) !== null)
    return `Weekly on ${DOW[Number(dow) % 7]} at ${at}`;
  if (at && sec === '0' && num(dom) !== null && any(mon) && any(dow)) return `Monthly on day ${dom} at ${at}`;
  return `Cron ${f.join(' ')}`;
}

export type CronFriendly =
  | { runs: 'minutes'; every: number }
  | { runs: 'hours'; every: number; minute: number }
  | { runs: 'daily'; hour: number; minute: number }
  | { runs: 'weekly'; dow: number; hour: number; minute: number }
  | { runs: 'monthly'; dom: number; hour: number; minute: number };

export function cronFromFriendly(c: CronFriendly): string {
  switch (c.runs) {
    case 'minutes':
      return `0 */${c.every} * * * *`;
    case 'hours':
      return `0 ${c.minute} */${c.every} * * *`;
    case 'daily':
      return `0 ${c.minute} ${c.hour} * * *`;
    case 'weekly':
      return `0 ${c.minute} ${c.hour} * * ${c.dow}`;
    case 'monthly':
      return `0 ${c.minute} ${c.hour} ${c.dom} * *`;
  }
}
/** Inverse of cronFromFriendly; null when the expression needs the raw editor. */
export function friendlyFromCron(expr: string): CronFriendly | null {
  const f = cronFields(expr);
  if (!f) return null;
  const [sec, min = '', hour = '', dom = '', mon = '', dow = ''] = f;
  if (sec !== '0' || mon !== '*') return null;
  const m = num(min);
  const h = num(hour);
  if (/^\*\/\d+$/.test(min) && hour === '*' && dom === '*' && dow === '*')
    return { runs: 'minutes', every: Number(min.slice(2)) };
  if (m !== null && /^\*\/\d+$/.test(hour) && dom === '*' && dow === '*')
    return { runs: 'hours', every: Number(hour.slice(2)), minute: m };
  if (m === null || h === null) return null;
  if (dom === '*' && dow === '*') return { runs: 'daily', hour: h, minute: m };
  if (dom === '*' && num(dow) !== null) return { runs: 'weekly', dow: Number(dow) % 7, hour: h, minute: m };
  if (num(dom) !== null && dow === '*') return { runs: 'monthly', dom: Number(dom), hour: h, minute: m };
  return null;
}

// ---------- conditions ----------
export const CONDITION_LABELS: Record<ConditionType, string> = {
  none: 'None',
  and: 'AND (all must be true)',
  or: 'OR (any must be true)',
  not: 'NOT (must not be true)',
  server_state: 'Server state',
  uptime: 'Uptime',
  resource_usage: 'Resource usage',
  file_exists: 'File exists',
  variable_exists: 'Variable exists',
  variable_equals: 'Variable equals',
  variable_contains: 'Variable contains',
  variable_starts_with: 'Variable starts with',
  variable_ends_with: 'Variable ends with',
};
/** Combinators nest up to three levels deep (docs); at depth 3 only plain checks can be picked. */
export const MAX_CONDITION_DEPTH = 3;
export const isGroup = (t: ConditionType) => t === 'and' || t === 'or' || t === 'not';
/** Wings compares uptime in milliseconds (`ResourceUsage::with_uptime_at`, `as_millis`). */
const uptimeText = (ms: number) => {
  const s = ms / 1000;
  if (s >= 3600 && s % 3600 === 0) return `${s / 3600}h`;
  if (s >= 60 && s % 60 === 0) return `${s / 60}m`;
  return `${Number.isInteger(s) ? s : s.toFixed(1)}s`;
};

/**
 * What stops this condition from saving, or null. Mirrors the API schema (file 1–255 characters, uptime ≥ 0)
 * and Wings: a memory/disk percentage of an unlimited server never matches, nor does a percentage over 100.
 * `limits` are the server's own (MiB, 0 = unlimited); without them the percentage check is skipped.
 */
export function conditionProblem(
  c: Condition,
  limits?: { memory: number; disk: number },
  depth = 0,
): string | null {
  switch (c.type) {
    case 'and':
    case 'or':
      if (depth >= MAX_CONDITION_DEPTH) return 'Groups nest at most three deep.';
      for (const x of c.conditions) {
        const p = conditionProblem(x, limits, depth + 1);
        if (p) return p;
      }
      return null;
    case 'not':
      if (depth >= MAX_CONDITION_DEPTH) return 'Groups nest at most three deep.';
      return conditionProblem(c.condition, limits, depth + 1);
    case 'uptime':
      return Number.isFinite(c.value) && c.value >= 0 ? null : 'Uptime can’t be negative.';
    case 'resource_usage':
      if (!Number.isFinite(c.value) || c.value < 0) return 'Usage can’t be negative.';
      if (c.percentage && c.value > 100) return 'A percentage of the limit is at most 100.';
      if (c.percentage && c.metric !== 'cpu' && limits && limits[c.metric] === 0)
        return `This server has no ${c.metric} limit, so a percentage never matches.`;
      return null;
    case 'file_exists':
      return c.file.trim() && c.file.length <= 255 ? null : 'Give the file a path (up to 255 characters).';
    case 'variable_exists':
    case 'variable_equals':
    case 'variable_contains':
    case 'variable_starts_with':
    case 'variable_ends_with':
      return c.variable.variable.trim() ? null : 'Name the variable to check.';
    default:
      return null;
  }
}

export function defaultCondition(type: ConditionType): Condition {
  switch (type) {
    case 'none':
      return { type };
    case 'and':
    case 'or':
      return { type, conditions: [] };
    case 'not':
      return { type, condition: { type: 'none' } };
    case 'server_state':
      return { type, state: 'running' };
    case 'uptime':
      return { type, comparator: 'greater_than', value: 3_600_000 };
    case 'resource_usage':
      return { type, metric: 'memory', comparator: 'greater_than_or_equals', value: 80, percentage: true };
    case 'file_exists':
      return { type, file: '' };
    case 'variable_exists':
      return { type, variable: { variable: '' } };
    case 'variable_equals':
      return { type, variable: { variable: '' }, equals: '' };
    case 'variable_contains':
      return { type, variable: { variable: '' }, contains: '' };
    case 'variable_starts_with':
      return { type, variable: { variable: '' }, starts_with: '' };
    case 'variable_ends_with':
      return { type, variable: { variable: '' }, ends_with: '' };
  }
}

export function describeCondition(c: Condition): string {
  switch (c.type) {
    case 'none':
      return 'Always';
    case 'and':
      return c.conditions.length
        ? c.conditions.map((x) => `(${describeCondition(x)})`).join(' AND ')
        : 'Always';
    case 'or':
      return c.conditions.length
        ? c.conditions.map((x) => `(${describeCondition(x)})`).join(' OR ')
        : 'Never';
    case 'not':
      return `NOT (${describeCondition(c.condition)})`;
    case 'server_state':
      return `server is ${c.state}`;
    case 'uptime':
      return `uptime ${COMPARATOR_SYMBOL[c.comparator]} ${uptimeText(c.value)}`;
    case 'resource_usage':
      return `${METRICS[c.metric].toLowerCase()} ${COMPARATOR_SYMBOL[c.comparator]} ${metricValue(c.metric, c.value, c.percentage)}`;
    case 'file_exists':
      return `file ${c.file} exists`;
    case 'variable_exists':
      return `${c.variable.variable} is set`;
    case 'variable_equals':
      return `${c.variable.variable} = ${dynText(c.equals)}`;
    case 'variable_contains':
      return `${c.variable.variable} contains ${dynText(c.contains)}`;
    case 'variable_starts_with':
      return `${c.variable.variable} starts with ${dynText(c.starts_with)}`;
    case 'variable_ends_with':
      return `${c.variable.variable} ends with ${dynText(c.ends_with)}`;
  }
}

// ---------- steps ----------
export type FieldKind =
  | { k: 'dyn'; label: string; multiline?: boolean; optional?: boolean; placeholder?: string }
  | { k: 'text'; label: string; multiline?: boolean; placeholder?: string }
  | { k: 'int'; label: string; min?: number; max?: number; unit?: string }
  | { k: 'bool'; label: string; help?: string }
  | { k: 'enum'; label: string; options: readonly string[] }
  | { k: 'var'; label: string; optional?: boolean }
  | { k: 'vars'; label: string }
  | { k: 'strings'; label: string; placeholder?: string }
  | { k: 'pairs'; label: string }
  | { k: 'headers'; label: string }
  | { k: 'condition'; label: string }
  | { k: 'backup'; label: string }
  | { k: 'uuid'; label: string; optional?: boolean; placeholder?: string };

export interface StepSpec {
  label: string;
  group: 'Server' | 'Backups' | 'Files' | 'Startup settings' | 'Advanced logic';
  help: string;
  fields: Record<string, FieldKind>;
  defaults: Record<string, unknown>;
}

const IGNORE: Record<string, FieldKind> = {
  ignore_failure: { k: 'bool', label: 'Ignore failure', help: 'Carry on if this step fails.' },
};
const FG: Record<string, FieldKind> = {
  foreground: {
    k: 'bool',
    label: 'Wait for completion',
    help: 'Off runs it in the background and does not report failures.',
  },
};

export const STEP_SPECS: Record<ActionType, StepSpec> = {
  send_command: {
    label: 'Send command',
    group: 'Server',
    help: 'Send a command to the server console.',
    fields: {
      command: { k: 'dyn', label: 'Command', placeholder: 'say Restarting in 5 minutes' },
      ...IGNORE,
    },
    defaults: { command: '', ignore_failure: false },
  },
  send_power: {
    label: 'Send power signal',
    group: 'Server',
    help: 'Start, restart, stop or kill the server.',
    fields: { action: { k: 'enum', label: 'Power action', options: POWER_ACTIONS }, ...IGNORE },
    defaults: { action: 'restart', ignore_failure: false },
  },
  wait_for_state: {
    label: 'Wait for server state',
    group: 'Server',
    help: 'Wait until the server reaches a power state.',
    fields: {
      state: { k: 'enum', label: 'Server state', options: SERVER_STATES },
      timeout: { k: 'int', label: 'Timeout', min: 0, unit: 'ms' },
      ...IGNORE,
    },
    defaults: { state: 'offline', timeout: 60000, ignore_failure: false },
  },
  create_backup: {
    label: 'Create backup',
    group: 'Backups',
    help: 'Create a backup of the server files.',
    fields: {
      name: { k: 'dyn', label: 'Backup name', optional: true, placeholder: 'Auto-generated when empty' },
      backup_group_uuid: { k: 'uuid', label: 'Backup group UUID', optional: true },
      ignored_files: { k: 'strings', label: 'Ignored files', placeholder: 'logs/' },
      output_into: { k: 'var', label: 'Output backup UUID into', optional: true },
      ...FG,
      ...IGNORE,
    },
    defaults: { name: null, ignored_files: [], output_into: null, foreground: true, ignore_failure: false },
  },
  restore_backup: {
    label: 'Restore backup',
    group: 'Backups',
    help: 'Stop the server and restore a backup of the server files.',
    fields: {
      backup: { k: 'backup', label: 'Backup to restore' },
      truncate_directory: { k: 'bool', label: 'Delete all files before restore' },
      restore_startup: { k: 'bool', label: 'Restore startup settings' },
      ...IGNORE,
    },
    defaults: {
      backup: { mode: 'latest' },
      truncate_directory: false,
      restore_startup: false,
      ignore_failure: false,
    },
  },
  delete_backup: {
    label: 'Delete backup',
    group: 'Backups',
    help: 'Permanently delete a backup (fails if it is locked).',
    fields: { backup: { k: 'backup', label: 'Backup to delete' }, ...IGNORE },
    defaults: { backup: { mode: 'oldest' }, ignore_failure: false },
  },
  move_backup: {
    label: 'Move backup',
    group: 'Backups',
    help: 'Move a backup into a backup group.',
    fields: {
      backup: { k: 'backup', label: 'Backup to move' },
      backup_group_uuid: { k: 'uuid', label: 'Target backup group UUID', optional: true },
      ...IGNORE,
    },
    defaults: { backup: { mode: 'latest' }, ignore_failure: false },
  },
  create_database_backup: {
    label: 'Create database backup',
    group: 'Backups',
    help: 'Create a backup of a managed database.',
    fields: {
      database_instance_uuid: { k: 'uuid', label: 'Managed database UUID' },
      name: { k: 'dyn', label: 'Backup name', optional: true },
      backup_group_uuid: { k: 'uuid', label: 'Backup group UUID', optional: true },
      output_into: { k: 'var', label: 'Output backup UUID into', optional: true },
      ...FG,
      ...IGNORE,
    },
    defaults: {
      database_instance_uuid: '',
      name: null,
      output_into: null,
      foreground: true,
      ignore_failure: false,
    },
  },
  restore_database_backup: {
    label: 'Restore database backup',
    group: 'Backups',
    help: 'Restore a database backup into a managed database (does not wait for the import).',
    fields: {
      backup: { k: 'backup', label: 'Database backup to restore' },
      source_database_instance_uuid: {
        k: 'uuid',
        label: 'Only consider backups from (UUID)',
        optional: true,
      },
      database_instance_uuid: {
        k: 'uuid',
        label: 'Restore into (UUID)',
        optional: true,
        placeholder: 'The database the backup was taken from',
      },
      ...IGNORE,
    },
    defaults: { backup: { mode: 'latest' }, ignore_failure: false },
  },
  delete_database_backup: {
    label: 'Delete database backup',
    group: 'Backups',
    help: 'Permanently delete a database backup.',
    fields: {
      backup: { k: 'backup', label: 'Database backup to delete' },
      database_instance_uuid: { k: 'uuid', label: 'Only consider backups from (UUID)', optional: true },
      ...IGNORE,
    },
    defaults: { backup: { mode: 'oldest' }, ignore_failure: false },
  },
  move_database_backup: {
    label: 'Move database backup',
    group: 'Backups',
    help: 'Move a database backup into a backup group.',
    fields: {
      backup: { k: 'backup', label: 'Database backup to move' },
      database_instance_uuid: { k: 'uuid', label: 'Only consider backups from (UUID)', optional: true },
      backup_group_uuid: { k: 'uuid', label: 'Target backup group UUID', optional: true },
      ...IGNORE,
    },
    defaults: { backup: { mode: 'latest' }, ignore_failure: false },
  },
  create_directory: {
    label: 'Create directory',
    group: 'Files',
    help: 'Create a new folder in the server files.',
    fields: {
      root: { k: 'dyn', label: 'Root path' },
      name: { k: 'dyn', label: 'Directory name' },
      ...IGNORE,
    },
    defaults: { root: '/', name: '', ignore_failure: false },
  },
  write_file: {
    label: 'Write file',
    group: 'Files',
    help: 'Write or append text to a file.',
    fields: {
      file: { k: 'dyn', label: 'File path' },
      content: { k: 'dyn', label: 'Content', multiline: true },
      append: { k: 'bool', label: 'Append to file' },
      ...IGNORE,
    },
    defaults: { file: '', content: '', append: false, ignore_failure: false },
  },
  copy_file: {
    label: 'Copy file',
    group: 'Files',
    help: 'Copy a file to a new location.',
    fields: {
      file: { k: 'dyn', label: 'Source file' },
      destination: { k: 'dyn', label: 'Destination' },
      ...FG,
      ...IGNORE,
    },
    defaults: { file: '', destination: '', foreground: true, ignore_failure: false },
  },
  delete_files: {
    label: 'Delete files',
    group: 'Files',
    help: 'Delete files or folders, or move them to the trash.',
    fields: {
      root: { k: 'dyn', label: 'Root path' },
      files: { k: 'strings', label: 'Files to delete', placeholder: 'logs' },
      trash: { k: 'bool', label: 'Move to trash', help: 'Off deletes permanently.' },
      ...IGNORE,
    },
    defaults: { root: '/', files: [], trash: false, ignore_failure: false },
  },
  rename_files: {
    label: 'Rename files',
    group: 'Files',
    help: 'Rename or move files.',
    fields: { root: { k: 'dyn', label: 'Root path' }, files: { k: 'pairs', label: 'Files' }, ...IGNORE },
    defaults: { root: '/', files: [], ignore_failure: false },
  },
  compress_files: {
    label: 'Compress files',
    group: 'Files',
    help: 'Compress files into an archive.',
    fields: {
      root: { k: 'dyn', label: 'Root path' },
      files: { k: 'strings', label: 'Files to compress', placeholder: 'world' },
      format: { k: 'enum', label: 'Archive format', options: ARCHIVE_FORMATS },
      name: { k: 'dyn', label: 'Archive name' },
      ...FG,
      ...IGNORE,
    },
    defaults: { root: '/', files: [], format: 'tar_gz', name: '', foreground: true, ignore_failure: false },
  },
  decompress_file: {
    label: 'Decompress file',
    group: 'Files',
    help: 'Extract an archive into a folder.',
    fields: { root: { k: 'dyn', label: 'Root path' }, file: { k: 'dyn', label: 'File' }, ...FG, ...IGNORE },
    defaults: { root: '/', file: '', foreground: true, ignore_failure: false },
  },
  pull_file: {
    label: 'Pull file',
    group: 'Files',
    help: 'Download a file from a URL into a folder.',
    fields: {
      url: { k: 'dyn', label: 'File URL' },
      root: { k: 'dyn', label: 'Root path' },
      file_name: {
        k: 'dyn',
        label: 'File name',
        optional: true,
        placeholder: 'Derived from the URL when empty',
      },
      use_header: { k: 'bool', label: 'Use response file name' },
      ...FG,
      ...IGNORE,
    },
    defaults: {
      url: '',
      root: '/',
      file_name: null,
      use_header: false,
      foreground: true,
      ignore_failure: false,
    },
  },
  update_startup_variable: {
    label: 'Update startup variable',
    group: 'Startup settings',
    help: 'Change the value of a startup variable.',
    fields: {
      env_variable: { k: 'dyn', label: 'Environment variable' },
      value: { k: 'dyn', label: 'Value' },
      ...IGNORE,
    },
    defaults: { env_variable: '', value: '', ignore_failure: false },
  },
  update_startup_command: {
    label: 'Update startup command',
    group: 'Startup settings',
    help: 'Change the command used to start the server.',
    fields: { command: { k: 'dyn', label: 'Startup command' }, ...IGNORE },
    defaults: { command: '', ignore_failure: false },
  },
  update_startup_docker_image: {
    label: 'Update Docker image',
    group: 'Startup settings',
    help: 'Change the Docker image the server runs in.',
    fields: { image: { k: 'dyn', label: 'Docker image' }, ...IGNORE },
    defaults: { image: '', ignore_failure: false },
  },
  sleep: {
    label: 'Sleep',
    group: 'Advanced logic',
    help: 'Wait before continuing with the next step (up to 24 hours).',
    fields: { duration: { k: 'int', label: 'Duration', min: 0, max: 86_400_000, unit: 'ms' } },
    defaults: { duration: 5000 },
  },
  ensure: {
    label: 'Ensure',
    group: 'Advanced logic',
    help: 'Stop the schedule here unless a condition is true.',
    fields: { condition: { k: 'condition', label: 'Condition' } },
    defaults: { condition: { type: 'none' } },
  },
  if: {
    label: 'If',
    group: 'Advanced logic',
    help: 'Run the following steps only when the condition is true, until Else/End If.',
    fields: { condition: { k: 'condition', label: 'Condition' } },
    defaults: { condition: { type: 'none' } },
  },
  else_if: {
    label: 'Else if',
    group: 'Advanced logic',
    help: 'Alternative branch of an If block.',
    fields: { condition: { k: 'condition', label: 'Condition' } },
    defaults: { condition: { type: 'none' } },
  },
  else: {
    label: 'Else',
    group: 'Advanced logic',
    help: 'Fallback branch of an If block.',
    fields: {},
    defaults: {},
  },
  end_if: { label: 'End if', group: 'Advanced logic', help: 'Closes an If block.', fields: {}, defaults: {} },
  exit: {
    label: 'Exit',
    group: 'Advanced logic',
    help: 'Stop the schedule here.',
    fields: { successful: { k: 'bool', label: 'Mark run as successful' } },
    defaults: { successful: true },
  },
  format: {
    label: 'Format',
    group: 'Advanced logic',
    help: 'Build a text value from variables ({{name}}) and store it in a variable.',
    fields: {
      format: { k: 'text', label: 'Format string', placeholder: 'Backup {{backup}} done' },
      output_into: { k: 'var', label: 'Output into' },
    },
    defaults: { format: '', output_into: { variable: '' } },
  },
  match_regex: {
    label: 'Match regex',
    group: 'Advanced logic',
    help: 'Extract parts of a text value; one variable per capture group.',
    fields: {
      input: { k: 'dyn', label: 'Input' },
      regex: { k: 'text', label: 'Regex' },
      output_into: { k: 'vars', label: 'Outputs' },
    },
    defaults: { input: '', regex: '', output_into: [] },
  },
  wait_for_console_line: {
    label: 'Wait for console line',
    group: 'Advanced logic',
    help: 'Wait until the console prints a matching line.',
    fields: {
      contains: { k: 'dyn', label: 'Line contains' },
      case_insensitive: { k: 'bool', label: 'Case insensitive' },
      timeout: { k: 'int', label: 'Timeout', min: 0, unit: 'ms' },
      output_into: { k: 'var', label: 'Output into', optional: true },
      ...IGNORE,
    },
    defaults: {
      contains: '',
      case_insensitive: false,
      timeout: 60000,
      output_into: null,
      ignore_failure: false,
    },
  },
  http_request: {
    label: 'HTTP request',
    group: 'Advanced logic',
    help: 'Send an HTTP request from the node, e.g. to a webhook (rate-limited by Wings).',
    fields: {
      method: { k: 'enum', label: 'Method', options: HTTP_METHODS },
      url: { k: 'text', label: 'URL', placeholder: 'https://discord.com/api/webhooks/…' },
      headers: { k: 'headers', label: 'Headers' },
      body: { k: 'dyn', label: 'Body', optional: true, multiline: true },
      timeout: { k: 'int', label: 'Timeout', min: 0, max: 60000, unit: 'ms' },
      ignore_error_status: { k: 'bool', label: 'Ignore error status codes' },
      output_status_into: { k: 'var', label: 'Output status code into', optional: true },
      output_body_into: { k: 'var', label: 'Output response body into', optional: true },
      ...IGNORE,
    },
    defaults: {
      method: 'post',
      url: '',
      headers: [],
      body: null,
      timeout: 10000,
      ignore_error_status: false,
      output_status_into: null,
      output_body_into: null,
      ignore_failure: false,
    },
  },
};

export const STEP_GROUPS = ['Server', 'Backups', 'Files', 'Startup settings', 'Advanced logic'] as const;

export function defaultAction(type: ActionType): Action {
  return { type, ...structuredClone(STEP_SPECS[type].defaults) } as Action;
}

export function describeBackup(b: BackupSelector): string {
  const grp = 'backup_group_uuid' in b && b.backup_group_uuid ? ' in group' : '';
  switch (b.mode) {
    case 'latest':
      return `latest backup${grp}`;
    case 'oldest':
      return `oldest backup${grp}`;
    case 'uuid':
      return `backup ${dynText(b.uuid)}`;
    case 'name':
      return `${b.oldest ? 'oldest' : 'latest'} backup named ${dynText(b.name)}${grp}`;
  }
}

export function describeStep(a: Action): string {
  const r = a as Record<string, unknown> & Action;
  switch (a.type) {
    case 'send_command':
      return dynText(a.command);
    case 'send_power':
      return cap(a.action);
    case 'wait_for_state':
      return `until ${a.state} (timeout ${a.timeout / 1000}s)`;
    case 'sleep':
      return `${a.duration / 1000}s`;
    case 'ensure':
    case 'if':
    case 'else_if':
      return describeCondition(a.condition);
    case 'exit':
      return a.successful ? 'successful' : 'failed';
    case 'format':
      return `${a.format} → ${a.output_into.variable}`;
    case 'match_regex':
      return `/${a.regex}/ on ${dynText(a.input)}`;
    case 'wait_for_console_line':
      return `“${dynText(a.contains)}”`;
    case 'create_backup':
      return a.name ? dynText(a.name) : 'auto-named';
    case 'restore_backup':
    case 'delete_backup':
    case 'move_backup':
    case 'delete_database_backup':
    case 'move_database_backup':
    case 'restore_database_backup':
      return describeBackup(a.backup);
    case 'create_directory':
      return `${dynText(a.root)}/${dynText(a.name)}`;
    case 'write_file':
      return `${a.append ? 'append to' : 'write'} ${dynText(a.file)}`;
    case 'copy_file':
      return `${dynText(a.file)} → ${dynText(a.destination)}`;
    case 'delete_files':
    case 'compress_files':
      return a.files.join(', ') || '(no files)';
    case 'rename_files':
      return a.files.map((f) => `${f.from} → ${f.to}`).join(', ') || '(no files)';
    case 'decompress_file':
      return dynText(a.file);
    case 'pull_file':
      return dynText(a.url);
    case 'update_startup_variable':
      return `${dynText(a.env_variable)} = ${dynText(a.value)}`;
    case 'update_startup_command':
      return dynText(a.command);
    case 'update_startup_docker_image':
      return dynText(a.image);
    case 'http_request':
      return `${a.method.toUpperCase()} ${a.url}`;
    default:
      return String(r.type);
  }
}

/** Step badges: Waits/Background for long ops, Ignore failure. */
export function stepBadges(a: Action): string[] {
  const r = a as unknown as Record<string, unknown>;
  const out: string[] = [];
  if ('foreground' in r) out.push(r.foreground ? 'Waits' : 'Background');
  if (r.ignore_failure) out.push('Ignores failure');
  return out;
}

/** Indentation depth per step for If/Else blocks + block errors (docs wording). */
export function blockLayout(actions: readonly Action[]): { depth: number[]; errors: (string | null)[] } {
  const depth: number[] = [];
  const errors: (string | null)[] = [];
  const stack: number[] = [];
  const sawElse: boolean[] = []; // per open If: has an Else branch started?
  actions.forEach((a, i) => {
    errors[i] = null;
    if (a.type === 'else_if' || a.type === 'else' || a.type === 'end_if') {
      if (!stack.length) {
        errors[i] = `A “${STEP_SPECS[a.type].label}” step without a matching “If” before it.`;
        depth[i] = 0;
        return;
      }
      depth[i] = stack.length - 1;
      const top = sawElse.length - 1;
      if (a.type !== 'end_if' && sawElse[top])
        errors[i] = `An “${STEP_SPECS[a.type].label}” after the “Else” of the same “If” can never run.`;
      if (a.type === 'else') sawElse[top] = true;
      if (a.type === 'end_if') {
        stack.pop();
        sawElse.pop();
      }
      return;
    }
    depth[i] = stack.length;
    if (a.type === 'if') {
      stack.push(i);
      sawElse.push(false);
    }
  });
  for (const i of stack) errors[i] = 'An “If” block is missing its “End If”.';
  return { depth, errors };
}

/** Index of the End If closing the If at `i`, or -1 when it has none. */
export function matchingEndIf(actions: readonly Action[], i: number): number {
  let depth = 0;
  for (let k = i + 1; k < actions.length; k++) {
    const t = actions[k]?.type;
    if (t === 'if') depth++;
    else if (t === 'end_if' && depth-- === 0) return k;
  }
  return -1;
}

/** Whether the If at `i` already has an Else branch at its own level. */
export function hasElse(actions: readonly Action[], i: number): boolean {
  let depth = 0;
  for (let k = i + 1; k < actions.length; k++) {
    const t = actions[k]?.type;
    if (t === 'if') depth++;
    else if (t === 'end_if') {
      if (depth-- === 0) return false;
    } else if (t === 'else' && depth === 0) return true;
  }
  return false;
}

/** Variables written by triggers/steps vs read; returns read-but-never-set names (docs warning #1). */
export function unsetVariables(
  triggers: readonly Trigger[],
  actions: readonly Action[],
  condition: Condition,
): string[] {
  const set = new Set<string>();
  const read = new Set<string>();
  const walk = (v: unknown, key = ''): void => {
    if (Array.isArray(v)) {
      for (const x of v) walk(x, key);
      return;
    }
    if (v && typeof v === 'object') {
      const o = v as Record<string, unknown>;
      if (typeof o.variable === 'string' && Object.keys(o).length === 1) {
        if (key.startsWith('output')) set.add(o.variable);
        else read.add(o.variable);
        return;
      }
      for (const [k, x] of Object.entries(o)) walk(x, k);
    }
    if (typeof v === 'string')
      for (const m of v.matchAll(/\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g)) read.add(m[1] ?? '');
  };
  walk(triggers);
  walk(actions);
  walk(condition);
  return [...read].filter((r) => r && !set.has(r));
}

// ---------- next cron runs (display only; Wings is the scheduler) ----------
function fieldSet(f: string, lo: number, hi: number, names?: string[]): Set<number> | null {
  if (f === '*' || f === '?') return null; // any
  const out = new Set<number>();
  for (const part of f.split(',')) {
    const [rng = '', stepS] = part.split('/');
    const step = stepS ? Number(stepS) : 1;
    let a = lo;
    let b = hi;
    if (rng !== '*' && rng !== '?') {
      const [x = '', y] = rng.split('-');
      const v = (t: string) => {
        const i = names?.indexOf(t.slice(0, 3).toLowerCase()) ?? -1;
        return i >= 0 ? i : Number(t);
      };
      a = v(x);
      b = y !== undefined ? v(y) : stepS ? hi : a;
    }
    if (!Number.isFinite(a) || !Number.isFinite(b) || step < 1) return new Set();
    for (let i = a; i <= b; i += step) out.add(i);
  }
  return out;
}

/** Wall-clock parts of `d` in `tz` (falls back to UTC on an unknown zone). Formatters are cached per zone. */
const fmtCache = new Map<string, Intl.DateTimeFormat>();
function fmtFor(tz: string): Intl.DateTimeFormat {
  let f = fmtCache.get(tz);
  if (!f) {
    const opts: Intl.DateTimeFormatOptions = {
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      weekday: 'short',
    };
    try {
      f = new Intl.DateTimeFormat('en-US', { ...opts, timeZone: tz });
    } catch {
      f = new Intl.DateTimeFormat('en-US', { ...opts, timeZone: 'UTC' });
    }
    fmtCache.set(tz, f);
  }
  return f;
}
function partsIn(d: Date, tz: string) {
  const f = fmtFor(tz);
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  return {
    month: Number(p.month),
    day: Number(p.day),
    hour: Number(p.hour) % 24,
    minute: Number(p.minute),
    dow: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday ?? ''),
  };
}

/**
 * Next `count` run times of a seconds-first cron expression, evaluated minute by minute in `tz`
 * (second field taken as an offset). Skips week-interval logic. Returns [] if none within ~1 year.
 */
/** `until` (optional) stops the scan at that instant, so a window costs only its own minutes. */
export function nextCronRuns(expr: string, from: Date, count: number, tz = 'UTC', until?: Date): Date[] {
  const f = cronFields(expr);
  if (!f || cronError(expr) || cronHasExtras(f)) return [];
  const [secF = '0', minF = '*', hourF = '*', domF = '*', monF = '*', dowF = '*'] = f;
  const sec = fieldSet(secF, 0, 59);
  // every matching second of a matching minute is a run (e.g. "*/10 * * * * *" = 6 per minute)
  const secs = sec ? [...sec].sort((a, b) => a - b) : Array.from({ length: 60 }, (_, i) => i);
  const mins = fieldSet(minF, 0, 59);
  const hours = fieldSet(hourF, 0, 23);
  const doms = fieldSet(domF, 1, 31);
  const mons = fieldSet(monF, 1, 12, [
    '',
    'jan',
    'feb',
    'mar',
    'apr',
    'may',
    'jun',
    'jul',
    'aug',
    'sep',
    'oct',
    'nov',
    'dec',
  ]);
  const dowsRaw = fieldSet(dowF, 0, 7, ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']);
  const dows = dowsRaw ? new Set([...dowsRaw].map((d) => d % 7)) : null;
  const out: Date[] = [];
  const t = new Date(Math.floor(from.getTime() / 60000) * 60000); // this minute too: later seconds may match
  const stop = until ? until.getTime() : Number.POSITIVE_INFINITY;
  for (
    let i = 0;
    i < 527_040 && out.length < count && t.getTime() <= stop;
    i++, t.setTime(t.getTime() + 60000)
  ) {
    const p = partsIn(t, tz);
    if (mins && !mins.has(p.minute)) continue;
    if (hours && !hours.has(p.hour)) continue;
    if (mons && !mons.has(p.month)) continue;
    // classic cron: when both day fields are restricted, either may match
    const domOk = !doms || doms.has(p.day);
    const dowOk = !dows || dows.has(p.dow);
    if (doms && dows ? !(domOk || dowOk) : !(domOk && dowOk)) continue;
    for (const sc of secs) {
      const at = t.getTime() + sc * 1000;
      if (at <= from.getTime()) continue;
      out.push(new Date(at));
      if (out.length >= count) break;
    }
  }
  return out;
}

/**
 * Soonest run across a schedule's cron triggers (null when there are none we can preview).
 * Week intervals above 1 are ignored here (as in `nextCronRuns`); the result is a lower bound then.
 */
export function earliestCronRun(triggers: Trigger[], tz: string, now = new Date()): Date | null {
  let best: Date | null = null;
  for (const t of triggers) {
    if (t.type !== 'cron') continue;
    const [d] = nextCronRuns(t.schedule, now, 1, tz);
    if (d && (!best || d < best)) best = d;
  }
  return best;
}
