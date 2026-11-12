import { describe, expect, it } from 'vitest';
import { parseScheduleFile, scheduleFileText } from './scheduleFile';

const sched = {
  name: 'Nightly',
  enabled: true,
  triggers: [{ type: 'cron', schedule: '0 0 4 * * *' }],
  steps: [],
};

describe('schedule files', () => {
  it('round-trips JSON and YAML', async () => {
    for (const f of ['json', 'yaml'] as const) {
      const text = await scheduleFileText(sched, f);
      expect(await parseScheduleFile(f === 'json' ? 'a.json' : 'a.yml', text)).toEqual(sched);
    }
  });

  it('refuses other files and non-objects', async () => {
    await expect(parseScheduleFile('a.txt', '{}')).rejects.toThrow(/\.json, \.yml/);
    await expect(parseScheduleFile('a.yaml', '- 1\n- 2\n')).rejects.toThrow(/does not contain/);
    await expect(parseScheduleFile('a.yaml', 'x: !!js/function "return 1"')).rejects.toBeTruthy();
  });

  it('keeps cron strings as strings in YAML', async () => {
    const out = await parseScheduleFile(
      'a.yml',
      "name: x\ntriggers:\n  - type: cron\n    schedule: '0 0 4 * * *'\n",
    );
    expect((out.triggers as { schedule: string }[])[0]?.schedule).toBe('0 0 4 * * *');
  });

  it('refuses YAML aliases (billion laughs) and huge files', async () => {
    await expect(parseScheduleFile('a.yml', 'a: &x [1, 2]\nb: *x\n')).rejects.toBeTruthy();
    await expect(parseScheduleFile('a.json', ' '.repeat(1024 * 1024 + 1))).rejects.toThrow(/too large/);
  });
});
