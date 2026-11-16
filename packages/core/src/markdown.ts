// A small, safe Markdown subset for admin-written text (announcements, later the public-pages editor). It returns a
// tree, never HTML, so nothing an admin types can become markup or script. Supported: paragraphs, line breaks,
// "- " / "* " lists, **bold**, *italic* / _italic_, `code`, and [links](https://…) (http/https and same-site paths
// only; anything else stays text).
export type Inline =
  | { t: 'text'; v: string }
  | { t: 'b' | 'i'; c: Inline[] }
  | { t: 'code'; v: string }
  | { t: 'a'; href: string; c: Inline[] }
  | { t: 'br' };
export type Block = { t: 'p'; c: Inline[] } | { t: 'ul'; items: Inline[][] };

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

export function markdown(src: string): Block[] {
  const blocks: Block[] = [];
  for (const chunk of src.replace(/\r\n?/g, '\n').split(/\n{2,}/)) {
    const text = chunk.trim();
    if (!text) continue;
    const rows = text.split('\n');
    if (rows.every((r) => /^\s*[-*]\s+/.test(r)))
      blocks.push({ t: 'ul', items: rows.map((r) => inline(r.replace(/^\s*[-*]\s+/, ''))) });
    else blocks.push({ t: 'p', c: lines(text) });
  }
  return blocks;
}
