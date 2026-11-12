import { describe, expect, it } from 'vitest';
import { lockProgress } from './socket';

describe('lock banner progress', () => {
  const none = { install: null, restore: null, transfer: null };
  it('reads install percentages and ratios', () => {
    expect(
      lockProgress(
        { status: 'installing' },
        { ...none, install: { progress: 42, total: 100, label: 'Downloading' } },
      ),
    ).toEqual({
      pct: 42,
      detail: 'Downloading',
    });
    expect(lockProgress({ status: 'installing' }, { ...none, install: { progress: 3, total: 4 } })?.pct).toBe(
      75,
    );
  });
  it('reads restore and transfer progress, and nothing when idle or unknown', () => {
    expect(
      lockProgress({ status: 'restoring_backup' }, { ...none, restore: { done: 1, total: 2 } })?.pct,
    ).toBe(50);
    expect(
      lockProgress(
        { status: null, is_transferring: true },
        { ...none, transfer: { done: 5, total: 10, files: 1200 } },
      ),
    ).toEqual({ pct: 50, detail: '1,200 files' });
    expect(lockProgress({ status: 'installing' }, none)).toBeNull();
    expect(
      lockProgress({ status: 'restoring_backup' }, { ...none, restore: { done: 0, total: 0 } }),
    ).toBeNull();
  });
});
