import { describe, expect, it } from 'vitest';
import { healthScore } from './health';

const base = { errors: [], crashes7d: 0, memAvg: 0.4, cpuAvg: 0.3, disk: 0.3, lastBackup: Date.now() };

describe('healthScore', () => {
  it('is 100 when nothing is wrong', () => {
    expect(healthScore(base)).toEqual({ score: 100, factors: [] });
  });

  it('subtracts per the design system rules, biggest fix first', () => {
    const r = healthScore({
      ...base,
      errors: [
        { plugin: 'Shops', kind: null, count: 3, last: null },
        { plugin: 'Vault', kind: null, count: 1, last: null },
      ],
      memAvg: 0.92,
      lastBackup: null,
    });
    expect(r.score).toBe(100 - 8 - 10 - 8);
    expect(r.factors.map((f) => f.key)).toEqual(['mem', 'errors', 'backup']);
  });

  it('caps error and crash points and skips backups it cannot read', () => {
    const errors = Array.from({ length: 9 }, (_, i) => ({
      plugin: `P${i}`,
      kind: null,
      count: 1,
      last: null,
    }));
    const r = healthScore({ ...base, errors, crashes7d: 5, lastBackup: undefined });
    expect(r.score).toBe(100 - 20 - 15);
  });
});
