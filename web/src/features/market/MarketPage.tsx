// Marketplace (design system MarketplaceHome): search, Install into, category pills, a featured hero, shelves, and
// the browse area with filters and result rows. Catalog from the extension (@h0/core/marketCatalog); verdicts per
// card from @h0/core/marketCompat; Install opens InstallDialog (the engine's plan is the exact check).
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
import { hueOf, loadersFor, type QuickCompat, quickCompat } from '@h0/core/marketCompat';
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
} from '@h0/ds';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { InstallDialog, type InstallItem } from './InstallDialog';
import { targetLabel, useMarketTarget } from './target';

const CATS: { id: CategoryId | 'discover'; label: string; icon: IconName; soon?: boolean }[] = [
  { id: 'discover', label: 'Discover', icon: 'spark' },
  { id: 'plugin', label: 'Plugins', icon: 'plug' },
  { id: 'mod', label: 'Mods', icon: 'box' },
  { id: 'modpack', label: 'Modpacks', icon: 'archive' },
  { id: 'datapack', label: 'Datapacks', icon: 'file' },
  { id: 'resourcepack', label: 'Resource packs', icon: 'star' },
  { id: 'preset', label: 'Presets', icon: 'layers', soon: true },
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

/** Providers that list a category (Modrinth has them all; Hangar is plugins). */
const providerFor = (_c: CategoryId): ProviderId => 'modrinth';

export function MarketPage() {
  const search = useSearch({ strict: false }) as Search;
  const navigate = useNavigate();
  const t = useMarketTarget();
  const target = t.target;
  const cat = (CATS.find((c) => c.id === search.category && !c.soon)?.id ?? 'discover') as
    | CategoryId
    | 'discover';
  const [q, setQ] = useState(search.q ?? '');
  const [install, setInstall] = useState<InstallItem | null>(null);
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
  const defCat: CategoryId = target && loadersFor('mod', target.software)?.length ? 'mod' : 'plugin';
  const browseCat: CategoryId = cat === 'discover' ? defCat : cat;
  const open = (l: Listing, c: CategoryId) =>
    void navigate({
      to: '/market/$provider/$id',
      params: { provider: l.provider ?? 'modrinth', id: l.slug || l.project_id },
      search: { category: c } as never,
    });
  const act = (l: Listing, c: CategoryId) => {
    const v = quickCompat(l, c, target);
    if (v.action === 'install')
      setInstall({
        provider: l.provider ?? 'modrinth',
        project_id: l.project_id,
        title: l.title,
        category: c,
        author: l.author,
        downloads: l.downloads,
        icon: httpsOnly(l.icon_url),
      });
    else open(l, c);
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
            placeholder="Search plugins, mods, datapacks and presets"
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
            {c.soon ? <small>soon</small> : null}
          </button>
        ))}
      </nav>
      {cat === 'discover' && !search.q ? (
        <Discover cat={defCat} target={target} onOpen={open} onAct={act} />
      ) : null}
      <Browse
        key={`${browseCat}:${search.q ?? ''}`}
        cat={browseCat}
        q={search.q ?? ''}
        target={target}
        full={cat !== 'discover' || !!search.q}
        onAct={act}
      />
      <InstallDialog item={install} onClose={() => setInstall(null)} />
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

