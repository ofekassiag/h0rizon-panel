import { describe, expect, it } from 'vitest';
import {
  bannedPlayersSchema,
  cmd,
  isValidIp,
  opsSchema,
  parseJoinLeave,
  parseList,
  parseListOutput,
  sanitizeReason,
  serializeList,
  whitelistSchema,
  withoutName,
} from './players';

describe('player files', () => {
  it('parses vanilla files and tolerates missing/empty ones', () => {
    expect(parseList(whitelistSchema, null)).toEqual([]);
    expect(parseList(whitelistSchema, '')).toEqual([]);
    expect(parseList(whitelistSchema, '[]')).toEqual([]);
    expect(
      parseList(opsSchema, '[{"uuid":"u","name":"Steve","level":2,"bypassesPlayerLimit":false}]')[0]?.level,
    ).toBe(2);
    expect(parseList(opsSchema, '[{"uuid":"u","name":"Steve"}]')[0]?.level).toBe(4);
    const b = parseList(
      bannedPlayersSchema,
      '[{"uuid":"u","name":"Griefer","created":"2026-01-01 00:00:00 +0000","source":"Server","expires":"forever","reason":"grief"}]',
    );
    expect(b[0]?.reason).toBe('grief');
  });
  it('rejects malformed JSON', () => {
    expect(() => parseList(whitelistSchema, '{oops')).toThrow();
    expect(() => parseList(whitelistSchema, '[{"nope":1}]')).toThrow();
  });
  it('removes by name case-insensitively and preserves unknown fields when serializing', () => {
    const l = parseList(whitelistSchema, '[{"uuid":"1","name":"Steve","x":1},{"uuid":"2","name":"Alex"}]');
    const out = withoutName(l, 'steve');
    expect(out.map((e) => e.name)).toEqual(['Alex']);
    expect(serializeList(l)).toContain('"x": 1');
  });
});

describe('commands', () => {
  it('builds namespaced commands', () => {
    expect(cmd.whitelistAdd('Steve')).toBe('minecraft:whitelist add Steve');
    expect(cmd.op('Alex_1')).toBe('minecraft:op Alex_1');
    expect(cmd.ban('Griefer', 'x-ray')).toBe('minecraft:ban Griefer x-ray');
    expect(cmd.kick('Bob')).toBe('minecraft:kick Bob');
    expect(cmd.banIp('203.0.113.7')).toBe('minecraft:ban-ip 203.0.113.7');
  });
  it('refuses names that could inject commands', () => {
    expect(() => cmd.op('Steve\nstop')).toThrow();
    expect(() => cmd.op('a b')).toThrow();
    expect(() => cmd.op('ab')).toThrow();
    expect(() => cmd.op('x'.repeat(17))).toThrow();
    expect(() => cmd.banIp('1.2.3.4; stop')).toThrow();
  });
  it('sanitizes reasons', () => {
    expect(sanitizeReason('line1\nstop\r\n')).toBe('line1 stop');
    expect(cmd.ban('Bob', 'a\nstop')).toBe('minecraft:ban Bob a stop');
  });
  it('validates IPs', () => {
    expect(isValidIp('10.0.0.1')).toBe(true);
    expect(isValidIp('256.0.0.1')).toBe(false);
    expect(isValidIp('2001:db8::1')).toBe(true);
    expect(isValidIp('hello')).toBe(false);
  });
});

describe('console parsing', () => {
  it('parses list output', () => {
    expect(
      parseListOutput('[12:00:00 INFO]: There are 2 of a max of 20 players online: Steve, Alex'),
    ).toEqual({ online: 2, max: 20, names: ['Steve', 'Alex'] });
    expect(parseListOutput('\u001b[0m[12:00:00 INFO]: There are 0 of a max of 20 players online: ')).toEqual({
      online: 0,
      max: 20,
      names: [],
    });
    expect(parseListOutput('random line')).toBeNull();
  });
  it('parses join/leave lines', () => {
    expect(parseJoinLeave('[12:00:00 INFO]: Steve joined the game')).toEqual({ name: 'Steve', joined: true });
    expect(parseJoinLeave('[12:00:00] [Server thread/INFO]: Alex_2 left the game')).toEqual({
      name: 'Alex_2',
      joined: false,
    });
    expect(parseJoinLeave('<Steve> I joined the game lol')).toBeNull();
    expect(parseJoinLeave('\u001b[33m[12:00:00 INFO]: \u001b[0mSteve joined the game\u001b[0m')).toEqual({
      name: 'Steve',
      joined: true,
    });
    // chat spoofing: a player typing "Steve joined the game" must not count
    expect(parseJoinLeave('[12:00:00 INFO]: <Bob> Steve joined the game')).toBeNull();
  });
});

