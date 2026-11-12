import { describe, expect, it } from 'vitest';
import { keysInOrder, parseProperties, serializeProperties, toRecord } from './properties';

const SAMPLE = `#Minecraft server properties
#Mon Nov 09 19:44:11 IST 2026
difficulty=easy
level-type=minecraft\\:normal
motd=A Minecraft Server
generator-settings={}
white-list=false
`;

describe('properties parser', () => {
  it('reads values with Java escaping', () => {
    const r = toRecord(parseProperties(SAMPLE));
    expect(r['level-type']).toBe('minecraft:normal');
    expect(r.motd).toBe('A Minecraft Server');
    expect(r['generator-settings']).toBe('{}');
    expect(keysInOrder(parseProperties(SAMPLE))).toEqual([
      'difficulty',
      'level-type',
      'motd',
      'generator-settings',
      'white-list',
    ]);
  });

  it('round-trips unchanged files byte-for-byte', () => {
    const doc = parseProperties(SAMPLE);
    expect(serializeProperties(doc, toRecord(doc))).toBe(SAMPLE);
    const crlf = SAMPLE.replace(/\n/g, '\r\n');
    const d2 = parseProperties(crlf);
    expect(serializeProperties(d2, toRecord(d2))).toBe(crlf);
  });

  it('rewrites only changed lines and keeps comments/order', () => {
    const doc = parseProperties(SAMPLE);
    const out = serializeProperties(doc, {
      ...toRecord(doc),
      motd: 'Hi: §6gold = yes!',
      'white-list': 'true',
    });
    expect(out.split('\n')).toEqual([
      '#Minecraft server properties',
      '#Mon Nov 09 19:44:11 IST 2026',
      'difficulty=easy',
      'level-type=minecraft\\:normal',
      'motd=Hi\\: \\u00a76gold \\= yes\\!',
      'generator-settings={}',
      'white-list=true',
      '',
    ]);
    expect(toRecord(parseProperties(out)).motd).toBe('Hi: §6gold = yes!');
  });

  it('appends new keys', () => {
    const doc = parseProperties('a=1\n');
    expect(serializeProperties(doc, { a: '1', 'new-key': 'x' })).toBe('a=1\nnew-key=x\n');
  });

  it('handles alternate separators, continuations, unicode escapes and keys without values', () => {
    const r = toRecord(parseProperties('k1 : v1\nk2 v2\nk3=line\\\n   two\nk4=\\u00e9\nflag\n'));
    expect(r).toEqual({ k1: 'v1', k2: 'v2', k3: 'linetwo', k4: 'é', flag: '' });
  });

  it('escapes a leading space in values and backslashes', () => {
    const doc = parseProperties('p=x\n');
    expect(serializeProperties(doc, { p: ' C:\\dir' })).toBe('p=\\ C\\:\\\\dir\n');
  });

  it('last duplicate wins and only it is rewritten', () => {
    const doc = parseProperties('a=1\na=2\n');
    expect(toRecord(doc).a).toBe('2');
    expect(serializeProperties(doc, { a: '3' })).toBe('a=1\na=3\n');
  });
});
