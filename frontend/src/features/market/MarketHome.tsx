import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { Loading, Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { type CategoryId, getHome, isCategory } from '@/lib/marketCatalog';
import { hitCompat } from './compat';
import { CardGrid, ListingCard, Rail, setParam } from './components';
import { categoriesQuery, useMarketShell } from './MarketLayout';
import { MarketPage } from './MarketPage';

/**
 * Marketplace home content (`/market`, MARKETPLACE_PLAN.md §6): the Featured / Trending / Popular / New / Updated
 * rails from extension v0.6, inside the shared `MarketLayout` frame. With an older extension (categories route 404)
 * it shows the v0.5 add-on browser instead, so nothing breaks before the extension is updated.
 */
export function MarketHome() {
  const [params, setParams] = useSearchParams();
  const cats = useQuery(categoriesQuery);
  const { target, categories: list, natural } = useMarketShell();
  const raw = params.get('category') ?? undefined;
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
    <>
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
    </>
  );
}
