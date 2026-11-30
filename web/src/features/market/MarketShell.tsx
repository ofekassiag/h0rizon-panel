// The marketplace's own frame (owner 2026-11-17: on a plugin/mod/preset page the bar with Marketplace, Search,
// Install into, My library and Publish preset stays). A layout route around /market, item and creator pages: the
// bar and category pills stay mounted, only the content under them changes (with the page fade).

import { softwareLogo } from '@h0/core/logos';
import type { CategoryId } from '@h0/core/marketCatalog';
import { compactNumber, getCategories, searchCatalog } from '@h0/core/marketCatalog';
import { softwareName } from '@h0/core/marketCompat';
import { listPresets } from '@h0/core/marketPresets';
import { Icon, type IconName, Menu } from '@h0/ds';
import { useQueries, useQuery } from '@tanstack/react-query';
import { Outlet, useLocation, useNavigate, useSearch } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { InDock } from '@/shell/dockSlot';
import './market.css';
import { useAllCollections, useWatches } from './social';
import './social.css';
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
  const [suggOpen, setSuggOpen] = useState(false);
  const [suggIdx, setSuggIdx] = useState(-1);
  const [recent, setRecent] = useState<string[]>(() => (typeof window === 'undefined' ? [] : readRecent()));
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
  const go = (category: string | undefined, query?: string, loader?: string) => {
    if (query?.trim()) setRecent(saveRecent(query));
    setSuggOpen(false);
    setSuggIdx(-1);
    void navigate({
      to: '/market',
      search: { category, q: query?.trim() || undefined, loader: loader || undefined } as never,
    });
  };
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
  const lib = loc.pathname === '/market/library';
  const colls = loc.pathname === '/market/collections' || loc.pathname.startsWith('/market/collections/');
  const watchPage = loc.pathname === '/market/watching';
  const tab = lib
    ? 'library'
    : colls
      ? 'collections'
      : watchPage
        ? 'watching'
        : home && cat && cat !== 'discover'
          ? 'browse'
          : home
            ? 'discover'
            : null;
  const collCount = useAllCollections().list.length;
  const watches = useWatches().data;
  const logo = target?.software ? softwareLogo(target.software) : null;
  const needle = q.trim().toLowerCase();
  const matchedRecent = needle ? recent.filter((x) => x.toLowerCase().includes(needle)) : recent;
  const matchedJumps = needle
    ? QUICK_JUMPS.filter((j) => j.label.toLowerCase().includes(needle) || j.loader?.includes(needle)).slice(
        0,
        5,
      )
    : QUICK_JUMPS.slice(0, 5);
  type SuggItem = { kind: 'recent'; term: string } | { kind: 'jump'; jump: (typeof QUICK_JUMPS)[number] };
  const suggItems: SuggItem[] = [
    ...matchedRecent.map((term) => ({ kind: 'recent' as const, term })),
    ...matchedJumps.map((jump) => ({ kind: 'jump' as const, jump })),
  ];
  const pickSugg = (it: SuggItem) => {
    if (it.kind === 'recent') {
      setQ(it.term);
      go(cat && cat !== 'discover' ? cat : defaultKind(target?.software), it.term);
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
            <h2>Marketplace</h2>
            <nav className="mf-tabs" aria-label="Marketplace">
              <button
                type="button"
                className="mf-tab"
                aria-current={tab === 'discover' ? 'page' : undefined}
                onClick={() => {
                  setQ('');
                  go(undefined);
                }}
              >
                Discover
              </button>
              <button
                type="button"
                className="mf-tab"
                aria-current={tab === 'browse' ? 'page' : undefined}
                onClick={() => go(cat && cat !== 'discover' ? cat : defaultKind(target?.software))}
              >
                Browse
              </button>
              <button
                type="button"
                className="mf-tab"
                aria-current={tab === 'collections' ? 'page' : undefined}
                onClick={() => void navigate({ to: '/market/collections' })}
              >
                Collections
                {collCount ? <small className="mf-tabc num">{collCount}</small> : null}
              </button>
              {watches !== null ? (
                <button
                  type="button"
                  className="mf-tab"
                  aria-current={tab === 'watching' ? 'page' : undefined}
                  onClick={() => void navigate({ to: '/market/watching' })}
                >
                  Watching
                  {watches?.length ? <small className="mf-tabc num">{watches.length}</small> : null}
                </button>
              ) : null}
              <button
                type="button"
                className="mf-tab"
                aria-current={tab === 'library' ? 'page' : undefined}
                onClick={() => void navigate({ to: '/market/library' })}
              >
                My library
              </button>
            </nav>
            <form
              className="mf-search"
              role="search"
              onSubmit={(e) => {
                e.preventDefault();
                if (suggOpen && suggIdx >= 0 && suggItems[suggIdx]) {
                  pickSugg(suggItems[suggIdx]);
                  return;
                }
                go(cat && cat !== 'discover' ? cat : defaultKind(target?.software), q);
              }}
            >
              <Icon name="search" size={16} />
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
                onFocus={() => setSuggOpen(true)}
                onBlur={() => window.setTimeout(() => setSuggOpen(false), 140)}
                onChange={(e) => {
                  setQ(e.target.value);
                  setSuggOpen(true);
                  setSuggIdx(-1);
                }}
                onKeyDown={(e) => {
                  if (!suggOpen || !suggItems.length) return;
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setSuggIdx((i) => (i + 1) % suggItems.length);
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setSuggIdx((i) => (i <= 0 ? suggItems.length - 1 : i - 1));
                  } else if (e.key === 'Escape') {
                    setSuggOpen(false);
                    setSuggIdx(-1);
                  }
                }}
              />
              <kbd>/</kbd>
              {suggOpen && suggItems.length ? (
                <div className="mf-sugg" role="listbox" aria-label="Search suggestions">
                  {matchedRecent.length ? (
                    <div className="mf-sugg-h">
                      <span>Recent</span>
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
                        Clear
                      </button>
                    </div>
                  ) : null}
                  {suggItems.map((it, idx) => {
                    const isFirstJump = it.kind === 'jump' && idx === matchedRecent.length;
                    const jLogo = it.kind === 'jump' && it.jump.loader ? softwareLogo(it.jump.loader) : null;
                    return (
                      <div key={it.kind === 'recent' ? `r:${it.term}` : `j:${it.jump.label}`}>
                        {isFirstJump ? (
                          <div className="mf-sugg-h">
                            <span>Quick jump</span>
                          </div>
                        ) : null}
                        <button
                          type="button"
                          role="option"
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
                              <small>Search</small>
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
                </div>
              ) : null}
            </form>
            <Menu
              align="end"
              trigger={
                <button type="button" className="mf-for" aria-haspopup="menu">
                  {logo ? <img src={logo} alt="" width={18} height={18} /> : <Icon name="box" size={16} />}
                  <span className="mf-dim">For</span>{' '}
                  <bdi>
                    {target
                      ? target.instance
                        ? `${target.serverName} › ${target.name}`
                        : target.serverName
                      : t.loading
                        ? 'Loading…'
                        : t.servers.length
                          ? 'Pick a server to see what works'
                          : 'No server'}
                  </bdi>
                  {target?.software ? (
                    <span className="mc">
                      {softwareName(target.software)} {target.version ?? ''}
                    </span>
                  ) : null}
                  <span className="h0-sr">, change where to install</span>
                  <Icon name="chev" size={14} />
                </button>
              }
              items={[
                { kind: 'label', label: 'Install into' },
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
                { kind: 'separator' },
                {
                  label: 'Publish preset',
                  icon: 'upload',
                  disabled: !target,
                  onSelect: () => setPub(true),
                },
              ]}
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
            setQ('');
            go(id);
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
  return (
    <nav className="mf-kinds" aria-label="Kinds">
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
          {c.label}
          {isSoon(c.id, worlds) ? <small>soon</small> : countOf(c.id) ? <small>{countOf(c.id)}</small> : null}
        </button>
      ))}
    </nav>
  );
}
