import { describe, expect, it } from 'vitest';
import {
  type Action,
  blockLayout,
  CONDITION_LABELS,
  type Condition,
  type ConditionType,
  conditionProblem,
  cronError,
  cronFromFriendly,
  defaultAction,
  defaultCondition,
  describeCondition,
  describeCron,
  describeStep,
  describeTrigger,
  dynFromText,
  friendlyFromCron,
  STEP_SPECS,
  unsetVariables,
} from './model';

describe('schedule conditions (Wings units)', () => {
  it('reads uptime as milliseconds, as Wings compares it', () => {
    expect(describeCondition({ type: 'uptime', comparator: 'greater_than', value: 3_600_000 })).toBe(
      'uptime > 1h',
    );
    expect(describeCondition({ type: 'uptime', comparator: 'smaller_than', value: 90_000 })).toBe(
      'uptime < 90s',
    );
    expect(describeCondition(defaultCondition('uptime'))).toBe('uptime > 1h');
  });
  it('turns {{name}} into a variable and keeps other text as text', () => {
    expect(dynFromText('{{ players }}')).toEqual({ variable: 'players' });
    expect(dynFromText('hi {{x}}')).toBe('hi {{x}}');
    expect(dynFromText('')).toBe('');
  });
  it('lets every default through except the ones that need filling in', () => {
    for (const t of Object.keys(CONDITION_LABELS) as ConditionType[])
      expect(conditionProblem(defaultCondition(t)) === null).toBe(
        t !== 'file_exists' && !t.startsWith('variable_'),
      );
  });
  it('checks percentages and paths like the API and Wings would', () => {
    const mem = { type: 'resource_usage', metric: 'memory', comparator: 'greater_than', value: 80 } as const;
    expect(conditionProblem({ ...mem, percentage: true }, { memory: 0, disk: 0 })).toMatch(/no memory limit/);
    expect(conditionProblem({ ...mem, percentage: true }, { memory: 4096, disk: 0 })).toBeNull();
    expect(conditionProblem({ ...mem, metric: 'cpu', percentage: true }, { memory: 0, disk: 0 })).toBeNull();
    expect(conditionProblem({ ...mem, value: 120, percentage: true })).toMatch(/at most 100/);
    expect(conditionProblem({ type: 'file_exists', file: 'x'.repeat(256) })).toMatch(/255/);
  });
  it('finds a problem deep inside groups, and groups past three deep', () => {
    const bad = { type: 'file_exists', file: '' } as const;
    expect(conditionProblem({ type: 'and', conditions: [{ type: 'not', condition: bad }] })).toMatch(/path/);
    const deep: Condition = {
      type: 'and',
      conditions: [{ type: 'or', conditions: [{ type: 'not', condition: { type: 'and', conditions: [] } }] }],
    };
    expect(conditionProblem(deep)).toMatch(/three deep/);
    expect(
      conditionProblem({
        type: 'and',
        conditions: [{ type: 'or', conditions: [{ type: 'not', condition: bad }] }],
      }),
    ).toMatch(/path/);
  });
});

describe('cron (seconds first)', () => {
  it('describes common schedules', () => {
    expect(describeCron('0 0 4 * * *')).toBe('Daily at 04:00');
    expect(describeCron('0 */15 * * * *')).toBe('Every 15 minutes');
    expect(describeCron('0 30 */6 * * *')).toBe('Every 6 hours at :30');
    expect(describeCron('0 0 3 * * 0')).toBe('Weekly on Sunday at 03:00');
    expect(describeCron('0 0 3 1 * *')).toBe('Monthly on day 1 at 03:00');
    expect(describeCron('30 4 * * *')).toBe('Daily at 04:30'); // classic 5-field crontab works as-is
  });
  it('round-trips the friendly editor', () => {
    for (const c of [
      { runs: 'minutes', every: 10 },
      { runs: 'hours', every: 2, minute: 5 },
      { runs: 'daily', hour: 23, minute: 59 },
      { runs: 'weekly', dow: 3, hour: 1, minute: 0 },
      { runs: 'monthly', dom: 15, hour: 12, minute: 0 },
    ] as const)
      expect(friendlyFromCron(cronFromFriendly(c))).toEqual(c);
    expect(friendlyFromCron('*/5 * * * * *')).toBeNull();
  });
  it('validates field count and syntax', () => {
    expect(cronError('0 0 4 * * *')).toBeNull();
    expect(cronError('0 0')).toMatch(/5–7/);
    expect(cronError('0 0 4 * * banana!')).toMatch(/not valid/);
  });
});

