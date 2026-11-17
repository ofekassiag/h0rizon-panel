// A small, safe Markdown subset for admin-written text (announcements, later the public-pages editor). It returns a
// tree, never HTML, so nothing an admin types can become markup or script. Supported: paragraphs, line breaks,
// "- " / "* " / "1." lists, "#" headings, **bold**, *italic* / _italic_, `code`, and [links](https://…) (http/https and
// same-site paths only; anything else stays text).
export type Inline =
  | { t: 'text'; v: string }
  | { t: 'b' | 'i'; c: Inline[] }
  | { t: 'code'; v: string }
  | { t: 'a'; href: string; c: Inline[] }
  | { t: 'br' };
export type Block =
  | { t: 'p'; c: Inline[] }
  | { t: 'h'; c: Inline[] }
  | { t: 'ul'; items: Inline[][]; ordered?: boolean; start?: number };

export function safeHref(href: string): string | null {
  const h = href.trim();
  if (/^\/(?!\/)/.test(h)) return h;
  try {
    const u = new URL(h);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch {
    return null;
  }
}

const RULES: [RegExp, (m: RegExpExecArray) => Inline][] = [
  [/`([^`]+)`/, (m) => ({ t: 'code', v: m[1] ?? '' })],
  [/\*\*([^*]+)\*\*/, (m) => ({ t: 'b', c: inline(m[1] ?? '') })],
  [/\*([^*\s][^*]*)\*|_([^_\s][^_]*)_/, (m) => ({ t: 'i', c: inline(m[1] ?? m[2] ?? '') })],
  [
    /\[([^\]]+)\]\(([^)\s]+)\)/,
    (m) => {
      const href = safeHref(m[2] ?? '');
      return href ? { t: 'a', href, c: inline(m[1] ?? '') } : { t: 'text', v: m[0] };
    },
  ],
];

export function inline(src: string): Inline[] {
  const out: Inline[] = [];
  let rest = src;
  while (rest) {
    let best: { i: number; m: RegExpExecArray; f: (m: RegExpExecArray) => Inline } | null = null;
    for (const [re, f] of RULES) {
      const m = re.exec(rest);
      if (m && (!best || m.index < best.i)) best = { i: m.index, m, f };
    }
    if (!best) {
      out.push({ t: 'text', v: rest });
      break;
    }
    if (best.i > 0) out.push({ t: 'text', v: rest.slice(0, best.i) });
    out.push(best.f(best.m));
    rest = rest.slice(best.i + best.m[0].length);
  }
  return out;
}

function lines(text: string): Inline[] {
  const parts = text.split('\n');
  return parts.flatMap((l, i) => (i < parts.length - 1 ? [...inline(l), { t: 'br' } as Inline] : inline(l)));
}

const LIST = /^\s*(?:[-*+]|(\d{1,3})[.)])\s+/;
const HEAD = /^#{1,6}\s+/;

export function markdown(src: string): Block[] {
  const blocks: Block[] = [];
  for (const chunk of src.replace(/\r\n?/g, '\n').split(/\n{2,}/)) {
    const text = chunk.trim();
    if (!text) continue;
    // one chunk can hold a heading, a paragraph and a list without blank lines between them
    let para: string[] = [];
    let list: { items: string[]; ordered: boolean; start: number } | null = null;
    const flush = () => {
      if (para.length) blocks.push({ t: 'p', c: lines(para.join('\n')) });
      if (list)
        blocks.push({
          t: 'ul',
          items: list.items.map((x) => inline(x)),
          ...(list.ordered ? { ordered: true, start: list.start } : {}),
        });
      para = [];
      list = null;
    };
    for (const row of text.split('\n')) {
      const m = LIST.exec(row);
      if (HEAD.test(row.trim())) {
        flush();
        blocks.push({
          t: 'h',
          c: inline(
            row
              .trim()
              .replace(HEAD, '')
              .replace(/\s#+\s*$/, ''),
          ),
        });
      } else if (m) {
        if (para.length) {
          blocks.push({ t: 'p', c: lines(para.join('\n')) });
          para = [];
        }
        list ??= { items: [], ordered: !!m[1], start: Number(m[1] ?? 1) };
        list.items.push(row.replace(LIST, ''));
      } else if (list && /^\s+\S/.test(row)) {
        // an indented line continues the list item above it
        list.items[list.items.length - 1] += ` ${row.trim()}`;
      } else {
        if (list) {
          blocks.push({
            t: 'ul',
            items: list.items.map((x) => inline(x)),
            ...(list.ordered ? { ordered: true, start: list.start } : {}),
          });
          list = null;
        }
        para.push(row);
      }
    }
    flush();
  }
  return blocks;
}
