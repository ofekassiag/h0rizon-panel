import { describe, expect, it } from 'vitest';
import { namesFromImport, parseStats, pingBars, playedText } from './stats';

describe('player stats', () => {
  it('reads play time in both formats', () => {
    expect(
      parseStats('{"stats":{"minecraft:custom":{"minecraft:play_time":72000,"minecraft:deaths":2}}}'),
    ).toEqual({
      played: 3600,
      deaths: 2,
      sinceDeath: null,
    });
    expect(parseStats('{"stats":{"minecraft:custom":{"minecraft:play_one_minute":1200}}}')?.played).toBe(60);
    expect(parseStats('{"stats":{}}')).toBeNull();
    expect(parseStats('nope')).toBeNull();
  });
  it('formats played time and ping', () => {
    expect(playedText(312 * 3600)).toBe('312 h');
    expect(playedText(180)).toBe('3 m');
    expect(playedText(null)).toBe('—');
    expect(pingBars(24)).toEqual({ tone: 'ok', bars: 4 });
    expect(pingBars(118)).toEqual({ tone: 'warn', bars: 2 });
    expect(pingBars(260)).toEqual({ tone: 'bad', bars: 1 });
  });
  it('imports names from JSON or text', () => {
    expect(namesFromImport('[{"uuid":"x","name":"Steve"},{"name":"Alex_02"}]')).toEqual(['Steve', 'Alex_02']);
    expect(namesFromImport('Steve\nAlex_02, bad-name  Steve')).toEqual(['Steve', 'Alex_02']);
  });
});
