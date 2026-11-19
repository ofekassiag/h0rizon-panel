import { describe, expect, it } from 'vitest';
import { backupKeeps } from './keeps';
import type { Step } from './model';

const step = (action: unknown) => ({ action }) as Pick<Step, 'action'>;

describe('backupKeeps', () => {
  it('keeps the backup limit when a schedule backs up', () => {
    expect(backupKeeps([step({ type: 'create_backup', name: 'nightly' })], 3)).toBe(3);
  });

  it('counts a delete-oldest step against the limit', () => {
    expect(
      backupKeeps(
        [step({ type: 'create_backup' }), step({ type: 'delete_backup', backup: { mode: 'oldest' } })],
        5,
      ),
    ).toBe(4);
  });

  it('says nothing for other schedules or without a limit', () => {
    expect(backupKeeps([step({ type: 'power', action: 'restart' })], 3)).toBeNull();
    expect(backupKeeps([step({ type: 'create_backup' })], 0)).toBeNull();
  });
});
