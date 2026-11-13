import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router';
import { Icon } from '@/components/ui/Icon';
import { Select } from '@/components/ui/Select';
import { Loading, Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { getProviders, HANGAR_PLATFORMS, type ProviderId } from '@/lib/market';
import {
  CATEGORY_FALLBACK,
  isCategory,
  isProvider,
  SORTS,
  type SortId,
  searchCatalog,
} from '@/lib/marketCatalog';
import { hitCompat, loadersFor, softwareName } from './compat';
import { CardGrid, ListingCard, PROVIDER_NAME, setParam } from './components';
import { CategoryNav, categoriesQuery } from './MarketHome';
import { PresetsBrowse } from './presets/PresetCards';
import { TargetPicker, useSelectedTarget, useTargets } from './targets';

const MOD_LOADERS = ['fabric', 'quilt', 'forge', 'neoforge'];

/**
 * Category browse (`/market/c/:category`): provider, sort, Minecraft version and loader filters, results as cards
 * with a compatibility badge for the selected install target. "Only compatible" (default on) derives the loader
 * and version filters from the target, so irrelevant content isn't shown (MARKETPLACE_PLAN.md §3, §7).
 */
export function CategoryPage() {
  const { category: raw } = useParams();
  const [params, setParams] = useSearchParams();
  const cats = useQuery(categoriesQuery);
  const providersQ = useQuery({
    queryKey: ['h0rizon', 'market', 'providers'],
    queryFn: ({ signal }) => getProviders(signal).catch(() => null),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const { targets, pending: targetsPending } = useTargets();
  const [target, setTarget] = useSelectedTarget(targets, params.get('server'));
  const list = cats.data ?? CATEGORY_FALLBACK;
  const cat = list.find((c) => c.id === raw);

  const enabled = new Set((providersQ.data ?? []).filter((p) => p.enabled).map((p) => p.id));
  const providers = (cat?.providers ?? []).filter(
    (p) => p !== ('local' as ProviderId) && (enabled.size === 0 || enabled.has(p)),
  );
  const wanted = params.get('provider') ?? undefined;
  const provider: ProviderId | null =
    isProvider(wanted) && providers.includes(wanted) ? wanted : (providers[0] ?? null);
  const sort = (SORTS.find((s) => s.id === params.get('sort'))?.id ?? 'relevance') as SortId;
  const q = params.get('q') ?? '';
  const onlyCompat = params.get('all') !== '1';
  const [text, setText] = useState(q);
  useEffect(() => setText(q), [q]);
  useEffect(() => {
    const t = setTimeout(() => {
      if (text !== q) setParams(setParam('q', text || null), { replace: true });
    }, 350);
    return () => clearTimeout(t);
  }, [text, q, setParams]);

  const [manualVersion, setManualVersion] = useState('');
  const [manualLoader, setManualLoader] = useState('fabric');
  const [platform, setPlatform] = useState('paper');
  const category = isCategory(raw) ? raw : 'plugin';
  const targetLoaders = target ? loadersFor(category, target.software) : null;
  const loaders = useMemo(() => {
    if (provider === 'hangar') return [onlyCompat && target?.software === 'velocity' ? 'velocity' : platform];
    if (onlyCompat && targetLoaders?.length)
      return targetLoaders.filter((l) => l !== 'bukkit' || category === 'plugin');
    if (category === 'mod' || category === 'modpack') return [manualLoader];
    return [];
  }, [provider, onlyCompat, target, platform, targetLoaders, category, manualLoader]);
  const gameVersion = onlyCompat && target?.version ? target.version : manualVersion;

  const results = useInfiniteQuery({
    queryKey: ['market', 'search', provider, category, q, loaders, gameVersion, sort],
    initialPageParam: 0,
    queryFn: async ({ signal, pageParam }) => {
      const r = await searchCatalog(
        provider as ProviderId,
        { category, q, loaders, gameVersion, sort, offset: pageParam },
        signal,
      );
      if (!r) throw new Error('This search needs the marketplace update (extension v0.6).');
      return r;
    },
    getNextPageParam: (last) =>
      last.offset + last.hits.length < last.total_hits ? last.offset + last.hits.length : undefined,
    // wait for the targets, so the first request already carries the target's filters
    enabled: !!provider && !!cat && !targetsPending,
    staleTime: 60_000,
  });

  if (cats.isPending)
    return (
      <Loading>
        <Skeleton h={300} r={14} />
      </Loading>
    );
  if (!cat) return <Navigate to="/market" replace />;
  if (cat.id === 'preset') {
    // presets have their own catalog (extension v0.8); `create=1` comes from Instances → New instance → From a preset
    const pass = new URLSearchParams();
    if (params.get('server')) pass.set('server', params.get('server') as string);
    if (params.get('create')) pass.set('mode', 'create');
    return (
      <div className="mk">
        <div className="hdr">
          <div>
            <h2>{cat.label}</h2>
            <p className="mute">{cat.description}</p>
          </div>
          <Link to="/market/publish" className="pbtn ol">
            Share your preset
          </Link>
          <TargetPicker targets={targets} value={target} onChange={setTarget} />
        </div>
        <CategoryNav categories={list} current={cat.id} />
        <PresetsBrowse target={target} extra={pass.toString() || undefined} />
      </div>
    );
  }
  const set = (k: string, v: string | null) => setParams(setParam(k, v), { replace: true });
  const hits = results.data?.pages.flatMap((p) => p.hits) ?? [];
  const blocked = onlyCompat && target && targetLoaders !== null && targetLoaders.length === 0;

  return (
    <div className="mk">
      <div className="hdr">
        <div>
          <h2>{cat.label}</h2>
          <p className="mute">{cat.description}</p>
        </div>
        <TargetPicker targets={targets} value={target} onChange={setTarget} />
      </div>
      <CategoryNav categories={list} current={cat.id} />
      <div className="hdr mk-filters">
        {providers.length > 1 ? (
          <div className="seg" role="group" aria-label="Source">
            {providers.map((p) => (
              <button
                key={p}
                type="button"
                className={p === provider ? 'on' : undefined}
                aria-pressed={p === provider}
                onClick={() => set('provider', p)}
              >
                {PROVIDER_NAME[p]}
              </button>
            ))}
          </div>
        ) : null}
        <label className="spill grow">
          <Icon name="search" size={14} />
          <input
            aria-label={`Search ${cat.label.toLowerCase()}`}
            placeholder={`Search ${cat.label.toLowerCase()}`}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <Select
          aria-label="Sort"
          value={sort}
          onChange={(v) => set('sort', v === 'relevance' ? null : v)}
          options={SORTS.map((s) => ({ value: s.id, label: s.label }))}
        />
      </div>
      <div className="hdr mk-filters">
        {target ? (
          <label className="mk-check">
            <input
              type="checkbox"
              checked={onlyCompat}
              onChange={(e) => set('all', e.target.checked ? null : '1')}
            />
            <span>
              Only what works on {target.instanceName ?? target.serverName}
              {target.software
                ? ` (${softwareName(target.software)}${target.version ? ` ${target.version}` : ''})`
                : ''}
            </span>
          </label>
        ) : null}
        {!onlyCompat || !target?.version ? (
          <label className="spill" style={{ width: 170 }}>
            <input
              aria-label="Minecraft version"
              placeholder="MC version, e.g. 1.21.4"
              value={manualVersion}
              onChange={(e) => setManualVersion(e.target.value.replace(/[^0-9a-z.-]/gi, ''))}
            />
          </label>
        ) : null}
        {provider === 'hangar' && !(onlyCompat && target?.software === 'velocity') ? (
          <Select
            aria-label="Platform"
            value={platform}
            onChange={setPlatform}
            options={HANGAR_PLATFORMS.map((x) => ({ value: x.value, label: x.label }))}
          />
        ) : null}
        {(category === 'mod' || category === 'modpack') &&
        provider !== 'hangar' &&
        !(onlyCompat && targetLoaders?.length) ? (
          <Select
            aria-label="Mod loader"
            value={manualLoader}
            onChange={setManualLoader}
            options={MOD_LOADERS.map((l) => ({ value: l, label: softwareName(l) }))}
          />
        ) : null}
      </div>
      {!provider ? (
        <EmptyState>No source offers {cat.label.toLowerCase()} on this panel yet.</EmptyState>
      ) : blocked ? (
        <EmptyState
          action={
            <button type="button" className="pbtn ol" onClick={() => set('all', '1')}>
              Show everything
            </button>
          }
        >
          {target?.instanceName ?? target?.serverName} runs {softwareName(target?.software)}, which can't load{' '}
          {cat.label.toLowerCase()}.
        </EmptyState>
      ) : results.isPending ? (
        <Loading>
          <Skeleton h={240} r={14} />
        </Loading>
      ) : results.error ? (
        <ErrorState error={results.error} onRetry={() => results.refetch()} />
      ) : !hits.length ? (
        <EmptyState>
          No {cat.label.toLowerCase()} found{q ? ` for “${q}”` : ''}.
        </EmptyState>
      ) : (
        <>
          <CardGrid>
            {hits.map((h) => (
              <ListingCard
                key={h.project_id}
                item={h}
                provider={provider}
                category={cat.id}
                compat={onlyCompat ? undefined : hitCompat(cat.id, h, target)}
              />
            ))}
          </CardGrid>
          {results.hasNextPage ? (
            <div style={{ display: 'flex', justifyContent: 'center' }}>
              <button
                type="button"
                className="pbtn ol"
                disabled={results.isFetchingNextPage}
                onClick={() => void results.fetchNextPage()}
              >
                {results.isFetchingNextPage ? 'Loading…' : 'Load more'}
              </button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
