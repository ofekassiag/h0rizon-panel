// Renders the safe Markdown tree from @h0/core/markdown as React elements (no innerHTML).
import { type Block, type Inline, markdown } from '@h0/core/markdown';
import type { ReactNode } from 'react';

function inl(list: Inline[], key = ''): ReactNode[] {
  return list.map((n, i) => {
    const k = `${key}${i}`;
    switch (n.t) {
      case 'text':
        return n.v;
      case 'br':
        return <br key={k} />;
      case 'code':
        return <code key={k}>{n.v}</code>;
      case 'b':
        return <strong key={k}>{inl(n.c, `${k}.`)}</strong>;
      case 'i':
        return <em key={k}>{inl(n.c, `${k}.`)}</em>;
      default: {
        const external = !n.href.startsWith('/');
        return (
          <a key={k} href={n.href} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
            {inl(n.c, `${k}.`)}
          </a>
        );
      }
    }
  });
}

export function Markdown({ text }: { text: string }) {
  const blocks: Block[] = markdown(text);
  return (
    <>
      {blocks.map((b, i) =>
        b.t === 'p' ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: static parse of one string
          <p key={i}>{inl(b.c)}</p>
        ) : b.t === 'h' ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: static parse of one string
          <h4 key={i}>{inl(b.c)}</h4>
        ) : (
          (() => {
            const L = b.ordered ? 'ol' : 'ul';
            return (
              // biome-ignore lint/suspicious/noArrayIndexKey: static parse of one string
              <L key={i} start={b.ordered && b.start && b.start > 1 ? b.start : undefined}>
                {b.items.map((it, j) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: static parse of one string
                  <li key={j}>{inl(it)}</li>
                ))}
              </L>
            );
          })()
        ),
      )}
    </>
  );
}
