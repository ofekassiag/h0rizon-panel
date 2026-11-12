import { describe, expect, it } from 'vitest';
import { blockLayout, cronError } from './model';
import { TEMPLATES } from './templates';

describe('schedule templates', () => {
  it('are valid schedules', () => {
    for (const t of TEMPLATES) {
      for (const tr of t.triggers) if (tr.type === 'cron') expect(cronError(tr.schedule), t.id).toBeNull();
      expect(
        blockLayout(t.actions).errors.every((e) => e === null),
        t.id,
      ).toBe(true);
      expect(new Set(TEMPLATES.map((x) => x.id)).size).toBe(TEMPLATES.length);
    }
  });
});
