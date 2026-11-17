// Marketplace (design system MarketplaceHome): search, Install into, category pills with counts, a featured hero,
// shelves (hint, arrows, See all), the Server presets shelf, and the browse area with filters and result rows.
// Plugins come from Modrinth, Hangar and SpigotMC at once, one row per project (marketFuse). Presets install as a
// new instance: View opens New instance on the target server with the preset chosen. Catalog from the extension (@h0/core/marketCatalog); verdicts per
// card from @h0/core/marketCompat; Install opens InstallDialog (the engine's plan is the exact check).

import { platformLogo, softwareLogo } from '@h0/core/logos';
import type { ProviderId } from '@h0/core/market';
import {
  type CategoryId,
  compactNumber,
  getHome,
  httpsOnly,
  type Listing,
  SORTS,
  type SortId,
  searchCatalog,
} from '@h0/core/marketCatalog';
import { hueOf, loadersFor, type QuickCompat, softwareName } from '@h0/core/marketCompat';
import { getInstalled } from '@h0/core/marketEngine';
import { type Fused, fuse, PLATFORM } from '@h0/core/marketFuse';
import { listPresets, type PresetCard } from '@h0/core/marketPresets';
import { getSpigotAuthor, searchSpigot, toListing } from '@h0/core/spiget';
import { ago } from '@h0/core/time';
import {
  Button,
  Dot,
  EmptyState,
  Icon,
  IconButton,
  type IconName,
  Menu,
  Select,
  Skeleton,
  Switch,
  toast,
} from '@h0/ds';
import { keepPreviousData, useQueries, useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { Fragment, useEffect, useRef, useState } from 'react';
import { useMcVersions } from '@/features/instances/mcjarsQueries';
import { compat, useChecks } from './checked';
import { InstallDialog, type InstallItem } from './InstallDialog';
import { SpigotInstallDialog, type SpigotItem } from './Spigot';
import { targetLabel, useMarketTarget } from './target';

const CATS: { id: CategoryId | 'discover'; label: string; icon: IconName; soon?: boolean }[] = [
  { id: 'discover', label: 'Discover', icon: 'spark' },
  { id: 'plugin', label: 'Plugins', icon: 'plug' },
  { id: 'mod', label: 'Mods', icon: 'box' },
  { id: 'modpack', label: 'Modpacks', icon: 'archive' },
  { id: 'datapack', label: 'Datapacks', icon: 'file' },
  { id: 'resourcepack', label: 'Resource packs', icon: 'star' },
  { id: 'preset', label: 'Presets', icon: 'layers' },
  { id: 'world', label: 'Worlds', icon: 'globe', soon: true },
];
const TYPE: Record<string, string> = {
  plugin: 'Plugin',
  mod: 'Mod',
  modpack: 'Modpack',
  datapack: 'Datapack',
  resourcepack: 'Resource pack',
};
const PER = 20;
type Search = { category?: string; q?: string };

/** Engine providers, best first: a merged row installs from the first one it's on. */
const ENGINE: ProviderId[] = ['modrinth', 'hangar'];
/** Hangar's platform names (it has no Purpur/Spigot/Folia tags). */
const HANGAR_LOADERS = ['paper', 'velocity', 'waterfall'];
const PLUGIN_ALL = ['paper', 'purpur', 'spigot', 'bukkit', 'folia', 'velocity', 'bungeecord', 'waterfall'];
const MOD_ALL = ['fabric', 'forge', 'neoforge', 'quilt'];

/** A design-system filter row (`.flt .fr` with a `.cb` checkbox). */
function Check({
  label,
  icon,
  logo,
  on,
  onChange,
}: {
  label: string;
  icon: string;
  /** a real logo (software or source); the icon is the fallback */
  logo?: string | null;
  on: boolean;
  onChange: () => void;
}) {
  return (
    <button type="button" className="fr" role="checkbox" aria-checked={on} onClick={onChange}>
      <span className={`cb h0-cb${on ? ' on' : ''}`} aria-hidden="true">
        {on ? <Icon name="check" size={12} /> : null}
      </span>
      {logo ? (
        <img className="h0-logo" src={logo} alt="" width={16} height={16} loading="lazy" />
      ) : (
        <Icon name={icon as never} size={14} />
      )}
      {label}
    </button>
  );
}

export function MarketPage() {
  useChecks();
  const search = useSearch({ strict: false }) as Search;
  const navigate = useNavigate();
  const t = useMarketTarget();
  const target = t.target;
  const cat = (CATS.find((c) => c.id === search.category && !c.soon)?.id ?? 'discover') as
    | CategoryId
    | 'discover';
  const [q, setQ] = useState(search.q ?? '');
  const [install, setInstall] = useState<InstallItem | null>(null);
  const [spigot, setSpigot] = useState<SpigotItem | null>(null);
  const box = useRef<HTMLInputElement>(null);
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
  // one search box (owner, 2026-11-17: no second bar): inside a category it searches as you type
  useEffect(() => {
    if (cat === 'discover' || q.trim() === (search.q ?? '')) return;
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
  }, [q, cat, search.q, navigate]);
  const defCat: CategoryId = target && loadersFor('mod', target.software)?.length ? 'mod' : 'plugin';
  const browseCat: CategoryId = cat === 'discover' ? defCat : cat;
  const open = (l: Listing, c: CategoryId) =>
    void navigate({
      to: '/market/$provider/$id',
      params: { provider: l.provider ?? 'modrinth', id: l.slug || l.project_id },
      search: { category: c } as never,
    });
  const act = (l: Listing, c: CategoryId) => {
    const v = compat(l, c, target);
    // a merged row installs from the best platform the engine knows; a SpigotMC-only one downloads directly
    const src = (l as Fused).sources?.find((x) => ENGINE.includes(x.provider as ProviderId));
    const provider = (src?.provider ?? l.provider ?? 'modrinth') as ProviderId | 'spigot';
    if (provider === 'spigot' && l.external) open(l, c);
    else if (v.action === 'install' && provider === 'spigot')
      setSpigot({
        id: Number(l.project_id),
        title: l.title,
        author: l.author,
        downloads: l.downloads,
        icon: l.icon_url ?? null,
      });
    else if (v.action === 'install')
      setInstall({
        provider: provider as ProviderId,
        project_id: src?.project_id ?? l.project_id,
        title: l.title,
        category: c,
        author: l.author,
        downloads: l.downloads,
        icon: httpsOnly(l.icon_url),
      });
    else open(l, c);
  };

  // pill counts: one tiny search per category (cached for an hour)
  const counts = useQueries({
    queries: CATS.filter((c) => c.id !== 'discover' && c.id !== 'world').map((c) => ({
      queryKey: ['market', 'count', c.id],
      queryFn: async () =>
        c.id === 'preset'
          ? ((await listPresets({}))?.total ?? null)
          : ((await searchCatalog('modrinth', { category: c.id as CategoryId, q: '', offset: 0 }))
              ?.total_hits ?? null),
      staleTime: 3_600_000,
      retry: false,
    })),
  });
  const countOf = (id: string) => {
    const k = CATS.filter((c) => c.id !== 'discover' && c.id !== 'world').findIndex((c) => c.id === id);
    const n = k >= 0 ? counts[k]?.data : null;
    return typeof n === 'number' && n > 0 ? compactNumber(n) : null;
  };
  const installed = useQuery({
    queryKey: ['server', target?.server, 'content', 'market-installed', target?.instance ?? null],
    queryFn: () => getInstalled(target?.server ?? '', target?.instance ?? null),
    enabled: !!target,
    staleTime: 60_000,
    retry: false,
  });
  const has = (l: Listing) => {
    const items = installed.data?.items ?? [];
    const srcs = (l as Fused).sources ?? [{ provider: l.provider ?? 'modrinth', project_id: l.project_id }];
    return srcs.some((x) => items.some((i) => i.provider === x.provider && i.project_id === x.project_id));
  };
  const openPreset = (p: PresetCard) => {
    // presets install as a new instance on a server that has instances
    const srv = target && t.targets.some((x) => x.instance) ? target.server : null;
    if (!srv) {
      toast({
        title: 'Presets need a server with instances',
        description: 'Pick a server using the H0rizon egg under Install into.',
        tone: 'error',
      });
      return;
    }
    void navigate({ to: '/servers/$id/instances', params: { id: srv }, search: { preset: p.slug } as never });
  };

  return (
    <div className="mk3">
      <div className="mk3-top">
        <h2>Marketplace</h2>
        <form
          className="spill"
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            go(cat === 'discover' ? browseCat : cat, q);
          }}
        >
          <Icon name="search" size={14} />
          <input
            ref={box}
            placeholder={
              cat === 'discover' || cat === 'preset'
                ? 'Search plugins, mods, datapacks and presets'
                : `Search ${countOf(cat) ?? ''} ${(TYPE[cat] ?? 'item').toLowerCase()}s`.replace('  ', ' ')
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
        <Button variant="outline" icon="list" disabled title="Your library comes in a later update">
          My library
        </Button>
        <Button variant="outline" icon="upload" disabled title="Publishing presets comes in a later update">
          Publish preset
        </Button>
      </div>
      <nav className="mk3-cats" aria-label="Categories">
        {CATS.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={cat === c.id}
            disabled={c.soon}
            onClick={() => {
              setQ('');
              go(c.id === 'discover' ? undefined : c.id);
            }}
          >
            <Icon name={c.icon} size={14} />
            {c.label}
            {c.soon ? <small>soon</small> : countOf(c.id) ? <small>{countOf(c.id)}</small> : null}
          </button>
        ))}
      </nav>
      {cat === 'discover' && !search.q ? (
        <Discover
          cat={defCat}
          target={target}
          has={has}
          onOpen={open}
          onAct={act}
          onSeeAll={(c) => go(c)}
          onPreset={openPreset}
        />
      ) : null}
      {cat === 'preset' ? (
        <PresetBrowse q={search.q ?? ''} target={target} onPreset={openPreset} />
      ) : (
        <Browse
          key={browseCat}
          cat={browseCat}
          q={search.q ?? ''}
          target={target}
          full={cat !== 'discover' || !!search.q}
          has={has}
          onAct={act}
        />
      )}
      <InstallDialog item={install} onClose={() => setInstall(null)} />
      <SpigotInstallDialog item={spigot} target={target} onClose={() => setSpigot(null)} />
    </div>
  );
}

