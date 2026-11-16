import { describe, expect, it } from 'vitest';
import { lockProgress } from './status';

const idle = { install: null, transfer: null, restore: null };

describe('lockProgress', () => {
  it('reads install percent (total 100) and fractions', () => {
    expect(
      lockProgress(
        { status: 'installing' },
        { ...idle, install: { progress: 40, total: 100, label: 'Java' } },
      ),
    ).toEqual({
      pct: 40,
      detail: 'Java',
    });
    expect(lockProgress({ status: 'installing' }, { ...idle, install: { progress: 1, total: 4 } })?.pct).toBe(
      25,
    );
  });
  it('reads transfers and restores, and is null when idle or unknown', () => {
    expect(
      lockProgress({ is_transferring: true }, { ...idle, transfer: { done: 50, total: 200, files: 1200 } }),
    ).toEqual({ pct: 25, detail: '1,200 files' });
    expect(
      lockProgress({ status: 'restoring_backup' }, { ...idle, restore: { done: 0, total: 0 } }),
    ).toBeNull();
    expect(lockProgress({ status: null }, idle)).toBeNull();
  });
});
