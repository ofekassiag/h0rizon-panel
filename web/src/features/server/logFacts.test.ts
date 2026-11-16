import { describe, expect, it } from 'vitest';
import { atToday, joinTimes, lastBoot, pluginErrors } from './logFacts';

const LOG = [
  '[12:00:08 INFO]: Done (8.123s)! For help, type "help"',
  '[12:01:10 INFO]: Steve joined the game',
  '[12:02:00 INFO]: Notch joined the game',
  '[12:03:41 ERROR]: Could not pass event PlayerInteractEvent to Shops v2.1.0',
  'java.lang.NullPointerException: Cannot invoke "org.bukkit.Location.getWorld()" because "loc" is null',
  '[12:03:50 ERROR]: Could not pass event BlockBreakEvent to Shops v2.1.0',
  '[12:04:00 INFO]: Notch left the game',
  '[12:05:00 ERROR]: Error occurred while enabling Vault v1.7 (Is it up to date?)',
];

describe('log facts', () => {
  it('groups plugin errors with the exception from the stack trace', () => {
    const e = pluginErrors(LOG);
    expect(e[0]).toEqual({
      plugin: 'Shops',
      kind: 'NullPointerException',
      count: 2,
      last: 12 * 3600 + 3 * 60 + 50,
    });
    expect(e[1]?.plugin).toBe('Vault');
  });

  it('finds the boot time', () => {
    expect(lastBoot(LOG)).toEqual({ seconds: 8.123, at: 12 * 3600 + 8 });
  });

  it('keeps players who are still online', () => {
    const j = joinTimes(LOG);
    expect(j.get('Steve')).toBe(12 * 3600 + 70);
    expect(j.has('Notch')).toBe(false);
  });

  it('puts a later time of day on yesterday', () => {
    const now = new Date(2026, 10, 16, 1, 0);
    expect(atToday(23 * 3600, now).getDate()).toBe(15);
    expect(atToday(0, now).getDate()).toBe(16);
  });
});
