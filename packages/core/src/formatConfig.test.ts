import { describe, expect, it } from 'vitest';
import { canFormat, formatConfig, formatKind } from './formatConfig';

const ok = (name: string, text: string) => {
  const r = formatConfig(name, text);
  if (!r.ok) throw new Error(r.error);
  return r.text;
};

describe('formatConfig', () => {
  it('picks a formatter by file name', () => {
    expect(formatKind('plugins/x/config.yml')).toBe('yaml');
    expect(formatKind('server.properties')).toBe('properties');
    expect(formatKind('eula.txt')).toBe('properties');
    expect(formatKind('config/sodium.toml')).toBe('toml');
    expect(formatKind('ops.json')).toBe('json');
    expect(formatKind('pack.mcmeta')).toBe('json');
    expect(formatKind('paper.conf')).toBe('text');
    expect(canFormat('paper.conf')).toBe(true);
    expect(canFormat('paper.jar')).toBe(false);
  });

  it('re-prints JSON with its own indent and reports bad JSON', () => {
    expect(ok('ops.json', '[{"uuid":"a","level":4}]')).toBe(
      '[\n  {\n    "uuid": "a",\n    "level": 4\n  }\n]\n',
    );
    expect(ok('a.json', '{\n    "a": 1, "b": [1,2]}')).toBe(
      '{\n    "a": 1,\n    "b": [\n        1,\n        2\n    ]\n}\n',
    );
    const bad = formatConfig('a.json', '{"a": 1,}');
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error).toMatch(/valid JSON/);
  });

  it('writes properties as key=value and keeps comments and value spaces', () => {
    const src =
      '#Minecraft server properties\n  motd = A  Minecraft Server \nmax-players: 20\n\n\n\npvp=true   \nlong=a\\\n   b\n';
    expect(ok('server.properties', src)).toBe(
      '#Minecraft server properties\nmotd=A  Minecraft Server \nmax-players:20\n\npvp=true   \nlong=a\\\n   b\n',
    );
  });

  it('tidies TOML keys and headers but leaves multi-line strings alone', () => {
    const src = '[ general ]\nname="x"\n  depth   =   3 # deep\ntext = """\n a=b   \n"""\n[[ list ]]\n';
    expect(ok('a.toml', src)).toBe(
      '[general]\nname = "x"\n  depth = 3 # deep\ntext = """\n a=b   \n"""\n[[list]]\n',
    );
  });

  it('turns YAML indent tabs into spaces, trims and collapses blank lines', () => {
    expect(ok('config.yml', 'a:\n\tb: 1   \n\n\n\nc: "x\tz"\n\n')).toBe('a:\n  b: 1\n\nc: "x\tz"\n');
  });

  it('keeps CRLF and says when nothing changed', () => {
    expect(ok('a.yml', 'a: 1  \r\nb: 2\r\n')).toBe('a: 1\r\nb: 2\r\n');
    const same = formatConfig('a.yml', 'a: 1\n');
    expect(same.ok && same.changed).toBe(false);
  });
});