function ActBtn({ v, onClick, label }: { v: QuickCompat; onClick: () => void; label: string }) {
  if (v.action === 'none' && v.tone === 'no') return null;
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

function Discover({ cat, target, onOpen, onAct }: { cat: CategoryId; target: T; onOpen: Act; onAct: Act }) {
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
                {quickCompat(f, cat, target).tone === 'ok' ? (
                  <span className="ok2">
                    <Icon name="check" size={13} />
                    {quickCompat(f, cat, target).text}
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
      {sections.map((s) => (
        <Shelf
          key={s.id}
          title={s.title}
          items={s.items}
          cat={cat}
          target={target}
          onOpen={onOpen}
          onAct={onAct}
        />
      ))}
    </>
  );
}

function Shelf({
  title,
  items,
  cat,
  target,
  onOpen,
  onAct,
}: {
  title: string;
  items: Listing[];
  cat: CategoryId;
  target: T;
  onOpen: Act;
  onAct: Act;
}) {
  const row = useRef<HTMLDivElement>(null);
  const scroll = (d: number) =>
    row.current?.scrollBy({ left: d * row.current.clientWidth * 0.8, behavior: 'smooth' });
  return (
    <section className="shelf" aria-label={title}>
      <div className="shelf-h">
        <h3>{title}</h3>
        <span className="grow" />
        <IconButton icon="arrl" label="Previous" onClick={() => scroll(-1)} />
        <IconButton icon="arrr" label="Next" onClick={() => scroll(1)} />
      </div>
      <div className="shelf-row" ref={row}>
        {items.slice(0, 12).map((l) => {
          const v = quickCompat(l, cat, target);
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
                  <ActBtn v={v} label={l.title} onClick={() => onAct(l, cat)} />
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
  onAct,
}: {
  cat: CategoryId;
  q: string;
  target: T;
  full: boolean;
  onAct: Act;
}) {
  const loaders = loadersFor(cat, target?.software ?? null);
  const [onlyOk, setOnlyOk] = useState(true);
  const [ver, setVer] = useState<string>('');
  const [sort, setSort] = useState<SortId>(q ? 'relevance' : 'downloads');
  const [inner, setInner] = useState('');
  const [page, setPage] = useState(0);
  const gameVersion = ver || (onlyOk ? (target?.version ?? '') : '');
  const res = useQuery({
    queryKey: ['market', 'search', cat, q, inner, onlyOk ? loaders : null, gameVersion, sort, page],
    queryFn: () =>
      searchCatalog(providerFor(cat), {
        category: cat,
        q: [q, inner].filter(Boolean).join(' '),
        loaders: onlyOk && loaders?.length ? loaders : undefined,
        gameVersion: gameVersion || undefined,
        sort,
        offset: page * PER,
      }),
    placeholderData: keepPreviousData,
    retry: false,
  });
  const hits = (res.data?.hits ?? []) as Listing[];
  const total = res.data?.total_hits ?? 0;
  const label = TYPE[cat]?.toLowerCase() ?? 'items';
  return (
    <section
      className="mk3-br"
      aria-label={`Browse ${label}s`}
      style={full ? { minHeight: '60vh' } : undefined}
    >
      <aside className="flt" aria-label="Filters">
        {loaders?.length ? (
          <div>
            <h4>LOADER</h4>
            {loaders.map((l) => (
              <span className="fr" key={l}>
                <Icon name="box" size={14} />
                {l[0]?.toUpperCase()}
                {l.slice(1)}
              </span>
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
              ...[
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
              setPage(0);
            }}
          />
        </div>
      </aside>
      <div className="res">
        <div className="shelf-h">
          <h3>{q ? `Results for “${q}”` : `Browse ${label}s`}</h3>
          <span className="hint">
            {[
              onlyOk && loaders?.length
                ? loaders.map((l) => l[0]?.toUpperCase() + l.slice(1)).join(', ')
                : null,
              gameVersion || null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </div>
        <div className="res-t">
          <div className="spill">
            <Icon name="search" size={14} />
            <input
              placeholder={`Search ${total ? compactNumber(total) : ''} ${label}s`}
              aria-label={`Search ${label}s`}
              value={inner}
              onChange={(e) => {
                setInner(e.target.value);
                setPage(0);
              }}
            />
          </div>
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
            const v = quickCompat(l, cat, target);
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
                    <small>by {l.author}</small>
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
                    {v.tone !== 'ok' ? <Cmp v={v} /> : null}
                  </div>
                </div>
                {v.tone === 'no' ? (
                  <span className="chip">
                    <Dot tone="idle" />
                    {v.text}
                  </span>
                ) : (
                  <ActBtn v={v} label={l.title} onClick={() => onAct(l, cat)} />
                )}
              </article>
            );
          })
        ) : (
          <EmptyState icon="search" title="Nothing found">
            Try other words, or turn off Only compatible.
          </EmptyState>
        )}
        <div className="ex" style={{ justifyContent: 'space-between' }}>
          <span className="res-c">
            {total
              ? `Showing ${page * PER + 1}–${page * PER + hits.length} of ${total.toLocaleString()}`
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
