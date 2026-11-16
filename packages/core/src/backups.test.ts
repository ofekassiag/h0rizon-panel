import { describe, expect, it } from 'vitest';
import {
  backupState,
  INTERVALS,
  intervalOf,
  nextAuto,
  parseIgnored,
  pickAutoSchedule,
  shortSum,
  untilText,
} from './backups';

describe('backups', () => {
  it('derives the row state', () => {
    expect(backupState({ completed: null, is_successful: false })).toBe('progress');
    expect(backupState({ completed: '2026-11-16T10:00:00Z', is_successful: true })).toBe('ok');
    expect(backupState({ completed: '2026-11-16T10:00:00Z', is_successful: false })).toBe('failed');
    expect(backupState({ completed: 'x', is_successful: true, deletion_status: 'deleting' })).toBe(
      'deleting',
    );
  });
  it('shortens checksums', () => {
    expect(shortSum('sha256:9f2c00000000000000a71e')).toBe('sha256 9f2c…a71e');
    expect(shortSum(null)).toBeNull();
  });
  it('maps intervals to cron and back', () => {
    for (const i of INTERVALS) expect(intervalOf(i.cron)).toBe(i.value);
    expect(intervalOf('0 30 */6 * * *')).toBeNull();
    expect(intervalOf('0 0 4 * * 1')).toBeNull();
  });
  it('finds the automatic schedule and its next run', () => {
    const mk = (uuid: string, enabled: boolean, step: string) => ({
      s: { uuid, name: uuid, enabled, triggers: [{ type: 'cron', schedule: '0 0 */6 * * *' }] },
      steps: [{ action: { type: step } }],
    });
    expect(
      pickAutoSchedule([
        mk('a', true, 'send_command'),
        mk('b', false, 'create_backup'),
        mk('c', true, 'create_backup'),
      ])?.uuid,
    ).toBe('c');
    expect(pickAutoSchedule([mk('a', true, 'send_command')])).toBeNull();
    const next = nextAuto(mk('c', true, 'create_backup').s, new Date(2026, 10, 16, 13, 46));
    expect(next?.getHours()).toBe(18);
    expect(untilText(new Date(2026, 10, 16, 16, 0), new Date(2026, 10, 16, 13, 46))).toBe('2h 14m');
  });
  it('parses ignored paths', () => {
    expect(parseIgnored('logs/\n cache/ , logs/,,*.tmp')).toEqual(['logs/', 'cache/', '*.tmp']);
  });
});
