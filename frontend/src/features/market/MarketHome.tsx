import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Icon } from '@/components/ui/Icon';
import { Loading, Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import {
  CATEGORY_FALLBACK,
  type Category,
  type CategoryId,
  getCategories,
  getHome,
  isCategory,
} from '@/lib/marketCatalog';
import { hitCompat } from './compat';
import { CardGrid, ListingCard, Rail, setParam } from './components';
import { MarketPage } from './MarketPage';
import { TargetPicker, useSelectedTarget, useTargets } from './targets';

export const categoriesQuery = {
  queryKey: ['market', 'categories'] as const,
  queryFn: ({ signal }: { signal?: AbortSignal }) => getCategories(signal).catch(() => null),
  staleTime: 10 * 60_000,
  retry: false,
};

/** Category chips, shared by home and category pages. */
export function CategoryNav({ categories, current }: { categories: Category[]; current: CategoryId | null }) {
  return (
    <nav className="mk-cats" aria-label="Categories">
      <Link
        to="/market"
        className={`chip${current === null ? ' on' : ''}`}
        aria-current={current === null ? 'page' : undefined}
      >
        <Icon name="home" size={14} /> Home
      </Link>
      {categories.map((c) => (
        <Link
          key={c.id}
          to={`/market/c/${c.id}`}
          className={`chip${current === c.id ? ' on' : ''}`}
          aria-current={current === c.id ? 'page' : undefined}
          title={c.description}
        >
          {c.label}
          {c.install === 'planned' ? <small className="mute">soon</small> : null}
        </Link>
      ))}
    </nav>
  );
}

export function MarketSearch({ category }: { category: CategoryId }) {
  const nav = useNavigate();
  const [q, setQ] = useState('');
  return (
    <form
      role="search"
      className="spill grow mk-search"
      onSubmit={(e) => {
        e.preventDefault();
        nav(`/market/c/${category}${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`);
      }}
    >
      <Icon name="search" size={14} />
      <input
        aria-label="Search the marketplace"
        placeholder="Search plugins, mods, packs…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
    </form>
  );
}

/**
 * Marketplace home (`/market`, MARKETPLACE_PLAN.md §6): search, categories, and the Featured / Trending / Popular /
 * New / Updated rails from extension v0.6. With an older extension (categories route 404) it shows the v0.5
 * add-on browser instead, so nothing breaks before the extension is updated.
 */
export function MarketHome() {
  const [params, setParams] = useSearchParams();
  const cats = useQuery(categoriesQuery);
  const { targets } = useTargets();
  const [target, setTarget] = useSelectedTarget(targets, params.get('server'));
  const list = cats.data ?? CATEGORY_FALLBACK;
  const raw = params.get('category') ?? undefined;
  // rails follow the install target (MARKETPLACE_PLAN.md §7: prioritize what fits): mods for mod loaders
  const natural: CategoryId = ['fabric', 'quilt', 'forge', 'neoforge'].includes(target?.software ?? '')
    ? 'mod'
    : 'plugin';
  const category: CategoryId = isCategory(raw) && list.some((c) => c.id === raw) ? raw : natural;
  const home = useQuery({
    queryKey: ['market', 'home', category],
    queryFn: ({ signal }) => getHome(category, signal),
    enabled: cats.data != null,
    staleTime: 5 * 60_000,
    retry: false,
  });

  if (cats.isPending)
    return (
      <Loading>
        <Skeleton h={300} r={14} />
      </Loading>
    );
  if (cats.data === null) return <MarketPage />;

  return (
    <div className="mk">
      <div className="hdr">
        <div>
          <h2>Marketplace</h2>
          <p className="mute">
            Plugins, mods and packs for your servers, checked against the provider's checksum on install.
          </p>
        </div>
        <TargetPicker targets={targets} value={target} onChange={setTarget} />
      </div>
      <div className="hdr">
        <MarketSearch category={category} />
        <Link to="/market/library" className="pbtn ol">
          <Icon name="lib" size={14} /> My library
        </Link>
        <Link to="/market/c/preset" className="pbtn ol">
          Server presets
        </Link>
        <Link to="/market/collections" className="pbtn ol">
          Collections
        </Link>
      </div>
      <CategoryNav categories={list} current={null} />
      <p className="cap">
        Showing {list.find((c) => c.id === category)?.label.toLowerCase() ?? category}
        {target ? ` for ${target.instanceName ?? target.serverName}` : ''}.{' '}
        {category === natural ? null : (
          <button
            type="button"
            className="mk-link"
            onClick={() => setParams(setParam('category', null), { replace: true })}
          >
            Back to what fits your server
          </button>
        )}
      </p>
      {home.isPending ? (
        <Loading>
          <Skeleton h={220} r={14} />
        </Loading>
      ) : home.error ? (
        <ErrorState error={home.error} onRetry={() => home.refetch()} />
      ) : !home.data?.some((s) => s.items.length) ? (
        <EmptyState>Nothing to show here right now.</EmptyState>
      ) : (
        home.data
          .filter((s) => s.items.length)
          .map((s) => (
            <Rail
              key={s.id}
              title={s.title}
              more={
                s.id === 'featured'
                  ? undefined
                  : {
                      to: `/market/c/${category}?sort=${s.id === 'trending' ? 'follows' : s.id === 'popular' ? 'downloads' : s.id === 'new' ? 'newest' : 'updated'}`,
                    }
              }
            >
              <CardGrid>
                {s.items.slice(0, 8).map((h) => (
                  <ListingCard
                    key={`${h.provider ?? 'modrinth'}:${h.project_id}`}
                    item={h}
                    provider={h.provider ?? 'modrinth'}
                    category={h.category ?? category}
                    compat={hitCompat(h.category ?? category, h, target)}
                  />
                ))}
              </CardGrid>
            </Rail>
          ))
      )}
    </div>
  );
}
