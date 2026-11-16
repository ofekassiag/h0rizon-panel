/**
 * Calagopus activity events are namespaced keys (`server:power.restart`, `server:file.write`,
 * `user:api-key.update`), docs /docs/panel/features/server/activity. We render a readable label and keep
 * the raw key visible (it's what search matches).
 */
const NOUN: Record<string, string> = {
  power: 'Power',
  console: 'Console',
  file: 'Files',
  backup: 'Backup',
  'backup-group': 'Backup group',
  allocation: 'Port',
  database: 'Database',
  'database-instance': 'Managed database',
  'database-backup': 'Database backup',
  subuser: 'Subuser',
  schedule: 'Schedule',
  startup: 'Startup',
  settings: 'Settings',
  sftp: 'SFTP',
  device: 'Device',
  devices: 'Devices',
  mount: 'Mount',
  mounts: 'Mounts',
  firewall: 'Firewall',
  tunnel: 'Tunnel',
  transfer: 'Transfer',
  'api-key': 'API key',
  'ssh-key': 'SSH key',
  'security-key': 'Security key',
  'two-factor': 'Two-factor',
  'oauth-link': 'OAuth link',
  'command-snippet': 'Command snippet',
  'server-group': 'Server group',
  email: 'Email',
  password: 'Password',
  session: 'Session',
  auth: 'Sign-in',
};

const VERB: Record<string, string> = {
  create: 'created',
  update: 'updated',
  delete: 'deleted',
  write: 'written',
  rename: 'renamed',
  copy: 'copied',
  'copy-many': 'copied',
  compress: 'compressed',
  decompress: 'extracted',
  download: 'downloaded',
  'read-content': 'opened',
  chmod: 'permissions changed',
  restore: 'restored',
  trigger: 'run manually',
  duplicate: 'duplicated',
  import: 'imported',
  export: 'exported',
  'rotate-password': 'password rotated',
  recreate: 'recreated',
  command: 'command sent',
  install: 'reinstall started',
  'unlock-install': 'install unlocked',
  timezone: 'timezone changed',
  variables: 'variables changed',
  'docker-image': 'image changed',
  enable: 'enabled',
  disable: 'disabled',
  verify: 'verified',
  login: 'signed in',
  fail: 'failed',
  trash: 'moved to trash',
};

const human = (s: string) => s.replace(/-/g, ' ');

export function eventLabel(event: string): string {
  const [, rest = event] = event.split(':', 2);
  const parts = rest.split('.');
  const [noun = '', ...tail] = parts;
  if (noun === 'power' && tail[0]) return `Power: ${tail[0]}`;
  if (noun === 'auth' && tail[0] === 'login') return 'Signed in';
  if (noun === 'auth' && tail[0] === 'logout') return 'Signed out';
  const n = NOUN[noun] ?? human(noun).replace(/^./, (c) => c.toUpperCase());
  if (!tail.length) return n;
  const last = tail[tail.length - 1] ?? '';
  const mid = tail.slice(0, -1).map(human).join(' ');
  const v = VERB[last] ?? human(last);
  return `${n}${mid ? ` ${mid}` : ''} ${v}`;
}

/** Short detail pulled from the payload: file paths, names, commands, power actions. */
export function eventDetail(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  for (const k of ['command', 'action', 'file', 'path', 'name', 'directory', 'email', 'username', 'root']) {
    const v = d[k];
    if (typeof v === 'string' && v) return v;
  }
  const files = d.files;
  if (Array.isArray(files) && files.length) {
    const names = files
      .map((f) => (typeof f === 'string' ? f : ((f as { from?: string })?.from ?? '')))
      .filter(Boolean);
    return names.length > 3 ? `${names.slice(0, 3).join(', ')} +${names.length - 3}` : names.join(', ');
  }
  return null;
}

/** `server:file.write` rows link to the file (stock UI links to its revision diff). */
export function fileLink(event: string, data: unknown): string | null {
  if (event !== 'server:file.write' || !data || typeof data !== 'object') return null;
  const f = (data as Record<string, unknown>).file ?? (data as Record<string, unknown>).path;
  return typeof f === 'string' && f ? f : null;
}

/**
 * One CSV cell (RFC 4180 quoting). Cells that a spreadsheet would run as a formula (`= + - @`, tab, CR)
 * get a leading `'`, because event data (file names, commands) is user-controlled.
 */
export function csvCell(v: unknown): string {
  let s = v == null ? '' : typeof v === 'string' ? v : JSON.stringify(v);
  // also after leading whitespace, full-width variants and old DDE starters (| %)
  if (/^[\s\u3000]*[=+\-@|%\uFF1D\uFF0B\uFF0D\uFF20]|^[\t\r\n]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const toCsv = (rows: unknown[][]) => `${rows.map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`;

export type EventGroup =
  | 'Power'
  | 'Console'
  | 'Files'
  | 'Backups'
  | 'Schedules'
  | 'Settings'
  | 'Access'
  | 'Other';

const GROUP: Record<string, EventGroup> = {
  power: 'Power',
  console: 'Console',
  file: 'Files',
  sftp: 'Files',
  backup: 'Backups',
  'backup-group': 'Backups',
  'database-backup': 'Backups',
  schedule: 'Schedules',
  startup: 'Settings',
  settings: 'Settings',
  variables: 'Settings',
  allocation: 'Settings',
  firewall: 'Settings',
  tunnel: 'Settings',
  mount: 'Settings',
  mounts: 'Settings',
  subuser: 'Access',
  'api-key': 'Access',
  'ssh-key': 'Access',
  'security-key': 'Access',
  'two-factor': 'Access',
  'oauth-link': 'Access',
  'oauth-links': 'Access',
  email: 'Access',
  password: 'Access',
  session: 'Access',
  auth: 'Access',
};

/** The filter group of an event (`server:file.write` → Files). */
export function eventGroup(event: string): EventGroup {
  const [, rest = event] = event.split(':', 2);
  return GROUP[rest.split('.')[0] ?? ''] ?? 'Other';
}

/** Dot tone of an event: failures and kills are errors, stops amber, the rest neutral. */
export function eventTone(event: string): 'error' | 'stopping' | 'running' | 'idle' {
  if (/fail|kill/.test(event)) return 'error';
  if (/power\.stop|delete|trash/.test(event)) return 'stopping';
  if (/power\.(start|restart)|create|restore/.test(event)) return 'running';
  return 'idle';
}

/** Who did it: the user, "Schedule" or "System", plus "via API" and the impersonator. */
export function eventActor(a: {
  user?: { username: string } | null;
  impersonator?: { username: string } | null;
  is_api: boolean;
  is_schedule?: boolean;
}): { name: string; via: string } {
  const name = a.user?.username ?? (a.is_schedule ? 'Schedule' : 'System');
  const via = [a.is_api ? 'API' : a.user ? 'Web' : '', a.impersonator ? `as ${a.impersonator.username}` : '']
    .filter(Boolean)
    .join(' · ');
  return { name, via };
}
