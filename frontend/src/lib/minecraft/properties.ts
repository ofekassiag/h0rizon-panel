/**
 * Lossless Java .properties document (server.properties).
 * - Comments, blank lines, ordering and unknown keys are preserved byte-for-byte.
 * - Only lines for keys whose value changed are rewritten (as `key=value`, Java Properties.store escaping).
 * - Supports `=`, `:` and whitespace separators, `\` line continuations and \uXXXX escapes on read.
 */

type Line =
  | { kind: 'raw'; text: string } // comment / blank / unparsable, kept verbatim
  | { kind: 'entry'; key: string; value: string; text: string }; // text = original physical line(s)

export interface PropertiesDoc {
  lines: Line[];
  eol: string;
  trailingNewline: boolean;
}

function unescapeJava(s: string): string {
  return s.replace(/\\(u[0-9a-fA-F]{4}|.)/g, (_m, c: string) => {
    if (c.length === 5) return String.fromCharCode(Number.parseInt(c.slice(1), 16));
    return c === 't' ? '\t' : c === 'n' ? '\n' : c === 'r' ? '\r' : c === 'f' ? '\f' : c;
  });
}

function escapeJava(s: string, isKey: boolean): string {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i] ?? '';
    const code = ch.charCodeAt(0);
    if (ch === '\\') out += '\\\\';
    else if (ch === '\t') out += '\\t';
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (ch === '\f') out += '\\f';
    else if (ch === '=' || ch === ':' || ch === '#' || ch === '!') out += `\\${ch}`;
    else if (ch === ' ' && (isKey || i === 0)) out += '\\ ';
    else if (code < 0x20 || code > 0x7e) out += `\\u${code.toString(16).padStart(4, '0')}`;
    else out += ch;
  }
  return out;
}

/** Index of the first unescaped char matching `pred`, or -1. */
function findUnescaped(s: string, from: number, pred: (c: string) => boolean): number {
  for (let i = from; i < s.length; i++) {
    if (s[i] === '\\') {
      i++;
      continue;
    }
    if (pred(s[i] ?? '')) return i;
  }
  return -1;
}

function endsWithContinuation(line: string): boolean {
  let n = 0;
  for (let i = line.length - 1; i >= 0 && line[i] === '\\'; i--) n++;
  return n % 2 === 1;
}

export function parseProperties(src: string): PropertiesDoc {
  const eol = src.includes('\r\n') ? '\r\n' : '\n';
  const trailingNewline = src.endsWith('\n');
  const physical = src.split(/\r?\n/);
  if (trailingNewline) physical.pop();
  const lines: Line[] = [];
  for (let i = 0; i < physical.length; i++) {
    const first = physical[i] ?? '';
    const trimmed = first.trimStart();
    if (trimmed === '' || trimmed.startsWith('#') || trimmed.startsWith('!')) {
      lines.push({ kind: 'raw', text: first });
      continue;
    }
    // join continuation lines into one logical line
    let logical = trimmed;
    let text = first;
    while (endsWithContinuation(logical) && i + 1 < physical.length) {
      i++;
      const next = physical[i] ?? '';
      logical = logical.slice(0, -1) + next.trimStart();
      text += eol + next;
    }
    const sepAt = findUnescaped(
      logical,
      0,
      (c) => c === '=' || c === ':' || c === ' ' || c === '\t' || c === '\f',
    );
    let key: string;
    let rest: string;
    if (sepAt === -1) {
      key = logical;
      rest = '';
    } else {
      key = logical.slice(0, sepAt);
      rest = logical.slice(sepAt);
      // separator: optional whitespace, then at most one of = or :, then optional whitespace
      rest = rest.replace(/^[ \t\f]*/, '');
      if (rest[0] === '=' || rest[0] === ':') rest = rest.slice(1);
      rest = rest.replace(/^[ \t\f]*/, '');
    }
    lines.push({ kind: 'entry', key: unescapeJava(key), value: unescapeJava(rest), text });
  }
  return { lines, eol, trailingNewline };
}

export function toRecord(doc: PropertiesDoc): Record<string, string> {
  const out: Record<string, string> = {};
  for (const l of doc.lines) if (l.kind === 'entry') out[l.key] = l.value; // last wins, like Java
  return out;
}

export function keysInOrder(doc: PropertiesDoc): string[] {
  const seen = new Set<string>();
  for (const l of doc.lines) if (l.kind === 'entry') seen.add(l.key);
  return [...seen];
}

/** Applies changed values; untouched lines keep their exact original text. New keys are appended. */
export function serializeProperties(doc: PropertiesDoc, values: Record<string, string>): string {
  const current = toRecord(doc);
  const written = new Set<string>();
  const out: string[] = [];
  for (const l of doc.lines) {
    if (l.kind === 'raw') {
      out.push(l.text);
      continue;
    }
    const next = values[l.key];
    // duplicate keys: only the last occurrence is authoritative in Java; rewrite that one, keep others verbatim
    const isLast = doc.lines.findLast((x) => x.kind === 'entry' && x.key === l.key) === l;
    if (isLast && next !== undefined && next !== current[l.key])
      out.push(`${escapeJava(l.key, true)}=${escapeJava(next, false)}`);
    else out.push(l.text);
    written.add(l.key);
  }
  for (const [k, v] of Object.entries(values))
    if (!written.has(k)) out.push(`${escapeJava(k, true)}=${escapeJava(v, false)}`);
  return out.join(doc.eol) + (doc.trailingNewline || out.length ? doc.eol : '');
}
