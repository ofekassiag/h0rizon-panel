import { useQuery } from '@tanstack/react-query';
import { Fragment, type ReactNode, useState } from 'react';
import { Icon, type IconName } from '@/components/ui/Icon';
import { api, unwrap } from '@/lib/api/client';

/**
 * Admin announcements, as stock shows them (App.tsx global list, ServerRouter per-server list,
 * DismissibleAnnouncementAlert @ release-1.2.9): `GET /api/announcements` (public) and
 * `GET /api/client/servers/{server}/announcements` (active for that server's location; cached 60 s
 * server-side). Dismissal is per browser: stored with the `dismissible_end` it was dismissed under, so
 * it comes back when the admin changes or passes that date.
 * Content is Markdown; `MiniMarkdown` renders a safe subset as React elements (never innerHTML).
 */
export type Announcement = {
  uuid: string;
  type: 'info' | 'success' | 'warning' | 'error';
  dismissible: boolean;
  dismissible_end: string | null;
  title: string;
  title_translations?: Record<string, string>;
  content: string;
  content_translations?: Record<string, string>;
};

const key = (uuid: string) => `h0:announcement:${uuid}`;
const read = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};

export function isDismissed(a: Announcement, now = Date.now()): boolean {
  if (!a.dismissible) return false;
  const stored = read(key(a.uuid));
  if (stored === null) return false;
  if (a.dismissible_end === null) return stored === 'null';
  return Date.parse(a.dismissible_end) > now && stored === a.dismissible_end;
}

export const canDismiss = (a: Announcement, now = Date.now()) =>
  a.dismissible && (a.dismissible_end === null || Date.parse(a.dismissible_end) > now);

/** Only http(s) and mailto links; everything else is shown as text. */
export function safeHref(url: string): string | null {
  try {
    const u = new URL(url, window.location.origin);
    return ['https:', 'http:', 'mailto:'].includes(u.protocol) ? u.href : null;
  } catch {
    return null;
  }
}

const INLINE = /(\*\*[^*]+\*\*|__[^_]+__|\*[^*\s][^*]*\*|_[^_\s][^_]*_|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/g;

function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let i = 0;
  for (const m of text.matchAll(INLINE)) {
    const t = m[0];
    const at = m.index ?? 0;
    if (at > last) out.push(text.slice(last, at));
    last = at + t.length;
    const k = i++;
    if (t.startsWith('**') || t.startsWith('__')) out.push(<b key={k}>{t.slice(2, -2)}</b>);
    else if (t.startsWith('`')) out.push(<code key={k}>{t.slice(1, -1)}</code>);
    else if (t.startsWith('[')) {
      const close = t.indexOf('](');
      const label = t.slice(1, close);
      const href = safeHref(t.slice(close + 2, -1));
      out.push(
        href ? (
          <a key={k} href={href} target="_blank" rel="noopener noreferrer">
            {label}
          </a>
        ) : (
          label
        ),
      );
    } else out.push(<i key={k}>{t.slice(1, -1)}</i>);
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** Paragraphs, `- ` lists, line breaks, bold, italic, code and links. No HTML is ever interpreted. */
export function MiniMarkdown({ text }: { text: string }) {
  const blocks = text.replace(/\r\n/g, '\n').split(/\n{2,}/);
  return (
    <>
      {blocks.map((b, bi) => {
        const lines = b.split('\n');
        if (lines.every((l) => /^\s*[-*] /.test(l)))
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: static text
            <ul key={bi} style={{ margin: '4px 0', paddingLeft: 18 }}>
              {lines.map((l, li) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: static text
                <li key={li}>{inline(l.replace(/^\s*[-*] /, ''))}</li>
              ))}
            </ul>
          );
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: static text
          <p key={bi} style={{ margin: '4px 0 0' }}>
            {lines.map((l, li) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: static text
              <Fragment key={li}>
                {li ? <br /> : null}
                {inline(l.replace(/^#{1,6}\s+/, ''))}
              </Fragment>
            ))}
          </p>
        );
      })}
    </>
  );
}

const ICON: Record<Announcement['type'], IconName> = {
  info: 'bell',
  success: 'check',
  warning: 'bulb',
  error: 'x',
};

function AnnouncementCard({ a, lang }: { a: Announcement; lang: string }) {
  const [hidden, setHidden] = useState(() => isDismissed(a));
  if (hidden) return null;
  const urgent = a.type === 'warning' || a.type === 'error';
  return (
    <section
      className={urgent ? 'card ck2 wn' : 'card ck2'}
      aria-label={`Announcement: ${a.title}`}
      style={{ alignItems: 'flex-start' }}
    >
      <Icon name={ICON[a.type] ?? 'bell'} />
      <div className="grow" style={{ minWidth: 0 }}>
        <b>{a.title_translations?.[lang] ?? a.title}</b>
        <MiniMarkdown text={a.content_translations?.[lang] ?? a.content} />
      </div>
      {canDismiss(a) ? (
        <button
          type="button"
          className="ib"
          aria-label={`Dismiss ${a.title}`}
          onClick={() => {
            try {
              localStorage.setItem(key(a.uuid), a.dismissible_end ?? 'null');
            } catch {
              /* dismissed for this view only */
            }
            setHidden(true);
          }}
        >
          <Icon name="x" size={14} />
        </button>
      ) : null}
    </section>
  );
}

export function AnnouncementList({ items }: { items: Announcement[] | undefined }) {
  if (!items?.length) return null;
  const lang = (navigator.language || 'en').split('-')[0] ?? 'en';
  return (
    <div className="announcements">
      {items.map((a) => (
        <AnnouncementCard key={`${a.uuid}-${a.dismissible_end ?? ''}`} a={a} lang={lang} />
      ))}
    </div>
  );
}

export function GlobalAnnouncements() {
  const q = useQuery({
    queryKey: ['announcements'],
    queryFn: () => unwrap(api.GET('/api/announcements')) as Promise<{ announcements: Announcement[] }>,
    staleTime: 60_000,
    retry: false,
  });
  return <AnnouncementList items={q.data?.announcements} />;
}

export function ServerAnnouncements({ id }: { id: string }) {
  const q = useQuery({
    queryKey: ['server', id, 'announcements'],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/announcements', { params: { path: { server: id } } }),
      ) as Promise<{ announcements: Announcement[] }>,
    staleTime: 60_000,
    retry: false,
  });
  return <AnnouncementList items={q.data?.announcements} />;
}