type Act = (l: Listing, c: CategoryId) => void;
type T = ReturnType<typeof useMarketTarget>['target'];

function Cover({ l, icon, style }: { l: Listing; icon: IconName; style?: React.CSSProperties }) {
  const img = httpsOnly(l.icon_url);
  return (
    <span className="cov" style={{ ['--h' as string]: hueOf(l.title), ...style }}>
      {img ? (
        <img src={img} alt="" loading="lazy" width={48} height={48} style={{ borderRadius: 10 }} />
      ) : (
        <Icon name={icon} size={24} />
      )}
    </span>
  );
}

function Cmp({ v }: { v: QuickCompat }) {
  return (
    <span className={`cmp ${v.tone}`}>
      <Icon name={v.tone === 'ok' ? 'check' : v.tone === 'no' ? 'x' : 'help'} size={13} />
      {v.text}
    </span>
  );
}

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
  if (v.action === 'none' && v.tone === 'no') return null;
  if (external)
    return (
      <Button variant="outline" onClick={onClick} aria-label={`View ${label}`}>
        View
      </Button>
    );
  return v.action === 'setup' ? (
    <Button variant="outline" onClick={onClick} aria-label={`Set up ${label}`}>
      Set up
    </Button>
  ) : (
    <Button variant="accent" onClick={onClick} aria-label={`Install ${label}`}>
      Install
    </Button>
  );
}

