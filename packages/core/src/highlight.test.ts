import { describe, expect, it } from 'vitest';
import { findAll, indentOf, langOf, lineCol, lineStart, markHits, tokenize, yamlPath } from './highlight';

const cls = (line: string, lang: Parameters<typeof tokenize>[1]) =>
  tokenize(line, lang).map((t) => (t.c ? `${t.c}:${t.t}` : t.t));

describe('highlight', () => {
  it('picks the language from the name', () => {
    expect(langOf('config.yml')).toBe('yaml');
    expect(langOf('server.properties')).toBe('properties');
    expect(langOf('ops.json')).toBe('json');
    expect(langOf('latest.log')).toBe('text');
  });
  it('colours YAML keys, scalars and comments', () => {
    expect(cls("ops-name-color: '4'", 'yaml')).toEqual(['sk:ops-name-color', ':', ' ', "ss:'4'"]);
    expect(cls('  max: 15 # cap', 'yaml')).toEqual(['  ', 'sk:max', ':', ' ', 'sn:15', ' ', 'sc:# cap']);
    expect(cls('spawn-on-join: false', 'yaml')).toEqual(['sk:spawn-on-join', ':', ' ', 'sb:false']);
    expect(cls('# Homes', 'yaml')).toEqual(['sc:# Homes']);
    expect(cls("  format: '<{DISPLAYNAME}> # x'", 'yaml')).toEqual([
      '  ',
      'sk:format',
      ':',
      ' ',
      "ss:'<{DISPLAYNAME}> # x'",
    ]);
  });
  it('colours properties and JSON', () => {
    expect(cls('max-players=20', 'properties')).toEqual(['sk:max-players', '=', 'sn:20']);
    expect(cls('#Minecraft server properties', 'properties')).toEqual(['sc:#Minecraft server properties']);
    expect(cls('  "level": 4, "bypass": true', 'json')).toEqual([
      '  ',
      'sk:"level"',
      ':',
      ' ',
      'sn:4',
      ', ',
      'sk:"bypass"',
      ':',
      ' ',
      'sb:true',
    ]);
  });
  it('finds and marks matches across tokens', () => {
    expect(findAll('Teleport teleport', 'teleport')).toEqual([
      [0, 8],
      [9, 17],
    ]);
    const marked = markHits(tokenize('teleport-cooldown: 0', 'yaml'), [[0, 8]]);
    expect(marked[0]).toEqual({ t: 'teleport', c: 'sk', hit: true });
    expect(marked[1]).toEqual({ t: '-cooldown', c: 'sk' });
  });
  it('maps offsets to lines, indentation and YAML paths', () => {
    const t = 'a: 1\nchat:\n  format: x\n  radius: 0';
    expect(lineCol(t, 7)).toEqual({ line: 2, col: 3 });
    expect(lineStart(t, 3)).toBe(11);
    expect(indentOf(t)).toBe('Spaces: 2');
    expect(indentOf('a:\n\tb')).toBe('Tab');
    expect(yamlPath(t, 3)).toEqual(['chat', 'format']);
    expect(yamlPath(t, 1)).toEqual(['a']);
  });
});