describe('usercache lookups', () => {
  it('finds names case-insensitively and rejects malformed entries', async () => {
    const { fromUsercache } = await import('./players');
    const cache = [
      { name: 'Steve', uuid: '8667BA71-B85A-4004-AF54-457A9734EED7' },
      { name: 'bad name!', uuid: '8667ba71-b85a-4004-af54-457a9734eed8' },
      { name: 'Alex', uuid: 'not-a-uuid' },
    ];
    expect(fromUsercache(cache, 'steve')).toEqual({
      name: 'Steve',
      uuid: '8667ba71-b85a-4004-af54-457a9734eed7',
    });
    expect(fromUsercache(cache, 'bad name!')).toBeNull();
    expect(fromUsercache(cache, 'Alex')).toBeNull();
    expect(fromUsercache(undefined, 'x')).toBeNull();
  });
});

describe('list output spoofing', () => {
  it('accepts real list output with log prefixes and rejects chat', async () => {
    const { parseListOutput } = await import('./players');
    expect(
      parseListOutput('[12:00:00 INFO]: There are 2 of a max of 20 players online: Steve, Alex')?.names,
    ).toEqual(['Steve', 'Alex']);
    expect(
      parseListOutput('[12:00:00] [Server thread/INFO]: There are 0 of a max of 20 players online:')?.online,
    ).toBe(0);
    expect(parseListOutput('There are 1 of a max of 20 players online: Steve')?.names).toEqual(['Steve']);
    expect(
      parseListOutput('[12:00:00 INFO]: <Griefer> There are 3 of a max of 20 players online: Notch, jeb_'),
    ).toBeNull();
    expect(
      parseListOutput('[12:00:00 INFO]: Griefer: There are 3 of a max of 20 players online: Notch'),
    ).toBeNull();
  });
});

describe('known players from usercache', () => {
  it('derives last seen as expiry minus one month and sorts newest first', async () => {
    const { knownPlayers, lastSeenFromExpiry } = await import('./players');
    expect(lastSeenFromExpiry('2026-12-10 12:00:00 +0000')?.toISOString()).toBe('2026-11-10T12:00:00.000Z');
    expect(lastSeenFromExpiry('nonsense')).toBeNull();
    const list = knownPlayers([
      { name: 'Old', uuid: '069a79f4-44e9-4726-a5be-fca90e38aaf5', expiresOn: '2026-10-01 00:00:00 +0000' },
      { name: 'New', uuid: '169a79f4-44e9-4726-a5be-fca90e38aaf5', expiresOn: '2026-12-01 00:00:00 +0000' },
      { name: 'bad name', uuid: 'x', expiresOn: '2026-12-01 00:00:00 +0000' },
    ]);
    expect(list.map((p) => p.name)).toEqual(['New', 'Old']);
  });
});

describe('player file schemas (zod/mini)', () => {
  it('keeps unknown fields, defaults op level and rejects bad levels', async () => {
    const { opsSchema, parseList } = await import('./players');
    const out = parseList(opsSchema, JSON.stringify([{ uuid: 'u', name: 'Steve', extra: 1 }]));
    expect(out).toEqual([{ uuid: 'u', name: 'Steve', level: 4, extra: 1 }]);
    expect(() => parseList(opsSchema, JSON.stringify([{ name: 'X', level: 9 }]))).toThrow();
    expect(parseList(opsSchema, '')).toEqual([]);
  });
});
