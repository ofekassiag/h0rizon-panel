// The marketplace's own frame (owner 2026-11-17: on a plugin/mod/preset page the bar with Marketplace, Search,
// Install into, My library and Publish preset stays). A layout route around /market, item and creator pages: the
// bar and category pills stay mounted, only the content under them changes (with the page fade).
import type { CategoryId } from '@h0/core/marketCatalog';
import { compactNumber, getCategories, searchCatalog } from '@h0/core/marketCatalog';
import { softwareName } from '@h0/core/marketCompat';
import { listPresets } from '@h0/core/marketPresets';
import { Button, Icon, type IconName, Menu } from '@h0/ds';
import { useQueries, useQuery } from '@tanstack/react-query';
import { Link, Outlet, useLocation, useNavigate, useSearch } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { PublishWizard } from './PublishWizard';
import { targetLabel, useMarketTarget } from './target';

export const CATS: { id: CategoryId | 'discover'; label: string; icon: IconName; soon?: boolean }[] = [
  { id: 'discover', label: 'Discover', icon: 'spark' },
  { id: 'plugin', label: 'Plugins', icon: 'plug' },
  { id: 'mod', label: 'Mods', icon: 'box' },
  { id: 'modpack', label: 'Modpacks', icon: 'archive' },
  { id: 'datapack', label: 'Datapacks', icon: 'file' },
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
    queryFn: ({ signal }) => getCategories(signal),
    staleTime: 600_000,
    retry: false,
  });
  return !!cats.data?.find((c) => c.id === 'world')?.providers.length;
}

/** A pill that can't be opened yet (Worlds without a CurseForge key). */
export const isSoon = (id: string, worlds: boolean) =>
  id === 'world' ? !worlds : !!CATS.find((c) => c.id === id)?.soon;

/** Pill counts: one tiny search per category (cached for an hour). */
export function useCatCounts() {
  const worlds = useWorldsOn();
  const counts = useQueries({
    queries: COUNTED.map((c) => ({
      queryKey: ['market', 'count', c.id],
      queryFn: async () =>
        c.id === 'preset'
          ? ((await listPresets({}))?.total ?? null)
          : ((
              await searchCatalog(c.id === 'world' ? 'curseforge' : 'modrinth', {
                category: c.id as CategoryId,
                q: '',
                offset: 0,
              })
            )?.total_hits ?? null),
      enabled: c.id !== 'world' || worlds,
      staleTime: 3_600_000,
      retry: false,
    })),
  });
  return (id: string) => {
    const n = counts[COUNTED.findIndex((c) => c.id === id)]?.data;
    return typeof n === 'number' && n > 0 ? compactNumber(n) : null;
  };
}

export function MarketShell() {
  const loc = useLocation();
  const search = useSearch({ strict: false }) as Search;
  const navigate = useNavigate();
  const t = useMarketTarget();
  const target = t.target;
  const [pub, setPub] = useState(false);
  const home = loc.pathname === '/market';
  const worlds = useWorldsOn();
  // on an item page the pill of its category stays lit; the search box starts empty there
  const cat = (CATS.find((c) => c.id === search.category && !isSoon(c.id, worlds))?.id ??
    (home ? 'discover' : null)) as CategoryId | 'discover' | null;
  const countOf = useCatCounts();
  const [q, setQ] = useState(home ? (search.q ?? '') : '');
  const box = useRef<HTMLInputElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the box follows the address when you navigate
  useEffect(() => setQ(home ? (search.q ?? '') : ''), [loc.pathname, search.category]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.key === '/' && !/INPUT|TEXTAREA/.test(el.tagName) && !el.isContentEditable) {
        e.preventDefault();
        box.current?.focus();
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  const go = (category: string | undefined, query?: string) =>
    void navigate({ to: '/market', search: { category, q: query || undefined } as never });
  // one search box (owner, 2026-11-17: no second bar): inside a category on /market it searches as you type
  useEffect(() => {
    if (!home || !cat || cat === 'discover' || q.trim() === (search.q ?? '')) return;
    const h = setTimeout(
      () =>
        void navigate({
          to: '/market',
          search: { category: cat, q: q.trim() || undefined } as never,
          replace: true,
        }),
      350,
    );
    return () => clearTimeout(h);
  }, [q, cat, home, search.q, navigate]);
  const browse = cat && cat !== 'discover' && cat !== 'preset' ? cat : null;
  return (
    <div className="mk3 h0-mkshell">
      <div className="mk3-top">
        <h2>Marketplace</h2>
        <form
          className="spill"
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            go(cat && cat !== 'discover' ? cat : 'plugin', q);
          }}
        >
          <Icon name="search" size={14} />
          <input
            ref={box}
            placeholder={
              browse
                ? `Search ${countOf(browse) ?? ''} ${(TYPE[browse] ?? 'item').toLowerCase()}s`.replace(
                    '  ',
                    ' ',
                  )
                : 'Search plugins, mods, datapacks and presets'
            }
            aria-label="Search the marketplace"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <kbd>/</kbd>
        </form>
        <Menu
          align="end"
          trigger={
            <button
              type="button"
              className="addr tgt"
              aria-haspopup="menu"
              aria-label={`Install into ${targetLabel(target)}. Change`}
            >
              <Icon name="box" size={14} />
              <span className="mute">Install into</span>{' '}
              {target ? targetLabel(target) : t.loading ? 'Loading…' : 'No server'}
              <Icon name="chev" size={14} />
            </button>
          }
          items={[
            ...t.servers.map((s) => ({
              kind: 'check' as const,
              label: s.name,
              checked: s.uuid_short === target?.server && !target?.instance,
              onCheckedChange: () => t.set({ server: s.uuid_short, instance: null }),
            })),
            ...t.targets
              .filter((x) => x.instance)
              .map((x) => ({
                kind: 'check' as const,
                label: `› ${x.name}`,
                checked: x.instance === target?.instance,
                onCheckedChange: () => t.set({ server: x.server, instance: x.instance }),
              })),
          ]}
        />
        <Link className="pbtn ol" to="/market/library">
          <Icon name="list" size={14} />
          My library
        </Link>
        <Button variant="outline" icon="upload" disabled={!target} onClick={() => setPub(true)}>
          Publish preset
        </Button>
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
      </div>
      <nav className="mk3-cats" aria-label="Categories">
        {CATS.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={cat === c.id}
            disabled={isSoon(c.id, worlds)}
            onClick={() => {
              setQ('');
              go(c.id === 'discover' ? undefined : c.id);
            }}
          >
            <Icon name={c.icon} size={14} />
            {c.label}
            {isSoon(c.id, worlds) ? (
              <small>soon</small>
            ) : countOf(c.id) ? (
              <small>{countOf(c.id)}</small>
            ) : null}
          </button>
        ))}
      </nav>
      <div key={loc.pathname} className="h0-mk-body h0-in-up">
        <Outlet />
      </div>
    </div>
  );
}