function Discover({
  cat,
  target,
  has,
  onOpen,
  onAct,
  onSeeAll,
  onPreset,
}: {
  cat: CategoryId;
  target: T;
  has: (l: Listing) => boolean;
  onOpen: Act;
  onAct: Act;
  onSeeAll: (c: CategoryId) => void;
  onPreset: (p: PresetCard) => void;
}) {
  const home = useQuery({
    queryKey: ['market', 'home', cat],
    queryFn: () => getHome(cat),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const sections = (home.data ?? []).filter((s) => s.items.length);
  const feat = sections[0]?.items.slice(0, 4) ?? [];
  const [i, setI] = useState(0);
  const [hold, setHold] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `i` restarts the 7 s timer after every switch
  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (hold || reduce || feat.length < 2) return;
    const id = setTimeout(() => setI((x) => (x + 1) % feat.length), 7000);
    return () => clearTimeout(id);
  }, [i, hold, feat.length]);
  if (home.isPending) return <Skeleton w="100%" h={360} />;
  if (home.data === null)
    return (
      <EmptyState icon="store" title="The marketplace isn’t set up">
        The H0rizon extension on this panel doesn’t serve the catalog yet.
      </EmptyState>
    );
  const f = feat[i % Math.max(feat.length, 1)];
  return (
    <>
      {f ? (
        <section
          className="mk3-hero"
          aria-label="Featured"
          onMouseEnter={() => setHold(true)}
          onMouseLeave={() => setHold(false)}
        >
          <div className="hero-main cov" style={{ ['--h' as string]: hueOf(f.title) }}>
            <Icon name="plug" size={30} />
            <div className="in">
              <span className="kick">
                <Icon name="star" size={12} />
                FEATURED {TYPE[cat]?.toUpperCase()}
              </span>
              <h3>{f.title}</h3>
              <p>{f.description}</p>
              <div className="meta">
                <span>by {f.author}</span>
                <span>
                  <Icon name="download" size={12} />
                  {compactNumber(f.downloads)} downloads
                </span>
              </div>
              <div className="acts">
                <button type="button" className="pbtn" onClick={() => onOpen(f, cat)}>
                  View {TYPE[cat]?.toLowerCase()}
                </button>
                {compat(f, cat, target).tone === 'ok' ? (
                  <span className="ok2">
                    <Icon name="check" size={13} />
                    {compat(f, cat, target).text}
                  </span>
                ) : null}
              </div>
            </div>
            <div className="dots" aria-hidden="true">
              {feat.map((x, k) => (
                <i key={x.project_id} className={k === i ? 'on' : undefined} />
              ))}
            </div>
          </div>
          <div className="hero-list">
            {feat.map((x, k) => (
              <button
                key={x.project_id}
                type="button"
                aria-current={k === i ? 'true' : undefined}
                onClick={() => setI(k)}
              >
                <Cover l={x} icon="plug" />
                <span>
                  <b>{x.title}</b>
                  <small>
                    {TYPE[cat]} · by {x.author}
                  </small>
                </span>
              </button>
            ))}
          </div>
        </section>
      ) : null}
      {sections.map((s, k) => (
        <Fragment key={s.id}>
          <Shelf
            title={s.title}
            hint={s.id === 'new' ? 'Fresh releases' : k === 0 ? 'Most downloaded' : undefined}
            items={s.items}
            cat={cat}
            target={target}
            has={has}
            onOpen={onOpen}
            onAct={onAct}
            onSeeAll={() => onSeeAll(cat)}
          />
          {k === 0 ? (
            <PresetShelf target={target} onPreset={onPreset} onSeeAll={() => onSeeAll('preset')} />
          ) : null}
        </Fragment>
      ))}
    </>
  );
}

