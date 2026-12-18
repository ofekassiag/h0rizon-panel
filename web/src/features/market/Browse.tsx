// Marketplace Browse tab, the "console" of tools/prototypes/market/fused.html (D-046): facet boxes on the left
// (Views, Server software, Source, Category with include/exclude, Game version), a filter bar (Add filter with
// field/operator/value, removable chips, AND/OR), a table or card grid with columns you pick, density, row
// checkboxes with a bulk bar (Compare, Install one by one), expandable rows and keyboard shortcuts.
// Data: the extension's catalog search per source (@h0/core/marketCatalog), SpigotMC through Spiget, merged with
// marketFuse. Styles in browse.css.

import { platformLogo, softwareLogo } from '@h0/core/logos';
import type { ProviderId } from '@h0/core/market';
import {
  type BrowseSearch,
  listingKey,
  loadBrowseWindow,
  matchesBrowseGenre,
  sortBrowse,
} from '@h0/core/marketBrowse';
import {
  type CategoryId,
  catalogProviders,
  compactNumber,
  getCatalogRegistry,
  type Listing,
  SORTS,
  type SortId,
  searchCatalog,
} from '@h0/core/marketCatalog';
import { loadersFor, type QuickCompat, softwareName } from '@h0/core/marketCompat';
import { getInstalled } from '@h0/core/marketEngine';
import { asFused, type Fused, PLATFORM } from '@h0/core/marketFuse';
import { type Social, watch } from '@h0/core/marketSocial';
import { getSpigotAuthor, searchSpigot, toListing } from '@h0/core/spiget';
import { ago } from '@h0/core/time';
import { Icon, type IconName, Menu, Popover, Select, Skeleton, toast } from '@h0/ds';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { Fragment, type ReactNode, useEffect, useRef, useState } from 'react';
import { useMcVersions } from '@/features/instances/mcjarsQueries';
import { BadgeTags } from './Badges';
import { compat } from './checked';
import { cmpMc, ItemIcon, itemRouteId, KIND_LOOK, loadersOf, Mosaic, mcRange, Verdict } from './Fused';
import { useMarketCopy } from './i18n';
import { JarStack, jarCategoryOf } from './JarStack';
import { TYPE } from './MarketShell';
import { SavePop, VoteWidget, WatchStar } from './SocialParts';
import { keyOf, socialKey, useSocialBatch, useWatches, watchesKey } from './social';
import type { useMarketTarget } from './target';
import './browse.css';

type T = ReturnType<typeof useMarketTarget>['target'];
type Act = (l: Listing, c: CategoryId) => void;

const PER = 20;
/** Hangar's platform names (it has no Purpur/Spigot/Folia tags). */
const HANGAR_LOADERS = ['paper', 'velocity', 'waterfall'];
const MOD_ALL = ['fabric', 'forge', 'neoforge', 'quilt'];
const SOURCES = ['modrinth', 'hangar', 'spigot', 'curseforge', 'ftb', 'atlauncher'] as const;
const ALL_CATEGORIES: CategoryId[] = ['plugin', 'mod', 'modpack', 'datapack', 'resourcepack', 'world'];
const WINDOW_PAGES = 2;
const MAX_WINDOW_PAGES = 451; // extension's documented maximum offset is 9,000
const kindOf = (l: Listing, fallback: CategoryId | 'all'): CategoryId =>
  l.category ?? (fallback === 'all' ? 'plugin' : fallback);
const DAY = 86_400_000;

/** Icons for the CATEGORY (genre) rows; ids come from the extension's `categories` (v1.3). */
const GENRE_ICON: Record<string, string> = {
  admin: 'gear',
  management: 'gear',
  economy: 'store',
  chat: 'at',
  social: 'at',
  world: 'globe',
  worldgen: 'globe',
  games: 'spark',
  minigame: 'spark',
  protection: 'shield',
  gameplay: 'play',
  'game-mechanics': 'play',
  roleplay: 'users',
  multiplayer: 'users',
  devtools: 'bolt',
  library: 'lib',
  technology: 'bolt',
  optimization: 'gauge',
  lightweight: 'gauge',
  adventure: 'map',
  quests: 'map',
  storage: 'archive',
  decoration: 'home',
  magic: 'star',
};

const FALLBACK_MC = [
  '1.21.10',
  '1.21.8',
  '1.21.4',
  '1.21.1',
  '1.20.6',
  '1.20.4',
  '1.20.1',
  '1.19.4',
  '1.18.2',
  '1.16.5',
  '1.12.2',
  '1.8.9',
];

/** The prototype's glyphs the design system has no icon for (same path data as fused.html). */
const GLYPH = {
  filter: <path d="M3 5h18l-7 8v6l-4 2v-8z" />,
  grid: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
    </>
  ),
  columns: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16M15 4v16" />
    </>
  ),
  ban: (
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="m4.9 4.9 14.2 14.2" />
    </>
  ),
  compare: <path d="M8 3v18M16 3v18m-12-14 4-4 4 4M12 17l4 4 4-4" />,
  chevU: <path d="m18 15-6-6-6 6" />,
  chevD: <path d="m6 9 6 6 6-6" />,
  chevR: <path d="m9 18 6-6-6-6" />,
  chevL: <path d="m15 18-6-6 6-6" />,
  star: <path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
};
function G({ n, size = 16, fill }: { n: keyof typeof GLYPH; size?: number; fill?: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={fill ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {GLYPH[n]}
    </svg>
  );
}

/* ── Add filter: fields, operators, presets (fused.html FIELDS, with the data the catalog has) ── */
type FieldId = 'dl' | 'votes' | 'upd' | 'name';
type Op = '≥' | '≤' | 'within' | 'older than' | 'contains';
interface Filter {
  id: number;
  f: FieldId;
  o: Op;
  v: number | string;
}
interface Row {
  l: Fused;
  author: string;
  /** up minus down votes, when the panel serves votes */
  votes?: number | null;
}
const daysAgo = (iso?: string | null) =>
  iso ? Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / DAY)) : Number.POSITIVE_INFINITY;
const FIELDS: Record<
  FieldId,
  {
    label: string;
    ops: Op[];
    num: boolean;
    get: (r: Row) => number | string | null;
    show: (v: number | string) => string;
    presets: number[];
  }
> = {
  dl: {
    label: 'Downloads',
    ops: ['≥', '≤'],
    num: true,
    get: (r) => r.l.downloads ?? null,
    show: (v) => compactNumber(Number(v)),
    presets: [1e5, 1e6, 1e7],
  },
  votes: {
    label: 'Votes',
    ops: ['≥', '≤'],
    num: true,
    get: (r) => r.votes ?? null,
    show: (v) => compactNumber(Number(v)),
    presets: [10, 100, 1000],
  },
  upd: {
    label: 'Updated',
    ops: ['within', 'older than'],
    num: true,
    get: (r) => (r.l.date_modified ? daysAgo(r.l.date_modified) : null),
    show: (v) => `${v} days`,
    presets: [7, 30, 180],
  },
  name: {
    label: 'Name or author',
    ops: ['contains'],
    num: false,
    get: (r) => `${r.l.title} ${r.author}`.toLowerCase(),
    show: (v) => `“${v}”`,
    presets: [],
  },
};
export function passFilter(r: Row, f: Filter): boolean {
  const x = FIELDS[f.f].get(r);
  if (x === null) return false;
  if (f.o === '≥') return Number(x) >= Number(f.v);
  if (f.o === '≤' || f.o === 'within') return Number(x) <= Number(f.v);
  if (f.o === 'older than') return Number(x) > Number(f.v);
  if (f.o === 'contains') return String(x).includes(String(f.v).toLowerCase());
  return true;
}

/* ── Columns ── */
type ColId = 'verdict' | 'jars' | 'mc' | 'dl' | 'votes' | 'upd' | 'license' | 'src';
const COLS: Record<ColId, string> = {
  verdict: 'Verdict',
  jars: 'Runs on',
  mc: 'Minecraft',
  dl: 'Downloads',
  votes: 'Votes',
  upd: 'Updated',
  license: 'License',
  src: 'Source',
};
const COL_IDS = Object.keys(COLS) as ColId[];
// votes-only defaults (no rating system; Updated is one press away under Columns)
const DEFAULT_COLS: ColId[] = ['verdict', 'jars', 'mc', 'dl', 'votes'];
const RIGHT = new Set<ColId>(['dl']);
/** Columns whose header sorts the search (the sources sort by these only). */
const HEAD_SORT: Partial<Record<ColId, SortId>> = { dl: 'downloads', upd: 'updated' };

type ViewId = 'all' | 'works' | 'installed' | 'watch' | 'fresh';
const VIEWS: { id: ViewId; label: string; icon: ReactNode }[] = [
  { id: 'all', label: 'Everything', icon: <G n="grid" size={14} /> },
  { id: 'works', label: 'Works on my server', icon: <Icon name="check" size={14} /> },
  { id: 'installed', label: 'Installed here', icon: <Icon name="box" size={14} /> },
  { id: 'watch', label: 'Watchlist', icon: <G n="star" size={14} /> },
  { id: 'fresh', label: 'Updated this week', icon: <G n="clock" size={14} /> },
];

/* ── Settings kept per browser (a convenience only) ── */
const PREFS = 'h0.market.browse';
interface Prefs {
  cols: ColId[];
  density: 'normal' | 'compact';
  layout: 'table' | 'cards';
}
function loadPrefs(): Prefs {
  const d: Prefs = { cols: DEFAULT_COLS, density: 'normal', layout: 'table' };
  try {
    const p = JSON.parse(localStorage.getItem(PREFS) ?? 'null') as Partial<Prefs> | null;
    if (!p) return d;
    return {
      cols: Array.isArray(p.cols) ? p.cols.filter((c): c is ColId => c in COLS) : d.cols,
      density: p.density === 'compact' ? 'compact' : 'normal',
      layout: p.layout === 'cards' ? 'cards' : 'table',
    };
  } catch {
    return d;
  }
}
function savePrefs(p: Prefs) {
  try {
    localStorage.setItem(PREFS, JSON.stringify(p));
  } catch {
    /* private window: keep it for this visit only */
  }
}

