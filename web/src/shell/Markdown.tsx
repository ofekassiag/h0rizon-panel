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

/** `rich`: also images (https, lazy, no referrer) and tables, for marketplace provider descriptions. */
export function Markdown({ text, rich = false }: { text: string; rich?: boolean }) {
  const blocks: Block[] = markdown(text, { rich });
  return (
    <>
      {blocks.map((b, i) =>
        b.t === 'p' ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: static parse of one string
          <p key={i}>{inl(b.c)}</p>
        ) : b.t === 'img' ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: static parse of one string
          <p key={i} className="h0-mdimg">
            <img src={b.src} alt={b.alt} loading="lazy" referrerPolicy="no-referrer" decoding="async" />
          </p>
        ) : b.t === 'table' ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: static parse of one string
          <div key={i} className="h0-mdtbl">
            <table className="ct">
              {b.head ? (
                <thead>
                  <tr>
                    {b.head.map((c, j) => (
                      // biome-ignore lint/suspicious/noArrayIndexKey: static parse of one string
                      <th key={j}>{inl(c)}</th>
                    ))}
                  </tr>
                </thead>
              ) : null}
              <tbody>
                {b.rows.map((r, j) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: static parse of one string
                  <tr key={j}>
                    {r.map((c, k) => (
                      // biome-ignore lint/suspicious/noArrayIndexKey: static parse of one string
                      <td key={k}>{inl(c)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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
