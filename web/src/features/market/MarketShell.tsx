// The marketplace's own frame (owner 2026-11-17: on a plugin/mod/preset page the bar with Marketplace, Search,
// Install into, My library and Publish preset stays). A layout route around /market, item and creator pages: the
// bar and category pills stay mounted, only the content under them changes (with the page fade).

import { softwareLogo } from '@h0/core/logos';
import type { CategoryId, Listing } from '@h0/core/marketCatalog';
import {
  catalogProviders,
  compactNumber,
  getCatalogRegistry,
  httpsOnly,
  searchCatalog,
} from '@h0/core/marketCatalog';
import { softwareName } from '@h0/core/marketCompat';
import { fuse, PLATFORM } from '@h0/core/marketFuse';
import { listPresets } from '@h0/core/marketPresets';
import { can } from '@h0/core/permissions';
import { searchSpigot, toListing } from '@h0/core/spiget';
import { Icon, type IconName } from '@h0/ds';
import { useQueries, useQuery } from '@tanstack/react-query';
import { Outlet, useLocation, useNavigate, useSearch } from '@tanstack/react-router';
import { useEffect, useId, useRef, useState } from 'react';
import { useAccount, useServers } from '@/api/queries';
import { InDock } from '@/shell/dockSlot';
import { itemRouteId, KIND_LOOK, MarketImage } from './Fused';
import { InstallJobs } from './InstallJobs';
import { useMarketCopy } from './i18n';
import './market.css';
import './social.css';
import { ForPicker } from './ForPicker';
import { PublishWizard } from './PublishWizard';
import { useMarketTarget } from './target';

const RECENT_KEY = 'h0:market:recent';
const QUICK_JUMPS: { label: string; sub: string; category: CategoryId; loader?: string; icon: IconName }[] = [
  { label: 'Paper plugins', sub: 'Server software', category: 'plugin', loader: 'paper', icon: 'plug' },
  { label: 'Purpur plugins', sub: 'Server software', category: 'plugin', loader: 'purpur', icon: 'plug' },
  { label: 'Folia plugins', sub: 'Server software', category: 'plugin', loader: 'folia', icon: 'plug' },
  { label: 'Fabric mods', sub: 'Mod loader', category: 'mod', loader: 'fabric', icon: 'box' },
  { label: 'NeoForge mods', sub: 'Mod loader', category: 'mod', loader: 'neoforge', icon: 'box' },
  { label: 'Forge mods', sub: 'Mod loader', category: 'mod', loader: 'forge', icon: 'box' },
  { label: 'Velocity proxies', sub: 'Proxy', category: 'plugin', loader: 'velocity', icon: 'plug' },
  { label: 'Modpacks', sub: 'Category', category: 'modpack', icon: 'archive' },
  { label: 'Data packs', sub: 'Category', category: 'datapack', icon: 'file' },
  { label: 'Server presets', sub: 'Category', category: 'preset', icon: 'layers' },
];

function readRecent(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string').slice(0, 4) : [];
  } catch {
    return [];
  }
}

function saveRecent(term: string): string[] {
  const clean = term.trim();
  if (!clean) return readRecent();
  const next = [clean, ...readRecent().filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(0, 4);
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // ignore quota/private mode errors
  }
  return next;
}

export const CATS: { id: CategoryId | 'discover'; label: string; icon: IconName; soon?: boolean }[] = [
  { id: 'discover', label: 'Discover', icon: 'spark' },
  { id: 'plugin', label: 'Plugins', icon: 'plug' },
  { id: 'mod', label: 'Mods', icon: 'box' },
  { id: 'modpack', label: 'Modpacks', icon: 'archive' },
  { id: 'datapack', label: 'Data packs', icon: 'file' },
  { id: 'resourcepack', label: 'Resource packs', icon: 'star' },
  { id: 'preset', label: 'Presets', icon: 'layers' },
  { id: 'world', label: 'Worlds', icon: 'globe' },
];
export const TYPE: Record<string, string> = {
  plugin: 'Plugin',
  mod: 'Mod',
  modpack: 'Modpack',
  datapack: 'Datapack',
  resourcepack: 'Resource pack',
  world: 'World',
};
type Search = { category?: string; q?: string };
const COUNTED = CATS.filter((c) => c.id !== 'discover');

