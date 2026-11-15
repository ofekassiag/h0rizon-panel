import { afterEach, describe, expect, it, vi } from 'vitest';
import { getPlayerHistory } from './h0rizon';

const reply = (status: number, body: unknown) =>
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(body), { status }));

afterEach(() => vi.restoreAllMocks());

describe('getPlayerHistory', () => {
  it('returns the stored buckets and sends the range', async () => {
    const spy = reply(200, {
      points: [
        { start: '2026-11-12T10:00:00Z', players: 3, max_players: 20 },
        { start: 'bad', players: Number.NaN, max_players: 20 },
      ],
    });
    const out = await getPlayerHistory('s1', 0, 3_600_000, 96);
    expect(out).toEqual([{ start: '2026-11-12T10:00:00Z', players: 3, max_players: 20 }]);
    const url = String((spy.mock.calls[0]?.[0] as Request | undefined)?.url);
    expect(url).toContain('/api/client/servers/s1/h0rizon/minecraft/players/history');
    expect(url).toContain('points=96');
  });
  it('is null on 404 (extension older than v0.3) and on a malformed body', async () => {
    reply(404, {});
    expect(await getPlayerHistory('s1', 0, 1, 10)).toBeNull();
    reply(200, { nope: true });
    expect(await getPlayerHistory('s1', 0, 1, 10)).toBeNull();
  });
});
