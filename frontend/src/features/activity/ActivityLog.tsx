import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Fragment, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { Icon } from '@/components/ui/Icon';
import { Loading, Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { eventDetail, eventLabel, fileLink, toCsv } from '@/lib/activity';
import { api, unwrap } from '@/lib/api/client';
import { useServer } from '@/lib/api/queries';
import { normalize, parent, urlPath } from '@/lib/paths';
import { can } from '@/lib/permissions';
import { maskAddress, useRedact } from '@/lib/redact';
import { ago } from '@/lib/time';
import { toast, toastError } from '@/stores/toast';

const PER_PAGE = 25;
/** CSV export: up to EXPORT_PAGES × 100 events with the current filters. */
const EXPORT_PAGES = 20;
type User = { uuid: string; username: string; avatar?: string | null };
type Row = {
  user?: User | null;
  impersonator?: User | null;
  event: string;
  ip?: string | null;
  data?: unknown;
  is_api: boolean;
  is_schedule?: boolean;
  created: string;
};

export function ServerActivityPage() {
  const { id = '' } = useParams();
  const server = useServer(id);
  if (server.isPending)
    return (
      <Loading label="Loading activity">
        <Skeleton h={300} r={14} />
      </Loading>
    );
  if (server.error) return <ErrorState error={server.error} onRetry={() => server.refetch()} />;
  if (!can(server.data, 'activity.read'))
    return <EmptyState>You don't have permission to view this server's activity.</EmptyState>;
  return <ActivityLog scope={{ kind: 'server', id, readIp: can(server.data, 'activity.read-ip') }} />;
}

export function AccountActivityPage() {
  return <ActivityLog scope={{ kind: 'account' }} />;
}

type Scope = { kind: 'server'; id: string; readIp: boolean } | { kind: 'account' };

function ActivityLog({ scope }: { scope: Scope }) {
  const redact = useRedact((x) => x.on);
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number(params.get('page')) || 1);
  const userFilter = params.get('user');
  const [search, setSearch] = useState(params.get('q') ?? '');
  const q = params.get('q') ?? '';
  const [open, setOpen] = useState<number | null>(null);
  const set = (patch: Record<string, string | null>) =>
    setParams(
      (cur) => {
        const n = new URLSearchParams(cur);
        for (const [k, v] of Object.entries(patch)) {
          if (v === null || v === '') n.delete(k);
          else n.set(k, v);
        }
        return n;
      },
      { replace: true },
    );
  // biome-ignore lint/correctness/useExhaustiveDependencies: debounce on the input only
  useEffect(() => {
    const t = setTimeout(() => {
      if (search.trim() !== q) set({ q: search.trim() || null, page: null });
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const fetchPage = (pg: number, perPage: number) =>
    scope.kind === 'server'
      ? unwrap(
          api.GET('/api/client/servers/{server}/activity', {
            params: {
              path: { server: scope.id },
              query: { page: pg, per_page: perPage, search: q || undefined, user: userFilter || undefined },
            },
          }),
        ).then((d) => d.activities)
      : unwrap(
          api.GET('/api/client/account/activity', {
            params: { query: { page: pg, per_page: perPage, search: q || undefined } },
          }),
        ).then((d) => d.activities);
  const list = useQuery({
    queryKey:
      scope.kind === 'server'
        ? ['server', scope.id, 'activity', page, q, userFilter]
        : ['account', 'activity', 'page', page, q],
    queryFn: () => fetchPage(page, PER_PAGE),
    placeholderData: keepPreviousData,
  });
  const [exporting, setExporting] = useState(false);
  const exportCsv = async () => {
    setExporting(true);
    try {
      const all: Row[] = [];
      const seen = new Set<string>();
      let total = 0;
      for (let pg = 1; pg <= EXPORT_PAGES; pg++) {
        const d = await fetchPage(pg, 100);
        total = d.total;
        // offset paging over a newest-first list: new events shift pages, so drop repeats
        for (const r of d.data as Row[]) {
          const k = `${r.created}|${r.event}|${r.user?.uuid ?? ''}|${JSON.stringify(r.data ?? null)}`;
          if (!seen.has(k)) {
            seen.add(k);
            all.push(r);
          }
        }
        if (pg * 100 >= d.total) break;
      }
      const ipOf = (r: Row) =>
        scope.kind === 'server' && !scope.readIp ? '' : r.ip ? (redact ? maskAddress(r.ip) : r.ip) : '';
      const csv = toCsv([
        ['time', 'event', 'label', 'user', 'source', 'impersonator', 'ip', 'data'],
        ...all.map((r) => [
          r.created,
          r.event,
          eventLabel(r.event),
          r.user?.username ?? (r.is_schedule ? 'Schedule' : scope.kind === 'account' ? '' : 'System'),
          r.is_api ? 'API' : 'Web',
          r.impersonator?.username ?? '',
          ipOf(r),
          r.data && typeof r.data === 'object' && Object.keys(r.data).length ? r.data : '',
        ]),
      ]);
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `activity-${scope.kind === 'server' ? scope.id.slice(0, 8) : 'account'}-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      if (total > all.length)
        toast(
          `Exported the newest ${all.length.toLocaleString()} of ${total.toLocaleString()} events. Narrow the search to export older ones.`,
        );
    } catch {
      toastError('Could not export the activity log.');
    } finally {
      setExporting(false);
    }
  };

  const rows = (list.data?.data ?? []) as Row[];
  const total = list.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  const filteredName = userFilter ? rows.find((r) => r.user?.uuid === userFilter)?.user?.username : null;

  const actor = (r: Row) => {
    const src = r.is_api ? 'API' : 'Web';
    if (scope.kind === 'account')
      return (
        <span>
          <b>{src}</b>
          {r.impersonator ? (
            <small className="mute"> · Impersonated by {r.impersonator.username}</small>
          ) : null}
        </span>
      );
    if (!r.user) return <b>{r.is_schedule ? 'Schedule' : 'System'}</b>;
    return (
      <span>
        <button
          type="button"
          className="pbtn"
          style={{ padding: 0, background: 'none' }}
          title="Show only this user"
          onClick={() => set({ user: r.user?.uuid ?? null, page: null })}
        >
          <b>{r.user.username}</b>
        </button>{' '}
        <small className="mute">({src})</small>
        {r.impersonator ? <small className="mute"> · Impersonated by {r.impersonator.username}</small> : null}
      </span>
    );
  };

  return (
    <>
      <div className="hdr">
        <div>
          <h2>Activity</h2>
          <p className="mute">
            {scope.kind === 'server'
              ? 'Everything that happened on this server, who did it and from where.'
              : 'Everything that happened on your account.'}
            {total ? ` ${total.toLocaleString()} events.` : ''}
          </p>
        </div>
        {userFilter ? (
          <button type="button" className="pbtn ol" onClick={() => set({ user: null, page: null })}>
            <Icon name="x" size={14} /> Clear user filter{filteredName ? ` (${filteredName})` : ''}
          </button>
        ) : null}
        <button
          type="button"
          className="pbtn ol"
          disabled={exporting || !total}
          title={`Downloads up to ${(EXPORT_PAGES * 100).toLocaleString()} events matching the current filters`}
          onClick={() => void exportCsv()}
        >
          <Icon name="download" size={14} /> {exporting ? 'Exporting…' : 'Export CSV'}
        </button>
        <label className="spill">
          <Icon name="search" size={14} />
          <input
            aria-label="Search activity"
            placeholder="e.g. server:power or file.write"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      </div>

      {list.isPending ? (
        <Skeleton h={300} r={14} />
      ) : list.error ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : !rows.length ? (
        <EmptyState>{q || userFilter ? 'No events match.' : 'No activity yet.'}</EmptyState>
      ) : (
        <div className="lst" aria-busy={list.isFetching}>
          {rows.map((r, i) => {
            const detail = eventDetail(r.data);
            const file = scope.kind === 'server' ? fileLink(r.event, r.data) : null;
            const hasData =
              !!r.data && typeof r.data === 'object' && Object.keys(r.data as object).length > 0;
            const ip =
              scope.kind === 'server' && !scope.readIp
                ? 'N/A'
                : r.ip
                  ? redact
                    ? maskAddress(r.ip)
                    : r.ip
                  : 'N/A';
            return (
              // biome-ignore lint/suspicious/noArrayIndexKey: events have no id; created+event can repeat
              <Fragment key={`${r.created}-${r.event}-${i}`}>
                <div className="lr">
                  <div style={{ minWidth: 150 }}>{actor(r)}</div>
                  <div className="grow" style={{ minWidth: 0 }}>
                    <b>{eventLabel(r.event)}</b>
                    <small
                      className="mono"
                      style={{
                        display: 'block',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {r.event}
                      {detail ? ` · ${detail}` : ''}
                    </small>
                    {file && scope.kind === 'server' ? (
                      <Link
                        to={`/servers/${scope.id}/files${urlPath(parent(normalize(file)))}?edit=${encodeURIComponent(normalize(file))}`}
                      >
                        Open file
                      </Link>
                    ) : null}
                  </div>
                  <span className="mono mute" style={{ minWidth: 110 }}>
                    {ip}
                  </span>
                  <span className="cap" style={{ minWidth: 80 }} title={new Date(r.created).toLocaleString()}>
                    {ago(r.created)}
                  </span>
                  {hasData ? (
                    <button
                      type="button"
                      className="ib"
                      aria-expanded={open === i}
                      aria-label={`Details for ${r.event}`}
                      onClick={() => setOpen(open === i ? null : i)}
                    >
                      <Icon name="help" size={14} />
                    </button>
                  ) : (
                    <span style={{ width: 32 }} />
                  )}
                </div>
                {open === i ? (
                  <pre
                    className="term mono"
                    style={{
                      margin: '0 0 8px',
                      padding: 12,
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-all',
                      maxHeight: 320,
                      overflow: 'auto',
                    }}
                  >
                    {JSON.stringify(r.data, null, 2)}
                  </pre>
                ) : null}
              </Fragment>
            );
          })}
        </div>
      )}

      {pages > 1 ? (
        <div className="hdr" style={{ justifyContent: 'center', marginTop: 10 }}>
          <button
            type="button"
            className="pbtn ol"
            disabled={page <= 1}
            onClick={() => set({ page: String(page - 1) })}
          >
            Previous
          </button>
          <span className="mute">
            Page {page} of {pages}
          </span>
          <button
            type="button"
            className="pbtn ol"
            disabled={page >= pages}
            onClick={() => set({ page: String(page + 1) })}
          >
            Next
          </button>
        </div>
      ) : null}
      {scope.kind === 'server' ? (
        <p className="cap">
          Server activity is pruned automatically (90 days by default). IP addresses need the activity.read-ip
          permission.
        </p>
      ) : null}
    </>
  );
}