/**
 * Whether the panel can list worlds: the extension's categories name a provider for `world` only when CurseForge (its
 * one world catalog) has an API key (extension routes/client.rs categories). Until then the pill stays "soon", as in
 * the preview.
 */
export function useWorldsOn() {
  const cats = useQuery({
    queryKey: ['market', 'categories'],
    queryFn: ({ signal }) => getCatalogRegistry(signal),
    select: (registry) => registry?.categories ?? null,
    staleTime: 600_000,
    retry: false,
  });
  return !!cats.data?.find((c) => c.id === 'world')?.providers.length;
}

/** A pill that can't be opened yet (Worlds without a CurseForge key). */
export const isSoon = (id: string, worlds: boolean) =>
  id === 'world' ? !worlds : !!CATS.find((c) => c.id === id)?.soon;

/** Only show a count when the catalog has one source or a preset total. Merged catalogs have no unique total. */
export function useCatCounts(enabled = true) {
  const categories = useQuery({
    queryKey: ['market', 'categories'],
    queryFn: ({ signal }) => getCatalogRegistry(signal),
    select: (registry) => registry?.categories ?? null,
    staleTime: 600_000,
    retry: false,
  });
  const counts = useQueries({
    queries: COUNTED.map((c) => {
      const providers = categories.data?.find((category) => category.id === c.id)?.providers ?? [];
      const provider = c.id === 'plugin' || providers.length !== 1 ? undefined : providers[0];
      return {
        queryKey: ['market', 'count', c.id, provider],
        queryFn: async ({ signal }: { signal: AbortSignal }) =>
          c.id === 'preset'
            ? ((await listPresets({}))?.total ?? null)
            : provider
              ? ((await searchCatalog(provider, { category: c.id as CategoryId, q: '', offset: 0 }, signal))
                  ?.total_hits ?? null)
              : null,
        enabled: enabled && (c.id === 'preset' || !!provider),
        staleTime: 3_600_000,
        retry: false,
      };
    }),
  });
  return (id: string) => {
    const n = counts[COUNTED.findIndex((c) => c.id === id)]?.data;
    return typeof n === 'number' ? compactNumber(n) : null;
  };
}

