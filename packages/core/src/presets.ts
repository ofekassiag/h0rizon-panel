/**
 * Subuser permission presets (H0rizon addition; Calagopus has none). Only real 1.2.9 keys
 * (research/server-permissions-1.2.9.txt; guarded by presets.test.ts). Applying a preset only selects
 * keys the current user may grant, like Paste does.
 */
export type Preset = { id: string; label: string; help: string; perms: string[] };

const consoleView = ['control.read-console', 'activity.read'];
const power = ['control.start', 'control.stop', 'control.restart'];
const filesRW = [
  'files.read',
  'files.read-content',
  'files.create',
  'files.update',
  'files.delete',
  'files.archive',
];

export const PRESETS: Preset[] = [
  {
    id: 'viewer',
    label: 'Viewer',
    help: 'Watch the console and activity. Cannot change anything.',
    perms: [
      ...consoleView,
      'files.read',
      'backups.read',
      'schedules.read',
      'allocations.read',
      'startup.read',
    ],
  },
  {
    id: 'moderator',
    label: 'Moderator',
    help: 'Console commands and start/stop/restart; can read files and configs.',
    perms: [...consoleView, 'control.console', ...power, 'files.read', 'files.read-content', 'backups.read'],
  },
  {
    id: 'builder',
    label: 'Developer',
    help: 'Manage plugins, configs and worlds (files + SFTP), restart to apply.',
    perms: [
      ...consoleView,
      'control.console',
      ...power,
      ...filesRW,
      'files.sftp',
      'backups.read',
      'backups.create',
    ],
  },
  {
    id: 'admin',
    label: 'Co-owner',
    help: 'Everything except managing other users and deleting backups.',
    perms: [
      ...consoleView,
      'activity.read-ip',
      'control.console',
      ...power,
      ...filesRW,
      'files.sftp',
      'files.query-raw',
      'backups.create',
      'backups.read',
      'backups.download',
      'backups.restore',
      'backups.update',
      'backup-groups.read',
      'schedules.create',
      'schedules.read',
      'schedules.update',
      'schedules.delete',
      'allocations.read',
      'startup.read',
      'startup.update',
      'startup.docker-image',
      'settings.rename',
      'settings.timezone',
      'settings.auto-start',
      'settings.auto-kill',
    ],
  },
];