describe('descriptions', () => {
  it('describes triggers and nested conditions', () => {
    expect(describeTrigger({ type: 'cron', schedule: '0 0 0 * * 1', week_interval: 2 })).toBe(
      'Weekly on Monday at 00:00, every 2 weeks',
    );
    expect(
      describeTrigger({
        type: 'resource_usage',
        metric: 'memory',
        comparator: 'greater_than',
        value: 80,
        percentage: true,
        for_seconds: 60,
      }),
    ).toBe('When memory usage > 80% of limit for 60s');
    expect(
      describeCondition({
        type: 'and',
        conditions: [
          { type: 'server_state', state: 'running' },
          { type: 'not', condition: { type: 'file_exists', file: '/lock' } },
        ],
      }),
    ).toBe('(server is running) AND (NOT (file /lock exists))');
  });
  it('has a spec and summary for every step type', () => {
    for (const t of Object.keys(STEP_SPECS) as Action['type'][])
      expect(typeof describeStep(defaultAction(t))).toBe('string');
    expect(describeStep({ type: 'send_command', command: { variable: 'msg' }, ignore_failure: false })).toBe(
      '{{msg}}',
    );
  });
});

describe('if blocks and variables', () => {
  it('indents blocks and flags broken ones', () => {
    const steps = ['if', 'send_command', 'else', 'sleep', 'end_if', 'end_if'].map((t) =>
      defaultAction(t as Action['type']),
    );
    const l = blockLayout(steps);
    expect(l.depth).toEqual([0, 1, 0, 1, 0, 0]);
    expect(l.errors[5]).toMatch(/without a matching/);
    expect(blockLayout([defaultAction('if')]).errors[0]).toMatch(/missing its “End If”/);
  });
  it('finds variables that are read but never set', () => {
    const actions: Action[] = [
      { type: 'format', format: 'Hi {{name}} {{typo}}', output_into: { variable: 'msg' } },
      { type: 'send_command', command: { variable: 'msg' }, ignore_failure: false },
    ];
    expect(
      unsetVariables(
        [{ type: 'console_line', contains: 'joined', output_into: { variable: 'name' } }],
        actions,
        { type: 'none' },
      ),
    ).toEqual(['typo']);
  });
});

describe('next cron runs', () => {
  it('computes daily runs in a timezone, seconds first', async () => {
    const { nextCronRuns } = await import('./model');
    const from = new Date('2026-11-09T12:00:00Z');
    const runs = nextCronRuns('0 0 4 * * *', from, 2, 'UTC');
    expect(runs.map((d) => d.toISOString())).toEqual([
      '2026-11-10T04:00:00.000Z',
      '2026-11-11T04:00:00.000Z',
    ]);
    // 04:00 in Asia/Jerusalem (UTC+2 in November) = 02:00Z
    expect(nextCronRuns('0 0 4 * * *', from, 1, 'Asia/Jerusalem')[0]?.toISOString()).toBe(
      '2026-11-10T02:00:00.000Z',
    );
  });
  it('handles steps, weekdays and classic 5-field lines', async () => {
    const { nextCronRuns } = await import('./model');
    const from = new Date('2026-11-09T12:07:00Z'); // a Monday
    expect(nextCronRuns('0 */15 * * * *', from, 2, 'UTC').map((d) => d.toISOString().slice(11, 16))).toEqual([
      '12:15',
      '12:30',
    ]);
    expect(nextCronRuns('0 0 3 * * 0', from, 1, 'UTC')[0]?.toISOString()).toBe('2026-11-15T03:00:00.000Z'); // Sunday
    expect(nextCronRuns('30 4 * * *', from, 1, 'UTC')[0]?.toISOString()).toBe('2026-11-10T04:30:00.000Z');
    expect(nextCronRuns('bad', from, 1)).toEqual([]);
  });
});

describe('earliestCronRun', () => {
  it('picks the soonest cron trigger and ignores other types', async () => {
    const { earliestCronRun } = await import('./model');
    const now = new Date('2026-11-10T10:00:00Z');
    const next = earliestCronRun(
      [
        { type: 'cron', schedule: '0 0 4 * * *', week_interval: 1 },
        { type: 'cron', schedule: '0 30 10 * * *', week_interval: 1 },
        { type: 'server_state', state: 'running' },
      ] as never,
      'UTC',
      now,
    );
    expect(next?.toISOString()).toBe('2026-11-10T10:30:00.000Z');
    expect(earliestCronRun([{ type: 'crash' }] as never, 'UTC', now)).toBeNull();
  });
});