export function MarketShell() {
  const copy = useMarketCopy();
  const listId = useId();
  const loc = useLocation();
  const search = useSearch({ strict: false }) as Search;
  const navigate = useNavigate();
  const t = useMarketTarget();
  const accountId = useAccount().data?.uuid;
  const allServers = useServers().data ?? [];
  const target = t.target;
  const [pub, setPub] = useState(false);
  const home = loc.pathname === '/market';
  const worlds = useWorldsOn();
  // on an item page the pill of its category stays lit; the search box starts empty there
  const cat =
    search.category === 'all' || (home && !search.category && !!search.q)
      ? 'all'
      : ((CATS.find((c) => c.id === search.category && !isSoon(c.id, worlds))?.id ??
          (home ? 'discover' : null)) as CategoryId | 'discover' | 'all' | null);
  const countOf = useCatCounts(home);
  const [q, setQ] = useState(home ? (search.q ?? '') : '');
  const [dq, setDq] = useState('');
  const [suggOpen, setSuggOpen] = useState(false);
  const [suggIdx, setSuggIdx] = useState(-1);
  const [recent, setRecent] = useState<string[]>(() => (typeof window === 'undefined' ? [] : readRecent()));
  const box = useRef<HTMLInputElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the box follows the address when you navigate
  useEffect(() => setQ(home ? (search.q ?? '') : ''), [loc.pathname, search.category, search.q]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (
        e.key === '/' &&
        !e.defaultPrevented &&
        !/INPUT|TEXTAREA/.test(el.tagName) &&
        !el.isContentEditable &&
        !el.closest('[role=dialog],[role=menu]')
      ) {
        e.preventDefault();
        box.current?.focus();
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  const go = (category: string | undefined, query?: string, loader?: string) => {
    if (query?.trim()) setRecent(saveRecent(query));
    setSuggOpen(false);
    setSuggIdx(-1);
    void navigate({
      to: '/market',
      search: { category, q: query?.trim() || undefined, loader: loader || undefined } as never,
    });
  };
  // Debounced live dropdown preview (no instant page search — Enter submits to Browse)
  useEffect(() => {
    const clean = q.trim();
    if (!suggOpen || clean.length < 2) {
      setDq('');
      return;
    }
    const h = window.setTimeout(() => setDq(clean), 200);
    return () => window.clearTimeout(h);
  }, [q, suggOpen]);

  type LiveHit = {
    key: string;
    title: string;
    sub: string;
    icon?: string | null;
    cat: CategoryId;
    downloads: number;
    provider: string;
    routeId: string;
    presetQuery?: string;
  };
  const searchScope: CategoryId | 'all' = cat && cat !== 'discover' ? cat : 'all';
  const primaryKind = defaultKind(target?.software);
  const registry = useQuery({
    queryKey: ['market', 'categories'],
    queryFn: ({ signal }) => getCatalogRegistry(signal),
    staleTime: 600_000,
    retry: false,
  });
  const live = useQuery({
    queryKey: ['market', 'quick-search', searchScope, primaryKind, worlds, registry.data, dq],
    queryFn: async ({ signal }): Promise<{ hits: LiveHit[]; failed: string[] }> => {
      const toHit = (l: Listing, c: CategoryId): LiveHit => {
        const prov = l.provider ?? 'modrinth';
        return {
          key: `${prov}:${l.project_id}:${c}`,
          title: l.title,
          sub: l.author ? `${l.author}${l.description ? ` · ${l.description}` : ''}` : l.description || '',
          icon: httpsOnly(l.icon_url),
          cat: c,
          downloads: l.downloads || 0,
          provider: prov,
          routeId: itemRouteId(prov, l.project_id, l.slug),
        };
      };
      const secondaryKind: CategoryId = primaryKind === 'mod' ? 'plugin' : 'mod';
      const categories: CategoryId[] =
        searchScope === 'all'
          ? [
              primaryKind,
              secondaryKind,
              'modpack',
              'datapack',
              'resourcepack',
              ...(worlds ? ['world' as const] : []),
            ]
          : searchScope === 'preset'
            ? []
            : [searchScope];
      const failed = new Set<string>();
      const categoryLists = categories.map(async (category) => {
        const providers = catalogProviders(category, registry.data);
        const resultLists = await Promise.all(
          providers.map(async (provider): Promise<Listing[]> => {
            try {
              if (provider === 'spigot') {
                const result = await searchSpigot({ q: dq, sort: 'relevance', page: 0, size: 10 }, signal);
                return result.hits.map((r) => ({ ...toListing(r), category }));
              }
              const result = await searchCatalog(provider, { category, q: dq, sort: 'relevance' }, signal);
              if (!result) throw new Error('Catalog unavailable');
              return result.hits.map((l) => ({ ...l, provider, category }));
            } catch (error) {
              if (signal.aborted) throw error;
              failed.add(provider);
              return [];
            }
          }),
        );
        const hits = fuse(resultLists);
        // A preview ranks exact and prefix matches before the provider's general results.
        const needle = dq.toLowerCase();
        const relevance = (hit: Listing) =>
          hit.title.toLowerCase() === needle ? 2 : hit.title.toLowerCase().startsWith(needle) ? 1 : 0;
        return hits.sort((a, b) => relevance(b) - relevance(a)).map((l) => toHit(l, category));
      });
      const presetList =
        searchScope === 'all' || searchScope === 'preset'
          ? listPresets({ q: dq, limit: 8 })
              .then((result): LiveHit[] => {
                if (!result) throw new Error('Presets unavailable');
                return result.presets.map((p) => ({
                  key: `preset:${p.id}`,
                  title: p.name,
                  sub: p.summary || p.publisher.name,
                  icon: httpsOnly(p.cover_url),
                  cat: 'preset',
                  downloads: p.downloads ?? 0,
                  provider: 'local',
                  routeId: p.slug,
                  presetQuery: p.slug,
                }));
              })
              .catch((): LiveHit[] => {
                failed.add('local');
                return [];
              })
          : Promise.resolve([]);
      const lists = await Promise.all([...categoryLists, presetList]);
      const seen = new Set<string>();
      const hits: LiveHit[] = [];
      for (let index = 0; index < 8 && hits.length < 8; index++) {
        for (const list of lists) {
          const hit = list[index];
          if (!hit || seen.has(hit.key)) continue;
          seen.add(hit.key);
          hits.push(hit);
          if (hits.length === 8) break;
        }
      }
      return { hits, failed: [...failed] };
    },
    enabled: suggOpen && dq.length >= 2 && !registry.isPending,
    staleTime: 60_000,
    retry: false,
  });

  const browse = cat && cat !== 'discover' && cat !== 'preset' && cat !== 'all' ? cat : null;
  const browseCount = browse ? countOf(browse) : null;
  const browseType = browse ? (TYPE[browse] ?? 'item').toLowerCase() : 'item';
  const browsePlaceholder = `Search ${browseCount ? `${browseCount} ` : ''}${browseType}${browseCount === '1' ? '' : 's'}`;
  const profPage = loc.pathname === '/market/profile';
  const colls =
    loc.pathname === '/market/collections' ||
    loc.pathname.startsWith('/market/collections/') ||
    loc.pathname === '/market/watching';
  const tab =
    loc.pathname === '/market/library'
      ? 'library'
      : profPage
        ? 'profile'
        : colls
          ? 'collections'
          : home && cat && cat !== 'discover'
            ? 'browse'
            : home
              ? 'discover'
              : null;
  const needle = q.trim().toLowerCase();
  const typing = needle.length >= 2;
  const matchedRecent = needle ? recent.filter((x) => x.toLowerCase().includes(needle)) : recent;
  const matchedJumps = needle
    ? QUICK_JUMPS.filter((j) => j.label.toLowerCase().includes(needle) || j.loader?.includes(needle)).slice(
        0,
        5,
      )
    : QUICK_JUMPS.slice(0, 5);
  const liveHits = typing && dq === q.trim() ? (live.data?.hits ?? []) : [];
  const failedQuickSources = dq === q.trim() ? (live.data?.failed ?? []) : [];
  type SuggItem =
    | { kind: 'hit'; hit: LiveHit }
    | { kind: 'submit'; query: string }
    | { kind: 'recent'; term: string }
    | { kind: 'jump'; jump: (typeof QUICK_JUMPS)[number] };
  const suggItems: SuggItem[] = typing
    ? [
        ...liveHits.map((hit) => ({ kind: 'hit' as const, hit })),
        { kind: 'submit' as const, query: q.trim() },
      ]
    : [
        ...matchedRecent.map((term) => ({ kind: 'recent' as const, term })),
        ...matchedJumps.map((jump) => ({ kind: 'jump' as const, jump })),
      ];
  const browseTargetCat: CategoryId | 'all' = cat && cat !== 'discover' ? cat : 'all';
  const showSuggestions = suggOpen && (suggItems.length > 0 || typing);
  const activeOption = showSuggestions && suggItems[suggIdx] ? `${listId}-${suggIdx}` : undefined;
  const pickSugg = (it: SuggItem) => {
    if (it.kind === 'hit') {
      if (q.trim()) setRecent(saveRecent(q));
      setSuggOpen(false);
      setSuggIdx(-1);
      if (it.hit.presetQuery) {
        void navigate({ to: '/market/presets/$slug', params: { slug: it.hit.routeId } });
        return;
      }
      void navigate({
        to: '/market/$provider/$id',
        params: { provider: it.hit.provider, id: it.hit.routeId },
        search: { category: it.hit.cat } as never,
      });
    } else if (it.kind === 'submit') {
      go(browseTargetCat, it.query);
    } else if (it.kind === 'recent') {
      setQ(it.term);
      go(browseTargetCat, it.term);
    } else {
      setQ('');
      go(it.jump.category, undefined, it.jump.loader);
    }
  };
  return (
    <div className="mk3 h0-mkshell mkf mf-shell">
      {/* Variant 9 (owner 2026-11-28): this bar is the shell's tab bar on Marketplace pages (shell/dockSlot);
          "Console + Storefront" (owner 2026-11-29, D-046): title, tabs, one search, For <server> */}
      <InDock>
        <div className="h0-mkbar">
          <div className="mkf mf-bar">
            <h1>{copy('Marketplace', 'חנות התוספים')}</h1>
            <nav className="mf-tabs" aria-label={copy('Marketplace', 'חנות התוספים')}>
              <button
                type="button"
                className="mf-tab"
                aria-current={tab === 'discover' ? 'page' : undefined}
                onClick={() => {
                  setQ('');
                  go(undefined);
                }}
              >
                {copy('Discover', 'גילוי')}
              </button>
              <button
                type="button"
                className="mf-tab"
                aria-current={tab === 'browse' ? 'page' : undefined}
                onClick={() => go(cat && cat !== 'discover' ? cat : defaultKind(target?.software))}
              >
                {copy('Browse', 'עיון')}
              </button>
              <button
                type="button"
                className="mf-tab"
                aria-current={tab === 'collections' ? 'page' : undefined}
                onClick={() => void navigate({ to: '/market/collections' })}
              >
                {copy('Collections', 'אוספים')}
              </button>
              <button
                type="button"
                className="mf-tab"
                aria-current={tab === 'library' ? 'page' : undefined}
                onClick={() => void navigate({ to: '/market/library' })}
              >
                {copy('Installed', 'מותקנים')}
              </button>
              <button
                type="button"
                className="mf-tab"
                aria-current={tab === 'profile' ? 'page' : undefined}
                onClick={() => void navigate({ to: '/market/profile' })}
              >
                {copy('Profile', 'פרופיל')}
              </button>
            </nav>
            <form
              className="mf-search"
              role="search"
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  setSuggOpen(false);
                  setSuggIdx(-1);
                }
              }}
              onSubmit={(e) => {
                e.preventDefault();
                if (suggOpen && suggIdx >= 0 && suggItems[suggIdx]) {
                  pickSugg(suggItems[suggIdx]);
                  return;
                }
                go(
                  q.trim() ? browseTargetCat : cat && cat !== 'discover' && cat !== 'all' ? cat : primaryKind,
                  q,
                );
              }}
            >
              <Icon name="search" size={16} />
              <input
                ref={box}
                placeholder={
                  cat === 'preset'
                    ? copy('Search presets and bundles', 'חיפוש תבניות וחבילות')
                    : browse
                      ? copy(browsePlaceholder, 'חיפוש בקטגוריה')
                      : copy(
                          'Search plugins, mods, datapacks and presets',
                          'חיפוש תוספים, מודים, חבילות ותבניות',
                        )
                }
                aria-label={copy('Search the marketplace', 'חיפוש בחנות התוספים')}
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={showSuggestions}
                aria-controls={showSuggestions ? listId : undefined}
                aria-activedescendant={activeOption}
                value={q}
                onFocus={() => setSuggOpen(true)}
                onChange={(e) => {
                  setQ(e.target.value);
                  setSuggOpen(true);
                  setSuggIdx(-1);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && suggOpen) {
                    e.preventDefault();
                    setSuggOpen(false);
                    setSuggIdx(-1);
                    return;
                  }
                  if (!suggOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
                    e.preventDefault();
                    setSuggOpen(true);
                    return;
                  }
                  if (!suggItems.length) return;
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setSuggIdx((i) => (i + 1) % suggItems.length);
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setSuggIdx((i) => (i <= 0 ? suggItems.length - 1 : i - 1));
                  }
                }}
              />
              {q ? (
                <button
                  type="button"
                  className="mf-search-clr"
                  aria-label={copy('Clear search', 'ניקוי החיפוש')}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setQ('');
                    setDq('');
                    setSuggIdx(-1);
                    if (home && search.q) go(cat && cat !== 'discover' ? cat : undefined, '');
                    box.current?.focus();
                  }}
                >
                  <Icon name="x" size={13} />
                </button>
              ) : (
                <kbd>/</kbd>
              )}
              {showSuggestions ? (
                <div
                  id={listId}
                  className="mf-sugg"
                  role="listbox"
                  aria-label={copy('Search suggestions', 'הצעות חיפוש')}
                >
                  {typing ? (
                    <>
                      <div className="mf-sugg-h">
                        <span>
                          {searchScope === 'all'
                            ? copy('Most relevant', 'התוצאות הרלוונטיות ביותר')
                            : `Matching ${(TYPE[searchScope] ?? searchScope).toLowerCase()}s`}
                        </span>
                        {live.isFetching || dq !== q.trim() ? (
                          <span className="mf-sugg-st" role="status">
                            {copy('Searching…', 'מחפש…')}
                          </span>
                        ) : null}
                      </div>
                      {failedQuickSources.length ? (
                        <div className="mf-sugg-empty" role="status">
                          {copy('Some sources are unavailable', 'חלק מהמקורות אינם זמינים')}:{' '}
                          {failedQuickSources
                            .map((provider) =>
                              provider === 'local'
                                ? copy('Presets', 'תבניות')
                                : (PLATFORM[provider] ?? provider),
                            )
                            .join(', ')}
                        </div>
                      ) : null}
                      {!liveHits.length &&
                      !failedQuickSources.length &&
                      dq === q.trim() &&
                      !live.isFetching ? (
                        <div className="mf-sugg-empty">
                          {copy(
                            `No quick matches for “${q.trim()}”`,
                            `לא נמצאו תוצאות מהירות עבור “${q.trim()}”`,
                          )}
                        </div>
                      ) : null}
                      {suggItems.map((it, idx) => {
                        if (it.kind === 'hit') {
                          const h = it.hit;
                          const kindLabel = h.cat === 'preset' ? 'Preset' : (TYPE[h.cat] ?? h.cat);
                          return (
                            <button
                              key={h.key}
                              type="button"
                              role="option"
                              id={`${listId}-${idx}`}
                              tabIndex={-1}
                              aria-selected={suggIdx === idx}
                              className={`mf-sugg-r mf-sugg-hit${suggIdx === idx ? ' on' : ''}`}
                              onMouseDown={(e) => e.preventDefault()}
                              onMouseEnter={() => setSuggIdx(idx)}
                              onClick={() => pickSugg(it)}
                            >
                              <span className="mf-sugg-ico" aria-hidden="true">
                                {h.icon ? (
                                  <MarketImage
                                    src={h.icon}
                                    alt=""
                                    width={28}
                                    height={28}
                                    fallback={<Icon name={KIND_LOOK[h.cat]?.icon ?? 'plug'} size={14} />}
                                  />
                                ) : (
                                  <Icon name={KIND_LOOK[h.cat]?.icon ?? 'plug'} size={14} />
                                )}
                              </span>
                              <span className="mf-sugg-txt">
                                <span className="mf-sugg-top">
                                  <span className="lbl">{h.title}</span>
                                  {searchScope === 'all' ? (
                                    <span className="mf-sugg-tag">{kindLabel}</span>
                                  ) : null}
                                </span>
                                {h.sub ? <span className="mf-sugg-sub">{h.sub}</span> : null}
                              </span>
                              {h.downloads > 0 ? (
                                <small className="mf-sugg-dl">
                                  <Icon name="download" size={12} />
                                  {compactNumber(h.downloads)}
                                </small>
                              ) : null}
                            </button>
                          );
                        }
                        if (it.kind === 'submit') {
                          return (
                            <button
                              key="submit"
                              type="button"
                              role="option"
                              id={`${listId}-${idx}`}
                              tabIndex={-1}
                              aria-selected={suggIdx === idx}
                              className={`mf-sugg-r mf-sugg-all${suggIdx === idx ? ' on' : ''}`}
                              onMouseDown={(e) => e.preventDefault()}
                              onMouseEnter={() => setSuggIdx(idx)}
                              onClick={() => pickSugg(it)}
                            >
                              <Icon name="search" size={14} />
                              <span className="lbl">
                                Search{' '}
                                {searchScope === 'all'
                                  ? copy('all categories', 'בכל הקטגוריות')
                                  : `all ${(TYPE[searchScope] ?? searchScope).toLowerCase()}s`}{' '}
                                for <b>“{it.query}”</b>
                              </span>
                              <kbd>Enter</kbd>
                            </button>
                          );
                        }
                        return null;
                      })}
                    </>
                  ) : (
                    <>
                      {matchedRecent.length ? (
                        <div className="mf-sugg-h">
                          <span>{copy('Recent', 'חיפושים אחרונים')}</span>
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                              setRecent([]);
                              try {
                                window.localStorage.removeItem(RECENT_KEY);
                              } catch {
                                // ignore
                              }
                            }}
                          >
                            {copy('Clear', 'ניקוי')}
                          </button>
                        </div>
                      ) : null}
                      {suggItems.map((it, idx) => {
                        if (it.kind !== 'recent' && it.kind !== 'jump') return null;
                        const isFirstJump = it.kind === 'jump' && idx === matchedRecent.length;
                        const jLogo =
                          it.kind === 'jump' && it.jump.loader ? softwareLogo(it.jump.loader) : null;
                        return (
                          <div key={it.kind === 'recent' ? `r:${it.term}` : `j:${it.jump.label}`}>
                            {isFirstJump ? (
                              <div className="mf-sugg-h">
                                <span>{copy('Quick jump', 'מעבר מהיר')}</span>
                              </div>
                            ) : null}
                            <button
                              type="button"
                              role="option"
                              id={`${listId}-${idx}`}
                              tabIndex={-1}
                              aria-selected={suggIdx === idx}
                              className={`mf-sugg-r${suggIdx === idx ? ' on' : ''}`}
                              onMouseDown={(e) => e.preventDefault()}
                              onMouseEnter={() => setSuggIdx(idx)}
                              onClick={() => pickSugg(it)}
                            >
                              {it.kind === 'recent' ? (
                                <>
                                  <Icon name="clock" size={14} />
                                  <span className="lbl">{it.term}</span>
                                  <small>{copy('Search', 'חיפוש')}</small>
                                </>
                              ) : (
                                <>
                                  {jLogo ? (
                                    <img src={jLogo} alt="" width={16} height={16} />
                                  ) : (
                                    <Icon name={it.jump.icon} size={14} />
                                  )}
                                  <span className="lbl">{it.jump.label}</span>
                                  <small>{it.jump.sub}</small>
                                </>
                              )}
                            </button>
                          </div>
                        );
                      })}
                    </>
                  )}
                </div>
              ) : null}
            </form>
            <ForPicker t={t} onPublish={() => setPub(true)} />
            <InstallJobs
              allowedServers={allServers
                .filter((server) => can(server, 'files.read') && !server.is_suspended)
                .map((server) => server.uuid_short)}
              actionServers={t.servers.map((server) => server.uuid_short)}
              accountId={accountId}
            />
          </div>
        </div>
      </InDock>
      <PublishWizard
        open={pub}
        onClose={() => setPub(false)}
        source={
          target
            ? {
                server: target.server,
                serverName: target.serverName,
                instance: target.instance,
                software: target.software ? softwareName(target.software) : null,
                version: target.version,
              }
            : null
        }
      />
      {tab === 'browse' ? (
        <CatPills
          cat={cat}
          worlds={worlds}
          countOf={countOf}
          onPick={(id) => {
            go(id, search.q);
          }}
        />
      ) : null}
      <div key={loc.pathname} className="h0-mk-body h0-in-up">
        <Outlet />
      </div>
    </div>
  );
}

