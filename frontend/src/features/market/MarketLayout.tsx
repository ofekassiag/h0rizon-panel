import { useQuery } from '@tanstack/react-query';
import { createContext, lazy, Suspense, useContext, useEffect, useMemo, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router';
import { Icon } from '@/components/ui/Icon';
import { Loading, Skeleton } from '@/components/ui/Skeleton';
import {
  CATEGORY_FALLBACK,
  type Category,
  type CategoryId,
  getCategories,
  isCategory,
} from '@/lib/marketCatalog';
import { setParam } from './components';
import { TargetPicker, targetKey, useSelectedTarget, useTargets } from './targets';

const SavePresetDialog = lazy(() =>
  import('./presets/SavePresetDialog').then((m) => ({ default: m.SavePresetDialog })),
);

export const categoriesQuery = {
  queryKey: ['market', 'categories'] as const,
  queryFn: ({ signal }: { signal?: AbortSignal }) => getCategories(signal).catch(() => null),
  staleTime: 10 * 60_000,
  retry: false,
};

type Targets = ReturnType<typeof useTargets>;

export interface MarketShell {
  targets: Targets['targets'];
  targetsPending: boolean;
  target: ReturnType<typeof useSelectedTarget>[0];
  setTarget: (key: string) => void;
  /** category list; the built-in fallback until (or unless) the extension answers */
  categories: Category[];
  /** the category the page shows, or null on the home page */
  current: CategoryId | null;
  /** what fits the selected target: mods for mod loaders, plugins otherwise */
  natural: CategoryId;
  /** the search text (`?q=`), owned by the shell so it survives tab changes */
  q: string;
}

const Ctx = createContext<MarketShell | null>(null);

/** The shell's state (target, categories, search text) for the pages rendered inside `MarketLayout`. */
export function useMarketShell(): MarketShell {
  const c = useContext(Ctx);
  if (!c) throw new Error('useMarketShell must be used inside MarketLayout');
  return c;
}

/** Category chips. */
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

const MOD_LOADERS = ['fabric', 'quilt', 'forge', 'neoforge'];

/**
 * Marketplace frame (`/market`, `/market/c/:category`): title, install target, search, shortcuts and the category
 * chips stay mounted while you switch tabs; only the container below them (rails, results, presets) changes.
 * Other market routes (item, preset, library, …) render on their own. With an older extension (categories route
 * answers 404) the frame steps aside and the page shows the v0.5 add-on browser.
 */
export function MarketLayout() {
  const loc = useLocation();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const cats = useQuery(categoriesQuery);
  const { targets, pending: targetsPending } = useTargets();
  const [target, setTarget] = useSelectedTarget(targets, params.get('server'));
  const [saving, setSaving] = useState(false);
  const categories = cats.data ?? CATEGORY_FALLBACK;

  const seg = loc.pathname.replace(/\/+$/, '').split('/'); // ['', 'market', 'c', 'plugin']
  const onHome = seg.length === 2;
  const onCategory = seg[2] === 'c' && seg.length === 4;
  const framed = onHome || onCategory;
  const raw = onCategory ? seg[3] : undefined;
  const current: CategoryId | null = isCategory(raw) ? raw : null;
  const natural: CategoryId = MOD_LOADERS.includes(target?.software ?? '') ? 'mod' : 'plugin';
  const q = onCategory ? (params.get('q') ?? '') : '';

  // the search box types ahead: it narrows the open tab, or opens the one that fits the target from home
  const [text, setText] = useState(q);
  useEffect(() => setText(q), [q]);
  useEffect(() => {
    if (!framed || text === q) return;
    const t = setTimeout(() => {
      if (onCategory) setParams(setParam('q', text || null), { replace: true });
      else if (text.trim()) nav(`/market/c/${natural}?q=${encodeURIComponent(text.trim())}`);
    }, 350);
    return () => clearTimeout(t);
  }, [text, q, framed, onCategory, natural, nav, setParams]);

  const value = useMemo<MarketShell>(
    () => ({ targets, targetsPending, target, setTarget, categories, current, natural, q }),
    [targets, targetsPending, target, setTarget, categories, current, natural, q],
  );

  if (cats.isPending && framed)
    return (
      <Loading>
        <Skeleton h={300} r={14} />
      </Loading>
    );
  if (!framed || cats.data === null)
    return (
      <Ctx.Provider value={value}>
        <Outlet />
      </Ctx.Provider>
    );

  return (
    <Ctx.Provider value={value}>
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
          <form
            role="search"
            className="spill grow mk-search"
            onSubmit={(e) => {
              e.preventDefault();
              nav(
                `/market/c/${current ?? natural}${text.trim() ? `?q=${encodeURIComponent(text.trim())}` : ''}`,
              );
            }}
          >
            <Icon name="search" size={14} />
            <input
              aria-label="Search the marketplace"
              placeholder="Search plugins, mods, packs…"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </form>
          <Link to="/market/library" className="pbtn ol">
            <Icon name="lib" size={14} /> My library
          </Link>
          <Link to="/market/collections" className="pbtn ol">
            Collections
          </Link>
          <button type="button" className="pbtn wh" onClick={() => setSaving(true)}>
            <Icon name="plus" size={14} /> Save as preset
          </button>
        </div>
        <CategoryNav categories={categories} current={current} />
        <div className="mk-content">
          <Outlet />
        </div>
      </div>
      {saving ? (
        <Suspense fallback={null}>
          <SavePresetDialog
            preferKey={target ? targetKey(target) : null}
            onClose={() => setSaving(false)}
            onSaved={(slug) => {
              setSaving(false);
              nav(`/market/presets/${encodeURIComponent(slug)}`);
            }}
          />
        </Suspense>
      ) : null}
    </Ctx.Provider>
  );
}
