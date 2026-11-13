import { marked } from 'marked';
import { createElement, Fragment, type ReactNode, useMemo } from 'react';

/**
 * Renders untrusted provider text (project descriptions, changelogs) without ever handing HTML to the DOM
 * (MARKETPLACE_PLAN.md D-M4): markdown → HTML string (marked) → an inert `DOMParser` document (no scripts run, no
 * images load) → an allowlist walk that builds React elements. Unknown tags are unwrapped, dangerous ones dropped,
 * and only a few attributes survive (https links and images). No `dangerouslySetInnerHTML` anywhere.
 */
const MAX_INPUT = 200_000;

const KEEP = new Set([
  'p',
  'br',
  'hr',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'del',
  'code',
  'pre',
  'blockquote',
  'ul',
  'ol',
  'li',
  'a',
  'img',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'details',
  'summary',
  'sup',
  'sub',
  'kbd',
  'span',
]);
/** Headings shift down so a description never outranks the page title. */
const HEADINGS: Record<string, string> = { h1: 'h3', h2: 'h3', h3: 'h4', h4: 'h5', h5: 'h6', h6: 'h6' };
const BLOCKS = new Set(['div', 'center', 'section', 'article', 'header', 'footer', 'figure', 'figcaption']);
const DROP = new Set([
  'script',
  'style',
  'object',
  'embed',
  'form',
  'input',
  'button',
  'select',
  'textarea',
  'svg',
  'math',
  'noscript',
  'template',
  'link',
  'meta',
  'base',
  'head',
  'title',
  'audio',
  'video',
  'source',
  'canvas',
  'frame',
  'frameset',
]);

const TIGHT = new Set(['table', 'thead', 'tbody', 'tr', 'ul', 'ol']);

export function safeUrl(raw: string | null, base = 'https://example.invalid/'): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw.trim(), base);
    if (u.protocol !== 'https:' || u.hostname === 'example.invalid') return null;
    return u.toString();
  } catch {
    return null;
  }
}

const dim = (v: string | null) => {
  const n = v ? Number.parseInt(v, 10) : Number.NaN;
  return Number.isFinite(n) && n > 0 && n <= 2000 ? n : undefined;
};

function walk(node: Node, key: string, depth: number): ReactNode {
  if (depth > 40) return null;
  if (node.nodeType === 3) {
    // whitespace between table rows / list items is not valid DOM content there
    const p = node.parentElement?.tagName.toLowerCase() ?? '';
    if (TIGHT.has(p) && !node.textContent?.trim()) return null;
    return node.textContent;
  }
  if (node.nodeType !== 1) return null;
  const el = node as Element;
  const tag = el.tagName.toLowerCase();
  if (DROP.has(tag)) return null;
  const kids = () => Array.from(el.childNodes).map((c, i) => walk(c, `${key}.${i}`, depth + 1));
  if (tag === 'iframe') {
    const src = safeUrl(el.getAttribute('src'));
    return src ? (
      <p key={key}>
        <a href={src} target="_blank" rel="noopener noreferrer nofollow ugc">
          Embedded content: {new URL(src).hostname}
        </a>
      </p>
    ) : null;
  }
  if (tag === 'a') {
    const href = safeUrl(el.getAttribute('href'));
    if (!href) return createElement(Fragment, { key }, kids());
    return createElement(
      'a',
      { key, href, target: '_blank', rel: 'noopener noreferrer nofollow ugc' },
      kids(),
    );
  }
  if (tag === 'img') {
    const src = safeUrl(el.getAttribute('src'));
    if (!src) return null;
    return createElement('img', {
      key,
      src,
      alt: el.getAttribute('alt') ?? '',
      width: dim(el.getAttribute('width')),
      height: dim(el.getAttribute('height')),
      loading: 'lazy',
      referrerPolicy: 'no-referrer',
      decoding: 'async',
    });
  }
  if (HEADINGS[tag]) return createElement(HEADINGS[tag] as string, { key }, kids());
  if (BLOCKS.has(tag)) return createElement('div', { key }, kids());
  if (KEEP.has(tag)) {
    if (tag === 'br' || tag === 'hr') return createElement(tag, { key });
    return createElement(tag, { key }, kids());
  }
  // anything else (font, marquee, custom elements…): keep the text, lose the element
  return createElement(Fragment, { key }, kids());
}

export function toHtml(text: string, format: 'markdown' | 'html' | 'text'): string {
  const src = text.slice(0, MAX_INPUT);
  if (format === 'html') return src;
  if (format === 'text') {
    const esc = src.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return esc
      .split(/\n{2,}/)
      .map((p) => `<p>${p.replace(/\n/g, '<br>')}</p>`)
      .join('');
  }
  return marked.parse(src, { async: false, gfm: true, breaks: false }) as string;
}

export function renderSafe(text: string, format: 'markdown' | 'html' | 'text' = 'markdown'): ReactNode {
  if (!text.trim()) return null;
  const doc = new DOMParser().parseFromString(toHtml(text, format), 'text/html');
  return Array.from(doc.body.childNodes).map((n, i) => walk(n, String(i), 0));
}

export function SafeMarkdown({
  text,
  format = 'markdown',
  className = 'mdx',
}: {
  text: string;
  format?: 'markdown' | 'html' | 'text';
  className?: string;
}) {
  const out = useMemo(() => renderSafe(text, format), [text, format]);
  if (!out) return null;
  return <div className={className}>{out}</div>;
}
