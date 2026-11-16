import { describe, expect, it } from 'vitest';
import { defaultAction, type Trigger } from './model';
import {
  colourSlot,
  durationText,
  hourlyAverage,
  kindOf,
  lastResult,
  quietWindow,
  runsBetween,
  totalWait,
} from './page';

describe('schedules page helpers', () => {
  it('lists cron runs inside a window', () => {
    const from = new Date('2026-11-16T00:00:00Z');
    const to = new Date('2026-11-17T00:00:00Z');
    const runs = runsBetween(
      [{ type: 'cron', schedule: '0 0 */6 * * *' } as Trigger, { type: 'crash' } as Trigger],
      from,
      to,
      'UTC',
    );
    expect(runs.map((d) => d.toISOString().slice(11, 16))).toEqual(
      ['06:00', '12:00', '18:00', '00:00'].slice(0, runs.length),
    );
    expect(runs.length).toBeGreaterThanOrEqual(3);
  });

  it('finds the quiet window from player history', () => {
    const pts = Array.from({ length: 48 }, (_, i) => ({
      start: new Date(Date.UTC(2026, 10, 15, i % 24)).toISOString(),
      players: [3, 4, 5].includes(i % 24) ? 0 : 10,
    }));
    const avg = hourlyAverage(pts, 'UTC');
    expect(avg[4]).toBe(0);
    expect(avg[12]).toBe(10);
    expect(quietWindow(avg, 3)).toEqual({ start: 3, avg: 0 });
  });

  it('picks colours, kinds, results and durations', () => {
    expect(colourSlot('abc', 4)).toBe(4);
    expect(colourSlot('abc')).toBe(colourSlot('abc'));
    expect(colourSlot('abc')).toBeGreaterThanOrEqual(1);
    expect(kindOf([defaultAction('send_command'), defaultAction('send_power')])).toBe('restart');
    expect(kindOf([defaultAction('create_backup')])).toBe('backup');
    expect(kindOf([defaultAction('send_command')])).toBe('command');
    expect(lastResult({ last_run: null, last_failure: null })).toBe('never');
    expect(lastResult({ last_run: '2026-11-16T04:00:00Z', last_failure: '2026-11-15T04:00:00Z' })).toBe('ok');
    expect(lastResult({ last_run: '2026-11-16T04:00:00Z', last_failure: '2026-11-16T04:00:00Z' })).toBe(
      'failed',
    );
    expect(
      totalWait([{ ...defaultAction('sleep'), duration: 240_000 } as never, defaultAction('send_command')]),
    ).toBe(240_000);
    expect(durationText(310_000)).toBe('5 min 10 s');
    expect(durationText(45_000)).toBe('45 s');
  });
});
