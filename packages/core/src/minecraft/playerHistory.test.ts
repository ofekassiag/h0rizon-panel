import { beforeEach, describe, expect, it } from 'vitest';
import { bucketPlayers, readPlayerSamples, recordPlayers } from './playerHistory';

describe('player history', () => {
  beforeEach(() => localStorage.clear());

  it('records at most one sample a minute, keeping the peak', () => {
    recordPlayers('s', 2, 20, 1_000_000);
    recordPlayers('s', 5, 20, 1_010_000);
    recordPlayers('s', 3, 20, 1_020_000);
    recordPlayers('s', 1, 20, 1_000_000 + 61_000);
    expect(readPlayerSamples('s')).toEqual([
      { t: 1_000_000, n: 5, max: 20 },
      { t: 1_061_000, n: 1, max: 20 },
    ]);
  });

  it('drops samples older than a week', () => {
    recordPlayers('s', 4, 10, 0);
    recordPlayers('s', 1, 10, 8 * 86_400_000);
    expect(readPlayerSamples('s').map((x) => x.n)).toEqual([1]);
  });

  it('ignores broken storage', () => {
    localStorage.setItem('h0.players.s', '{nope');
    expect(readPlayerSamples('s')).toEqual([]);
    localStorage.setItem('h0.players.s', JSON.stringify([{ t: 1 }, { t: 2, n: 3, max: 4 }]));
    expect(readPlayerSamples('s')).toEqual([{ t: 2, n: 3, max: 4 }]);
  });

  it('buckets the peak per chart point, with gaps where nothing was seen', () => {
    const starts = [0, 100, 200, 300];
    expect(
      bucketPlayers(
        [
          { t: 10, n: 2, max: 20 },
          { t: 90, n: 4, max: 20 },
          { t: 250, n: 1, max: 20 },
          { t: 999, n: 9, max: 20 },
        ],
        starts,
      ),
    ).toEqual([4, null, 1, null]);
  });
});
