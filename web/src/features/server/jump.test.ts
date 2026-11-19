import { describe, expect, it } from 'vitest';
import { dipIndex } from './jump';

describe('dipIndex', () => {
  const starts = [0, 10, 20, 30];
  it('points at the slice that holds a moment', () => {
    expect(dipIndex(starts, null, 25)).toBe(2);
    expect(dipIndex(starts, null, -5)).toBe(0);
  });
  it('else at the highest value of the measure', () => {
    expect(dipIndex(starts, [10, 80, null, 40])).toBe(1);
    expect(dipIndex(starts, [0, 0, 0, 0])).toBeNull();
    expect(dipIndex([], [1])).toBeNull();
  });
});
