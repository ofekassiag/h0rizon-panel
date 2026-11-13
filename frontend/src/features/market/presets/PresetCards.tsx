import { useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { Icon } from '@/components/ui/Icon';
import { Select } from '@/components/ui/Select';
import { Loading, Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { compactNumber, httpsOnly } from '@/lib/marketCatalog';
import { listPresets, type PresetCard } from '@/lib/marketPresets';
import { softwareName, type TargetProfile } from '../compat';

export const presetPath = (slug: string, extra?: string) =>
  `/market/presets/${encodeURIComponent(slug)}${extra ? `?${extra}` : ''}`;

/** 0–100 health with its parts as a tooltip and readable text (§13 #11). */
export function HealthBadge({ health }: { health: PresetCard['health'] }) {
  if (!health) return null;
  const tone = health.score >= 75 ? 'compatible' : health.score >= 45 ? 'outdated' : 'incompatible';
  const p = health.parts;
  const parts = [
    p.success_rate != null ? `${Math.round(p.success_rate * 100)}% installs succeed` : null,
    p.crash_rate != null ? `${Math.round(p.crash_rate * 100)}% crash after install` : null,
    `updated ${p.days_since_update} days ago`,
  ].filter(Boolean);
  return (
    <span className={`mk-compat ${tone}`} title={parts.join(', ')}>
      <Icon name="gauge" size={14} />
      <span>Health {health.score}</span>
    </span>
  );
}

export function Stars({ avg, count }: { avg: number | null; count: number }) {
  if (!count || avg == null) return <span className="mute">No ratings</span>;
  return (
    <span title={`${avg.toFixed(1)} out of 5 from ${count} ratings`}>
      <Icon name="star" size={14} /> {avg.toFixed(1)} <span className="mute">({count})</span>
    </span>
  );
}

export function PresetCardView({ p, extra }: { p: PresetCard; extra?: string }) {
  const cover = httpsOnly(p.cover_url);
  return (
    <Link to={presetPath(p.slug, extra)} className="mk-card card">
      {cover ? (
        <img className="mk-cover" src={cover} alt="" loading="lazy" referrerPolicy="no-referrer" />
      ) : null}
      <div style={{ minWidth: 0 }}>
        <b className="mk-title">{p.name}</b>
        <small className="mute mk-ell">
          by {p.publisher.name}
          {p.publisher.verified ? ' ✓' : ''} · {softwareName(p.software)} {p.version}
        </small>
      </div>
      <p className="mk-desc">{p.summary}</p>
      <div className="mk-meta">
        {p.kind === 'bundle' ? <span className="mk-src">Starter bundle</span> : null}
        {p.verified_build ? (
          <span className="mk-compat compatible" title="A moderator booted this version on H0rizon">
            <Icon name="check" size={14} /> Verified on H0rizon
          </span>
        ) : null}
        <span>
          <Icon name="download" size={14} /> {compactNumber(p.downloads)}
        </span>
        <Stars avg={p.rating.avg} count={p.rating.count} />
        <HealthBadge health={p.health} />
      </div>
    </Link>
  );
}

/** The preset catalog: search, kind (presets / starter bundles), sort, and "fits <target>" by software. */
export function PresetsBrowse({ target, extra }: { target: TargetProfile | null; extra?: string }) {
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('');
  const [sort, setSort] = useState('popular');
  const [fit, setFit] = useState(true);
  const software = fit && target?.software ? target.software : undefined;
  const r = useInfiniteQuery({
    queryKey: ['market', 'presets', q, kind, sort, software],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      listPresets({ q, kind: kind || undefined, sort, software, offset: pageParam }),
    getNextPageParam: (last, all) => {
      if (!last) return undefined;
      const n = all.reduce((s, p) => s + (p?.presets.length ?? 0), 0);
      return n < last.total ? n : undefined;
    },
    retry: false,
  });
  if (r.data?.pages[0] === null)
    return (
      <EmptyState>Server presets need the marketplace update (extension v0.8) on this panel.</EmptyState>
    );
  const items = r.data?.pages.flatMap((p) => p?.presets ?? []) ?? [];
  return (
    <>
      <div className="hdr mk-filters">
        <div className="seg" role="group" aria-label="Kind">
          {[
            ['', 'All'],
            ['preset', 'Presets'],
            ['bundle', 'Starter bundles'],
          ].map(([v, l]) => (
            <button
              key={v}
              type="button"
              className={kind === v ? 'on' : undefined}
              aria-pressed={kind === v}
              onClick={() => setKind(v as string)}
            >
              {l}
            </button>
          ))}
        </div>
        <label className="spill grow">
          <Icon name="search" size={14} />
          <input
            aria-label="Search presets"
            placeholder="Search presets"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        <Select
          aria-label="Sort"
          value={sort}
          onChange={setSort}
          options={[
            { value: 'popular', label: 'Most installed' },
            { value: 'rating', label: 'Best rated' },
            { value: 'new', label: 'Newest' },
            { value: 'updated', label: 'Recently updated' },
          ]}
        />
        <Link to="/market/presets/compare" className="pbtn ol">
          Compare
        </Link>
      </div>
      {target?.software ? (
        <label className="mk-check">
          <input type="checkbox" checked={fit} onChange={(e) => setFit(e.target.checked)} />
          <span>Only {softwareName(target.software)} presets</span>
        </label>
      ) : null}
      {r.isPending ? (
        <Loading>
          <Skeleton h={240} r={14} />
        </Loading>
      ) : r.error ? (
        <ErrorState error={r.error} onRetry={() => r.refetch()} />
      ) : !items.length ? (
        <EmptyState>No presets found{q ? ` for “${q}”` : ''}.</EmptyState>
      ) : (
        <>
          <div className="mk-grid">
            {items.map((p) => (
              <PresetCardView key={p.id} p={p} extra={extra} />
            ))}
          </div>
          {r.hasNextPage ? (
            <div style={{ display: 'flex', justifyContent: 'center' }}>
              <button
                type="button"
                className="pbtn ol"
                disabled={r.isFetchingNextPage}
                onClick={() => void r.fetchNextPage()}
              >
                {r.isFetchingNextPage ? 'Loading…' : 'Load more'}
              </button>
            </div>
          ) : null}
        </>
      )}
    </>
  );
}
