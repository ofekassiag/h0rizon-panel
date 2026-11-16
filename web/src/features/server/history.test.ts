import { describe, expect, it } from 'vitest';
import { type HistPoint, onlineShare, summarise, uptimeStates, weekHeat } from './history';

const p = (running: number, offline: number, extra: Partial<HistPoint> = {}): HistPoint => ({
  start: '2026-11-16T00:00:00Z',
  states: { running, offline, starting: 0, stopping: 0 },
  ...extra,
});

describe('server history', () => {
  it('turns slices into uptime segments', () => {
    expect(uptimeStates([p(100, 0), p(50, 50), p(0, 60), { start: 'x', states: null }])).toEqual([
      'up',
      'part',
      'down',
      null,
    ]);
  });

  it('measures the running share over sampled time only', () => {
    expect(onlineShare([p(30, 30), { start: 'x' }])).toBe(0.5);
    expect(onlineShare([{ start: 'x' }])).toBeNull();
  });

  it('summarises CPU average and memory peak', () => {
    const s = summarise([
      p(60, 0, { cpu_average: 10, memory_max_bytes: 5 }),
      p(60, 0, { cpu_average: 30, memory_average_bytes: 9 }),
    ]);
    expect(s.cpuAvg).toBe(20);
    expect(s.memPeak).toBe(9);
  });

  it('builds a weekday × 2-hour heatmap scaled to the busiest slot', () => {
    const mon18 = new Date(2026, 10, 16, 18, 30).getTime(); // a Monday
    const tue08 = new Date(2026, 10, 17, 8, 0).getTime();
    const rows = weekHeat([
      [mon18, 10],
      [tue08, 5],
    ]);
    expect(rows?.[0]?.[9]).toBe(1);
    expect(rows?.[1]?.[4]).toBe(0.5);
    expect(weekHeat([[mon18, 0]])).toBeNull();
  });
});
