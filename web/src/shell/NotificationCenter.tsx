// The bell in the title strip (design system NotificationCenter): `.pop.ntf` with the header (Mark all as read),
// All / Unread tabs, day groups `.ng` and items `.ni` (tone tile only for meaning, title, one line, time, unread dot),
// the footer (See all activity, Shift N) and the `.nemp` empty state. Data: the extension v1.0 notification store
// (web/src/api/extras.ts). Opening the panel doesn't mark anything read; opening an item does; Mark all as read is
// one click. Without the extension the panel shows the empty state and says what fills it.
import { dayGroup, notificationLook, timeLabel } from '@h0/core/extras';
import { Icon, type IconName } from '@h0/ds';
import { useRouter } from '@tanstack/react-router';
import { Popover as P } from 'radix-ui';
import { useEffect, useMemo, useState } from 'react';
import { type Notification, useMarkRead, useNotifications } from '@/api/extras';

export function NotificationCenter() {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'all' | 'unread'>('all');
  const q = useNotifications();
  const mark = useMarkRead();
  const router = useRouter();
  const page = q.data ?? null;
  const unread = page?.unread ?? 0;

  // Shift N opens and closes it (the footer hint), unless typing
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  const items = useMemo(() => (page?.items ?? []).filter((n) => tab === 'all' || !n.read), [page, tab]);
  const groups = useMemo(() => {
    const out: { label: string; items: Notification[] }[] = [];
    for (const n of items) {
      const g = dayGroup(n.created);
      const last = out[out.length - 1];
      if (last?.label === g) last.items.push(n);
      else out.push({ label: g, items: [n] });
    }
    return out;
  }, [items]);

  const openItem = (n: Notification) => {
    if (!n.read) mark.mutate([n.id]);
    setOpen(false);
    if (n.link?.startsWith('/')) router.history.push(n.link);
  };

  return (
    <P.Root open={open} onOpenChange={setOpen}>
      <P.Trigger asChild>
        <button
          type="button"
          className="ib adm-bell"
          aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        >
          <Icon name="bell" size={16} />
          {unread ? (
            <span className="nb" aria-hidden="true">
              {unread > 99 ? '99+' : unread}
            </span>
          ) : null}
        </button>
      </P.Trigger>
      <P.Portal>
        <P.Content
          className="pop ntf"
          role="dialog"
          aria-label="Notifications"
          align="end"
          sideOffset={6}
          collisionPadding={8}
        >
          <div className="nh">
            <b>Notifications</b>
            {unread ? (
              <button type="button" className="h0-nlink" onClick={() => mark.mutate('all')}>
                Mark all as read
              </button>
            ) : null}
          </div>
          {page?.items.length ? (
            <>
              <div className="tl full" role="tablist" aria-label="Show">
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'all'}
                  className={tab === 'all' ? 'on' : undefined}
                  onClick={() => setTab('all')}
                >
                  All
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'unread'}
                  className={tab === 'unread' ? 'on' : undefined}
                  onClick={() => setTab('unread')}
                >
                  Unread {unread ? <small>{unread}</small> : null}
                </button>
              </div>
              {items.length ? (
                <div role="list">
                  {groups.map((g) => (
                    <div key={g.label} role="presentation">
                      <div className="ng">{g.label}</div>
                      {g.items.map((n) => {
                        const look = notificationLook(n.kind);
                        return (
                          <div key={n.id} role="listitem">
                            <button type="button" className="ni h0-nbtn" onClick={() => openItem(n)}>
                              {n.read ? null : <span className="un" role="img" aria-label="Unread" />}
                              <span className={`ic ${look.tone}`}>
                                <Icon name={look.icon as IconName} size={16} />
                              </span>
                              <span>
                                <b>{n.title}</b>
                                {n.body ? <span className="nl">{n.body}</span> : null}
                              </span>
                              <time dateTime={n.created}>{timeLabel(n.created)}</time>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              ) : (
                <Empty title="Nothing unread" line="You’ve read everything here." />
              )}
            </>
          ) : q.isPending ? (
            <Empty title="Loading…" line="" />
          ) : page ? (
            <Empty title="You’re all caught up" line="Crashes, backups and updates show up here." />
          ) : (
            <Empty
              title="No notifications yet"
              line={
                q.isError
                  ? 'Couldn’t load notifications. Try again in a moment.'
                  : 'Crashes, backups and updates show up here once the H0rizon extension v1.0 is installed.'
              }
            />
          )}
          <div className="nf">
            <button
              type="button"
              className="h0-nlink"
              onClick={() => {
                setOpen(false);
                void router.navigate({ to: '/activity' });
              }}
            >
              See all activity
            </button>
            <span className="hint">Shift N</span>
          </div>
        </P.Content>
      </P.Portal>
    </P.Root>
  );
}

function Empty({ title, line }: { title: string; line: string }) {
  return (
    <div className="nemp">
      <span className="ic">
        <Icon name="check" size={20} />
      </span>
      <b>{title}</b>
      {line ? <p>{line}</p> : null}
    </div>
  );
}
