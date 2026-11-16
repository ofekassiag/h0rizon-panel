import { describe, expect, it } from 'vitest';
import { nextCronRun } from './next';

const at = (d: Date | null) =>
  d
    ? `${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
    : null;

describe('nextCronRun', () => {
  const from = new Date(2026, 10, 16, 10, 30); // Monday 16 Nov, 10:30

  it('reads six-field Calagopus cron (seconds first)', () => {
    expect(at(nextCronRun('0 0 3 * * *', from))).toBe('17 03:00');
    expect(at(nextCronRun('0 */15 * * * *', from))).toBe('16 10:45');
  });

  it('reads five-field cron and weekdays', () => {
    expect(at(nextCronRun('0 6 * * 0', from))).toBe('22 06:00'); // Sunday
    expect(at(nextCronRun('0 12 * * 1-5', from))).toBe('16 12:00');
  });

  it('returns null for extras it does not understand', () => {
    expect(nextCronRun('0 0 L * *', from)).toBeNull();
    expect(nextCronRun('nonsense', from)).toBeNull();
  });
});
