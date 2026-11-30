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
  DEFAULT_LAYOUT,
  DEFAULT_TREND,
  fillTitle,
  getCategories,
  getHome,
  type HomeLayout,
  httpsOnly,
  type Listing,
  type MarketPick,
  pickListing,
  SHELF_KINDS,
  type ShelfConf,
  type ShelfDisplay,
  SORTS,
  type SortId,
  searchCatalog,
  shelfKey,
  type TrendConf,
} from '@h0/core/marketCatalog';
import { hueOf, loadersFor, type QuickCompat, softwareName } from '@h0/core/marketCompat';
import { getInstalled } from '@h0/core/marketEngine';
import { type Fused, fuse, PLATFORM } from '@h0/core/marketFuse';
import { listPresets, type PresetCard } from '@h0/core/marketPresets';
import { getSpigotAuthor, searchSpigot, toListing } from '@h0/core/spiget';
import { ago } from '@h0/core/time';
import { Button, EmptyState, Icon, IconButton, type IconName, Select, Skeleton, Switch, toast } from '@h0/ds';
import { keepPreviousData, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { Fragment, type ReactNode, useEffect, useRef, useState } from 'react';
import { useAccount } from '@/api/queries';
import { h0json } from '@/features/admin/api';
import { useMcVersions } from '@/features/instances/mcjarsQueries';
import { BadgeTags, useHomeLayout } from './Badges';
import { compat, useChecks } from './checked';
import {
  AddSlot,
  completeLayout,
  EditBar,
  EditFrame,
  HeroDialog,
  providerFor,
  SectionDialog,
  TrendDialog,
} from './DiscoverEditor';
import { ItemIcon, KIND_LOOK, Mosaic, mcRange, RunsOn, Verdict } from './Fused';
import { InstallDialog, type InstallItem } from './InstallDialog';
import { CATS, isSoon, TYPE, useCatCounts, useWorldsOn } from './MarketShell';
import { recListing, useRecommendations } from './recommend';
import { SpigotInstallDialog, type SpigotItem } from './Spigot';
import { useMarketTarget } from './target';

const PER = 20;
type Search = { category?: string; q?: string };

/** Engine providers, best first: a merged row installs from the first one it's on. */
const ENGINE: ProviderId[] = ['modrinth', 'hangar'];
/** Hangar's platform names (it has no Purpur/Spigot/Folia tags). */
const HANGAR_LOADERS = ['paper', 'velocity', 'waterfall'];
const MOD_ALL = ['fabric', 'forge', 'neoforge', 'quilt'];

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

export function MarketPage() {
  useChecks();
  const search = useSearch({ strict: false }) as Search;
  const navigate = useNavigate();
  const t = useMarketTarget();
  const target = t.target;
  const worlds = useWorldsOn();
  const cat = (CATS.find((c) => c.id === search.category && !isSoon(c.id, worlds))?.id ?? 'discover') as
    | CategoryId
    | 'discover';
  const [install, setInstall] = useState<InstallItem | null>(null);
  const [spigot, setSpigot] = useState<SpigotItem | null>(null);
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
        description: 'Pick a server that has instances under Install into.',
        tone: 'error',
      });
      return;
    }
    void navigate({ to: '/servers/$id/instances', params: { id: srv }, search: { preset: p.slug } as never });
  };

  return (
    <>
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
      ) : cat !== 'discover' || search.q ? (
        <Browse
          key={browseCat}
          cat={browseCat}
          q={search.q ?? ''}
          target={target}
          full
          has={has}
          onAct={act}
        />
      ) : null}
      <InstallDialog item={install} onClose={() => setInstall(null)} />
      <SpigotInstallDialog item={spigot} target={target} onClose={() => setSpigot(null)} />
    </>
  );
}

type Act = (l: Listing, c: CategoryId) => void;
type T = ReturnType<typeof useMarketTarget>['target'];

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
      <button type="button" className="mf-btn sm" onClick={onClick} aria-label={`View ${label}`}>
        View
      </button>
    );
  return v.action === 'setup' ? (
    <button type="button" className="mf-btn sm" onClick={onClick} aria-label={`Set up ${label}`}>
      Set up
    </button>
  ) : (
    <button type="button" className="mf-btn sm" onClick={onClick} aria-label={`Install ${label}`}>
      <Icon name="plus" size={12} />
      Install
    </button>
  );
}

type Slide =
  | { preset: PresetCard }
  | { l: Listing; kicker?: string | null; why?: string | null; c?: CategoryId };