function Shelf({
  title,
  hint,
  items,
  cat,
  target,
  has,
  onOpen,
  onAct,
  onSeeAll,
}: {
  title: string;
  hint?: string;
  items: Listing[];
  cat: CategoryId;
  target: T;
  has: (l: Listing) => boolean;
  onOpen: Act;
  onAct: Act;
  onSeeAll: () => void;
}) {
  const row = useRef<HTMLDivElement>(null);
  const scroll = (d: number) =>
    row.current?.scrollBy({ left: d * row.current.clientWidth * 0.8, behavior: 'smooth' });
  return (
    <section className="shelf" aria-label={title}>
      <div className="shelf-h">
        <h3>{title}</h3>
        {hint ? <span className="hint">{hint}</span> : null}
        <span className="grow" />
        <IconButton icon="arrl" label="Previous" onClick={() => scroll(-1)} />
        <IconButton icon="arrr" label="Next" onClick={() => scroll(1)} />
        <Button variant="outline" onClick={onSeeAll}>
          See all
        </Button>
      </div>
      <div className="shelf-row" ref={row}>
        {items.slice(0, 12).map((l) => {
          const v = compat(l, cat, target);
          const mine = has(l);
          return (
            <article className="gc" key={l.project_id}>
              <button
                type="button"
                className="h0-cardbtn"
                aria-label={`Open ${l.title}`}
                onClick={() => onOpen(l, cat)}
              />
              <span className="cov" style={{ ['--h' as string]: hueOf(l.title) }}>
                {httpsOnly(l.icon_url) ? (
                  <img
                    src={httpsOnly(l.icon_url) ?? ''}
                    alt=""
                    loading="lazy"
                    width={56}
                    height={56}
                    style={{ borderRadius: 12 }}
                  />
                ) : (
                  <Icon name="plug" size={26} />
                )}
                <span className="typ">{TYPE[cat]}</span>
                {mine ? (
                  <span className="own">
                    <span className="dot running" />
                    Installed
                  </span>
                ) : null}
              </span>
              <div className="gc-b">
                <b>{l.title}</b>
                <span className="by">by {l.author}</span>
                <p>{l.description}</p>
                <Cmp v={v} />
                <div className="gc-f">
                  <span className="dl">
                    <Icon name="download" size={12} />
                    {compactNumber(l.downloads)}
                  </span>
                  <span className="grow" />
                  {mine ? (
                    <Button variant="outline" onClick={() => onOpen(l, cat)} aria-label={`Open ${l.title}`}>
                      Open
                    </Button>
                  ) : (
                    <ActBtn
                      v={v}
                      label={l.title}
                      external={l.provider === 'spigot' && l.external}
                      onClick={() => onAct(l, cat)}
                    />
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function Browse({
  cat,
  q,
  target,
  full,
  has,
  onAct,
}: {
  cat: CategoryId;
  q: string;
  target: T;
  full: boolean;
  has: (l: Listing) => boolean;
  onAct: Act;
}) {
  const fits = loadersFor(cat, target?.software ?? null);
  const [onlyOk, setOnlyOk] = useState(true);
  const [ver, setVer] = useState<string>('');
  const [sort, setSort] = useState<SortId>(q ? 'relevance' : 'downloads');
  const [page, setPage] = useState(0);
  // Loader: the server's loaders, ticked, while Only compatible is on; otherwise every loader, none ticked (= any)
  const [picked, setPicked] = useState<string[] | null>(null);
  const [plats, setPlats] = useState<string[]>(['modrinth', 'hangar', 'spigot']);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new search starts on page one
  useEffect(() => setPage(0), [q]);
  const allLoaders = cat === 'plugin' ? PLUGIN_ALL : cat === 'mod' || cat === 'modpack' ? MOD_ALL : [];
  const loaderRows = onlyOk && fits?.length ? fits : allLoaders;
  const loaders = picked ?? (onlyOk && fits?.length ? fits : []);
  const toggle = (list: string[], x: string) =>
    list.includes(x) ? list.filter((y) => y !== x) : [...list, x];
  const mc = useMcVersions('VANILLA');
  const mcList = (mc.data ?? [])
    .filter((v) => !v.snapshot)
    .map((v) => v.id)
    .slice(0, 60);
  const gameVersion = ver || (onlyOk ? (target?.version ?? '') : '');
  const res = useQuery({
    queryKey: ['market', 'search', cat, q, loaders, gameVersion, sort, page, plats, onlyOk],
    queryFn: async ({ signal }) => {
      const words = q;
      const base = {
        category: cat,
        q: words,
        gameVersion: gameVersion || undefined,
        sort,
        offset: page * PER,
      };
      const filtered = loaders.length ? loaders : undefined;
      // plugins live on Modrinth, Hangar and SpigotMC: ask the ticked ones, then merge the same project into one row
      const plugins = cat === 'plugin';
      const hangarLoaders = filtered?.filter((x) => HANGAR_LOADERS.includes(x));
      const wantSpigot =
        plugins &&
        plats.includes('spigot') &&
        (!filtered || filtered.some((x) => ['paper', 'spigot', 'bukkit', 'bungeecord'].includes(x)));
      const [m, h, sp] = await Promise.all([
        !plugins || plats.includes('modrinth')
          ? searchCatalog('modrinth', { ...base, loaders: filtered })
          : null,
        plugins && plats.includes('hangar') && (!filtered || hangarLoaders?.length)
          ? searchCatalog('hangar', { ...base, loaders: hangarLoaders }).catch(() => null)
          : null,
        wantSpigot ? searchSpigot({ q: words, sort, page, size: PER }, signal).catch(() => null) : null,
      ]);
      const proxyOnly = !!filtered && !filtered.some((x) => ['paper', 'spigot', 'bukkit'].includes(x));
      const spHits = (sp?.hits ?? []).filter((r) => (proxyOnly ? r.proxy : !filtered || !r.proxy));
      const spList = spHits
        .map((r) => toListing(r))
        // without a version filter on Spiget, leave out what clearly doesn't fit when Only compatible is on
        .filter((l) => !onlyOk || compat(l, 'plugin', target).tone !== 'no');
      const hits = fuse([
        (m?.hits ?? []) as Listing[],
        ((h?.hits ?? []) as Listing[]).map((x) => ({ ...x, provider: 'hangar' as const })),
        spList,
      ]);
      const authors = Object.fromEntries(spHits.map((r) => [String(r.id), r.author]));
      return {
        hits,
        authors,
        total: (m?.total_hits ?? 0) + (h?.total_hits ?? 0) + (sp?.total ?? 0),
        platforms: [m ? 'modrinth' : null, h ? 'hangar' : null, sp ? 'spigot' : null].filter(
          Boolean,
        ) as string[],
      };
    },
    placeholderData: keepPreviousData,
    retry: false,
  });
  // SpigotMC searches don't name authors: look up the ones on screen (cached)
  const spigotOnly = (res.data?.hits ?? []).filter((l) => l.provider === 'spigot');
  const names = useQueries({
    queries: spigotOnly.map((l) => {
      const a = res.data?.authors[l.project_id] ?? null;
      return {
        queryKey: ['market', 'spigot', 'author', a],
        queryFn: ({ signal }: { signal: AbortSignal }) => getSpigotAuthor(a ?? 0, signal),
        enabled: !!a,
        staleTime: 3_600_000,
        retry: false,
      };
    }),
  });
  const authorOf = (l: Listing) => {
    const k = spigotOnly.findIndex((x) => x.project_id === l.project_id);
    return k >= 0 ? (names[k]?.data ?? 'a SpigotMC author') : l.author;
  };
  const hits = res.data?.hits ?? [];
  const total = res.data?.total ?? 0;
  const label = TYPE[cat]?.toLowerCase() ?? 'items';
  return (
    <section
      className="mk3-br"
      aria-label={`Browse ${label}s`}
      style={full ? { minHeight: '60vh' } : undefined}
    >
      <aside className="flt" aria-label="Filters">
        {loaderRows.length ? (
          <div>
            <h4>LOADER</h4>
            {loaderRows.map((l) => (
              <Check
                key={l}
                label={softwareName(l)}
                icon="box"
                logo={softwareLogo(l)}
                on={loaders.includes(l)}
                onChange={() => {
                  setPicked(toggle(loaders, l));
                  setPage(0);
                }}
              />
            ))}
          </div>
        ) : null}
        {cat === 'plugin' ? (
          <div>
            <h4>PLATFORM</h4>
            {(['modrinth', 'hangar', 'spigot'] as const).map((p) => (
              <Check
                key={p}
                label={PLATFORM[p] ?? p}
                icon="globe"
                logo={platformLogo(p)}
                on={plats.includes(p)}
                onChange={() => {
                  const next = toggle(plats, p);
                  setPlats(next.length ? next : [p]);
                  setPage(0);
                }}
              />
            ))}
          </div>
        ) : null}
        <div>
          <h4>MINECRAFT VERSION</h4>
          <Select
            label="Minecraft version"
            value={ver}
            onChange={(v) => {
              setVer(v);
              setPage(0);
            }}
            width="100%"
            options={[
              { value: '', label: target?.version ? `${target.version} (this server)` : 'Any' },
              ...(mcList.length
                ? mcList
                : [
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
                  ]
              )
                .filter((v) => v !== target?.version)
                .map((v) => ({ value: v, label: v })),
            ]}
          />
        </div>
        <div className="swr">
          Only compatible
          <Switch
            label="Only compatible"
            checked={onlyOk}
            onChange={(v) => {
              setOnlyOk(v);
              setPicked(null);
              setPage(0);
            }}
          />
        </div>
      </aside>
      <div className="res">
        <div className="shelf-h">
          <h3>{q ? `Results for “${q}”` : `Browse ${label}s`}</h3>
          <span className="hint">
            {[loaders.length ? loaders.map(softwareName).join(', ') : null, gameVersion || null]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </div>
        <div className="res-t">
          <span className="res-c grow">
            {total
              ? `${(res.data?.platforms.length ?? 0) > 1 ? 'About ' : ''}${compactNumber(total)} ${label}s`
              : ''}
          </span>
          <span className="lbl">Sort by</span>
          <Select
            label="Sort by"
            value={sort}
            onChange={(v) => setSort(v as SortId)}
            options={SORTS.map((s) => ({ value: s.id, label: s.label }))}
          />
        </div>
        {res.isPending ? (
          <Skeleton w="100%" h={240} />
        ) : res.isError ? (
          <EmptyState icon="store" title="Search failed">
            {(res.error as Error).message}
          </EmptyState>
        ) : hits.length ? (
          hits.map((l) => {
            const v = compat(l, cat, target);
            return (
              <article className="brw" key={l.project_id}>
                <Cover l={l} icon="plug" />
                <div className="brw-m">
                  <div className="t">
                    <Link
                      to="/market/$provider/$id"
                      params={{ provider: l.provider ?? 'modrinth', id: l.slug || l.project_id }}
                      search={{ category: cat } as never}
                      className="h0-plain"
                    >
                      <b>{l.title}</b>
                    </Link>
                    <small>by {authorOf(l)}</small>
                  </div>
                  <p>{l.description}</p>
                  <div className="ln">
                    {(l.categories ?? [])
                      .filter(
                        (c) =>
                          !loadersFor('plugin', 'paper')?.includes(c) &&
                          ![
                            'fabric',
                            'forge',
                            'neoforge',
                            'quilt',
                            'folia',
                            'velocity',
                            'bungeecord',
                            'waterfall',
                            'purpur',
                            'datapack',
                            'minecraft',
                          ].includes(c),
                      )
                      .slice(0, 3)
                      .map((c) => (
                        <span key={c} className="atag">
                          {c[0]?.toUpperCase()}
                          {c.slice(1).replace(/-/g, ' ')}
                        </span>
                      ))}
                    <span className="sx">
                      <Icon name="download" size={12} />
                      <b>{compactNumber(l.downloads)}</b>
                    </span>
                    {l.follows != null ? (
                      <span className="sx">
                        <Icon name="star" size={12} />
                        {compactNumber(l.follows)}
                      </span>
                    ) : null}
                    {l.date_modified ? (
                      <span className="sx">
                        <Icon name="clock" size={12} />
                        Updated {ago(l.date_modified)}
                      </span>
                    ) : null}
                    {(res.data?.platforms.length ?? 0) > 1 ? (
                      <span className="sx" title="Where it’s published">
                        {l.sources.map((x, k) => {
                          const src = platformLogo(x.provider);
                          return (
                            <span key={x.provider} className="h0-src">
                              {k ? ' · ' : null}
                              {src ? (
                                <img
                                  className="h0-logo"
                                  src={src}
                                  alt=""
                                  width={12}
                                  height={12}
                                  loading="lazy"
                                />
                              ) : null}
                              {PLATFORM[x.provider] ?? x.provider}
                            </span>
                          );
                        })}
                      </span>
                    ) : null}
                    {v.tone !== 'ok' ? <Cmp v={v} /> : null}
                  </div>
                </div>
                {has(l) ? (
                  <span className="chip">
                    <Dot tone="running" />
                    Installed
                  </span>
                ) : v.tone === 'no' ? (
                  <span className="chip">
                    <Dot tone="idle" />
                    {v.text}
                  </span>
                ) : (
                  <ActBtn
                    v={v}
                    label={l.title}
                    external={l.provider === 'spigot' && l.external}
                    onClick={() => onAct(l, cat)}
                  />
                )}
              </article>
            );
          })
        ) : (
          <EmptyState icon="search" title="Nothing found">
            Try other words, tick more loaders or platforms, or turn off Only compatible.
          </EmptyState>
        )}
        <div className="ex" style={{ justifyContent: 'space-between' }}>
          <span className="res-c">
            {total
              ? `Showing ${page * PER + 1}–${page * PER + hits.length} of ${(res.data?.platforms.length ?? 0) > 1 ? 'about ' : ''}${total.toLocaleString()}`
              : ''}
          </span>
          <div className="pager">
            <IconButton
              icon="arrl"
              label="Previous page"
              disabled={page === 0}
              onClick={() => setPage(page - 1)}
            />
            <IconButton
              icon="arrr"
              label="Next page"
              disabled={(page + 1) * PER >= total}
              onClick={() => setPage(page + 1)}
            />
          </div>
        </div>
      </div>
    </section>
  );
}

const MINI: IconName[] = ['layers', 'store', 'star', 'plug'];

/** Server presets' compatibility with the target: same software and version, or a new instance. */
function presetFit(p: PresetCard, target: T): QuickCompat {
  const name = `${p.software[0]?.toUpperCase() ?? ''}${p.software.slice(1)} ${p.version}`;
  if (target?.software === p.software && target?.version === p.version)
    return { tone: 'ok', text: `Works on ${name}`, action: 'install' };
  return { tone: 'wn', text: `Sets up ${name} as a new instance`, action: 'setup' };
}

function PresetCardView({
  p,
  target,
  onPreset,
}: {
  p: PresetCard;
  target: T;
  onPreset: (p: PresetCard) => void;
}) {
  const v = presetFit(p, target);
  return (
    <article className="pc">
      <button
        type="button"
        className="h0-cardbtn"
        aria-label={`View ${p.name}`}
        onClick={() => onPreset(p)}
      />
      <span className="cov" style={{ ['--h' as string]: hueOf(p.name) }}>
        {p.cover_url && httpsOnly(p.cover_url) ? (
          <img src={httpsOnly(p.cover_url) ?? ''} alt="" loading="lazy" />
        ) : (
          MINI.map((m) => (
            <span className="mini" key={m}>
              <Icon name={m} size={16} />
            </span>
          ))
        )}
      </span>
      <div className="pc-b">
        <b>{p.name}</b>
        <small>by {p.publisher.name}</small>
        <small>{p.summary || p.tags.slice(0, 3).join(' · ')}</small>
        <span className={`cmp ${v.tone}`} style={{ marginTop: 6 }}>
          <Icon name={v.tone === 'ok' ? 'check' : 'help'} size={13} />
          {v.text}
        </span>
        <div className="gc-f">
          <span className="dl">
            <Icon name="download" size={12} />
            {compactNumber(p.downloads)}
          </span>
          <span className="grow" />
          <Button variant="outline" onClick={() => onPreset(p)} aria-label={`View ${p.name}`}>
            View
          </Button>
        </div>
      </div>
    </article>
  );
}

const usePresets = (q: string, enabled = true) =>
  useQuery({
    queryKey: ['market', 'presets', 'list', q],
    queryFn: () => listPresets({ q: q || undefined, sort: 'popular' }),
    staleTime: 5 * 60_000,
    retry: false,
    enabled,
  });

function PresetShelf({
  target,
  onPreset,
  onSeeAll,
}: {
  target: T;
  onPreset: (p: PresetCard) => void;
  onSeeAll: () => void;
}) {
  const q = usePresets('');
  const list = (q.data?.presets ?? []).filter((p) => p.kind === 'preset').slice(0, 3);
  if (!list.length) return null;
  return (
    <section className="shelf" aria-label="Server presets">
      <div className="shelf-h">
        <h3>Server presets</h3>
        <span className="hint">Plugins, configs and a world, installed together</span>
        <span className="grow" />
        <Button variant="outline" onClick={onSeeAll}>
          See all
        </Button>
      </div>
      <div className="pset-row">
        {list.map((p) => (
          <PresetCardView key={p.id} p={p} target={target} onPreset={onPreset} />
        ))}
      </div>
    </section>
  );
}

function PresetBrowse({ q, target, onPreset }: { q: string; target: T; onPreset: (p: PresetCard) => void }) {
  const res = usePresets(q);
  const list = (res.data?.presets ?? []).filter((p) => p.kind === 'preset');
  return (
    <section className="shelf" aria-label="Server presets" style={{ minHeight: '60vh' }}>
      <div className="shelf-h">
        <h3>{q ? `Presets for “${q}”` : 'Server presets'}</h3>
        <span className="hint">Plugins, configs and a world, installed together as a new instance</span>
      </div>
      {res.isPending ? (
        <Skeleton w="100%" h={240} />
      ) : res.data === null ? (
        <EmptyState icon="layers" title="Presets aren’t set up">
          This panel’s marketplace doesn’t serve presets yet.
        </EmptyState>
      ) : list.length ? (
        <div className="pset-row">
          {list.map((p) => (
            <PresetCardView key={p.id} p={p} target={target} onPreset={onPreset} />
          ))}
        </div>
      ) : (
        <EmptyState icon="layers" title="No presets yet">
          Publish one from a server you like, and it shows up here.
        </EmptyState>
      )}
    </section>
  );
}
