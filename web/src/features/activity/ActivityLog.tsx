// The activity log as a data table (design system Table: toolbar, `.acard.atb` rows, `.pgft` pager), shared by the
// server Activity page and the account's Activity section. Calagopus pages and searches it server-side
// [Verified: openapi 1.2.9 GET /api/client/servers/{server}/activity (user, page, per_page, search) and
// GET /api/client/account/activity (page, per_page, search)]. The Type filter narrows the page that's loaded.
import {
  type EventGroup,
  eventActor,
  eventDetail,
  eventGroup,
  eventLabel,
  eventTone,
  toCsv,
} from '@h0/core/activity';
import { ago } from '@h0/core/time';
import { Button, Dot, Icon, IconButton, Menu, Select, Skeleton } from '@h0/ds';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

export interface ActivityRow {
  event: string;
  data: unknown;
  ip?: string | null;
  is_api: boolean;
  is_schedule?: boolean;
  created: string;
  user?: { uuid: string; username: string; avatar?: string | null } | null;
  impersonator?: { username: string } | null;
}
export interface ActivityPage {
  total: number;
  per_page: number;
  page: number;
  data: ActivityRow[];
}

const GROUPS: EventGroup[] = [
  'Power',
  'Console',
  'Files',
  'Backups',
  'Schedules',
  'Settings',
  'Access',
  'Other',
];

