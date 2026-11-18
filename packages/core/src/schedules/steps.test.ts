import { describe, expect, it } from 'vitest';
import {
  discordOf,
  discordStep,
  isDiscordWebhook,
  reorder,
  switchInstanceSteps,
  switchTarget,
} from './steps';

describe('friendly schedule steps', () => {
  it('switches instance by stopping, writing .h0/active and starting', () => {
    const s = switchInstanceSteps('creative');
    expect(s.map((a) => a.type)).toEqual(['send_power', 'wait_for_state', 'write_file', 'send_power']);
    expect(s[2]).toMatchObject({ file: '/.h0/active', content: 'creative\n', append: false });
    expect(switchTarget(s[2] as never)).toBe('creative');
    expect(switchTarget(s[0] as never)).toBeNull();
  });
  it('builds and reads a Discord message', () => {
    const url = 'https://discord.com/api/webhooks/123/abc-DEF';
    expect(isDiscordWebhook(url)).toBe(true);
    expect(isDiscordWebhook('https://evil.example/api/webhooks/1/x')).toBe(false);
    const a = discordStep(url, 'Restarting in 5 minutes');
    expect(a).toMatchObject({ type: 'http_request', method: 'post', url });
    expect(JSON.parse((a as { body: string }).body)).toEqual({ content: 'Restarting in 5 minutes' });
    expect(discordOf(a)).toEqual({ url, message: 'Restarting in 5 minutes' });
    expect(discordOf({ ...a, body: '{"x":1}' } as never)).toBeNull();
  });
  it('reorders by drag and drop', () => {
    expect(reorder(['a', 'b', 'c', 'd'], 0, 3)).toEqual(['b', 'c', 'a', 'd']);
    expect(reorder(['a', 'b', 'c', 'd'], 3, 0)).toEqual(['d', 'a', 'b', 'c']);
    expect(reorder(['a', 'b'], 0, 2)).toEqual(['b', 'a']);
    expect(reorder(['a', 'b'], 1, 1)).toEqual(['a', 'b']);
  });
});
