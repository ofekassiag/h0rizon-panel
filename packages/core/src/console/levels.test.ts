import { describe, expect, it } from 'vitest';
import { classify, countLevels } from './levels';

describe('classify', () => {
  it.each([
    ['[12:00:00 ERROR]: Could not pass event', 'error'],
    ['[12:00:00] [Server thread/ERROR]: Encountered an unexpected exception', 'error'],
    ['java.lang.NullPointerException: boom', 'error'],
    ['\tat net.minecraft.server.Main.main(Main.java:1)', 'error'],
    ['Caused by: java.io.IOException', 'error'],
    ["[12:00:00 WARN]: Can't keep up!", 'warn'],
    ['[12:00:00] [Server thread/WARN]: Ambiguity', 'warn'],
    ['[12:00:00 INFO]: <Steve> hello', 'chat'],
    ['[12:00:00 INFO]: [Not Secure] <Alex> hi', 'chat'],
    ['[12:00:00] [Server thread/INFO]: Steve joined the game', 'chat'],
    ['[12:00:00 INFO]: Steve[/1.2.3.4:5555] logged in with entity id 1', 'chat'],
    ['[12:00:00 INFO]: [Server] restarting soon', 'chat'],
    ['[12:00:00 INFO]: Done (3.2s)! For help, type "help"', 'info'],
  ])('%s → %s', (line, want) => expect(classify(line)).toBe(want));

  it('a chat message mentioning ERROR is still an error line (we stay conservative)', () => {
    expect(classify('[12:00:00 INFO]: <Steve> ERROR lol')).toBe('error');
  });
  it('panel lines are their own category', () =>
    expect(classify('[Pterodactyl Daemon]: x', true)).toBe('system'));
  it('counts', () =>
    expect(countLevels(['error', 'warn', 'warn', 'info'])).toEqual({
      error: 1,
      warn: 2,
      info: 1,
      chat: 0,
      system: 0,
    }));
});