/** The row's action: Install, Set up or View (SpigotMC-hosted elsewhere); nothing when it can't run here. */
function ActBtn({
  v,
  onClick,
  label,
  external,
}: {
  v: QuickCompat;
  onClick: () => void;
  label: string;
  external?: boolean;
}) {
  const copy = useMarketCopy();
  if (v.action === 'none' && v.tone === 'no') return null;
  if (external)
    return (
      <button
        type="button"
        className="mf-btn sm"
        onClick={onClick}
        aria-label={copy(`View ${label}`, `צפייה ב־${label}`)}
      >
        {copy('View', 'צפייה')}
      </button>
    );
  return v.action === 'setup' ? (
    <button
      type="button"
      className="mf-btn sm"
      onClick={onClick}
      aria-label={copy(`Set up ${label}`, `הגדרת ${label}`)}
    >
      {copy('Set up', 'הגדרה')}
    </button>
  ) : (
    <button
      type="button"
      className="mf-btn sm"
      onClick={onClick}
      aria-label={copy(`Install ${label}`, `התקנת ${label}`)}
    >
      <Icon name="plus" size={12} />
      {copy('Install', 'התקנה')}
    </button>
  );
}

/** A folding facet box (fused.html fbox): title, Clear when something is picked, the fold chevron. */
function FBox({
  id,
  title,
  closed,
  onFold,
  onClear,
  children,
}: {
  id: string;
  title: string;
  closed: boolean;
  onFold: (id: string) => void;
  onClear?: () => void;
  children: ReactNode;
}) {
  const copy = useMarketCopy();
  return (
    <section className={`mf-fbox${closed ? ' closed' : ''}`} aria-label={title}>
      <header>
        <button
          type="button"
          className="h"
          aria-expanded={!closed}
          aria-controls={`mf-fb-${id}`}
          onClick={() => onFold(id)}
        >
          {title}
        </button>
        {onClear ? (
          <button
            type="button"
            className="clr"
            onClick={onClear}
            aria-label={copy(`Clear ${title}`, `ניקוי ${title}`)}
          >
            {copy('Clear', 'ניקוי')}
          </button>
        ) : null}
        <button type="button" className="chev" aria-hidden="true" tabIndex={-1} onClick={() => onFold(id)}>
          <G n="chevU" size={15} />
        </button>
      </header>
      <div className="fbody" id={`mf-fb-${id}`}>
        {children}
      </div>
    </section>
  );
}

/** "2d ago", "3mo ago" (amber after half a year), as fused.html's Updated column. */
function Upd({ iso }: { iso?: string | null }) {
  if (!iso) return <span className="mf-dimc">—</span>;
  const d = daysAgo(iso);
  return (
    <span className={d > 180 ? 'mf-old' : 'mf-dimc'} title={ago(iso)}>
      {d < 31 ? `${d}d` : `${Math.round(d / 30)}mo`} ago
    </span>
  );
}

function Sources({ l }: { l: Fused }) {
  const names = l.sources.map((x) => PLATFORM[x.provider] ?? x.provider);
  return (
    <span className="mf-srcc">
      <span title="Where it’s published" className="mf-srcl">
        <span className="h0-sr">{names.join(' · ')}</span>
        {l.sources.map((x) => {
          const src = platformLogo(x.provider);
          return src ? (
            <img
              key={x.provider}
              className="h0-logo"
              src={src}
              alt=""
              width={14}
              height={14}
              loading="lazy"
            />
          ) : null;
        })}
      </span>
      <span aria-hidden="true">
        {names[0]}
        {names.length > 1 ? ` +${names.length - 1}` : ''}
      </span>
    </span>
  );
}

const itemLink = (l: Listing, cat: CategoryId) => ({
  to: '/market/$provider/$id' as const,
  params: { provider: l.provider ?? 'modrinth', id: itemRouteId(l.provider, l.project_id, l.slug) },
  search: { category: cat } as never,
});

