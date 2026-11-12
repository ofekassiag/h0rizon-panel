import { describe, expect, it } from 'vitest';
import { levelClass, parseAnsi } from './ansi';

const E = '\u001b';

describe('parseAnsi', () => {
  it('returns plain text untouched', () => {
    expect(parseAnsi('hello world')).toEqual([{ text: 'hello world' }]);
  });
  it('maps SGR colours to token classes and resets', () => {
    expect(parseAnsi(`${E}[31mred${E}[0m plain`)).toEqual([
      { text: 'red', cls: 'a-bad' },
      { text: ' plain' },
    ]);
    expect(parseAnsi(`${E}[1;33mwarn`)).toEqual([{ text: 'warn', cls: 'a-warn a-b' }]);
  });
  it('handles bright colours, 256-colour skips and background red', () => {
    expect(parseAnsi(`${E}[92mok`)[0]?.cls).toBe('a-ok');
    expect(parseAnsi(`${E}[38;5;208mx`)).toEqual([{ text: 'x' }]);
    expect(parseAnsi(`${E}[1m${E}[41mboom${E}[0m`)[0]?.cls).toBe('a-b a-bgbad');
  });
  it('strips non-SGR escapes, OSC titles and carriage returns', () => {
    expect(parseAnsi(`${E}[2K${E}]0;title\u0007>${E}[1Gdone\r`)).toEqual([{ text: '>done' }]);
  });
  it('merges adjacent segments with the same style', () => {
    expect(parseAnsi(`${E}[32ma${E}[32mb`)).toEqual([{ text: 'ab', cls: 'a-ok' }]);
  });
});

describe('levelClass', () => {
  it('detects Minecraft log levels', () => {
    expect(levelClass("[12:00:00 WARN]: Can't keep up!")).toBe('w');
    expect(levelClass('[12:00:00 ERROR]: boom')).toBe('e');
    expect(levelClass('[12:00:00 INFO]: Done')).toBeUndefined();
  });
});