export function ActivityLog({
  queryKey,
  fetch,
  people = false,
  fileName,
  initialSearch = '',
}: {
  queryKey: readonly unknown[];
  fetch: (q: { page: number; per_page: number; search?: string; user?: string }) => Promise<ActivityPage>;
  /** Show the Person filter and column (server logs; the account log is always you). */
  people?: boolean;
  fileName: string;
  /** search to start with (e.g. "schedule" from Schedules › Run history) */
  initialSearch?: string;
}) {
  const [page, setPage] = useState(1);
  const [per, setPer] = useState(25);
  const [find, setFind] = useState(initialSearch);
  const [search, setSearch] = useState(initialSearch);
  const [user, setUser] = useState<{ uuid: string; name: string } | null>(null);
  const [groups, setGroups] = useState<EventGroup[]>([]);
  // search after typing stops, like the SearchPill
  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(find.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [find]);
  const q = useQuery({
    queryKey: [...queryKey, page, per, search, user?.uuid ?? null],
    queryFn: () =>
      fetch({ page, per_page: per, ...(search ? { search } : {}), ...(user ? { user: user.uuid } : {}) }),
    placeholderData: keepPreviousData,
    retry: false,
  });
  const all = q.data?.data ?? [];
  const rows = groups.length ? all.filter((a) => groups.includes(eventGroup(a.event))) : all;
  const total = q.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / per));
  const seen = new Map<string, string>();
  for (const a of all) if (a.user) seen.set(a.user.uuid, a.user.username);
  if (user) seen.set(user.uuid, user.name);

  const exportCsv = () => {
    const csv = toCsv([
      ['When', 'Who', 'Via', 'Event', 'Detail', 'IP', 'Data'],
      ...rows.map((a) => {
        const who = eventActor(a);
        return [a.created, who.name, who.via, a.event, eventDetail(a.data) ?? '', a.ip ?? '', a.data];
      }),
    ]);
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const el = document.createElement('a');
    el.href = url;
    el.download = `${fileName}-activity-page-${page}.csv`;
    el.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="dtx">
      <div className="dtx-tb">
        <div className="spill">
          <Icon name="search" size={14} />
          <input
            placeholder="Search events…"
            aria-label="Search events"
            value={find}
            onChange={(e) => setFind(e.target.value)}
          />
        </div>
        <Menu
          trigger={
            <button type="button" className={groups.length ? 'dtx-f' : 'dtx-f dash'} aria-haspopup="menu">
              <Icon name="plus" size={12} />
              Type{groups.length ? `: ${groups.join(', ')}` : ''}
            </button>
          }
          items={GROUPS.map((g) => ({
            kind: 'check' as const,
            label: g,
            checked: groups.includes(g),
            onCheckedChange: (c: boolean) => setGroups(c ? [...groups, g] : groups.filter((x) => x !== g)),
          }))}
        />
        {people ? (
          <Menu
            trigger={
              <button type="button" className={user ? 'dtx-f' : 'dtx-f dash'} aria-haspopup="menu">
                <Icon name="plus" size={12} />
                Person{user ? `: ${user.name}` : ''}
              </button>
            }
            items={[
              ...[...seen].map(([uuid, name]) => ({
                kind: 'check' as const,
                label: name,
                checked: user?.uuid === uuid,
                onCheckedChange: (c: boolean) => {
                  setUser(c ? { uuid, name } : null);
                  setPage(1);
                },
              })),
              ...(seen.size ? [] : [{ kind: 'label' as const, label: 'No people on this page' }]),
            ]}
          />
        ) : null}
        <span className="grow" />
        <Button variant="outline" size="sm" icon="download" disabled={!rows.length} onClick={exportCsv}>
          Export CSV
        </Button>
      </div>
      <div
        className="acard atb"
        style={{
          ['--cols' as string]: people
            ? '28px minmax(0,1.6fr) minmax(0,1fr) minmax(0,1.6fr) 120px'
            : '28px minmax(0,1.6fr) minmax(0,1.6fr) 130px 120px',
          ['--pc' as string]: '28px minmax(0,1fr) 92px',
        }}
      >
        <div className="r h">
          <span />
          <span>Event</span>
          {people ? <span className="x">Who</span> : null}
          <span className="x">Detail</span>
          {people ? null : <span className="x">IP</span>}
          <span className="num">
            <span className="srt">When ↓</span>
          </span>
        </div>
        {q.isPending ? (
          [0, 1, 2, 3].map((k) => (
            <div className="r skr" key={k} aria-hidden="true">
              <Skeleton w={12} h={12} />
              <Skeleton w="70%" h={12} />
              <Skeleton w="60%" h={12} />
              <Skeleton w="50%" h={12} />
              <Skeleton w={60} h={12} />
            </div>
          ))
        ) : q.isError ? (
          <div className="r">
            <span />
            <span className="mute">The activity log isn’t available: {(q.error as Error).message}</span>
          </div>
        ) : rows.length ? (
          rows.map((a, i) => {
            const who = eventActor(a);
            // the power action is already in the label
            const detail = eventGroup(a.event) === 'Power' ? null : eventDetail(a.data);
            const when = new Date(a.created);
            // Markers (design system Marker, owner 2026-11-17): a labelled separator where the day changes, and
            // power changes as separators ("Restarted by steve · 04:00") instead of ordinary rows
            const prev = rows[i - 1];
            const sep =
              !prev || new Date(prev.created).toDateString() !== when.toDateString() ? (
                // biome-ignore lint/suspicious/noArrayIndexKey: events have no id
                <div className="mkr sep h0-act-sep" role="separator" key={`d-${a.created}-${i}`}>
                  {dayWord(when)}
                </div>
              ) : null;
            if (eventGroup(a.event) === 'Power' && !search)
              return [
                sep,
                <div
                  // biome-ignore lint/suspicious/noArrayIndexKey: events have no id; two can share a second and a name
                  key={`${a.created}-${a.event}-${i}`}
                  className={`mkr sep h0-act-sep${/kill|crash/.test(a.event) ? ' err' : /start/.test(a.event) ? ' ok' : ''}`}
                >
                  <Icon
                    name={/stop|kill/.test(a.event) ? 'x' : /restart/.test(a.event) ? 'refresh' : 'play'}
                    size={14}
                  />
                  <span>
                    <b>{eventLabel(a.event)}</b> · <span>{who.name}</span>
                    {who.via ? ` · ${who.via}` : ''} ·{' '}
                    <time dateTime={a.created} title={when.toLocaleString()}>
                      {when.toLocaleTimeString(undefined, {
                        hour: '2-digit',
                        minute: '2-digit',
                        hour12: false,
                      })}
                    </time>
                  </span>
                </div>,
              ];
            return [
              sep,
              // biome-ignore lint/suspicious/noArrayIndexKey: events have no id; two can share a second and a name
              <div className="r" key={`${a.created}-${a.event}-${i}`}>
                <span className="cn-st">
                  <Dot tone={eventTone(a.event)} />
                </span>
                <span className="act-ev">
                  <b>{eventLabel(a.event)}</b>
                  <small className="mono">{a.event}</small>
                </span>
                {people ? (
                  <span className="x act-who">
                    <b>{who.name}</b>
                    {who.via ? <small>{who.via}</small> : null}
                  </span>
                ) : null}
                <span className="x act-dt" title={detail ?? undefined}>
                  {detail ? <code className="mono">{detail}</code> : <span className="mute">—</span>}
                </span>
                {people ? null : <span className="x mute mono">{a.ip ?? '—'}</span>}
                <span className="num mute">
                  <time dateTime={a.created} title={when.toLocaleString()}>
                    {ago(a.created)}
                  </time>
                </span>
              </div>,
            ];
          })
        ) : (
          <div className="erow">
            <b>{search || groups.length || user ? 'Nothing matches' : 'No activity yet'}</b>
            {search || groups.length || user
              ? 'Try another search or clear the filters.'
              : 'Power actions, file changes, backups and settings show up here.'}
          </div>
        )}
      </div>
      <div className="pgft">
        <span>
          {rows.length} of {total} {total === 1 ? 'event' : 'events'}
        </span>
        <span className="grow" />
        <span className="x">Rows per page</span>
        <Select
          label="Rows per page"
          value={String(per)}
          onChange={(v) => {
            setPer(Number(v));
            setPage(1);
          }}
          options={['10', '25', '50', '100'].map((v) => ({ value: v, label: v }))}
        />
        <span>
          Page {page} of {pages}
        </span>
        <IconButton icon="back" label="First page" disabled={page <= 1} onClick={() => setPage(1)} />
        <IconButton
          icon="arrl"
          label="Previous page"
          disabled={page <= 1}
          onClick={() => setPage(page - 1)}
        />
        <IconButton
          icon="arrr"
          label="Next page"
          disabled={page >= pages}
          onClick={() => setPage(page + 1)}
        />
        <IconButton icon="chevr" label="Last page" disabled={page >= pages} onClick={() => setPage(pages)} />
      </div>
    </div>
  );
}

function dayWord(d: Date) {
  const today = new Date();
  const y = new Date(today.getTime() - 86_400_000);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === y.toDateString()) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
}
