import { type Action, defaultAction, type Trigger } from './model';

/**
 * Ready-made schedules for common Minecraft chores. Each is created with the normal client API
 * (`schedules` POST, then one `steps` POST per action), so it is an ordinary schedule afterwards.
 * Cron is seconds-first (Calagopus 1.2.9).
 */
export type Template = {
  id: string;
  name: string;
  description: string;
  triggers: Trigger[];
  actions: Action[];
};

const cmd = (command: string): Action => ({ ...defaultAction('send_command'), command }) as Action;
const sleep = (ms: number): Action => ({ ...defaultAction('sleep'), duration: ms }) as Action;
const power = (action: 'start' | 'stop' | 'restart'): Action =>
  ({ ...defaultAction('send_power'), action }) as Action;
const cron = (schedule: string): Trigger => ({ type: 'cron', schedule, week_interval: 1 }) as Trigger;

export const TEMPLATES: Template[] = [
  {
    id: 'daily-restart',
    name: 'Daily restart (with warnings)',
    description: 'Every day at 04:00: warn players 5 minutes and 1 minute ahead, save, then restart.',
    triggers: [cron('0 0 4 * * *')],
    actions: [
      cmd('say Server restarts in 5 minutes.'),
      sleep(240_000),
      cmd('say Server restarts in 1 minute.'),
      sleep(50_000),
      cmd('save-all'),
      sleep(10_000),
      power('restart'),
    ],
  },
  {
    id: 'backup-6h',
    name: 'Backup every 6 hours',
    description:
      'Saves the worlds, then makes a backup every 6 hours (old backups follow your backup limit).',
    triggers: [cron('0 0 */6 * * *')],
    actions: [cmd('save-all'), sleep(5_000), { ...defaultAction('create_backup') } as Action],
  },
  {
    id: 'hourly-save',
    name: 'Save worlds hourly',
    description: 'Runs save-all at the start of every hour.',
    triggers: [cron('0 0 * * * *')],
    actions: [cmd('save-all')],
  },
  {
    id: 'restart-on-crash',
    name: 'Start again after a crash',
    description: 'When the server crashes, wait 10 seconds and start it again.',
    triggers: [{ type: 'crash' } as Trigger],
    actions: [sleep(10_000), power('start')],
  },
];
