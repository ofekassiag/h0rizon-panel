import { describe, expect, it } from 'vitest';
import { type Action, blockLayout, defaultAction, hasElse, matchingEndIf, nextCronRuns } from './model';

const A = (...types: Action['type'][]) => types.map((t) => defaultAction(t));

describe('If blocks', () => {
  it('finds the matching End If across nesting', () => {
    const a = A('if', 'if', 'end_if', 'send_command', 'end_if', 'sleep');
    expect(matchingEndIf(a, 0)).toBe(4);
    expect(matchingEndIf(a, 1)).toBe(2);
    expect(matchingEndIf(A('if', 'sleep'), 0)).toBe(-1);
  });
  it('knows whether an If already has an Else at its own level', () => {
    expect(hasElse(A('if', 'if', 'else', 'end_if', 'end_if'), 0)).toBe(false);
    expect(hasElse(A('if', 'else_if', 'else', 'end_if'), 0)).toBe(true);
    expect(hasElse(A('if', 'else_if', 'else', 'end_if'), 1)).toBe(true);
  });
  it('flags branches after Else', () => {
    const e = blockLayout(A('if', 'else', 'else', 'end_if')).errors;
    expect(e[2]).toMatch(/can never run/);
    expect(blockLayout(A('if', 'else', 'else_if', 'end_if')).errors[2]).toMatch(/can never run/);
    expect(blockLayout(A('if', 'else_if', 'else', 'end_if')).errors.every((x) => x === null)).toBe(true);
    expect(
      blockLayout(A('if', 'if', 'else', 'end_if', 'else', 'end_if')).errors.every((x) => x === null),
    ).toBe(true);
  });
});

describe('next cron runs', () => {
  it('lists every matching second, starting later in the current minute', () => {
    const from = new Date('2026-11-10T10:00:05Z');
    expect(nextCronRuns('*/10 * * * * *', from, 3, 'UTC').map((d) => d.toISOString())).toEqual([
      '2026-11-10T10:00:10.000Z',
      '2026-11-10T10:00:20.000Z',
      '2026-11-10T10:00:30.000Z',
    ]);
    expect(nextCronRuns('30 0 * * * *', from, 1, 'UTC')[0]?.toISOString()).toBe('2026-11-10T10:00:30.000Z');
  });
});

describe('croner extras', async () => {
  const { cronError } = await import('./model');
  it('accepts L, W and # where croner does', () => {
    expect(cronError('0 0 12 L * *')).toBeNull();
    expect(cronError('0 0 12 15W * *')).toBeNull();
    expect(cronError('0 0 20 * * 5L')).toBeNull();
    expect(cronError('0 0 20 * * FRI#2')).toBeNull();
    expect(cronError('0 0 12 * * L')).not.toBeNull();
    expect(nextCronRuns('0 0 12 L * *', new Date(), 3)).toEqual([]);
  });
});
