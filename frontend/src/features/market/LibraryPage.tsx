import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { Icon } from '@/components/ui/Icon';
import { Loading, Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { getHistory, getLibrary, type HistoryRow, type LibraryRow } from '@/lib/marketEngine';
import { ago } from '@/lib/time';
import { CompatBadge, itemPath, ListingIcon, PROVIDER_NAME, setParam } from './components';

type Tab = 'installed' | 'updates' | 'history';
const TABS: { id: Tab; label: string }[] = [
  { id: 'installed', label: 'Installed' },
  { id: 'updates', label: 'Updates' },
  { id: 'history', label: 'History' },
];

/** Where an installed item lives: the server's Content tab, on its instance. */
const contentLink = (r: { server: string; instance: string | null }) =>
  `/servers/${encodeURIComponent(r.server)}/addons${r.instance ? `?instance=${encodeURIComponent(r.instance)}` : ''}`;

/**
 * My Library (`/market/library`, MARKETPLACE_PLAN.md §6 and Phase 6): everything the marketplace installed on servers
 * you can still open, grouped by server and instance, with available updates and the install history. Needs
 * extension v0.7 (library routes); older extensions get an explanation.
 */
export function LibraryPage() {
  const [params, setParams] = useSearchParams();
  const tab = (TABS.find((t) => t.id === params.get('tab'))?.id ?? 'installed') as Tab;
  const lib = useQuery({
    queryKey: ['market', 'library', tab === 'updates'],
    queryFn: () => getLibrary({ has_update: tab === 'updates' }),
    enabled: tab !== 'history',
    retry: false,
  });
  return (
    <div className="mk">
      <div className="hdr">
        <div>
          <h2>My library</h2>
          <p className="mute">
            What the marketplace installed on your servers, updates waiting, and what happened when.
          </p>
        </div>
        <Link to="/market" className="pbtn ol">
          <Icon name="store" size={14} /> Marketplace
        </Link>
      </div>
      <div className="seg" role="tablist" aria-label="Library">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={tab === t.id ? 'on' : undefined}
            onClick={() => setParams(setParam('tab', t.id === 'installed' ? null : t.id), { replace: true })}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" aria-label={TABS.find((t) => t.id === tab)?.label}>
        {tab === 'history' ? (
          <History />
        ) : lib.isPending ? (
          <Loading>
            <Skeleton h={240} r={14} />
          </Loading>
        ) : lib.error ? (
          <ErrorState error={lib.error} onRetry={() => lib.refetch()} />
        ) : lib.data === null ? (
          <EmptyState>The library needs the marketplace update (extension v0.7) on this panel.</EmptyState>
        ) : !lib.data.length ? (
          <EmptyState>
            {tab === 'updates' ? 'Everything is up to date.' : 'Nothing installed from the marketplace yet.'}
          </EmptyState>
        ) : (
          <Grouped rows={lib.data} />
        )}
      </div>
    </div>
  );
}

function Grouped({ rows }: { rows: LibraryRow[] }) {
  const groups = new Map<string, LibraryRow[]>();
  for (const r of rows) {
    const k = `${r.server}|${r.instance ?? ''}`;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  return (
    <div className="mk">
      {[...groups.values()].map((g) => {
        const first = g[0] as LibraryRow;
        const title = `${first.server_name ?? first.server}${first.instance ? ` › ${first.instance}` : ''}`;
        return (
          <section key={`${first.server}|${first.instance ?? ''}`} className="mk-rail" aria-label={title}>
            <div className="hdr">
              <div>
                <h3>{title}</h3>
              </div>
              <Link to={contentLink(first)} className="pbtn ol">
                Open content
              </Link>
            </div>
            <div className="lst">
              {g.map((r) => (
                <div key={r.path} className="lr" style={{ flexWrap: 'wrap' }}>
                  <ListingIcon url={r.icon_url} size={32} />
                  <div className="grow" style={{ minWidth: 180 }}>
                    <b>
                      <Link to={itemPath(r.provider, r.project_id, r.category)}>
                        {r.title || r.path.split('/').pop()}
                      </Link>
                    </b>
                    <small>
                      {r.version_number} · {r.category} · {PROVIDER_NAME[r.provider] ?? r.provider}
                      {r.installed_at ? ` · installed ${ago(r.installed_at)}` : ''}
                    </small>
                  </div>
                  {r.flag ? <span className="chip bad">{r.flag.level}</span> : null}
                  {r.update ? <CompatBadge status="outdated" /> : null}
                  {r.update && r.latest_version_number ? (
                    <small className="mute">{r.latest_version_number}</small>
                  ) : null}
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

const ACTION: Record<string, string> = {
  install: 'Installed',
  update: 'Updated',
  remove: 'Removed',
  modpack: 'Installed modpack',
  world: 'Imported world',
  preset_apply: 'Applied preset',
  preset_create: 'Created from preset',
  rollback: 'Rolled back',
  settings: 'Changed settings',
};

function History() {
  const q = useInfiniteQuery({
    queryKey: ['market', 'library', 'history'],
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam }) => getHistory(pageParam),
    getNextPageParam: (last) => (last && last.length >= 50 ? last.at(-1)?.id : undefined),
    retry: false,
  });
  if (q.isPending)
    return (
      <Loading>
        <Skeleton h={240} r={14} />
      </Loading>
    );
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (q.data.pages[0] === null)
    return <EmptyState>History needs the marketplace update (extension v0.7).</EmptyState>;
  const rows = q.data.pages.flatMap((p) => p ?? []);
  if (!rows.length) return <EmptyState>No marketplace activity yet.</EmptyState>;
  return (
    <div className="lst">
      {rows.map((e) => (
        <HistoryItem key={e.id} e={e} />
      ))}
      {q.hasNextPage ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: 8 }}>
          <button
            type="button"
            className="pbtn ol"
            disabled={q.isFetchingNextPage}
            onClick={() => void q.fetchNextPage()}
          >
            {q.isFetchingNextPage ? 'Loading…' : 'Load more'}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function HistoryItem({ e }: { e: HistoryRow }) {
  const s = e.subject as { title?: string; titles?: string[]; project_id?: string; path?: string };
  const what = s.title ?? s.titles?.join(', ') ?? s.path ?? s.project_id ?? '';
  const failed = e.outcome !== 'succeeded' && e.outcome !== 'ok';
  return (
    <div className="lr">
      <Icon name={failed ? 'x' : 'check'} size={14} />
      <div className="grow" style={{ minWidth: 0 }}>
        <b>
          {ACTION[e.action] ?? e.action} {what}
        </b>
        <small>
          {ago(e.at)}
          {e.instance_slug ? ` · ${e.instance_slug}` : ''}
          {failed ? ` · ${e.outcome}` : ''}
        </small>
      </div>
      {e.server_uuid ? (
        <Link
          className="pbtn ol"
          to={contentLink({ server: e.server_uuid, instance: e.instance_slug ?? null })}
        >
          Open
        </Link>
      ) : null}
    </div>
  );
}
