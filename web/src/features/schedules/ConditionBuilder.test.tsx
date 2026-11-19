import type { Condition } from '@h0/core/schedules/model';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { ConditionBuilder, type Limits, neverTrue, retype } from './ConditionBuilder';

function Harness({ start, limits, out }: { start: Condition; limits?: Limits; out: { c: Condition } }) {
  const [c, setC] = useState(start);
  out.c = c;
  return (
    <ConditionBuilder
      value={c}
      limits={limits}
      onChange={(n) => {
        out.c = n;
        setC(n);
      }}
    />
  );
}
const pick = async (combo: string, option: string) => {
  screen.getByRole('combobox', { name: combo }).focus();
  await userEvent.keyboard('{Enter}');
  await userEvent.click(await screen.findByRole('option', { name: option }));
};

describe('retype', () => {
  const run = { type: 'server_state', state: 'running' } as const;
  it('moves a group’s checks to the new group and wraps a single check', () => {
    expect(retype({ type: 'and', conditions: [run] }, 'or')).toEqual({ type: 'or', conditions: [run] });
    expect(retype(run, 'and')).toEqual({ type: 'and', conditions: [run] });
    expect(retype({ type: 'and', conditions: [run] }, 'not')).toEqual({ type: 'not', condition: run });
  });
  it('only wraps a group in Not while it stays three levels deep', () => {
    const g: Condition = { type: 'and', conditions: [run, run] };
    expect(retype(g, 'not', 1)).toEqual({ type: 'not', condition: g });
    expect(retype(g, 'not', 2)).toBe(g);
  });
  it('keeps the variable and its value between variable checks, and the comparison for numbers', () => {
    expect(
      retype(
        { type: 'variable_equals', variable: { variable: 'mode' }, equals: 'pvp' },
        'variable_starts_with',
      ),
    ).toEqual({ type: 'variable_starts_with', variable: { variable: 'mode' }, starts_with: 'pvp' });
    expect(retype({ type: 'uptime', comparator: 'smaller_than', value: 1 }, 'resource_usage')).toMatchObject({
      type: 'resource_usage',
      comparator: 'smaller_than',
    });
  });
  it('points out valid conditions that are never true', () => {
    expect(neverTrue({ type: 'or', conditions: [] })).toMatch(/never true/);
    expect(neverTrue({ type: 'not', condition: { type: 'none' } })).toMatch(/never true/);
    expect(neverTrue({ type: 'and', conditions: [] })).toBeNull();
  });
});

describe('ConditionBuilder', () => {
  it('keeps each check’s unit with that check when one before it is removed', async () => {
    const out = { c: { type: 'none' } as Condition };
    render(
      <Harness
        out={out}
        start={{
          type: 'and',
          conditions: [
            { type: 'uptime', comparator: 'greater_than', value: 7_200_000 },
            { type: 'uptime', comparator: 'greater_than', value: 1000 },
          ],
        }}
      />,
    );
    expect(screen.getAllByRole('combobox', { name: 'Uptime unit' })[0]).toHaveTextContent('hours');
    await userEvent.click(screen.getByRole('button', { name: 'Remove check 1' }));
    expect(screen.getByRole('combobox', { name: 'Uptime unit' })).toHaveTextContent('seconds');
    expect(screen.getByRole('textbox', { name: 'Uptime' })).toHaveValue('1');
    await pick('Uptime unit', 'minutes');
    expect(out.c).toEqual({
      type: 'and',
      conditions: [{ type: 'uptime', comparator: 'greater_than', value: 1000 }],
    });
  });
  it('converts between MiB and % of the server’s limit, and reads a comma as a decimal point', async () => {
    const out = { c: { type: 'none' } as Condition };
    render(
      <Harness
        out={out}
        limits={{ cpu: 200, memory: 4096, disk: 0 }}
        start={{
          type: 'resource_usage',
          metric: 'memory',
          comparator: 'greater_than',
          value: 2048 * 1024 ** 2,
        }}
      />,
    );
    await pick('Usage unit', '% of limit');
    expect(out.c).toMatchObject({ value: 50, percentage: true });
    await pick('Usage unit', 'GiB');
    expect(out.c).toMatchObject({ value: 2048 * 1024 ** 2, percentage: false });
    const box = screen.getByRole('textbox', { name: 'Usage' });
    await userEvent.clear(box);
    await userEvent.type(box, '1,5');
    expect(out.c).toMatchObject({ value: 1.5 * 1024 ** 3 });
  });
});
