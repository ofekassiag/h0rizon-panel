// Line-based syntax colouring for the Advanced editor (design system FileManagerAdvanced `.etext` tokens: `.sk` key,
// `.ss` string, `.sn` number, `.sb` boolean/null, `.sc` comment). Server config files are YAML, .properties, JSON,
// TOML/INI and plain logs; a small tokenizer per family is enough and never runs code.
export type Lang = 'yaml' | 'properties' | 'json' | 'toml' | 'shell' | 'text';
export interface Tok {
  t: string;
  c?: 'sk' | 'ss' | 'sn' | 'sb' | 'sc' | 'hit';
}

export const LANG_LABEL: Record<Lang, string> = {
  yaml: 'YAML',
  properties: 'Properties',
  json: 'JSON',
  toml: 'TOML',
  shell: 'Shell',
  text: 'Plain text',
};

export function langOf(name: string): Lang {
  const n = name.toLowerCase();
  if (/\.ya?ml$/.test(n)) return 'yaml';
  if (/\.(properties|env|conf|cfg)$/.test(n) || n === 'eula.txt') return 'properties';
  if (/\.(json5?|mcmeta)$/.test(n)) return 'json';
  if (/\.(toml|ini)$/.test(n)) return 'toml';
  if (/\.(sh|bash)$/.test(n)) return 'shell';
  return 'text';
}

const NUM = /^-?(\d[\d_]*)(\.\d+)?([eE][+-]?\d+)?$/;
const BOOL = /^(true|false|yes|no|on|off|null|~)$/i;