/** Browse opens on the kind that fits the server: mods on a mod loader, plugins otherwise. */
export const defaultKind = (software: string | null | undefined): CategoryId =>
  software && ['fabric', 'quilt', 'forge', 'neoforge'].includes(software) ? 'mod' : 'plugin';

/** The kind pills over Browse (Plugins, Mods … Worlds) with their counts. */
function CatPills({
  cat,
  worlds,
  countOf,
  onPick,
}: {
  cat: string | null;
  worlds: boolean;
  countOf: (id: string) => string | null;
  onPick: (id: string) => void;
}) {
  const copy = useMarketCopy();
  const labels: Record<string, string> = {
    plugin: 'תוספים',
    mod: 'מודים',
    modpack: 'חבילות מודים',
    datapack: 'חבילות נתונים',
    resourcepack: 'חבילות משאבים',
    preset: 'תבניות',
    world: 'עולמות',
  };
  return (
    <nav className="mf-kinds" aria-label={copy('Kinds', 'סוגים')}>
      <button type="button" className="mf-kind" aria-pressed={cat === 'all'} onClick={() => onPick('all')}>
        {copy('All categories', 'כל הקטגוריות')}
      </button>
      {CATS.filter((c) => c.id !== 'discover').map((c) => (
        <button
          key={c.id}
          type="button"
          className="mf-kind"
          aria-pressed={cat === c.id}
          disabled={isSoon(c.id, worlds)}
          onClick={() => onPick(c.id)}
        >
          <Icon name={c.icon} size={16} />
          {copy(c.label, labels[c.id] ?? c.label)}
          {isSoon(c.id, worlds) ? (
            <small>{copy('soon', 'בקרוב')}</small>
          ) : countOf(c.id) ? (
            <small>{countOf(c.id)}</small>
          ) : null}
        </button>
      ))}
    </nav>
  );
}
