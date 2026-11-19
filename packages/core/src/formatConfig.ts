// "Format" for the Advanced editor (design system FileManagerAdvanced: "format handlers"). Server config files are
// full of comments that people wrote by hand, so the formatter is conservative: it never reorders keys or drops a
// comment. JSON is parsed and printed again (its indent kept); properties get `key=value`; TOML gets `key = value`
// and tidy table headers; YAML only gets its indentation tabs turned into spaces. Every format trims trailing spaces
// (not inside properties values, where they can matter), keeps at most one blank line in a row and ends with one
// newline. Line endings (LF or CRLF) are kept. Pure; YAML is checked by the caller (js-yaml lives in the app).

export type FormatKind = 'json' | 'yaml' | 'properties' | 'toml' | 'text';

export type FormatResult = { ok: true; text: string; changed: boolean } | { ok: false; error: string };

/** Which formatter a file gets, by name. `text` means whitespace only (.conf, .cfg, .ini, .txt…). */
export function formatKind(name: string): FormatKind {
  const n = name.toLowerCase();
  if (/\.(json|mcmeta)$/.test(n)) return 'json';
  if (/\.ya?ml$/.test(n)) return 'yaml';
  if (/\.properties$/.test(n) || n === 'eula.txt' || n.endsWith('/eula.txt')) return 'properties';
  if (/\.toml$/.test(n)) return 'toml';
  return 'text';
}

/** Whether Format is offered for a file (whitespace-only files still are, when they look like config). */
export const canFormat = (name: string) =>
  formatKind(name) !== 'text' || /\.(conf|cfg|ini|txt|sk)$/i.test(name);

function tidy(lines: string[], trimEnd: (line: string, i: number) => boolean): string[] {
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i] ?? '';
    const l = trimEnd(raw, i) ? raw.replace(/[ \t]+$/, '') : raw;
    if (l === '' && (out.length === 0 || out[out.length - 1] === '')) continue;
    out.push(l);
  }
  while (out.length && out[out.length - 1] === '') out.pop();
  return out;
}

function indentOfJson(text: string): number | string {
  const m = /\n([ \t]+)\S/.exec(text);
  if (!m?.[1]) return 2;
  return m[1].startsWith('\t') ? '\t' : Math.min(8, m[1].length);
}

function properties(lines: string[]): string[] {
  let cont = false;
  return lines.map((l) => {
    const wasCont = cont;
    cont = /(^|[^\\])(\\\\)*\\$/.test(l);
    if (wasCont) return l;
    const t = l.replace(/^[ \t\f]+/, '');
    if (t === '' || t.startsWith('#') || t.startsWith('!')) return t;
    // the key ends at the first unescaped = or : (or whitespace); Minecraft writes key=value
    const m = /^((?:\\.|[^=:\s\\])+)[ \t\f]*([=:])[ \t\f]*(.*)$/.exec(t);
    if (!m) return t;
    return `${m[1]}${m[2] === ':' ? ':' : '='}${m[3]}`;
  });
}

function toml(lines: string[]): { lines: string[]; inString: Set<number> } {
  const inString = new Set<number>();
  let open: '"""' | "'''" | null = null;
  const out = lines.map((l, i) => {
    if (open) {
      inString.add(i);
      if (l.includes(open)) open = null;
      return l;
    }
    const head = /^(\s*)(\[\[?)\s*([^[\]]+?)\s*(\]\]?)\s*(#.*)?$/.exec(l);
    if (head && head[2]?.length === head[4]?.length)
      return `${head[1]}${head[2]}${head[3]}${head[4]}${head[5] ? ` ${head[5]}` : ''}`;
    const kv = /^(\s*)([A-Za-z0-9_.-]+|"[^"]*"|'[^']*')\s*=\s*(.*)$/.exec(l);
    let line = l;
    if (kv) line = `${kv[1]}${kv[2]} = ${kv[3]}`;
    for (const q of ['"""', "'''"] as const) {
      const n = line.split(q).length - 1;
      if (n % 2 === 1) open = q;
    }
    return line;
  });
  return { lines: out, inString };
}

/** Formats `text` as the file `name` asks; `changed` is false when it was already tidy. */
export function formatConfig(name: string, text: string): FormatResult {
  const kind = formatKind(name);
  const crlf = /\r\n/.test(text);
  const src = text.replace(/\r\n/g, '\n');
  let lines: string[];
  if (kind === 'json') {
    if (!src.trim()) return { ok: true, text, changed: false };
    let v: unknown;
    try {
      v = JSON.parse(src);
    } catch (e) {
      return { ok: false, error: `This isn’t valid JSON: ${(e as Error).message}` };
    }
    lines = JSON.stringify(v, null, indentOfJson(src)).split('\n');
  } else if (kind === 'properties') {
    const p = properties(src.split('\n'));
    // trailing spaces are part of a properties value, so only comments and blank lines are trimmed
    lines = tidy(p, (l) => /^\s*([#!]|$)/.test(l));
  } else if (kind === 'toml') {
    const t = toml(src.split('\n'));
    lines = tidy(t.lines, (_, i) => !t.inString.has(i));
  } else if (kind === 'yaml') {
    const y = src.split('\n').map((l) => {
      const m = /^[ \t]+/.exec(l);
      return m ? m[0].replace(/\t/g, '  ') + l.slice(m[0].length) : l;
    });
    lines = tidy(y, () => true);
  } else {
    lines = tidy(src.split('\n'), () => true);
  }
  let out = lines.length ? `${lines.join('\n')}\n` : '';
  if (crlf) out = out.replace(/\n/g, '\r\n');
  return { ok: true, text: out, changed: out !== text };
}