function scalar(v: string): Tok[] {
  const lead = v.match(/^\s*/)?.[0] ?? '';
  const body = v.slice(lead.length);
  // trailing comment ( # … ) outside quotes
  let i = -1;
  let q: string | null = null;
  for (let k = 0; k < body.length; k++) {
    const ch = body[k];
    if (q) {
      if (ch === q) q = null;
    } else if (ch === '"' || ch === "'") q = ch;
    else if (ch === '#' && (k === 0 || /\s/.test(body[k - 1] ?? ''))) {
      i = k;
      break;
    }
  }
  const val = i >= 0 ? body.slice(0, i) : body;
  const cm = i >= 0 ? body.slice(i) : '';
  const out: Tok[] = lead ? [{ t: lead }] : [];
  const trimmed = val.trimEnd();
  const tail = val.slice(trimmed.length);
  if (trimmed) {
    if (/^(['"]).*\1$/.test(trimmed)) out.push({ t: trimmed, c: 'ss' });
    else if (NUM.test(trimmed)) out.push({ t: trimmed, c: 'sn' });
    else if (BOOL.test(trimmed)) out.push({ t: trimmed, c: 'sb' });
    else out.push({ t: trimmed });
  }
  if (tail) out.push({ t: tail });
  if (cm) out.push({ t: cm, c: 'sc' });
  return out;
}

export function tokenize(line: string, lang: Lang): Tok[] {
  if (!line) return [];
  if (lang === 'text') return [{ t: line }];
  const trimmed = line.trimStart();
  const indent = line.slice(0, line.length - trimmed.length);
  if (
    (lang === 'yaml' || lang === 'shell' || lang === 'toml' || lang === 'properties') &&
    trimmed.startsWith('#')
  )
    return [{ t: line, c: 'sc' }];
  if ((lang === 'properties' || lang === 'toml') && (trimmed.startsWith('!') || trimmed.startsWith(';')))
    return [{ t: line, c: 'sc' }];
  if (lang === 'yaml') {
    const m = /^(- )?((?:"[^"]*"|'[^']*'|[^:#'"][^:#]*?))(:)(\s.*|$)/.exec(trimmed);
    if (m) {
      return (
        [{ t: indent + (m[1] ?? '') }, { t: m[2] ?? '', c: 'sk' }, { t: ':' }, ...scalar(m[4] ?? '')] as Tok[]
      ).filter((x) => x.t);
    }
    const li = /^(- )(.*)$/.exec(trimmed);
    if (li) return [{ t: indent + li[1] }, ...scalar(li[2] ?? '')];
    return [{ t: indent }, ...scalar(trimmed)].filter((x) => x.t) as Tok[];
  }
  if (lang === 'properties' || lang === 'toml') {
    if (lang === 'toml' && /^\[.*\]\s*$/.test(trimmed))
      return [{ t: indent }, { t: trimmed, c: 'sk' }].filter((x) => x.t) as Tok[];
    const m = /^([^=:\s][^=:]*?)(\s*[=:]\s*)(.*)$/.exec(trimmed);
    if (m)
      return (
        [{ t: indent }, { t: m[1] ?? '', c: 'sk' }, { t: m[2] ?? '' }, ...scalar(m[3] ?? '')] as Tok[]
      ).filter((x) => x.t);
    return [{ t: line }];
  }
  if (lang === 'json') {
    const out: Tok[] = [];
    const re = /("(?:[^"\\]|\\.)*")(\s*:)?|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|\b(true|false|null)\b/g;
    let last = 0;
    for (let m = re.exec(line); m; m = re.exec(line)) {
      if (m.index > last) out.push({ t: line.slice(last, m.index) });
      if (m[1]) {
        out.push({ t: m[1], c: m[2] ? 'sk' : 'ss' });
        if (m[2]) out.push({ t: m[2] });
      } else if (m[3]) out.push({ t: m[3], c: 'sn' });
      else if (m[4]) out.push({ t: m[4], c: 'sb' });
      last = re.lastIndex;
    }
    if (last < line.length) out.push({ t: line.slice(last) });
    return out;
  }
  // shell: strings and comments only
  return scalar(line);
}

/** Every match of `q` in `text` as [start, end) offsets (case-insensitive, plain text). */
export function findAll(text: string, q: string, caseSensitive = false): [number, number][] {
  if (!q) return [];
  const hay = caseSensitive ? text : text.toLowerCase();
  const needle = caseSensitive ? q : q.toLowerCase();
  const out: [number, number][] = [];
  for (let i = hay.indexOf(needle); i >= 0 && out.length < 10_000; i = hay.indexOf(needle, i + needle.length))
    out.push([i, i + needle.length]);
  return out;
}

/** Splits tokens so the given [start, end) ranges (offsets within the line) are marked `.hit`. */
export function markHits(toks: Tok[], ranges: [number, number][]): (Tok & { hit?: boolean })[] {
  if (!ranges.length) return toks;
  const out: (Tok & { hit?: boolean })[] = [];
  let pos = 0;
  for (const tok of toks) {
    const end = pos + tok.t.length;
    let cur = pos;
    for (const [a, b] of ranges) {
      if (b <= cur || a >= end) continue;
      const s = Math.max(a, cur);
      const e = Math.min(b, end);
      if (s > cur) out.push({ ...tok, t: tok.t.slice(cur - pos, s - pos) });
      out.push({ ...tok, t: tok.t.slice(s - pos, e - pos), hit: true });
      cur = e;
    }
    if (cur < end) out.push({ ...tok, t: tok.t.slice(cur - pos) });
    pos = end;
  }
  return out;
}

/** 1-based line and column of an offset. */
export function lineCol(text: string, offset: number): { line: number; col: number } {
  const before = text.slice(0, offset);
  const line = before.split('\n').length;
  return { line, col: offset - before.lastIndexOf('\n') };
}

/** Offset of the start of a 1-based line (clamped). */
export function lineStart(text: string, line: number): number {
  let off = 0;
  for (let i = 1; i < line; i++) {
    const n = text.indexOf('\n', off);
    if (n < 0) return off;
    off = n + 1;
  }
  return off;
}

/** The indentation unit a file uses (for "Spaces: 2" / "Tab"). */
export function indentOf(text: string): string {
  if (/^\t/m.test(text)) return 'Tab';
  const sizes = [...text.matchAll(/^( +)\S/gm)].map((m) => m[1]?.length ?? 0).filter((n) => n > 0);
  if (!sizes.length) return 'Spaces: 2';
  const g = sizes.reduce((a, b) => {
    let x = a;
    let y = b;
    while (y) [x, y] = [y, x % y];
    return x;
  });
  return `Spaces: ${Math.min(8, g)}`;
}

/** YAML breadcrumb: the key path of the line (`teleport-cooldown`, `chat › format`). */
export function yamlPath(text: string, line: number): string[] {
  const lines = text.split('\n');
  const path: { ind: number; key: string }[] = [];
  for (let i = 0; i < Math.min(line, lines.length); i++) {
    const l = lines[i] ?? '';
    const m = /^(\s*)(?:- )?([^\s:#'"][^:#]*?|"[^"]*"|'[^']*'):(\s|$)/.exec(l);
    if (!m) continue;
    const ind = m[1]?.length ?? 0;
    while (path.length && (path[path.length - 1]?.ind ?? 0) >= ind) path.pop();
    path.push({ ind, key: m[2] ?? '' });
  }
  return path.map((p) => p.key);
}
