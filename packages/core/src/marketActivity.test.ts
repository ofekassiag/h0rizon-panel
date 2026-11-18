import { describe, expect, it } from 'vitest';
import { isMarketEvent, marketSentence } from './marketActivity';

describe('marketSentence', () => {
  it('says who installed what', () => {
    expect(marketSentence('h0rizon:market.install', { title: 'Warp Master', version: '2.4.1' }, 'Alex')).toBe(
      'Alex installed Warp Master 2.4.1',
    );
  });

  it('reads job events by their kind and updates with both versions', () => {
    expect(
      marketSentence(
        'h0rizon:market.job.create',
        { kind: 'update', name: 'LuckPerms', from: '5.4.141', version: '5.4.145' },
        'ofek',
      ),
    ).toBe('ofek updated LuckPerms 5.4.141 → 5.4.145');
    expect(
      marketSentence('h0rizon:market.job.create', { kind: 'remove', item: { title: 'Vault' } }, null),
    ).toBe('Someone removed Vault');
  });

  it('leaves events without an item, and other events, to the generic label', () => {
    expect(marketSentence('h0rizon:market.job.create', { job: 'j1', kind: 'install' }, 'Alex')).toBeNull();
    expect(marketSentence('server:power.start', { title: 'x' }, 'Alex')).toBeNull();
    expect(isMarketEvent('server:h0rizon.market.install')).toBe(true);
    expect(isMarketEvent('server:file.write')).toBe(false);
  });
});
