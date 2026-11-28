// The bell in the title strip (design system NotificationCenter): `.pop.ntf` with the header (Mark all as read, the
// settings gear), All / Unread tabs, day groups `.ng` and items `.ni` (tone tile only for meaning, title, one line,
// time, unread dot, `.na` actions such as View log and Raise memory for a crash), the footer (See all activity,
// Shift N) and the `.nemp` empty state. The gear swaps the list for "Notify me about" switches per kind, kept in the
// account settings blob (core/extras NOTIFY_SETTING). On phones the panel is a full-height sheet with a Close button.
// Data: the extension v1.0 notification store (web/src/api/extras.ts). Opening the panel doesn't mark anything read;
// opening an item does; Mark all as read is one click. Without the extension the panel shows the empty state.
import { dayGroup, NOTIFY_GROUPS, notificationActions, notificationLook, timeLabel } from '@h0/core/extras';
import { Icon, type IconName, Switch } from '@h0/ds';
import { useRouter } from '@tanstack/react-router';
import { Popover as P } from 'radix-ui';
import { useEffect, useMemo, useState } from 'react';
import {
  type Notification,
  useMarkRead,
  useMutedKinds,
  useNotifications,
  useSetMutedKinds,
} from '@/api/extras';
import { useAccount } from '@/api/queries';

export function NotificationCenter() {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'all' | 'unread'>('all');
  const [settings, setSettings] = useState(false);
  const q = useNotifications();
  const mark = useMarkRead();
  const muted = useMutedKinds().data ?? new Set<string>();
  const setMuted = useSetMutedKinds();
  const admin = useAccount().data?.admin ?? false;
  const router = useRouter();
  const page = q.data ?? null;
  const shown = useMemo(() => (page?.items ?? []).filter((n) => !muted.has(n.kind)), [page, muted]);
  // muted kinds don't count; the server's count covers more than the 50 newest, so take the smaller one
  const hiddenUnread = (page?.items ?? []).filter((n) => !n.read && muted.has(n.kind)).length;
  const unread = Math.max(0, (page?.unread ?? 0) - hiddenUnread);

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

  const items = useMemo(() => shown.filter((n) => tab === 'all' || !n.read), [shown, tab]);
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

  const go = (n: Notification, to: string | null) => {
    if (!n.read) mark.mutate([n.id]);
    setOpen(false);
    if (to?.startsWith('/')) router.history.push(to);
  };
  const toggleGroup = (kinds: string[], on: boolean) => {
    const next = new Set(muted);
    for (const k of kinds) on ? next.delete(k) : next.add(k);
    setMuted.mutate([...next].sort());
  };

  return (
    <P.Root
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setSettings(false);
      }}
    >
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
          className="pop ntf h0-ntf"
          role="dialog"
          aria-label={settings ? 'Notification settings' : 'Notifications'}
          align="end"
          sideOffset={6}
          collisionPadding={8}
        >
          <div className="nh">
            {settings ? (
              <button
                type="button"
                className="ib"
                aria-label="Back to notifications"
                onClick={() => setSettings(false)}
              >
                <Icon name="back" size={16} />
              </button>
            ) : null}
            <b>{settings ? 'Notify me about' : 'Notifications'}</b>
            {!settings && unread ? (
              <button type="button" className="h0-nlink" onClick={() => mark.mutate('all')}>
                Mark all as read
              </button>
            ) : null}
            {settings ? null : (
              <button
                type="button"
                className="ib"
                aria-label="Notification settings"
                onClick={() => setSettings(true)}
              >
                <Icon name="gear" size={16} />
              </button>
            )}
            <button
              type="button"
              className="ib h0-ntf-x"
              aria-label="Close notifications"
              onClick={() => setOpen(false)}
            >
              <Icon name="x" size={16} />
            </button>
          </div>
          {settings ? (
            <div className="h0-nset">
              {NOTIFY_GROUPS.map((g) => {
                const on = !g.kinds.every((k) => muted.has(k));
                return (
                  <div className="swr" key={g.id}>
                    <div className="grow">
                      <b>{g.label}</b>
                      <small className="hint" style={{ display: 'block' }}>
                        {g.hint}
                      </small>
                    </div>
                    <Switch checked={on} label={g.label} onChange={(v) => toggleGroup(g.kinds, v)} />
                  </div>
                );
              })}
              <p className="hint" style={{ margin: '8px 0 0' }}>
                Saved to your account, so every device you sign in on follows it.
              </p>
            </div>
          ) : shown.length ? (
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
                <div role="list" className="h0-nlist">
                  {groups.map((g) => (
                    <div key={g.label} role="presentation">
                      <div className="ng">{g.label}</div>
                      {g.items.map((n) => {
                        const look = notificationLook(n.kind);
                        const acts = notificationActions(n, { admin });
                        return (
                          <div key={n.id} role="listitem" className="h0-nrow">
                            <button type="button" className="ni h0-nbtn" onClick={() => go(n, n.link)}>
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
                            {acts.length ? (
                              <div className="na h0-na">
                                {acts.map((a) => (
                                  <button
                                    key={a.label}
                                    type="button"
                                    className={`pbtn ${a.primary ? 'ol' : 'gh'}`}
                                    onClick={() => go(n, a.to)}
                                  >
                                    {a.label}
                                  </button>
                                ))}
                              </div>
                            ) : null}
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
            <Empty
              title="You’re all caught up"
              line={
                page.items.length
                  ? 'Only kinds you turned off are here. The gear turns them back on.'
                  : 'Crashes, backups and updates show up here.'
              }
            />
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
                void router.navigate({ to: '/me', hash: 'set-activity' });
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