export function Browse({
  cat,
  q,
  target,
  targetLoading = false,
  full,
  has,
  onAct,
}: {
  cat: CategoryId | 'all';
  q: string;
  target: T;
  targetLoading?: boolean;
  full: boolean;
  has: (l: Listing) => boolean;
  onAct: Act;
}) {
  const navigate = useNavigate();
  const copy = useMarketCopy();
  const qc = useQueryClient();
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  // Discover's "Find by server software" and "Popular categories" open Browse with ?loader= or ?genre=
  const url = useSearch({ strict: false }) as { loader?: unknown; genre?: unknown };
  const urlLoader =
    typeof url.loader === 'string' && /^[a-z0-9_-]{1,32}$/.test(url.loader) ? url.loader : null;
  const urlGenre = typeof url.genre === 'string' && /^[a-z0-9_-]{1,48}$/.test(url.genre) ? url.genre : null;
  const fits = cat === 'all' ? null : loadersFor(cat, target?.software ?? null);
  // null until picked: Works on my server once a target is known, else Everything;
  // when navigated via ?loader= for a loader that doesn't match the target server, show Everything so results appear
  const [picked0, setView] = useState<ViewId | null>(q || cat === 'all' || urlLoader ? 'all' : null);
  const view: ViewId = picked0 ?? (target ? 'works' : 'all');
  const onlyOk = view === 'works' && !!target;
  const [ver, setVer] = useState<string>('');
  const [verQ, setVerQ] = useState('');
  const [sort, setSort] = useState<SortId>(q ? 'relevance' : 'downloads');
  const [vsort, setVsort] = useState(false);
  const [page, setPage] = useState(0);
  const [windowPages, setWindowPages] = useState(WINDOW_PAGES);
  // Loader: the server's loaders, ticked, while Works on my server is on; otherwise every loader, none ticked (= any)
  const [picked, setPicked] = useState<string[] | null>(urlLoader ? [urlLoader] : null);
  // Source facet: the ticked ones, none ticked = every enabled source (as the prototype's facets)
  const disabledSrcQ = useQuery({
    queryKey: ['market', 'categories'],
    queryFn: ({ signal }) => getCatalogRegistry(signal),
    staleTime: 600_000,
    retry: false,
  });
  const registry = disabledSrcQ.data;
  const availableCategories = cat === 'all' ? ALL_CATEGORIES : [cat];
  const enabledSources = SOURCES.filter((source) =>
    availableCategories.some((c) => catalogProviders(c, registry).includes(source)),
  );
  const [srcPick, setSrcPick] = useState<string[]>([]);
  const plats: string[] = (srcPick.length ? srcPick : enabledSources).filter((s) =>
    enabledSources.some((source) => source === s),
  );
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [filters, setFilters] = useState<Filter[]>([]);
  const [join, setJoin] = useState<'all' | 'any'>('all');
  const [prefs, setPrefsState] = useState<Prefs>(loadPrefs);
  const setPrefs = (p: Partial<Prefs>) => {
    const next = { ...prefs, ...p };
    setPrefsState(next);
    savePrefs(next);
  };
  const [sel, setSel] = useState<Map<string, Row>>(new Map());
  const [exp, setExp] = useState<Set<string>>(new Set());
  const [kb, setKb] = useState(-1);
  const [cmp, setCmp] = useState<Row[] | null>(null);
  // CATEGORY facet: genres from the extension's registry (v1.3; none before), any picked one matches
  const cats = useQuery({
    queryKey: ['market', 'categories'],
    queryFn: ({ signal }) => getCatalogRegistry(signal),
    select: (registry) => registry?.categories ?? null,
    staleTime: 600_000,
    retry: false,
  });
  const genreRows = [
    ...new Map(
      (cats.data?.filter((c) => cat === 'all' || c.id === cat).flatMap((c) => c.genres ?? []) ?? []).map(
        (g) => [g.id, g],
      ),
    ).values(),
  ];
  const [genres, setGenres] = useState<string[]>(urlGenre ? [urlGenre] : []);
  // a new ?loader= / ?genre= (Discover again, back/forward) replaces the pick
  const [lastAddress, setLastAddress] = useState({ loader: urlLoader, genre: urlGenre });
  if (lastAddress.loader !== urlLoader || lastAddress.genre !== urlGenre) {
    setLastAddress({ loader: urlLoader, genre: urlGenre });
    setPicked(urlLoader ? [urlLoader] : null);
    setGenres(urlGenre ? [urlGenre] : []);
    if (urlLoader) setView('all');
    setPage(0);
    setWindowPages(WINDOW_PAGES);
  }
  const [ex, setEx] = useState<string[]>([]);
  const [snaps, setSnaps] = useState(false);
  // a source is asked only when it can filter by at least one picked genre (SpigotMC search can't filter at all)
  const genreOk = (p: string, c: CategoryId) =>
    !genres.length ||
    cats.data
      ?.find((row) => row.id === c)
      ?.genres?.some((g) => genres.includes(g.id) && (g.providers as string[]).includes(p));
  const [lastQuery, setLastQuery] = useState(q);
  if (lastQuery !== q) {
    setLastQuery(q);
    setPage(0);
    setWindowPages(WINDOW_PAGES);
    setVsort(false);
    setSort(q ? 'relevance' : 'downloads');
    setSel(new Map());
  }
  const targetKey = `${target?.server ?? ''}:${target?.instance ?? ''}:${target?.software ?? ''}:${target?.version ?? ''}`;
  const [lastTarget, setLastTarget] = useState(targetKey);
  if (lastTarget !== targetKey) {
    setLastTarget(targetKey);
    setPage(0);
    setWindowPages(WINDOW_PAGES);
    setSel(new Map());
    setCmp(null);
  }
  const loaders = picked ?? (onlyOk && fits?.length ? fits : []);
  const toggle = (list: string[], x: string) =>
    list.includes(x) ? list.filter((y) => y !== x) : [...list, x];
  const mc = useMcVersions('VANILLA');
  // every release back to 1.7.10 (owner 2026-11-29: "add more versions"), snapshots on request
  const mcAll = (mc.data ?? []).filter((v) => snaps || !v.snapshot).map((v) => v.id);
  const mcList = mcAll.length ? mcAll : FALLBACK_MC;
  const snapSet = new Set((mc.data ?? []).filter((v) => v.snapshot).map((v) => v.id));
  const gameVersion = ver || (onlyOk ? (target?.version ?? '') : '');
  const localView = view === 'watch' || view === 'installed';
  const sortForSearch = sort;
  const selectedCats =
    cat === 'all'
      ? ALL_CATEGORIES.filter(
          (c) => c !== 'world' || cats.data?.some((row) => row.id === c && row.providers.length),
        )
      : [cat];
  const res = useQuery({
    queryKey: [
      'market',
      'browse-window',
      selectedCats,
      q,
      loaders,
      gameVersion,
      sortForSearch,
      windowPages,
      plats,
      onlyOk,
      genres,
      cats.data?.map((c) => c.genres),
      target?.software,
      target?.version,
    ],
    queryFn: async ({ signal }) => {
      const searches: BrowseSearch[] = [];
      for (const c of selectedCats) {
        const registry = cats.data?.find((row) => row.id === c);
        const categoryGenres = genres.filter((g) => registry?.genres?.some((row) => row.id === g));
        if (genres.length && !categoryGenres.length) continue;
        const categoryFits = loadersFor(c, target?.software ?? null);
        if (onlyOk && categoryFits && !categoryFits.length) continue;
        const allowed =
          c === 'plugin'
            ? ['paper', 'purpur', 'folia', 'spigot', 'bukkit', 'velocity', 'bungeecord', 'waterfall']
            : c === 'mod' || c === 'modpack'
              ? MOD_ALL
              : [];
        const selected = cat === 'all' && onlyOk && picked === null ? (categoryFits ?? []) : loaders;
        const filtered = selected.filter((loader) => allowed.includes(loader));
        if (selected.length && !filtered.length) continue;
        const base = {
          category: c,
          q,
          gameVersion: gameVersion || undefined,
          sort: sortForSearch,
          genres: categoryGenres.length ? categoryGenres : undefined,
        };
        const add = (provider: ProviderId, providerLoaders: string[]) => {
          if (!plats.includes(provider) || !genreOk(provider, c)) return;
          if (!catalogProviders(c, disabledSrcQ.data).includes(provider)) return;
          searches.push({
            provider,
            fetch: (n) =>
              qc.fetchQuery({
                queryKey: ['market', 'browse-provider', provider, base, providerLoaders, n],
                staleTime: 300_000,
                retry: false,
                queryFn: async ({ signal: requestSignal }) => {
                  const page = await searchCatalog(
                    provider,
                    { ...base, loaders: providerLoaders, offset: n * PER },
                    requestSignal,
                  );
                  if (!page) throw new Error(`${PLATFORM[provider]} search is unavailable`);
                  return {
                    hits: page.hits
                      .filter(
                        (l) =>
                          (provider !== 'ftb' && provider !== 'atlauncher') ||
                          ((!providerLoaders.length ||
                            (l.categories ?? []).some((loader) => providerLoaders.includes(loader))) &&
                            (!gameVersion ||
                              (l.versions ?? []).some(
                                (version) => version === gameVersion || gameVersion.startsWith(`${version}.`),
                              ))),
                      )
                      .map((l) => ({ ...l, provider, category: c })),
                    hasMore: n * PER + page.hits.length < page.total_hits && page.hits.length > 0,
                  };
                },
              }),
          });
        };
        for (const provider of catalogProviders(c, disabledSrcQ.data)) {
          if (provider === 'spigot') continue;
          const providerLoaders =
            provider === 'hangar' ? filtered.filter((l) => HANGAR_LOADERS.includes(l)) : filtered;
          if (provider === 'hangar' && filtered.length && !providerLoaders.length) continue;
          add(provider, providerLoaders);
        }
        if (c !== 'plugin') continue;
        if (
          !plats.includes('spigot') ||
          genres.length ||
          (filtered.length &&
            !filtered.some((l) => ['paper', 'spigot', 'bukkit', 'bungeecord', 'waterfall'].includes(l)))
        )
          continue;
        searches.push({
          provider: 'spigot',
          fetch: (n) =>
            qc.fetchQuery({
              queryKey: ['market', 'browse-provider', 'spigot', q, sortForSearch, filtered, gameVersion, n],
              staleTime: 300_000,
              retry: false,
              queryFn: async ({ signal: requestSignal }) => {
                const result = await searchSpigot(
                  { q, sort: sortForSearch, page: n, size: PER },
                  requestSignal,
                );
                const hits = result.hits.filter((r) => {
                  if (
                    filtered.length &&
                    !filtered.some((l) =>
                      r.proxy
                        ? ['bungeecord', 'waterfall'].includes(l)
                        : ['paper', 'spigot', 'bukkit'].includes(l),
                    )
                  )
                    return false;
                  return (
                    !gameVersion || r.tested.some((v) => v === gameVersion || gameVersion.startsWith(`${v}.`))
                  );
                });
                return {
                  hits: hits.map((r) => toListing(r)),
                  hasMore: result.hasMore,
                  authors: Object.fromEntries(hits.map((r) => [String(r.id), r.author])),
                };
              },
            }),
        });
      }
      return loadBrowseWindow(searches, windowPages, sortForSearch, signal);
    },
    enabled: !localView && !targetLoading && !disabledSrcQ.isPending && !cats.isPending,
    retry: false,
  });
  // Watchlist and installed content are authoritative personal lists, independent of the public search ranking.
  const watches = useWatches(view === 'watch');
  const installed = useQuery({
    queryKey: ['server', target?.server, 'content', 'market-installed', target?.instance ?? null],
    queryFn: () => getInstalled(target?.server ?? '', target?.instance ?? null),
    enabled: view === 'installed' && !!target,
    staleTime: 60_000,
    retry: false,
  });
  const watched = (watches.data ?? [])
    .filter((w) => (cat === 'all' || w.category === cat) && w.provider !== 'local')
    .map((w) => ({
      provider: w.provider as Exclude<typeof w.provider, 'local'>,
      category: w.category as CategoryId,
      project_id: w.project_id,
      slug: w.project_id,
      title: w.title || w.project_id,
      description: w.latest_version_number
        ? copy(`Newest seen: ${w.latest_version_number}`, `הגרסה האחרונה שנמצאה: ${w.latest_version_number}`)
        : '',
      author: '',
      downloads: 0,
      icon_url: w.icon_url,
    }))
    .map(asFused);
  const installedItems = (installed.data?.items ?? [])
    .filter((i) => cat === 'all' || i.category === cat)
    .map((i) => ({
      provider: i.provider,
      category: i.category,
      project_id: i.project_id,
      slug: i.project_id,
      title: i.title || i.project_id,
      description: i.version_number,
      author: '',
      downloads: 0,
      icon_url: i.icon_url,
    }))
    .map(asFused);
  const source: Fused[] = localView
    ? [...new Map((view === 'watch' ? watched : installedItems).map((l) => [listingKey(l), l])).values()]
    : (res.data?.hits ?? []);
  // Author names and vote scores that participate in a filter/sort must be loaded before pagination.
  const nameFilter = filters.some((f) => f.f === 'name');
  const voteFilter = filters.some((f) => f.f === 'votes') || vsort;
  const spigotOnly = source.filter((l) => l.provider === 'spigot' && res.data?.authors[l.project_id]);
  const names = useQueries({
    queries: spigotOnly.map((l) => ({
      queryKey: ['market', 'spigot', 'author', res.data?.authors[l.project_id]],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        getSpigotAuthor(res.data?.authors[l.project_id] ?? 0, signal),
      enabled: nameFilter,
      staleTime: 3_600_000,
      retry: false,
    })),
  });
  const authorOf = (l: Listing) => {
    const k = l.provider === 'spigot' ? spigotOnly.findIndex((x) => listingKey(x) === listingKey(l)) : -1;
    return k >= 0 ? (names[k]?.data ?? l.author) : l.author;
  };
  const sKeys = (voteFilter ? source : []).map((l) => keyOf(l.provider, l.project_id));
  const filterSocial = useSocialBatch(sKeys);
  const socials = useQueries({
    queries: sKeys.map((k) => ({
      queryKey: socialKey(k),
      queryFn: () => null as Social | null,
      enabled: false,
      staleTime: Number.POSITIVE_INFINITY,
    })),
  });
  const rows0: Row[] = source
    .map((l, n) => ({
      l,
      author: authorOf(l),
      votes: (socials[n]?.data as Social | null | undefined)?.score ?? null,
    }))
    .filter(
      ({ l }) =>
        !ex.some((g) => matchesBrowseGenre(l, g)) &&
        (view !== 'fresh' || daysAgo(l.date_modified) <= 7) &&
        (!onlyOk || compat(l, kindOf(l, cat), target).tone !== 'no') &&
        (!localView ||
          ((!q || `${l.title} ${l.description}`.toLowerCase().includes(q.toLowerCase())) &&
            (!srcPick.length || l.sources.some((s) => srcPick.includes(s.provider))) &&
            (!genres.length || genres.some((g) => l.categories?.includes(g))) &&
            (!loaders.length || loaders.some((loader) => l.categories?.includes(loader))) &&
            (!gameVersion || l.versions?.includes(gameVersion)))),
    )
    .filter((r) => {
      if (!filters.length) return true;
      const ok = filters.map((f) => passFilter(r, f));
      return join === 'all' ? ok.every(Boolean) : ok.some(Boolean);
    });
  const sorted = vsort
    ? [...rows0].sort((a, b) => (b.votes ?? Number.NEGATIVE_INFINITY) - (a.votes ?? Number.NEGATIVE_INFINITY))
    : localView
      ? sortBrowse(
          rows0.map((r) => r.l),
          sort,
        ).map((l) => rows0.find((r) => r.l === l) as Row)
      : rows0;
  const total = sorted.length;
  const pages = Math.max(1, Math.ceil(total / PER));
  const currentPage = Math.min(page, pages - 1);
  const rowsOnPage = sorted.slice(currentPage * PER, (currentPage + 1) * PER);
  const visibleSpigot = rowsOnPage.filter(
    (r) => r.l.provider === 'spigot' && res.data?.authors[r.l.project_id],
  );
  const visibleNames = useQueries({
    queries: visibleSpigot.map(({ l }) => ({
      queryKey: ['market', 'spigot', 'author', res.data?.authors[l.project_id]],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        getSpigotAuthor(res.data?.authors[l.project_id] ?? 0, signal),
      staleTime: 3_600_000,
      retry: false,
    })),
  });
  const social = useSocialBatch(rowsOnPage.map(({ l }) => keyOf(l.provider, l.project_id)));
  const visibleVotes = useQueries({
    queries: rowsOnPage.map(({ l }) => ({
      queryKey: socialKey(keyOf(l.provider, l.project_id)),
      queryFn: () => null as Social | null,
      enabled: false,
      staleTime: Number.POSITIVE_INFINITY,
    })),
  });
  const rows = rowsOnPage.map((r, n) => {
    const sp = visibleSpigot.findIndex((x) => listingKey(x.l) === listingKey(r.l));
    return {
      ...r,
      author: sp >= 0 ? (visibleNames[sp]?.data ?? r.author) : r.author,
      votes: r.votes ?? visibleVotes[n]?.data?.score ?? null,
    };
  });
  const votesOn = social.available !== false && filterSocial.available !== false;
  const about = !localView && !!res.data?.hasMore;
  const failures = !localView ? (res.data?.failed ?? []) : [];
  const hasIncompleteResults = about || failures.length > 0;
  const totalFailure = !localView && (!!res.error || (failures.length > 0 && !res.data?.succeeded));
  const sourcePending = localView
    ? view === 'watch'
      ? watches.isPending
      : !!target && installed.isPending
    : res.isPending;
  const fieldsPending =
    (voteFilter && filterSocial.pending) || (nameFilter && names.some((n) => n.isPending));
  const pending = sourcePending || fieldsPending;
  const localError =
    localView &&
    (view === 'watch'
      ? watches.isError || watches.data === null
      : installed.isError || installed.data === null);
  const retry = () => {
    if (view === 'watch') void watches.refetch();
    else if (view === 'installed') void installed.refetch();
    else void res.refetch();
  };
  const kinds: Record<string, string> = {
    plugin: 'תוסף',
    mod: 'מוד',
    modpack: 'חבילת מודים',
    datapack: 'חבילת נתונים',
    resourcepack: 'חבילת משאבים',
    world: 'עולם',
  };
  const plurals: Record<string, string> = {
    plugin: 'תוספים',
    mod: 'מודים',
    modpack: 'חבילות מודים',
    datapack: 'חבילות נתונים',
    resourcepack: 'חבילות משאבים',
    world: 'עולמות',
  };
  const label = copy(
    cat === 'all' ? 'items' : `${TYPE[cat]?.toLowerCase() ?? 'item'}s`,
    plurals[cat] ?? 'פריטים',
  );
  const kindOne = copy(TYPE[cat] ?? 'Item', kinds[cat] ?? 'פריט');
  const colLabel = (c: ColId) =>
    copy(
      COLS[c],
      {
        verdict: 'תאימות',
        jars: 'פועל על',
        mc: 'Minecraft',
        dl: 'הורדות',
        votes: 'הצבעות',
        upd: 'עודכן',
        license: 'רישיון',
        src: 'מקור',
      }[c],
    );
  const viewLabel = (v: ViewId) =>
    copy(
      VIEWS.find((row) => row.id === v)?.label ?? '',
      {
        all: 'הכול',
        works: 'תואם לשרת שלי',
        installed: 'מותקן כאן',
        watch: 'רשימת מעקב',
        fresh: 'עודכן השבוע',
      }[v],
    );
  const groups =
    cat === 'plugin' || cat === 'all'
      ? [
          { name: 'Plugins', ids: ['paper', 'purpur', 'folia', 'spigot', 'bukkit'] },
          { name: 'Proxy', ids: ['velocity', 'bungeecord', 'waterfall'] },
          ...(cat === 'all' ? [{ name: 'Mods', ids: MOD_ALL }] : []),
        ]
      : cat === 'mod' || cat === 'modpack'
        ? [{ name: 'Mods', ids: MOD_ALL }]
        : [];
  const genreName = (id: string) => genreRows.find((g) => g.id === id)?.label ?? id;
  const resetPage = () => {
    setPage(0);
    setWindowPages(WINDOW_PAGES);
    setKb(-1);
  };
  const fold = (id: string) =>
    setClosed((s) => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  const hasLoaders = cat === 'all' || cat === 'plugin' || cat === 'mod' || cat === 'modpack';
  const availCols = COL_IDS.filter(
    (c) =>
      (!localView || ['verdict', 'votes', 'src'].includes(c)) &&
      (c !== 'jars' || hasLoaders) &&
      (c !== 'votes' || votesOn),
  );
  const cols = availCols.filter((c) => prefs.cols.includes(c));
  const verdictOf = (l: Listing) => compat(l, kindOf(l, cat), target);
  const act = (l: Listing) => onAct(l, kindOf(l, cat));
  const canAct = (l: Listing) => {
    const v = verdictOf(l);
    return !has(l) && !(v.action === 'none' && v.tone === 'no');
  };
  const toggleSel = (r: Row) =>
    setSel((m) => {
      const n = new Map(m);
      n.has(listingKey(r.l)) ? n.delete(listingKey(r.l)) : n.set(listingKey(r.l), r);
      return n;
    });
  const toggleExp = (id: string) =>
    setExp((s) => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  // Install selected: the install dialog takes one item, so each press opens the next one
  const installNext = () => {
    const next = [...sel.values()].find((r) => canAct(r.l));
    if (!next) return;
    setSel((m) => {
      const n = new Map(m);
      n.delete(listingKey(next.l));
      return n;
    });
    act(next.l);
  };
  const installable = [...sel.values()].filter((r) => canAct(r.l)).length;
  const clearAll = () => {
    setFilters([]);
    setGenres([]);
    setEx([]);
    setPicked(onlyOk ? null : []);
    setVer('');
    setSrcPick([]);
    resetPage();
  };

  // keyboard: j/k move, x select, o expand, Enter open, i install, c compare, Escape clears the selection
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const el = e.target as HTMLElement;
    if (/INPUT|TEXTAREA|SELECT/.test(el.tagName) || el.isContentEditable) return;
    if (el.closest('[role="dialog"],[role="menu"],[role="listbox"],dialog')) return;
    if (prefs.layout !== 'table' || !rows.length) return;
    const cur = kb >= 0 ? rows[kb] : undefined;
    if (e.key === 'j') setKb(Math.min(rows.length - 1, kb + 1));
    else if (e.key === 'k') setKb(Math.max(0, kb - 1));
    else if (e.key === 'x' && cur) toggleSel(cur);
    else if (e.key === 'o' && cur) toggleExp(listingKey(cur.l));
    else if (e.key === 'Enter' && cur && el === document.body)
      void navigate(itemLink(cur.l, kindOf(cur.l, cat)));
    else if (e.key === 'i' && (sel.size || cur)) {
      if (sel.size) installNext();
      else if (cur && canAct(cur.l)) act(cur.l);
    } else if (e.key === 'c' && sel.size > 1) setCmp([...sel.values()]);
    else if (e.key === 'Escape' && sel.size) setSel(new Map());
    else return;
    e.preventDefault();
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => keys.current(e);
    document.addEventListener('keydown', h);
    return () => document.removeEventListener('keydown', h);
  }, []);
  useEffect(() => {
    if (kb >= 0) document.querySelector('.mkf .mf-g tr.kb')?.scrollIntoView({ block: 'nearest' });
  }, [kb]);

  // the filter bar's chips: Add filter ones, then the facets' picks
  type Chip = {
    key: string;
    f: string;
    o: string;
    v: string;
    neg?: boolean;
    icon?: ReactNode;
    off: () => void;
  };
  const chips: Chip[] = [
    ...(picked ?? []).map((l) => ({
      key: `j${l}`,
      f: 'Runs on',
      o: 'is',
      v: softwareName(l),
      icon: softwareLogo(l) ? <img src={softwareLogo(l) ?? ''} alt="" width={14} height={14} /> : undefined,
      off: () => setPicked((picked ?? []).filter((x) => x !== l)),
    })),
    ...genres.map((g) => ({
      key: `i${g}`,
      f: 'Category',
      o: 'is',
      v: genreName(g),
      icon: <Icon name={(GENRE_ICON[g] ?? 'layers') as IconName} size={12} />,
      off: () => setGenres(genres.filter((x) => x !== g)),
    })),
    ...ex.map((g) => ({
      key: `e${g}`,
      f: 'Category',
      o: 'is not',
      v: genreName(g),
      neg: true,
      icon: <Icon name={(GENRE_ICON[g] ?? 'layers') as IconName} size={12} />,
      off: () => setEx(ex.filter((x) => x !== g)),
    })),
    ...(ver ? [{ key: 'ver', f: 'Minecraft', o: 'is', v: ver, off: () => setVer('') }] : []),
    ...(cat === 'plugin' || cat === 'all' || cat === 'world'
      ? srcPick.map((p) => ({
          key: `s${p}`,
          f: 'Source',
          o: 'is',
          v: PLATFORM[p] ?? p,
          off: () => {
            setSrcPick(srcPick.filter((x) => x !== p));
          },
        }))
      : []),
  ];
  const busy = filters.length || chips.length;

  const sortHead = (c: ColId | 'name', text: string) => {
    const s = c === 'name' ? undefined : HEAD_SORT[c];
    const right = c !== 'name' && RIGHT.has(c);
    if (c === 'votes')
      return (
        <th key={c} aria-sort={vsort ? 'descending' : undefined} scope="col">
          <button
            type="button"
            className="hs"
            title={copy('Sorts the loaded results by votes', 'מיון התוצאות שנטענו לפי הצבעות')}
            onClick={() => {
              setVsort(!vsort);
              setPage(0);
            }}
          >
            {text}
            {vsort ? <G n="chevD" size={12} /> : null}
          </button>
        </th>
      );
    return (
      <th
        key={c}
        className={right ? 'r' : undefined}
        aria-sort={s && sort === s ? 'descending' : undefined}
        scope="col"
      >
        {s ? (
          <button
            type="button"
            className="hs"
            onClick={() => {
              setSort(s);
              setVsort(false);
              resetPage();
            }}
          >
            {text}
            {sort === s ? <G n="chevD" size={12} /> : null}
          </button>
        ) : (
          <span className="hs">{text}</span>
        )}
      </th>
    );
  };
  const cell = (r: Row, c: ColId) => {
    const l = r.l;
    switch (c) {
      case 'verdict':
        return <Verdict v={verdictOf(l)} installed={has(l)} />;
      case 'jars':
        return (
          <JarStack
            l={l}
            first={target?.software}
            activeLoaders={picked ?? undefined}
            currentCategory={kindOf(l, cat)}
            onPickLoader={(id) => {
              const dest = jarCategoryOf(id);
              const sameSection = dest === cat || (cat === 'modpack' && dest === 'mod');
              if (!sameSection) {
                void navigate({
                  to: '/market',
                  search: {
                    category: dest,
                    loader: dest === 'datapack' ? undefined : id,
                    q: q || undefined,
                  } as never,
                });
                return;
              }
              setPicked((cur) => {
                const next = toggle(cur ?? [], id);
                return next.length ? next : null;
              });
              resetPage();
            }}
          />
        );
      case 'mc':
        return <span className="mf-mcv mc">{mcRange(l.versions)}</span>;
      case 'dl': {
        const n = l.downloads || 0;
        const tier = n >= 10_000_000 ? 'mega' : n >= 1_000_000 ? 'high' : 'std';
        const tip = [
          `${n.toLocaleString('en')} downloads`,
          l.follows ? `${l.follows.toLocaleString('en')} followers` : null,
        ]
          .filter(Boolean)
          .join(' · ');
        return (
          <span className={`mf-dl ${tier}`} title={tip}>
            <Icon name="download" size={12} />
            <span className="val">{compactNumber(n)}</span>
          </span>
        );
      }
      case 'votes':
        return <VoteWidget k={keyOf(l.provider, l.project_id)} name={l.title} row />;
      case 'upd':
        return <Upd iso={l.date_modified} />;
      case 'license':
        return <span className="mf-dimc">{l.license || '—'}</span>;
      case 'src':
        return <Sources l={l} />;
    }
  };
  const allSel = rows.length > 0 && rows.every((r) => sel.has(listingKey(r.l)));
  const actCell = (l: Listing) =>
    view === 'installed' || has(l) ? (
      <Link
        className="mf-btn sm ok"
        {...itemLink(l, kindOf(l, cat))}
        aria-label={`Installed: open ${l.title}`}
      >
        <Icon name="check" size={12} />
        Installed
      </Link>
    ) : (
      <ActBtn
        v={verdictOf(l)}
        label={l.title}
        external={l.provider === 'spigot' && l.external}
        onClick={() => act(l)}
      />
    );

  return (
    <section
      className="mkf mf-blay"
      aria-label={copy(`Browse ${label}`, `עיון ב${label}`)}
      style={full ? { minHeight: '60vh' } : undefined}
    >
      <button
        className="mf-facet-toggle mf-btn"
        type="button"
        aria-expanded={mobileFiltersOpen}
        aria-controls="mf-facet-controls"
        onClick={() => setMobileFiltersOpen((open) => !open)}
      >
        <G n="filter" size={14} /> {copy('Filters', 'מסננים')}
        {busy ? ` (${filters.length + chips.length})` : ''}
      </button>
      <aside
        id="mf-facet-controls"
        className="mf-facets"
        aria-label={copy('Filters', 'מסננים')}
        data-open={mobileFiltersOpen}
      >
        <FBox id="views" title={copy('Views', 'תצוגות')} closed={closed.has('views')} onFold={fold}>
          {VIEWS.map((v) => (
            <button
              key={v.id}
              type="button"
              className="mf-view"
              aria-current={view === v.id}
              disabled={
                v.id === 'watch' ? watches.data === null : v.id !== 'all' && v.id !== 'fresh' && !target
              }
              onClick={() => {
                setView(v.id);
                if (v.id === 'works' || view === 'works') setPicked(null);
                if (v.id === 'fresh') {
                  setSort('updated');
                  setVsort(false);
                }
                if (v.id === 'installed' || v.id === 'watch') {
                  setFilters((current) => current.filter((f) => f.f === 'name' || f.f === 'votes'));
                  setPicked([]);
                  setGenres([]);
                  setEx([]);
                  setVer('');
                  setSort('relevance');
                }
                resetPage();
              }}
            >
              {v.icon}
              {viewLabel(v.id)}
            </button>
          ))}
        </FBox>
        {groups.length && !localView ? (
          <FBox
            id="jar"
            title={copy('Server software', 'תוכנת שרת')}
            closed={closed.has('jar')}
            onFold={fold}
            onClear={
              loaders.length
                ? () => {
                    setPicked([]);
                    resetPage();
                  }
                : undefined
            }
          >
            {groups.map((g) => (
              <Fragment key={g.name}>
                <div className="mf-fgrp">{g.name}</div>
                {g.ids.map((l) => {
                  const logo = softwareLogo(l);
                  const on = loaders.includes(l);
                  return (
                    <button
                      key={l}
                      type="button"
                      className={`mf-fopt${on ? ' in' : ''}${l === 'waterfall' ? ' eol' : ''}`}
                      role="checkbox"
                      aria-checked={on}
                      onClick={() => {
                        setPicked(toggle(loaders, l));
                        resetPage();
                      }}
                    >
                      <span className="ico">
                        {logo ? <img src={logo} alt="" width={18} height={18} loading="lazy" /> : null}
                      </span>
                      <span className="lab2">{softwareName(l)}</span>
                      {fits?.includes(l) ? (
                        <span className="tagx" title="Fits this server" aria-hidden="true">
                          REC
                        </span>
                      ) : null}
                      <span className="tk" aria-hidden="true">
                        {on ? <Icon name="check" size={14} /> : null}
                      </span>
                    </button>
                  );
                })}
              </Fragment>
            ))}
          </FBox>
        ) : null}
        {(cat === 'all' || enabledSources.length > 1) && enabledSources.length > 0 ? (
          <FBox
            id="src"
            title={copy('Source', 'מקור')}
            closed={closed.has('src')}
            onFold={fold}
            onClear={
              srcPick.length
                ? () => {
                    setSrcPick([]);
                    resetPage();
                  }
                : undefined
            }
          >
            {enabledSources.map((p) => {
              const logo = platformLogo(p);
              const on = srcPick.includes(p);
              return (
                <button
                  key={p}
                  type="button"
                  className={`mf-fopt${on ? ' in' : ''}`}
                  role="checkbox"
                  aria-checked={on}
                  onClick={() => {
                    setSrcPick(toggle(srcPick, p));
                    resetPage();
                  }}
                >
                  <span className="ico">
                    {logo ? <img src={logo} alt="" width={15} height={15} loading="lazy" /> : null}
                  </span>
                  <span className="lab2">{PLATFORM[p] ?? p}</span>
                  <span className="tk" aria-hidden="true">
                    {on ? <Icon name="check" size={14} /> : null}
                  </span>
                </button>
              );
            })}
          </FBox>
        ) : null}
        {genreRows.length && !localView ? (
          <FBox
            id="cat"
            title={copy('Category', 'קטגוריה')}
            closed={closed.has('cat')}
            onFold={fold}
            onClear={
              genres.length || ex.length
                ? () => {
                    setGenres([]);
                    setEx([]);
                    resetPage();
                  }
                : undefined
            }
          >
            {genreRows.map((g) => {
              const inc = genres.includes(g.id);
              const exc = ex.includes(g.id);
              return (
                <div key={g.id} className={`mf-frow${exc ? ' out' : ''}`}>
                  <button
                    type="button"
                    className={`mf-fopt${inc ? ' in' : exc ? ' out' : ''}`}
                    role="checkbox"
                    aria-checked={inc ? true : exc ? 'mixed' : false}
                    onClick={() => {
                      setEx(ex.filter((x) => x !== g.id));
                      setGenres(exc ? genres : toggle(genres, g.id));
                      resetPage();
                    }}
                  >
                    <span className="ico">
                      <Icon name={(GENRE_ICON[g.id] ?? 'layers') as IconName} size={16} />
                    </span>
                    <span className="lab2">{g.label}</span>
                    <span className="tk" aria-hidden="true">
                      {inc ? <Icon name="check" size={14} /> : exc ? <G n="ban" size={13} /> : null}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="mf-excl"
                    aria-pressed={exc}
                    aria-label={exc ? `Stop excluding ${g.label}` : `Exclude ${g.label}`}
                    title={exc ? 'Stop excluding' : 'Exclude'}
                    onClick={() => {
                      setGenres(genres.filter((x) => x !== g.id));
                      setEx(toggle(ex, g.id));
                      resetPage();
                    }}
                  >
                    <G n="ban" size={14} />
                  </button>
                </div>
              );
            })}
          </FBox>
        ) : null}
        {!localView ? (
          <FBox
            id="ver"
            title={copy('Game version', 'גרסת המשחק')}
            closed={closed.has('ver')}
            onFold={fold}
            onClear={
              ver
                ? () => {
                    setVer('');
                    resetPage();
                  }
                : undefined
            }
          >
            <label className="mf-vfield">
              <Icon name="search" size={14} />
              <input
                value={verQ}
                onChange={(e) => setVerQ(e.target.value)}
                placeholder="Search…"
                autoComplete="off"
                aria-label={copy('Search versions', 'חיפוש גרסאות')}
              />
            </label>
            <div className="mf-verlist">
              {mcList
                .filter((v) => !verQ.trim() || v.includes(verQ.trim()))
                .map((v) => {
                  const on = v === gameVersion;
                  return (
                    <button
                      key={v}
                      type="button"
                      className={`mf-fopt${on ? ' in' : ''}${snapSet.has(v) ? ' snap' : ''}`}
                      aria-pressed={on}
                      onClick={() => {
                        setVer(v === ver ? '' : v);
                        resetPage();
                      }}
                    >
                      <span className="lab2">
                        {v}
                        {v === target?.version ? <span className="yours"> YOURS</span> : null}
                      </span>
                      <span className="tk" aria-hidden="true">
                        {on ? <Icon name="check" size={14} /> : null}
                      </span>
                    </button>
                  );
                })}
              {mcList.some((v) => !verQ.trim() || v.includes(verQ.trim())) ? null : (
                <div className="mf-vnone">{copy('No version matches', 'אין גרסה מתאימה')}</div>
              )}
            </div>
            <label className="mf-check">
              <input type="checkbox" checked={snaps} onChange={(e) => setSnaps(e.target.checked)} />
              {copy('Show all versions', 'הצגת כל הגרסאות')}
            </label>
          </FBox>
        ) : null}
      </aside>
      <div className="mf-bmain">
        <div className="mf-qbar" role="group" aria-label={copy('Active filters', 'מסננים פעילים')}>
          {filters.map((f, i) => (
            <Fragment key={f.id}>
              {i ? (
                <button
                  type="button"
                  className="mf-join"
                  onClick={() => {
                    setJoin(join === 'all' ? 'any' : 'all');
                    setPage(0);
                  }}
                  aria-label={`Match ${join === 'all' ? 'all' : 'any'} filters, switch`}
                >
                  {join === 'all' ? 'AND' : 'OR'}
                </button>
              ) : null}
              <span className="mf-fchip">
                <AddFilter
                  existing={f}
                  localView={localView}
                  onSave={(nf) => {
                    setFilters(filters.map((x) => (x.id === f.id ? { ...nf, id: f.id } : x)));
                    setPage(0);
                  }}
                  trigger={
                    <button
                      type="button"
                      aria-label={`Edit filter ${FIELDS[f.f].label} ${f.o} ${FIELDS[f.f].show(f.v)}`}
                    >
                      <span className="f">{FIELDS[f.f].label}</span> <span className="o">{f.o}</span>{' '}
                      <span className="v">{FIELDS[f.f].show(f.v)}</span>
                    </button>
                  }
                />
                <button
                  type="button"
                  aria-label={`Remove filter ${FIELDS[f.f].label}`}
                  onClick={() => {
                    setFilters(filters.filter((x) => x.id !== f.id));
                    setPage(0);
                  }}
                >
                  <Icon name="x" size={12} />
                </button>
              </span>
            </Fragment>
          ))}
          {chips.map((c) => (
            <button
              key={c.key}
              type="button"
              className={`mf-fchip one${c.neg ? ' neg' : ''}`}
              onClick={() => {
                c.off();
                resetPage();
              }}
            >
              <span className="p">
                <span className="f">{c.f}</span> <span className="o">{c.o}</span> {c.icon}
                <span className="v">{c.v}</span>
              </span>
              <span className="p x">
                <Icon name="x" size={12} />
                <span className="h0-sr">, remove</span>
              </span>
            </button>
          ))}
          <AddFilter
            localView={localView}
            onSave={(f) => {
              setFilters([...filters, { ...f, id: Date.now() }]);
              setPage(0);
            }}
            trigger={
              <button type="button" className="mf-btn sm ghost">
                <G n="filter" size={13} />
                {copy('Add filter', 'הוספת מסנן')}
              </button>
            }
          />
          {busy ? null : (
            <span className="mf-qhint">
              {copy('Choose a filter or add one for a column', 'בחרו מסנן או הוסיפו מסנן לעמודה')}
            </span>
          )}
          {busy ? (
            <button type="button" className="mf-btn sm ghost mf-clrall" onClick={clearAll}>
              {copy('Clear all', 'ניקוי הכול')}
            </button>
          ) : null}
        </div>
        <div className="mf-gridbar">
          <span className="grow">
            {total ? (
              <>
                <b className="num">{compactNumber(total)}</b> {label}
                {hasIncompleteResults ? copy(' in loaded results', ' בתוצאות שנטענו') : ''}
                {q ? ` for “${q}”` : ''}
              </>
            ) : (
              `${label[0]?.toUpperCase() ?? ''}${label.slice(1)}`
            )}
            {target && onlyOk ? ` · checked against ${target.serverName}` : ''}
          </span>
          <Select
            label={copy('Sort by', 'מיון לפי')}
            value={vsort ? 'votes' : sort}
            onChange={(v) => {
              if (v === 'votes') {
                setVsort(true);
                setPage(0);
                return;
              }
              setVsort(false);
              setSort(v as SortId);
              resetPage();
            }}
            options={[
              ...SORTS.filter((s) => !localView || s.id === 'relevance').map((s) => ({
                value: s.id,
                label: copy(
                  `Sort: ${s.label}`,
                  `מיון: ${{ relevance: 'רלוונטיות', downloads: 'הורדות', follows: 'עוקבים', newest: 'החדשים ביותר', updated: 'עדכון אחרון' }[s.id]}`,
                ),
              })),
              ...(votesOn ? [{ value: 'votes', label: copy('Sort: Votes', 'מיון: הצבעות') }] : []),
            ]}
          />
          <div className="mf-seg" role="group" aria-label={copy('Layout', 'פריסה')}>
            <button
              type="button"
              aria-pressed={prefs.layout === 'table'}
              aria-label={copy('Table', 'טבלה')}
              onClick={() => setPrefs({ layout: 'table' })}
            >
              <Icon name="list" size={14} />
            </button>
            <button
              type="button"
              aria-pressed={prefs.layout === 'cards'}
              aria-label={copy('Cards', 'כרטיסים')}
              onClick={() => setPrefs({ layout: 'cards' })}
            >
              <G n="grid" size={14} />
            </button>
          </div>
          {prefs.layout === 'table' ? (
            <>
              <div className="mf-seg" role="group" aria-label={copy('Density', 'צפיפות')}>
                <button
                  type="button"
                  aria-pressed={prefs.density === 'normal'}
                  onClick={() => setPrefs({ density: 'normal' })}
                >
                  {copy('Comfortable', 'מרווח')}
                </button>
                <button
                  type="button"
                  aria-pressed={prefs.density === 'compact'}
                  onClick={() => setPrefs({ density: 'compact' })}
                >
                  {copy('Compact', 'צפוף')}
                </button>
              </div>
              <Menu
                align="end"
                trigger={
                  <button type="button" className="mf-btn sm">
                    <G n="columns" size={13} />
                    {copy('Columns', 'עמודות')}
                  </button>
                }
                items={[
                  { kind: 'label', label: copy('Show columns', 'הצגת עמודות') },
                  ...availCols.map((c) => ({
                    kind: 'check' as const,
                    label: colLabel(c),
                    checked: prefs.cols.includes(c),
                    onCheckedChange: (on: boolean) =>
                      setPrefs({ cols: on ? [...prefs.cols, c] : prefs.cols.filter((x) => x !== c) }),
                  })),
                ]}
              />
            </>
          ) : null}
        </div>
        {ex.length && !localView ? (
          <p className="mf-qhint">
            {copy(
              'Category exclusions use the tags listed by each source.',
              'החרגת קטגוריות משתמשת בתגיות המופיעות בכל מקור.',
            )}
          </p>
        ) : null}
        {voteFilter && !fieldsPending && filterSocial.available !== true && source.length > 0 ? (
          <div role="status" className="mf-empty">
            {copy(
              'Votes could not be loaded; vote filters may omit items.',
              'לא ניתן היה לטעון הצבעות. מסנני הצבעות עשויים להשמיט פריטים.',
            )}
          </div>
        ) : null}
        {localView ? (
          <p className="mf-qhint">
            {copy(
              'Showing your saved item records. Catalog statistics and compatibility filters are unavailable here.',
              'מוצגים הפריטים השמורים שלך. נתוני הקטלוג ומסנני התאימות אינם זמינים כאן.',
            )}
          </p>
        ) : null}
        {failures.length && !totalFailure && !pending ? (
          <div className="mf-empty" role="status">
            {copy('Some sources could not be loaded:', 'לא ניתן היה לטעון חלק מהמקורות:')}{' '}
            {failures.map((p) => PLATFORM[p] ?? p).join(', ')}{' '}
            <button type="button" className="mf-btn sm" onClick={retry}>
              {copy('Retry', 'ניסיון חוזר')}
            </button>
          </div>
        ) : null}
        {pending ? (
          <Skeleton w="100%" h={240} />
        ) : totalFailure || localError ? (
          <div className="mf-empty" role="alert">
            {copy('Search failed. Try again.', 'החיפוש נכשל. נסו שוב.')}{' '}
            <button type="button" className="mf-btn sm" onClick={retry}>
              {copy('Retry', 'ניסיון חוזר')}
            </button>
          </div>
        ) : !rows.length ? (
          <div className="mf-empty big">
            {hasIncompleteResults
              ? copy('No matches in the loaded results.', 'אין התאמות בתוצאות שנטענו.')
              : copy('Nothing matches these filters.', 'אין התאמות למסננים אלה.')}{' '}
            {busy || view !== 'all' ? (
              <button
                type="button"
                className="mf-btn sm"
                onClick={() => {
                  clearAll();
                  setView('all');
                }}
              >
                {copy('Clear all', 'ניקוי הכול')}
              </button>
            ) : null}
          </div>
        ) : prefs.layout === 'cards' ? (
          <div className="mf-bgrid">
            {rows.map((r) => (
              <article key={listingKey(r.l)} className={`mf-sc${sel.has(listingKey(r.l)) ? ' queued' : ''}`}>
                <div className="mf-cv">
                  <Mosaic seed={r.l.title} cols={24} rows={9} />
                  <span className="ico">
                    <ItemIcon
                      title={r.l.title}
                      url={r.l.icon_url}
                      icon={KIND_LOOK[kindOf(r.l, cat)]?.icon ?? 'plug'}
                    />
                  </span>
                  <span className="kt mf-pxchip">
                    <Icon name={KIND_LOOK[kindOf(r.l, cat)]?.icon ?? 'plug'} size={12} />
                    {copy(TYPE[kindOf(r.l, cat)] ?? kindOne, kinds[kindOf(r.l, cat)] ?? 'פריט')}
                  </span>
                </div>
                <div className="mf-bd">
                  <Link {...itemLink(r.l, kindOf(r.l, cat))} className="nm" dir="auto">
                    {r.l.title}
                  </Link>
                  <p dir="auto">{r.l.description}</p>
                  <div className="mf-ft">
                    <VoteWidget k={keyOf(r.l.provider, r.l.project_id)} name={r.l.title} row />
                    {votesOn && social.available ? null : (
                      <span className="mf-cdl">
                        <Icon name="download" size={12} />
                        {compactNumber(r.l.downloads)}
                      </span>
                    )}
                    <span className="grow" />
                    {actCell(r.l)}
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div
            className="mf-gwrap"
            style={{ ['--rowpad' as string]: prefs.density === 'compact' ? '5px' : '9px' }}
          >
            <table className="mf-g">
              <thead>
                <tr>
                  <th className="ck" scope="col">
                    <input
                      type="checkbox"
                      aria-label={copy('Select page', 'בחירת העמוד')}
                      checked={allSel}
                      onChange={(e) =>
                        setSel((m) => {
                          const n = new Map(m);
                          for (const r of rows)
                            e.target.checked ? n.set(listingKey(r.l), r) : n.delete(listingKey(r.l));
                          return n;
                        })
                      }
                    />
                  </th>
                  {sortHead('name', kindOne)}
                  {cols.map((c) => sortHead(c, colLabel(c)))}
                  <th className="ac" scope="col">
                    <span className="h0-sr">{copy('Actions', 'פעולות')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, n) => {
                  const l = r.l;
                  const open = exp.has(listingKey(l));
                  const on = sel.has(listingKey(l));
                  return (
                    <Fragment key={listingKey(l)}>
                      <tr className={`r${on ? ' mf-pick' : ''}${kb === n ? ' kb' : ''}`}>
                        <td className="ck">
                          <span className="ckw">
                            <input
                              type="checkbox"
                              aria-label={`Select ${l.title}`}
                              checked={on}
                              onChange={() => toggleSel(r)}
                            />
                            <button
                              type="button"
                              className="exp"
                              aria-expanded={open}
                              aria-label={`Details for ${l.title}`}
                              onClick={() => toggleExp(listingKey(l))}
                            >
                              <G n="chevR" size={14} />
                            </button>
                          </span>
                        </td>
                        <td>
                          <div className="mf-who">
                            <ItemIcon
                              title={l.title}
                              url={l.icon_url}
                              icon={cat === 'world' ? 'globe' : (KIND_LOOK[kindOf(r.l, cat)]?.icon ?? 'plug')}
                              size="sm"
                            />
                            <div className="wt">
                              <b>
                                <Link {...itemLink(l, kindOf(l, cat))} title={l.title} dir="auto">
                                  {l.title}
                                </Link>
                                <WatchStar
                                  k={keyOf(l.provider, l.project_id)}
                                  meta={{ category: kindOf(l, cat), title: l.title, icon_url: l.icon_url }}
                                />
                                {l.provider === 'spigot' && l.external ? (
                                  <span className="mf-paid">Elsewhere</span>
                                ) : null}
                                <BadgeTags item={`${l.provider ?? 'modrinth'}:${l.project_id}`} small />
                              </b>
                              <small dir="auto">
                                {r.author} · {l.description}
                              </small>
                            </div>
                          </div>
                        </td>
                        {cols.map((c) => (
                          <td key={c} className={RIGHT.has(c) ? 'num' : undefined}>
                            {cell(r, c)}
                          </td>
                        ))}
                        <td className="ac">{actCell(l)}</td>
                      </tr>
                      {open ? (
                        <tr className="xr">
                          <td colSpan={cols.length + 3}>
                            <Expand
                              r={r}
                              target={target}
                              link={
                                <Link className="mf-btn sm" {...itemLink(l, kindOf(l, cat))}>
                                  {copy('Open page', 'פתיחת עמוד')}
                                </Link>
                              }
                              onCompare={() => {
                                const others = rows.filter(
                                  (x) =>
                                    listingKey(x.l) !== listingKey(l) &&
                                    (x.l.categories ?? []).some((c) => (l.categories ?? []).includes(c)),
                                );
                                setCmp([r, ...others.slice(0, 2)]);
                              }}
                            />
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="mf-gfoot">
          <span className="keys">
            <kbd>j</kbd> <kbd>k</kbd> move · <kbd>x</kbd> select · <kbd>o</kbd> expand · <kbd>c</kbd> compare
            · <kbd>i</kbd> install · <kbd>Ctrl K</kbd> commands
          </span>
          <span className="pg">
            {!pending && rows.length ? (
              <span className="cnt">
                {currentPage * PER + 1}–{currentPage * PER + rows.length} {copy('of', 'מתוך')}{' '}
                {total.toLocaleString('en')}
              </span>
            ) : null}
            <span>
              {copy('Page', 'עמוד')} {currentPage + 1} {copy('of', 'מתוך')} {pages.toLocaleString('en')}
            </span>
            <button
              type="button"
              className="mf-btn xs icon"
              aria-label={copy('Previous page', 'העמוד הקודם')}
              disabled={pending || currentPage === 0}
              onClick={() => {
                setPage(currentPage - 1);
                setKb(-1);
              }}
            >
              <G n="chevL" size={13} />
            </button>
            <button
              type="button"
              className="mf-btn xs icon"
              aria-label={copy('Next page', 'העמוד הבא')}
              disabled={pending || currentPage + 1 >= pages}
              onClick={() => {
                setPage(currentPage + 1);
                setKb(-1);
              }}
            >
              <G n="chevR" size={13} />
            </button>
            {about && !pending && windowPages >= MAX_WINDOW_PAGES ? (
              <span>
                {copy('Search limit reached. Refine your filters.', 'הגעתם למגבלת החיפוש. צמצמו את המסננים.')}
              </span>
            ) : null}
            {about && !pending && windowPages < MAX_WINDOW_PAGES ? (
              <button
                type="button"
                className="mf-btn sm"
                onClick={() => {
                  setWindowPages((n) => Math.min(MAX_WINDOW_PAGES, n + WINDOW_PAGES));
                  setPage(0);
                  setKb(-1);
                }}
              >
                {copy('Load more results', 'טעינת תוצאות נוספות')}
              </button>
            ) : null}
          </span>
        </div>
      </div>
      <div
        className={`mf-bulk${sel.size ? ' on' : ''}`}
        role="region"
        aria-label={copy('Selection', 'בחירה')}
        inert={!sel.size}
      >
        {sel.size ? (
          <>
            <span className="stack" aria-hidden="true">
              {[...sel.values()].slice(0, 4).map((r) => (
                <ItemIcon key={listingKey(r.l)} title={r.l.title} url={r.l.icon_url} size="sm" />
              ))}
            </span>
            <b>{sel.size}</b> selected
            <span className="sepv" />
            <button
              type="button"
              className="mf-btn sm"
              disabled={sel.size < 2}
              onClick={() => setCmp([...sel.values()])}
            >
              <G n="compare" size={13} />
              {copy('Compare', 'השוואה')}
            </button>
            {votesOn ? (
              <>
                <SavePop
                  align="start"
                  items={[...sel.values()].map((r) => ({
                    ...keyOf(r.l.provider, r.l.project_id),
                    category: kindOf(r.l, cat),
                    title: r.l.title,
                    icon_url: r.l.icon_url,
                  }))}
                  trigger={
                    <button type="button" className="mf-btn sm">
                      <Bookmark />
                      {copy('Save', 'שמירה')}
                    </button>
                  }
                />
                <WatchAll rows={[...sel.values()]} cat={cat} />
              </>
            ) : null}
            <button
              type="button"
              className="mf-btn sm pri"
              disabled={!installable}
              onClick={installNext}
              title="Opens the install for each one in turn"
            >
              <Icon name="layers" size={13} />
              {installable > 1 ? `Install ${installable}, one by one` : 'Install'}
            </button>
            <button
              type="button"
              className="mf-btn sm icon ghost"
              aria-label={copy('Clear selection', 'ניקוי הבחירה')}
              onClick={() => setSel(new Map())}
            >
              <Icon name="x" size={14} />
            </button>
          </>
        ) : null}
      </div>
      <Compare
        rows={cmp}
        target={target}
        cat={cat}
        has={has}
        onClose={() => setCmp(null)}
        onRemove={(id) => {
          const n = (cmp ?? []).filter((x) => listingKey(x.l) !== id);
          setCmp(n.length < 2 ? null : n);
        }}
        action={actCell}
      />
    </section>
  );
}

/** Add filter / edit filter (fused.html filterPop): field, operator, value, quick presets. */
function AddFilter({
  existing,
  localView = false,
  onSave,
  trigger,
}: {
  existing?: Filter;
  localView?: boolean;
  onSave: (f: Omit<Filter, 'id'>) => void;
  trigger: ReactNode;
}) {
  const copy = useMarketCopy();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState<FieldId>(existing?.f ?? (localView ? 'name' : 'dl'));
  const [o, setO] = useState<Op>(existing?.o ?? (localView ? 'contains' : '≥'));
  const [v, setV] = useState(String(existing?.v ?? ''));
  const [bad, setBad] = useState(false);
  const fields = (Object.keys(FIELDS) as FieldId[]).filter(
    (k) => !localView || k === 'name' || k === 'votes',
  );
  const save = () => {
    const raw = v.trim();
    const num = Number.parseFloat(raw);
    if (!raw || (FIELDS[f].num && Number.isNaN(num))) {
      setBad(true);
      return;
    }
    onSave({ f, o, v: FIELDS[f].num ? num : raw });
    setOpen(false);
    if (!existing) setV('');
  };
  return (
    <Popover
      open={open}
      onOpenChange={(x) => {
        setOpen(x);
        setBad(false);
      }}
      label={existing ? copy('Edit filter', 'עריכת מסנן') : copy('Add filter', 'הוספת מסנן')}
      className="mkf mf-afpop"
      trigger={trigger}
    >
      <form
        className="mf-af"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="t">
          {existing ? copy('Edit filter', 'עריכת מסנן') : copy('Add filter', 'הוספת מסנן')}
        </div>
        <Select
          label={copy('Field', 'שדה')}
          value={f}
          onChange={(x) => {
            const k = x as FieldId;
            setF(k);
            setO(FIELDS[k].ops[0] as Op);
          }}
          width="100%"
          options={fields.map((k) => ({ value: k, label: FIELDS[k].label }))}
        />
        <div className="rw">
          <Select
            label={copy('Operator', 'תנאי')}
            width={96}
            value={o}
            onChange={(x) => setO(x as Op)}
            options={FIELDS[f].ops.map((x) => ({ value: x, label: x }))}
          />
          <input
            aria-label={copy('Value', 'ערך')}
            aria-invalid={bad || undefined}
            className={bad ? 'mf-bad' : undefined}
            value={v}
            inputMode={FIELDS[f].num ? 'decimal' : 'text'}
            onChange={(e) => {
              setV(e.target.value);
              setBad(false);
            }}
          />
        </div>
        {FIELDS[f].presets.length ? (
          <div className="rw">
            {FIELDS[f].presets.map((p) => (
              <button key={p} type="button" className="mf-btn xs" onClick={() => setV(String(p))}>
                {FIELDS[f].show(p)}
              </button>
            ))}
          </div>
        ) : null}
        <div className="rw end">
          <button type="button" className="mf-btn sm ghost" onClick={() => setOpen(false)}>
            {copy('Cancel', 'ביטול')}
          </button>
          <button type="submit" className="mf-btn sm pri">
            {existing ? copy('Save', 'שמירה') : copy('Add', 'הוספה')}
          </button>
        </div>
      </form>
    </Popover>
  );
}

/** An expanded row (fused.html expand): where it runs (loader × Minecraft), about, and actions. */
function Expand({
  r,
  target,
  link,
  onCompare,
}: {
  r: Row;
  target: T;
  link: ReactNode;
  onCompare: () => void;
}) {
  const l = r.l;
  const rel = [...new Set((l.versions ?? []).filter((v) => /^\d+(\.\d+)+$/.test(v)))].sort(cmpMc);
  const mcs = rel.slice(-8);
  if (target?.version && !mcs.includes(target.version)) {
    mcs.push(target.version);
    mcs.sort(cmpMc);
    if (mcs.length > 8) mcs.splice(mcs.indexOf(target.version) === 0 ? 8 : 0, 1);
  }
  const js = loadersOf(l).slice(0, 6);
  if (target?.software && !js.includes(target.software)) js.push(target.software);
  const LOADERS = new Set([
    ...js,
    'paper',
    'spigot',
    'bukkit',
    'velocity',
    'bungeecord',
    'waterfall',
    'purpur',
    'folia',
    'fabric',
    'forge',
    'neoforge',
    'quilt',
  ]);
  const genres = (l.categories ?? []).filter((c) => !LOADERS.has(c));
  const anyJar = !loadersOf(l).length;
  const rowsJ = js.length ? js : anyJar ? ['any'] : [];
  return (
    <div className="mf-xbody">
      <div>
        <h4>Where it runs{target ? ` · white box is ${target.serverName}` : ''}</h4>
        {mcs.length && rowsJ.length ? (
          <div className="mf-heat" style={{ gridTemplateColumns: `96px repeat(${mcs.length}, 1fr)` }}>
            <span />
            {mcs.map((m) => (
              <span key={m} className="c">
                {m}
              </span>
            ))}
            {rowsJ.map((j) => (
              <Fragment key={j}>
                <span className="lj">
                  {j !== 'any' && softwareLogo(j) ? (
                    <img src={softwareLogo(j) ?? ''} alt="" width={14} height={14} />
                  ) : null}
                  {j === 'any' ? 'Any server' : softwareName(j)}
                </span>
                {mcs.map((m) => {
                  const ok = (anyJar || loadersOf(l).includes(j)) && rel.includes(m);
                  const here = j === target?.software && m === target?.version;
                  return (
                    <i
                      key={m}
                      className={`${ok ? 'y' : ''}${here ? ' t' : ''}`}
                      title={`${j === 'any' ? 'Any server' : softwareName(j)} ${m}: ${ok ? 'listed' : 'not listed'}`}
                    />
                  );
                })}
              </Fragment>
            ))}
          </div>
        ) : (
          <p className="mf-dimc">The source lists no versions.</p>
        )}
      </div>
      <div>
        <h4>About{l.date_modified ? ` · updated ${ago(l.date_modified)}` : ''}</h4>
        <p className="mf-xdesc">{l.description}</p>
        {genres.length ? (
          <div className="mf-xcats">
            {genres.map((c) => (
              <span key={c} className="mf-chip">
                <Icon name={(GENRE_ICON[c] ?? 'layers') as IconName} size={12} />
                {c.replace(/-/g, ' ')}
              </span>
            ))}
          </div>
        ) : null}
      </div>
      <div>
        <h4>Published on</h4>
        {l.sources.map((s) => (
          <div key={s.provider} className="mf-xsrc">
            {platformLogo(s.provider) ? (
              <img src={platformLogo(s.provider) ?? ''} alt="" width={16} height={16} />
            ) : null}
            {PLATFORM[s.provider] ?? s.provider}
            <span className="mf-dimc">{compactNumber(s.downloads)} downloads</span>
          </div>
        ))}
        <div className="mf-xact">
          {link}
          <button type="button" className="mf-btn sm" onClick={onCompare}>
            <G n="compare" size={12} />
            Compare
          </button>
        </div>
      </div>
    </div>
  );
}

/** The compare drawer (fused.html openCompare): one column per item, ★ on the best value of each row. */
function Compare({
  rows,
  target,
  cat,
  has,
  onClose,
  onRemove,
  action,
}: {
  rows: Row[] | null;
  target: T;
  cat: CategoryId | 'all';
  has: (l: Listing) => boolean;
  onClose: () => void;
  onRemove: (id: string) => void;
  action: (l: Listing) => ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [onlyDiff, setOnlyDiff] = useState(false);
  const open = !!rows && rows.length > 1;
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal?.();
    if (!open && d.open) d.close?.();
  }, [open]);
  const its = (rows ?? []).slice(0, 4);
  const vOrder = (r: Row) => {
    if (has(r.l)) return 1;
    const v = compat(r.l, kindOf(r.l, cat), target);
    return v.tone === 'ok' ? 0 : v.tone === 'no' ? 5 : 3;
  };
  const newest = (r: Row) => {
    const rel = (r.l.versions ?? []).filter((v) => /^\d+(\.\d+)+$/.test(v)).sort(cmpMc);
    return rel[rel.length - 1] ?? '';
  };
  type Line = [string, (r: Row) => ReactNode, ((r: Row) => number) | null, 'max' | 'min' | null];
  const lines: Line[] = [
    [
      target ? `Verdict on ${target.serverName}` : 'Verdict',
      (r) => <Verdict v={compat(r.l, kindOf(r.l, cat), target)} installed={has(r.l)} />,
      vOrder,
      'min',
    ],
    ['Downloads', (r) => compactNumber(r.l.downloads), (r) => r.l.downloads || 0, 'max'],
    ...(its.some((r) => r.votes != null)
      ? ([
          [
            'Votes',
            (r) => (r.votes != null ? r.votes.toLocaleString('en') : '—'),
            (r) => r.votes ?? Number.NEGATIVE_INFINITY,
            'max',
          ],
        ] as Line[])
      : []),
    ...(its.some((r) => r.l.follows)
      ? ([['Followers', (r) => compactNumber(r.l.follows ?? 0), (r) => r.l.follows ?? 0, 'max']] as Line[])
      : []),
    [
      'Last update',
      (r) => (r.l.date_modified ? ago(r.l.date_modified) : '—'),
      (r) => daysAgo(r.l.date_modified),
      'min',
    ],
    ['Minecraft', (r) => mcRange(r.l.versions), null, null],
    ['Newest Minecraft', (r) => newest(r) || '—', null, null],
    ...(cat === 'plugin' || cat === 'mod' || cat === 'modpack'
      ? ([
          [
            'Runs on',
            (r) => <JarStack l={r.l} first={target?.software} n={8} />,
            (r) => loadersOf(r.l).length,
            'max',
          ],
        ] as Line[])
      : []),
    ['License', (r) => r.l.license || '—', null, null],
    [
      'Published on',
      (r) => r.l.sources.map((s) => PLATFORM[s.provider] ?? s.provider).join(', '),
      (r) => r.l.sources.length,
      'max',
    ],
  ];
  return (
    <dialog
      ref={ref}
      className="mkf mf-cmp"
      aria-labelledby="mf-cmp-h"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
    >
      {open ? (
        <div className="mf-cin">
          <div className="mf-chd">
            <h2 id="mf-cmp-h">Compare {its.length}</h2>
            <span className="mf-dimc">★ marks the best value in each row</span>
            <label className="mf-check" style={{ marginLeft: 'auto' }}>
              <input type="checkbox" checked={onlyDiff} onChange={(e) => setOnlyDiff(e.target.checked)} />
              Only differences
            </label>
            <button type="button" className="mf-btn sm icon ghost" aria-label="Close" onClick={onClose}>
              <Icon name="x" size={16} />
            </button>
          </div>
          <div className="mf-cbody">
            <table className="mf-ct">
              <thead>
                <tr>
                  <td />
                  {its.map((r) => (
                    <th key={listingKey(r.l)} scope="col">
                      <div className="mf-chead">
                        <ItemIcon title={r.l.title} url={r.l.icon_url} />
                        <b>{r.l.title}</b>
                        <span className="mf-dimc">{r.author}</span>
                        <span className="hb">
                          {action(r.l)}
                          <button
                            type="button"
                            className="mf-btn sm ghost"
                            onClick={() => onRemove(listingKey(r.l))}
                            aria-label={`Remove ${r.l.title} from the comparison`}
                          >
                            Remove
                          </button>
                        </span>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {lines.map(([lab, show, val, best]) => {
                  const vals = val ? its.map(val) : [];
                  const goal = val && best ? (best === 'max' ? Math.max(...vals) : Math.min(...vals)) : null;
                  const same = val
                    ? vals.every((x) => x === vals[0])
                    : its.every((r) => String(show(r)) === String(show(its[0] as Row)));
                  if (onlyDiff && same) return null;
                  return (
                    <tr key={lab}>
                      <th scope="row">{lab}</th>
                      {its.map((r, n) => (
                        <td
                          key={listingKey(r.l)}
                          className={goal !== null && !same && vals[n] === goal ? 'best' : undefined}
                        >
                          {show(r)}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </dialog>
  );
}

function Bookmark() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M6 3h12v18l-6-4-6 4z" />
    </svg>
  );
}

/** The bulk bar's Watch: watches every selected add-on (the ones already watched stay as they are). */
function WatchAll({ rows, cat }: { rows: Row[]; cat: CategoryId | 'all' }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="mf-btn sm"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        let n = 0;
        try {
          for (const r of rows) {
            const k = keyOf(r.l.provider, r.l.project_id);
            if (qc.getQueryData<Social | null>(socialKey(k))?.watching) continue;
            const s = await watch(k.provider, k.project_id, {
              category: kindOf(r.l, cat),
              title: r.l.title,
              icon_url: r.l.icon_url ?? null,
            });
            qc.setQueryData(socialKey(k), s);
            n++;
          }
          toast({ title: n ? `Watching ${n} more` : 'Already watching them all', tone: 'ok' });
        } catch (e) {
          toast({ title: 'Couldn’t watch them all', description: (e as Error).message, tone: 'error' });
        } finally {
          setBusy(false);
          void qc.invalidateQueries({ queryKey: watchesKey });
        }
      }}
    >
      <G n="star" size={13} />
      Watch
    </button>
  );
}