const slideKey = (x: Slide) => ('preset' in x ? `preset:${x.preset.id}` : x.l.project_id);
const softwareLabel = (s: string) => `${s[0]?.toUpperCase() ?? ''}${s.slice(1)}`;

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
  const layout = useHomeLayout();
  const admin = useAccount().data?.admin ?? false;
  const qc = useQueryClient();
  // the in-page editor (D-046 phase 2): admins edit a draft; players see the published layout
  const live = completeLayout(layout.data ?? null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<HomeLayout | null>(null);
  const [busy, setBusy] = useState(false);
  const [secDlg, setSecDlg] = useState<{ at: number; conf: ShelfConf | null } | null>(null);
  const [trendDlg, setTrendDlg] = useState(false);
  const [heroDlg, setHeroDlg] = useState(false);
  const L = editing && draft ? draft : live;
  const dirty = editing && !!draft && JSON.stringify(draft) !== JSON.stringify(live);
  const setShelves = (shelves: ShelfConf[]) => draft && setDraft({ ...draft, shelves });
  const publish = async () => {
    if (!draft) return;
    setBusy(true);
    try {
      const r = await h0json<{ layout: HomeLayout }>('PUT', '/api/admin/h0rizon/market/layout', draft);
      qc.setQueryData(['market', 'layout'], r.layout);
      await qc.invalidateQueries({ queryKey: ['admin', 'market', 'layout'] });
      setEditing(false);
      setDraft(null);
      toast({
        title: 'Discover published',
        description: 'Everyone sees it on their next visit.',
        tone: 'ok',
      });
    } catch (e) {
      toast({ title: 'Couldn’t publish Discover', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const software = target?.software ? softwareName(target.software) : null;
  const fill = (t: string) => fillTitle(t, target?.serverName, software);
  const worlds = useWorldsOn();
  const countOf = useCatCounts();
  const all = (home.data ?? []).filter((s) => s.items.length);
  // The hero always shows the first non-empty shelf's top 4, as before; the admin's layout (Admin › Marketplace ›
  // Home layout) only orders, renames and hides the shelves below it, and can hide the hero.
  // A server preset leads the hero when there is one (an official one first, then the most installed), as the
  // design's FEATURED PRESET slide; the shelf's items fill the rest.
  const presetQ = usePresets('', !L.hero.off && !L.hero.picks?.length);
  const featPreset = (presetQ.data?.presets ?? [])
    .filter((p) => p.kind === 'preset')
    .sort((a, b) => Number(!!b.official) - Number(!!a.official) || b.downloads - a.downloads)[0];
  // the admin's hero slides when there are any (kicker and why), else as before
  const feat: Slide[] = L.hero.off
    ? []
    : L.hero.picks?.length
      ? L.hero.picks.map((h) => ({
          l: pickListing(h.item),
          kicker: h.kicker,
          why: h.why,
          c: (h.item.category || cat) as CategoryId,
        }))
      : [
          ...(featPreset ? [{ preset: featPreset } as Slide] : []),
          ...(all[0]?.items ?? []).map((l) => ({ l }) as Slide),
        ].slice(0, 4);
  const shelves = L.shelves.filter((x) => editing || !x.hidden);
  const firstShelf = shelves.findIndex((x) => x.kind !== 'presets' && x.kind !== 'custom');
  const [i, setI] = useState(0);
  const [hold, setHold] = useState(false);
  // The active dot fills up over 7 s and its animation's end moves to the next slide (owner 2026-11-17), so hovering
  // pauses the fill where it is. Under reduced motion nothing plays and the slides change only when picked.
  const auto =
    feat.length > 1 &&
    !(typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const next = () => setI((x) => (x + 1) % Math.max(feat.length, 1));
  if (home.isPending) return <Skeleton w="100%" h={360} />;
  if (home.data === null)
    return (
      <EmptyState icon="store" title="The marketplace isn’t set up">
        The H0rizon extension on this panel doesn’t serve the catalog yet.
      </EmptyState>
    );
  const f = feat[i % Math.max(feat.length, 1)];
  const fc: CategoryId = f && !('preset' in f) ? (f.c ?? cat) : cat;
  const fit = f ? ('preset' in f ? presetFit(f.preset, target) : compat(f.l, fc, target)) : null;
  return (
    <>
      {admin && editing ? (
        <EditBar
          dirty={dirty}
          busy={busy}
          onPublish={() => void publish()}
          onDiscard={() => {
            setEditing(false);
            setDraft(null);
          }}
          onReset={() => setDraft(completeLayout(DEFAULT_LAYOUT))}
          onHero={() => setHeroDlg(true)}
          onTrend={() => setTrendDlg(true)}
        />
      ) : admin && layout.isSuccess ? (
        // editing starts only from the loaded layout: a draft built from the defaults would wipe it on Publish
        <div className="mf-note">
          <Icon name="shield" size={16} />
          <span>You’re an admin: you decide what’s on this page for everyone.</span>
          <button
            type="button"
            className="mf-btn sm"
            onClick={() => {
              setDraft(completeLayout(layout.data ?? null));
              setEditing(true);
            }}
          >
            <Icon name="edit" size={13} />
            Edit Discover
          </button>
        </div>
      ) : null}
      {f ? (
        <section
          className="mf-hero"
          aria-label="Featured"
          aria-roledescription="carousel"
          onMouseEnter={() => setHold(true)}
          onMouseLeave={() => setHold(false)}
        >
          <Mosaic seed={'preset' in f ? f.preset.name : f.l.title} cols={36} rows={12} />
          {feat.length > 1 ? (
            <div className={`mf-prog${hold ? ' hold' : ''}`} role="group" aria-label="Featured items">
              {feat.map((x, k) => (
                <button
                  key={slideKey(x)}
                  type="button"
                  className={k < i ? 'seen' : undefined}
                  aria-label={`${'preset' in x ? x.preset.name : x.l.title}${k === i ? ', showing' : ''}`}
                  aria-current={k === i ? 'true' : undefined}
                  onClick={() => setI(k)}
                >
                  <i>{k === i && auto ? <b onAnimationEnd={next} /> : <b />}</i>
                </button>
              ))}
            </div>
          ) : null}
          <div key={slideKey(f)} className="mf-hero-in">
            <span className="mf-kick">
              {'preset' in f
                ? f.preset.official
                  ? 'Official preset'
                  : 'Featured preset'
                : f.kicker || `Featured ${TYPE[fc]?.toLowerCase() ?? ''}`}
            </span>
            <h3>{'preset' in f ? f.preset.name : f.l.title}</h3>
            <p>{'preset' in f ? f.preset.summary : f.why || f.l.description}</p>
            <div className="mf-meta">
              <span>by {'preset' in f ? f.preset.publisher.name : f.l.author}</span>
              {'preset' in f ? (
                <span>
                  <Icon name="box" size={12} />
                  {softwareLabel(f.preset.software)} {f.preset.version}
                </span>
              ) : null}
              <span>
                <Icon name="download" size={12} />
                {'preset' in f
                  ? `${compactNumber(f.preset.downloads)} ${f.preset.downloads === 1 ? 'install' : 'installs'}`
                  : `${compactNumber(f.l.downloads)} downloads`}
              </span>
              {fit?.tone === 'ok' ? (
                <span className="mf-chip ok">
                  <Icon name="check" size={12} />
                  {fit.text}
                </span>
              ) : null}
            </div>
            <div className="mf-acts">
              <button
                type="button"
                className="mf-btn lg"
                onClick={() => ('preset' in f ? onPreset(f.preset) : onOpen(f.l, fc))}
              >
                {'preset' in f ? 'View preset' : 'Learn more'}
              </button>
            </div>
          </div>
          <span
            key={`art:${slideKey(f)}`}
            className="mf-art"
            style={{ ['--h' as string]: hueOf('preset' in f ? f.preset.name : f.l.title) }}
          >
            {'preset' in f || !httpsOnly(f.l.icon_url) ? (
              <Icon name={'preset' in f ? 'layers' : 'plug'} size={30} />
            ) : (
              <img src={httpsOnly(f.l.icon_url) ?? ''} alt="" />
            )}
          </span>
          {feat.length > 1 ? (
            <div className="mf-hctl">
              <button
                type="button"
                className="mf-btn"
                aria-label="Previous"
                onClick={() => setI((x) => (x - 1 + feat.length) % feat.length)}
              >
                <Icon name="arrl" size={14} />
              </button>
              <button type="button" className="mf-btn" aria-label="Next" onClick={next}>
                <Icon name="arrr" size={14} />
              </button>
            </div>
          ) : null}
        </section>
      ) : null}
      <nav className="mf-tiles" aria-label="Kinds">
        {CATS.filter((c) => c.id !== 'discover').map((c) => (
          <button
            key={c.id}
            type="button"
            className="mf-tile"
            style={{ ['--k' as string]: KIND_LOOK[c.id]?.color }}
            disabled={isSoon(c.id, worlds)}
            onClick={() => onSeeAll(c.id as CategoryId)}
          >
            <Icon name={c.icon} size={20} />
            <b>{c.label}</b>
            <small>{isSoon(c.id, worlds) ? 'soon' : (countOf(c.id) ?? ' ')}</small>
          </button>
        ))}
      </nav>
      <RecShelf target={target} has={has} onOpen={onOpen} onAct={onAct} onSeeAll={onSeeAll} />
      {shelves.map((sc, k) => {
        const t = sc.title?.trim() ? fill(sc.title.trim()) : null;
        const label = t ?? SHELF_KINDS.find((x) => x.kind === sc.kind)?.title ?? sc.kind;
        const sec = all.find((x) => x.id === sc.kind);
        const body =
          sc.kind === 'presets' ? (
            <PresetShelf
              title={t || 'Server presets'}
              target={target}
              onPreset={onPreset}
              onSeeAll={() => onSeeAll('preset')}
            />
          ) : sc.kind === 'custom' ? (
            <CustomShelf
              conf={sc}
              title={label}
              target={target}
              has={has}
              onOpen={onOpen}
              onAct={onAct}
              onSeeAll={onSeeAll}
            />
          ) : sc.kind === 'trending' ? (
            <Trending
              title={t || 'Trending this week'}
              sub={sc.sub}
              conf={L.trending ?? DEFAULT_TREND}
              target={target}
              has={has}
              onOpen={onOpen}
              onAct={onAct}
            />
          ) : sec ? (
            <Shelf
              title={t || sec.title}
              hint={
                sc.sub ||
                (sc.kind === 'new' ? 'Fresh releases' : k === firstShelf ? 'Most downloaded' : undefined)
              }
              items={sec.items}
              cat={cat}
              target={target}
              has={has}
              onOpen={onOpen}
              onAct={onAct}
              onSeeAll={() => onSeeAll(cat)}
            />
          ) : editing ? (
            <p className="mf-dim">Nothing in this shelf for {TYPE[cat]?.toLowerCase()}s right now.</p>
          ) : null;
        if (!editing) return <Fragment key={shelfKey(sc)}>{body}</Fragment>;
        return (
          <Fragment key={shelfKey(sc)}>
            <AddSlot onAdd={() => setSecDlg({ at: k, conf: null })} />
            <EditFrame
              conf={sc}
              label={label}
              first={k === 0}
              last={k === shelves.length - 1}
              onMove={(d) => {
                const next = [...shelves];
                const [x] = next.splice(k, 1);
                if (x) next.splice(k + d, 0, x);
                setShelves(next);
              }}
              onHide={() => setShelves(shelves.map((x, n) => (n === k ? { ...x, hidden: !x.hidden } : x)))}
              onEdit={() => (sc.kind === 'trending' ? setTrendDlg(true) : setSecDlg({ at: k, conf: sc }))}
              onDelete={
                sc.kind === 'custom' ? () => setShelves(shelves.filter((_, n) => n !== k)) : undefined
              }
            >
              {body}
            </EditFrame>
          </Fragment>
        );
      })}
      {editing ? <AddSlot onAdd={() => setSecDlg({ at: shelves.length, conf: null })} /> : null}
      <SectionDialog
        open={!!secDlg}
        init={secDlg?.conf ?? null}
        onClose={() => setSecDlg(null)}
        onSave={(conf) => {
          if (!secDlg) return;
          const next = [...shelves];
          if (secDlg.conf) next[secDlg.at] = conf;
          else next.splice(secDlg.at, 0, conf);
          setShelves(next);
          setSecDlg(null);
        }}
      />
      <TrendDialog
        open={trendDlg}
        init={L.trending ?? DEFAULT_TREND}
        onClose={() => setTrendDlg(false)}
        onSave={(trending) => {
          if (draft) setDraft({ ...draft, trending });
          setTrendDlg(false);
        }}
      />
      <HeroDialog
        open={heroDlg}
        off={L.hero.off}
        init={L.hero.picks ?? []}
        onClose={() => setHeroDlg(false)}
        onSave={(picks, off) => {
          if (draft) setDraft({ ...draft, hero: { off, picks } });
          setHeroDlg(false);
        }}
      />
    </>
  );
}

/** "Recommended for <server>": the extension's engine ranks add-ons for the "Install into" target (D-045). */
function RecShelf({
  target,
  has,
  onOpen,
  onAct,
  onSeeAll,
}: {
  target: T;
  has: (l: Listing) => boolean;
  onOpen: Act;
  onAct: Act;
  onSeeAll: (c: CategoryId) => void;
}) {
  const recs = useRecommendations(target?.server || undefined, target?.instance ?? null);
  const items = recs.data?.items ?? [];
  const first = items[0];
  if (!target || !first) return null;
  return (
    <Shelf
      title={`Recommended for ${target.serverName}`}
      hint="From its software, add-ons and stats"
      items={items.map((r) => recListing(r, target.version))}
      cat={first.category}
      target={target}
      has={has}
      onOpen={onOpen}
      onAct={onAct}
      onSeeAll={() => onSeeAll(first.category)}
    />
  );
}

const TREND_KINDS: CategoryId[] = ['plugin', 'mod', 'modpack', 'datapack', 'resourcepack'];

/** The prototype's Minecraft-style movement badge: a pixel arrow and the places in Monocraft. */
function MoveBadge({ m }: { m: number | 'new' | 'pin' | undefined }) {
  if (m === undefined) return null;
  if (m === 'pin') return <span className="mf-mv pin">PINNED</span>;
  if (m === 'new') return <span className="mf-mv new">NEW</span>;
  if (m === 0)
    return (
      <span className="mf-mv same" title="Same place as at the start of the window">
        =<span className="h0-sr"> no change</span>
      </span>
    );
  const up = m > 0;
  return (
    <span className={`mf-mv ${up ? 'up' : 'down'}`}>
      <svg viewBox="0 0 7 7" width={11} height={11} aria-hidden="true" shapeRendering="crispEdges">
        <g fill="currentColor" transform={up ? undefined : 'rotate(180 3.5 3.5)'}>
          <rect x="3" y="0" width="1" height="7" />
          <rect x="2" y="1" width="3" height="1" />
          <rect x="1" y="2" width="5" height="1" />
          <rect x="0" y="3" width="7" height="1" />
        </g>
      </svg>
      {Math.abs(m)}
      <span className="h0-sr">{up ? ' places up' : ' places down'}</span>
    </span>
  );
}

type TrendRow = { l: Listing; c: CategoryId; m?: number | 'new' | 'pin' };

/**
 * "Trending this week" in the Minecraft face (owner 2026-11-29). Automatic: the extension ranks the catalog's
 * candidates by downloads gained over a week or a month and reports places moved (D-046 phase 2); Hand-picked: the
 * admin's list; Pins + automatic: the pins first, then automatic. All takes plugins, mods and modpacks in turn.
 */
function Trending({
  title,
  sub,
  conf,
  target,
  has,
  onOpen,
  onAct,
}: {
  title: string;
  sub?: string | null;
  conf: TrendConf;
  target: T;
  has: (l: Listing) => boolean;
  onOpen: Act;
  onAct: Act;
}) {
  const [kind, setKind] = useState<CategoryId | 'all'>('all');
  const kinds: CategoryId[] = kind === 'all' ? ['plugin', 'mod', 'modpack'] : [kind];
  const qs = useQueries({
    queries: kinds.map((c) => ({
      queryKey: ['market', 'home', c],
      queryFn: () => getHome(c),
      staleTime: 5 * 60_000,
      retry: false,
      enabled: conf.mode !== 'manual',
    })),
  });
  const want = conf.window === 'month' ? 'trending-month' : 'trending';
  const lists: TrendRow[][] = qs.map((q, n) => {
    const secs = q.data ?? [];
    const s =
      secs.find((x) => x.id === want && x.items.length) ??
      secs.find((x) => x.id === 'trending' && x.items.length) ??
      // the catalog's trending search failed: show what's popular rather than nothing
      secs.find((x) => x.id === 'popular' && x.items.length);
    const c = kinds[n] as CategoryId;
    return (s?.items ?? []).map((l) => ({
      l,
      c,
      m: s?.moves?.since ? (s.moves.places[l.project_id] ?? 'new') : undefined,
    }));
  });
  const auto: TrendRow[] = [];
  for (let n = 0; auto.length < 12 && lists.some((x) => x[n]); n++)
    for (const x of lists) {
      const r = x[n];
      if (r && auto.length < 12) auto.push(r);
    }
  const ofKind = (p: MarketPick) => kind === 'all' || p.category === kind;
  const asRow = (p: MarketPick, m?: 'pin'): TrendRow => ({
    l: pickListing(p),
    c: (p.category || 'plugin') as CategoryId,
    m,
  });
  const pins = conf.mode === 'mix' ? conf.pins.filter(ofKind).map((p) => asRow(p, 'pin')) : [];
  const rows: TrendRow[] = (
    conf.mode === 'manual'
      ? conf.manual.filter(ofKind).map((p) => asRow(p))
      : [...pins, ...auto.filter((r) => !pins.some((p) => p.l.project_id === r.l.project_id))]
  ).slice(0, 10);
  const hint =
    sub ||
    (conf.mode === 'manual'
      ? 'Picked by the admins'
      : conf.window === 'month'
        ? 'Biggest climbers this month'
        : 'Biggest climbers this week');
  return (
    <section className="mf-sec" aria-label={title}>
      <div className="mf-sec-h">
        <h3 className="mc">{title}</h3>
        <span className="hint">{hint}</span>
        <span className="grow" />
        <div className="mf-filt" role="group" aria-label="Trending kind">
          {(['all', ...TREND_KINDS] as const).map((k) => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>
              {k === 'all' ? 'All' : (CATS.find((c) => c.id === k)?.label ?? k)}
            </button>
          ))}
        </div>
      </div>
      {conf.mode !== 'manual' && qs.some((q) => q.isPending) && !rows.length ? (
        <Skeleton w="100%" h={220} />
      ) : rows.length ? (
        <ol className="mf-trend">
          {rows.map(({ l, c, m }, n) => (
            <TrendItem
              key={`${c}:${l.project_id}`}
              l={l}
              c={c}
              n={n}
              target={target}
              mine={has(l)}
              onOpen={onOpen}
              onAct={onAct}
              under={<MoveBadge m={m} />}
            />
          ))}
        </ol>
      ) : (
        <p className="mf-dim">Nothing trending here yet.</p>
      )}
    </section>
  );
}

/** One ranked row (Trending and a custom section shown as a ranked list). */
function TrendItem({
  l,
  c,
  n,
  target,
  mine,
  onOpen,
  onAct,
  under,
}: {
  l: Listing;
  c: CategoryId;
  n: number;
  target: T;
  mine: boolean;
  onOpen: Act;
  onAct: Act;
  under?: ReactNode;
}) {
  const v = compat(l, c, target);
  return (
    <li className="mf-trow">
      <button
        type="button"
        className="mf-cardbtn"
        aria-label={`Open ${l.title}`}
        onClick={() => onOpen(l, c)}
      />
      <span className={`mf-rank${n < 3 ? ` r${n + 1}` : ''}`}>{n + 1}</span>
      <ItemIcon title={l.title} url={l.icon_url} icon={KIND_LOOK[c]?.icon} />
      <span className="mf-tmain">
        <b>{l.title}</b>
        <small>
          {TYPE[c]} · {l.author}
        </small>
        {under}
      </span>
      {mine ? (
        <span className="mf-chip in">
          <Icon name="check" size={12} />
          Installed
        </span>
      ) : v.action === 'install' && v.tone !== 'no' ? (
        <button
          type="button"
          className="mf-btn sm"
          aria-label={`Install ${l.title}`}
          onClick={() => onAct(l, c)}
        >
          <Icon name="plus" size={12} />
          Install
        </button>
      ) : (
        <button
          type="button"
          className="mf-btn sm"
          aria-label={`View ${l.title}`}
          onClick={() => onOpen(l, c)}
        >
          View
        </button>
      )}
    </li>
  );
}

/** An admin's custom section: hand-picked projects with notes, or a rule run as a catalog search. */
function CustomShelf({
  conf,
  title,
  target,
  has,
  onOpen,
  onAct,
  onSeeAll,
}: {
  conf: ShelfConf;
  title: string;
  target: T;
  has: (l: Listing) => boolean;
  onOpen: Act;
  onAct: Act;
  onSeeAll: (c: CategoryId) => void;
}) {
  const rule = conf.source === 'rule' ? (conf.rule ?? null) : null;
  const q = useQuery({
    queryKey: ['market', 'search', 'rule', rule],
    queryFn: ({ signal }) =>
      rule
        ? searchCatalog(
            providerFor(rule.category),
            {
              category: rule.category,
              sort: rule.sort,
              genres: rule.genres.length ? rule.genres : undefined,
              loaders: rule.loaders.length ? rule.loaders : undefined,
            },
            signal,
          )
        : null,
    enabled: !!rule,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const items: Listing[] = rule
    ? ((q.data?.hits ?? []) as Listing[])
        .slice(0, rule.limit)
        .map((l) => ({ ...l, provider: l.provider ?? providerFor(rule.category), category: rule.category }))
    : (conf.items ?? []).map(pickListing);
  const notes = Object.fromEntries(
    (conf.items ?? []).filter((p) => p.note).map((p) => [p.project_id, p.note]),
  );
  const cat = (rule?.category ?? conf.items?.[0]?.category ?? 'plugin') as CategoryId;
  if (!items.length)
    return rule && q.isPending ? (
      <Skeleton w="100%" h={200} />
    ) : (
      <p className="mf-dim">{title}: nothing matches right now.</p>
    );
  return (
    <Shelf
      title={title}
      hint={conf.sub ?? undefined}
      items={items}
      cat={cat}
      display={conf.display ?? 'shelf'}
      notes={notes as Record<string, string>}
      target={target}
      has={has}
      onOpen={onOpen}
      onAct={onAct}
      onSeeAll={() => onSeeAll(cat)}
    />
  );
}

function Shelf({
  title,
  hint,
  items,
  cat,
  display = 'shelf',
  notes,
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
  /** custom sections: a scrolling shelf, a grid or a ranked list (D-046 phase 2) */
  display?: ShelfDisplay;
  /** the admin's note per project_id */
  notes?: Record<string, string>;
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
    <section className="mf-sec" aria-label={title}>
      <div className="mf-sec-h">
        <h3>{title}</h3>
        {hint ? <span className="hint">{hint}</span> : null}
        <span className="grow" />
        {display === 'shelf' ? (
          <>
            <IconButton icon="arrl" label="Previous" onClick={() => scroll(-1)} />
            <IconButton icon="arrr" label="Next" onClick={() => scroll(1)} />
          </>
        ) : null}
        <button type="button" className="mf-btn" onClick={onSeeAll}>
          See all
        </button>
      </div>
      {display === 'list' ? (
        <ol className="mf-trend">
          {items.slice(0, 24).map((l, n) => (
            <TrendItem
              key={l.project_id}
              l={l}
              c={(l.category as CategoryId) || cat}
              n={n}
              target={target}
              mine={has(l)}
              onOpen={onOpen}
              onAct={onAct}
              under={notes?.[l.project_id] ? <small className="mf-cnote">{notes[l.project_id]}</small> : null}
            />
          ))}
        </ol>
      ) : (
        <div className={display === 'grid' ? 'mf-gridshelf' : 'mf-shelf'} ref={row}>
          {items.slice(0, display === 'grid' ? 24 : 12).map((l) => {
            const c = (l.category as CategoryId) || cat;
            const v = compat(l, c, target);
            const mine = has(l);
            return (
              <article className="mf-card" key={l.project_id}>
                <button
                  type="button"
                  className="mf-cardbtn"
                  aria-label={`Open ${l.title}`}
                  onClick={() => onOpen(l, c)}
                />
                <div className="mf-card-h">
                  <ItemIcon title={l.title} url={l.icon_url} icon={KIND_LOOK[c]?.icon} size="lg" />
                  <span>
                    <b>{l.title}</b>
                    {l.author ? <small>by {l.author}</small> : null}
                  </span>
                </div>
                <BadgeTags item={`${l.provider ?? 'modrinth'}:${l.project_id}`} small />
                <p>{l.description}</p>
                {notes?.[l.project_id] ? <p className="mf-cnote">“{notes[l.project_id]}”</p> : null}
                <div className="mf-card-f">
                  <Verdict v={v} installed={mine} />
                  <span className="dl">
                    <Icon name="download" size={12} />
                    {compactNumber(l.downloads)}
                  </span>
                  <span className="grow" />
                  {mine ? (
                    <button
                      type="button"
                      className="mf-btn sm"
                      onClick={() => onOpen(l, c)}
                      aria-label={`Open ${l.title}`}
                    >
                      Open
                    </button>
                  ) : (
                    <ActBtn
                      v={v}
                      label={l.title}
                      external={l.provider === 'spigot' && l.external}
                      onClick={() => onAct(l, c)}
                    />
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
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
  // CATEGORY facet: genres from the extension's registry (v1.3; none before), any picked one matches
  const cats = useQuery({
    queryKey: ['market', 'categories'],
    queryFn: ({ signal }) => getCategories(signal),
    staleTime: 600_000,
    retry: false,
  });
  const genreRows = cats.data?.find((c) => c.id === cat)?.genres ?? [];
  const [genres, setGenres] = useState<string[]>([]);
  const [ex, setEx] = useState<string[]>([]);
  const [mineOnly, setMineOnly] = useState(false);
  const [snaps, setSnaps] = useState(false);
  // a source is asked only when it can filter by at least one picked genre (SpigotMC search can't filter at all)
  const genreOk = (p: string) =>
    !genres.length || genreRows.some((g) => genres.includes(g.id) && (g.providers as string[]).includes(p));
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new search starts on page one
  useEffect(() => setPage(0), [q]);
  const loaders = picked ?? (onlyOk && fits?.length ? fits : []);
  const toggle = (list: string[], x: string) =>
    list.includes(x) ? list.filter((y) => y !== x) : [...list, x];
  const mc = useMcVersions('VANILLA');
  // every release back to 1.7.10 (owner 2026-11-29: "add more versions"), snapshots on request
  const mcList = (mc.data ?? []).filter((v) => snaps || !v.snapshot).map((v) => v.id);
  const gameVersion = ver || (onlyOk ? (target?.version ?? '') : '');
  const res = useQuery({
    queryKey: ['market', 'search', cat, q, loaders, gameVersion, sort, page, plats, onlyOk, genres],
    queryFn: async ({ signal }) => {
      const words = q;
      const base = {
        category: cat,
        q: words,
        gameVersion: gameVersion || undefined,
        sort,
        offset: page * PER,
        genres: genres.length ? genres : undefined,
      };
      const filtered = loaders.length ? loaders : undefined;
      // worlds come from CurseForge only (the extension's one world catalog)
      if (cat === 'world') {
        const w = await searchCatalog('curseforge', base, signal);
        return {
          hits: fuse([
            ((w?.hits ?? []) as Listing[]).map((x) => ({ ...x, provider: 'curseforge' as const })),
          ]),
          authors: {} as Record<string, number>,
          total: w?.total_hits ?? 0,
          platforms: ['curseforge'],
        };
      }
      // plugins live on Modrinth, Hangar and SpigotMC: ask the ticked ones, then merge the same project into one row
      const plugins = cat === 'plugin';
      const hangarLoaders = filtered?.filter((x) => HANGAR_LOADERS.includes(x));
      const wantSpigot =
        plugins &&
        !genres.length &&
        plats.includes('spigot') &&
        (!filtered || filtered.some((x) => ['paper', 'spigot', 'bukkit', 'bungeecord'].includes(x)));
      const [m, h, sp] = await Promise.all([
        (!plugins || plats.includes('modrinth')) && genreOk('modrinth')
          ? searchCatalog('modrinth', { ...base, loaders: filtered })
          : null,
        plugins && plats.includes('hangar') && genreOk('hangar') && (!filtered || hangarLoaders?.length)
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
  // Excluded categories and "Installed here" filter the page the sources sent (their searches can't exclude)
  const hits = (res.data?.hits ?? []).filter(
    (l) => !ex.some((g) => (l.categories ?? []).includes(g)) && (!mineOnly || has(l)),
  );
  const total = res.data?.total ?? 0;
  const label = TYPE[cat]?.toLowerCase() ?? 'items';
  const top = Math.max(1, ...hits.map((l) => l.downloads || 0));
  const groups =
    cat === 'plugin'
      ? [
          { name: 'Plugins', ids: ['paper', 'purpur', 'folia', 'spigot', 'bukkit'] },
          { name: 'Proxy', ids: ['velocity', 'bungeecord', 'waterfall'] },
        ]
      : cat === 'mod' || cat === 'modpack'
        ? [{ name: 'Mods', ids: MOD_ALL }]
        : [];
  const genreName = (id: string) => genreRows.find((g) => g.id === id)?.label ?? id;
  const resetPage = () => setPage(0);
  return (
    <section
      className="mkf mf-br"
      aria-label={`Browse ${label}s`}
      style={full ? { minHeight: '60vh' } : undefined}
    >
      <aside className="mf-side" aria-label="Filters">
        <details className="mf-box" open>
          <summary>
            Views
            <Icon name="chev" size={14} />
          </summary>
          <button
            type="button"
            className="mf-opt"
            aria-pressed={!onlyOk && !mineOnly}
            onClick={() => {
              setOnlyOk(false);
              setMineOnly(false);
              setPicked(null);
              resetPage();
            }}
          >
            <Icon name="layers" size={14} />
            <span>Everything</span>
          </button>
          <button
            type="button"
            className="mf-opt"
            aria-pressed={onlyOk && !mineOnly}
            disabled={!target}
            onClick={() => {
              setOnlyOk(true);
              setMineOnly(false);
              setPicked(null);
              resetPage();
            }}
          >
            <Icon name="check" size={14} />
            <span>Works on my server</span>
          </button>
          <button
            type="button"
            className="mf-opt"
            aria-pressed={mineOnly}
            disabled={!target}
            onClick={() => {
              setMineOnly(!mineOnly);
              resetPage();
            }}
          >
            <Icon name="box" size={14} />
            <span>Installed here</span>
          </button>
        </details>
        {groups.length ? (
          <details className="mf-box" open>
            <summary>
              Server software
              <Icon name="chev" size={14} />
            </summary>
            {groups.map((g) => (
              <div key={g.name}>
                <div className="mf-grp">{g.name}</div>
                {g.ids.map((l) => {
                  const logo = softwareLogo(l);
                  return (
                    <button
                      key={l}
                      type="button"
                      className="mf-opt"
                      role="checkbox"
                      aria-checked={loaders.includes(l)}
                      onClick={() => {
                        setPicked(toggle(loaders, l));
                        resetPage();
                      }}
                    >
                      {logo ? <img src={logo} alt="" width={18} height={18} loading="lazy" /> : null}
                      <span>{softwareName(l)}</span>
                      {fits?.includes(l) ? (
                        <span className="rec" title="Fits this server" aria-hidden="true">
                          REC
                        </span>
                      ) : null}
                      <span className="tick" aria-hidden="true">
                        {loaders.includes(l) ? <Icon name="check" size={12} /> : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            ))}
          </details>
        ) : null}
        {cat === 'plugin' ? (
          <details className="mf-box" open>
            <summary>
              Platform
              <Icon name="chev" size={14} />
            </summary>
            {(['modrinth', 'hangar', 'spigot'] as const).map((p) => {
              const logo = platformLogo(p);
              return (
                <button
                  key={p}
                  type="button"
                  className="mf-opt"
                  role="checkbox"
                  aria-checked={plats.includes(p)}
                  onClick={() => {
                    const next = toggle(plats, p);
                    setPlats(next.length ? next : [p]);
                    resetPage();
                  }}
                >
                  {logo ? <img src={logo} alt="" width={18} height={18} loading="lazy" /> : null}
                  <span>{PLATFORM[p] ?? p}</span>
                  <span className="tick" aria-hidden="true">
                    {plats.includes(p) ? <Icon name="check" size={12} /> : null}
                  </span>
                </button>
              );
            })}
          </details>
        ) : null}
        {genreRows.length ? (
          <details className="mf-box" open>
            <summary>
              Category
              <Icon name="chev" size={14} />
            </summary>
            {genreRows.map((g) => {
              const inc = genres.includes(g.id);
              const exc = ex.includes(g.id);
              return (
                <div key={g.id} className="mf-catrow">
                  <button
                    type="button"
                    className={`mf-opt${exc ? ' ex' : ''}`}
                    role="checkbox"
                    aria-checked={inc ? true : exc ? 'mixed' : false}
                    onClick={() => {
                      setEx(ex.filter((x) => x !== g.id));
                      setGenres(exc ? genres : toggle(genres, g.id));
                      resetPage();
                    }}
                  >
                    <Icon name={(GENRE_ICON[g.id] ?? 'layers') as IconName} size={14} />
                    <span>{g.label}</span>
                    <span className="tick" aria-hidden="true">
                      {inc ? <Icon name="check" size={12} /> : exc ? <Icon name="minus" size={12} /> : null}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="mf-exbtn"
                    aria-pressed={exc}
                    aria-label={exc ? `Stop excluding ${g.label}` : `Exclude ${g.label}`}
                    title={exc ? 'Stop excluding' : 'Exclude'}
                    onClick={() => {
                      setGenres(genres.filter((x) => x !== g.id));
                      setEx(toggle(ex, g.id));
                      resetPage();
                    }}
                  >
                    <Icon name="minus" size={12} />
                  </button>
                </div>
              );
            })}
          </details>
        ) : null}
        <details className="mf-box" open>
          <summary>
            Minecraft version
            <Icon name="chev" size={14} />
          </summary>
          <div className="mf-boxin">
            <Select
              label="Minecraft version"
              value={ver}
              onChange={(v) => {
                setVer(v);
                resetPage();
              }}
              width="100%"
              options={[
                {
                  value: '',
                  label: onlyOk && target?.version ? `${target.version} (this server)` : 'Any version',
                },
                ...(mcList.length ? mcList : FALLBACK_MC)
                  .filter((v) => !(onlyOk && v === target?.version))
                  .map((v) => ({ value: v, label: v })),
              ]}
            />
            <div className="mf-swr">
              Show snapshots
              <Switch label="Show snapshots" checked={snaps} onChange={setSnaps} />
            </div>
          </div>
        </details>
      </aside>
      <div className="mf-res">
        <div className="mf-tool">
          <span>
            {total ? (
              <>
                <b className="num">
                  {(res.data?.platforms.length ?? 0) > 1 ? 'About ' : ''}
                  {compactNumber(total)}
                </b>{' '}
                {label}s{q ? ` for “${q}”` : ''}
              </>
            ) : (
              `${label[0]?.toUpperCase() ?? ''}${label.slice(1)}s`
            )}
            {target && onlyOk ? ` · checked against ${target.serverName}` : ''}
          </span>
          <span className="grow" />
          <Select
            label="Sort by"
            value={sort}
            onChange={(v) => setSort(v as SortId)}
            options={SORTS.map((s) => ({ value: s.id, label: `Sort: ${s.label}` }))}
          />
        </div>
        {genres.length || ex.length || picked?.length || ver ? (
          <div className="mf-active" role="group" aria-label="Active filters">
            {genres.map((g) => (
              <button key={`i${g}`} type="button" onClick={() => setGenres(genres.filter((x) => x !== g))}>
                {genreName(g)}
                <Icon name="x" size={12} />
                <span className="h0-sr">, remove</span>
              </button>
            ))}
            {ex.map((g) => (
              <button
                key={`e${g}`}
                type="button"
                className="ex"
                onClick={() => setEx(ex.filter((x) => x !== g))}
              >
                Not {genreName(g)}
                <Icon name="x" size={12} />
                <span className="h0-sr">, remove</span>
              </button>
            ))}
            {(picked ?? []).map((l) => (
              <button
                key={`l${l}`}
                type="button"
                onClick={() => setPicked((picked ?? []).filter((x) => x !== l))}
              >
                {softwareName(l)}
                <Icon name="x" size={12} />
                <span className="h0-sr">, remove</span>
              </button>
            ))}
            {ver ? (
              <button type="button" onClick={() => setVer('')}>
                {ver}
                <Icon name="x" size={12} />
                <span className="h0-sr">, remove</span>
              </button>
            ) : null}
          </div>
        ) : null}
        {res.isPending ? (
          <Skeleton w="100%" h={240} />
        ) : res.isError ? (
          <EmptyState icon="store" title="Search failed">
            {(res.error as Error).message}
          </EmptyState>
        ) : hits.length ? (
          <div className="mf-table">
            <div className="mf-thead" aria-hidden="true">
              <span>{TYPE[cat] ?? 'Item'}</span>
              <span>Verdict</span>
              <span>Runs on</span>
              <span>Minecraft</span>
              <span>Downloads</span>
              <span>Updated</span>
              <span />
            </div>
            {hits.map((l) => {
              const v = compat(l, cat, target);
              const mine = has(l);
              return (
                <div className="mf-row" key={l.project_id}>
                  <span className="mf-name">
                    <ItemIcon
                      title={l.title}
                      url={l.icon_url}
                      icon={cat === 'world' ? 'globe' : (KIND_LOOK[cat]?.icon ?? 'plug')}
                      size="sm"
                    />
                    <span>
                      <span style={{ display: 'flex', gap: 6, alignItems: 'center', minWidth: 0 }}>
                        <Link
                          to="/market/$provider/$id"
                          params={{ provider: l.provider ?? 'modrinth', id: l.slug || l.project_id }}
                          search={{ category: cat } as never}
                        >
                          {l.title}
                        </Link>
                        <BadgeTags item={`${l.provider ?? 'modrinth'}:${l.project_id}`} small />
                      </span>
                      <small>
                        by {authorOf(l)} · {l.description}
                      </small>
                    </span>
                  </span>
                  <span>
                    <Verdict v={v} installed={mine} />
                  </span>
                  <span>
                    <RunsOn l={l} />
                  </span>
                  <span className="mf-ver">{mcRange(l.versions)}</span>
                  <span className="mf-dlc">
                    <i aria-hidden="true">
                      <b style={{ width: `${Math.max(4, Math.round(((l.downloads || 0) / top) * 100))}%` }} />
                    </i>
                    <span className="num">{compactNumber(l.downloads)}</span>
                  </span>
                  <span className="mf-upd">
                    {l.date_modified ? ago(l.date_modified) : '—'}
                    {(res.data?.platforms.length ?? 0) > 1 ? (
                      <span
                        title="Where it’s published"
                        style={{ display: 'inline-flex', gap: 3, marginLeft: 6 }}
                      >
                        <span className="h0-sr">
                          {l.sources.map((x) => PLATFORM[x.provider] ?? x.provider).join(' · ')}
                        </span>
                        {l.sources.map((x) => {
                          const src = platformLogo(x.provider);
                          return src ? (
                            <img
                              key={x.provider}
                              className="h0-logo"
                              src={src}
                              alt=""
                              width={12}
                              height={12}
                              loading="lazy"
                            />
                          ) : null;
                        })}
                      </span>
                    ) : null}
                  </span>
                  <span className="mf-act">
                    {mine ? (
                      <Link
                        className="mf-btn sm"
                        to="/market/$provider/$id"
                        params={{ provider: l.provider ?? 'modrinth', id: l.slug || l.project_id }}
                        search={{ category: cat } as never}
                        aria-label={`Open ${l.title}`}
                      >
                        Open
                      </Link>
                    ) : (
                      <ActBtn
                        v={v}
                        label={l.title}
                        external={l.provider === 'spigot' && l.external}
                        onClick={() => onAct(l, cat)}
                      />
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <EmptyState icon="search" title="Nothing found">
            {genres.length || ex.length
              ? 'Try other words, change the categories, loaders or platforms, or pick Everything.'
              : 'Try other words, tick more loaders or platforms, or pick Everything.'}
          </EmptyState>
        )}
        <div className="mf-pager">
          <span>
            {total
              ? `Showing ${page * PER + 1}–${page * PER + (res.data?.hits.length ?? 0)} of ${(res.data?.platforms.length ?? 0) > 1 ? 'about ' : ''}${total.toLocaleString()}`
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
        <BadgeTags item={`preset:${p.id}`} official={p.official} small />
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
  title = 'Server presets',
  target,
  onPreset,
  onSeeAll,
}: {
  title?: string;
  target: T;
  onPreset: (p: PresetCard) => void;
  onSeeAll: () => void;
}) {
  const q = usePresets('');
  const list = (q.data?.presets ?? []).filter((p) => p.kind === 'preset').slice(0, 3);
  if (!list.length) return null;
  return (
    <section className="shelf" aria-label={title}>
      <div className="shelf-h">
        <h3>{title}</h3>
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
