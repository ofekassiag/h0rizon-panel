// Marketplace › Discover (D-046), built to tools/prototypes/market/fused.html `home()`: the featured slides with a
// pause button, kind tiles, the admin's sections (Trending, shelves, custom sections; edited in place with
// DiscoverEditor), and the fixed sections the prototype adds: Top <kind> for <software> servers, Find by server
// software, Popular categories, Recommended for <server>, Creators to follow, Resource packs your players will see,
// Collections and Start fresh. Cards are the prototype's `.sc` cover cards. Styles in discover.css (scoped .mkf).

import { platformLogo, softwareLogo } from '@h0/core/logos';
import {
  type CategoryId,
  compactNumber,
  DEFAULT_LAYOUT,
  DEFAULT_TREND,
  fillTitle,
  getCatalogRegistry,
  getCreator,
  getHome,
  type HomeLayout,
  httpsOnly,
  isProvider,
  type Listing,
  type MarketPick,
  pickListing,
  SHELF_KINDS,
  type ShelfConf,
  type ShelfDisplay,
  searchCatalog,
  shelfKey,
  type TrendConf,
} from '@h0/core/marketCatalog';
import { hueOf, loadersFor, type QuickCompat, softwareName } from '@h0/core/marketCompat';
import { PLATFORM } from '@h0/core/marketFuse';
import { type Collection, listCollections, listPresets, type PresetCard } from '@h0/core/marketPresets';
import type { AddonKey } from '@h0/core/marketSocial';
import { EmptyState, Icon, type IconName, Skeleton, toast } from '@h0/ds';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { Fragment, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { useFollow, useSetFollow } from '@/api/extras';
import { useAccount } from '@/api/queries';
import { h0json } from '@/features/admin/api';
import { BadgeTags, useHomeLayout } from './Badges';
import { compat } from './checked';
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
import { KIND_LOOK, MarketImage, Verdict } from './Fused';
import { useMarketCopy } from './i18n';
import { CATS, isSoon, TYPE, useCatCounts, useWorldsOn } from './MarketShell';
import { recListing, useRecommendations } from './recommend';
import { VoteWidget } from './SocialParts';
import { useSocialBatch } from './social';
import type { useMarketTarget } from './target';
import './discover.css';

type T = ReturnType<typeof useMarketTarget>['target'];
type Act = (l: Listing, c: CategoryId) => void;
type Has = (l: Listing) => boolean;

/* ───────── pixel art (the prototype's px() and cover()) ───────── */

function hash(s: string) {
  let h = 2166136261;
  for (const c of s) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** A 6×6 mirrored pixel identicon in the item's hue (prototype `px()`). */
export function Pixel({
  name,
  hue,
  size = 36,
  r = 9,
}: {
  name: string;
  hue: number;
  size?: number;
  r?: number;
}) {
  const cells = useMemo(() => {
    let h = hash(name);
    const out: [number, number][] = [];
    for (let y = 0; y < 6; y++)
      for (let x = 0; x < 3; x++) {
        h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
        if (h % 100 < 52) out.push([x, y], [5 - x, y]);
      }
    return out;
  }, [name]);
  const bg = `hsl(${hue} 45% 16%)`;
  return (
    <svg
      className="dv-px"
      width={size}
      height={size}
      viewBox="-1 -1 8 8"
      shapeRendering="crispEdges"
      aria-hidden="true"
      style={{ borderRadius: r, background: bg }}
    >
      <rect x={-1} y={-1} width={8} height={8} fill={bg} />
      {cells.map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={`hsl(${hue} 80% 66%)`} />
      ))}
    </svg>
  );
}

/** A pixel landscape that fills its box (prototype `cover()`). */
export function Cover({
  name,
  hue,
  w = 28,
  h: rows = 8,
}: {
  name: string;
  hue: number;
  w?: number;
  h?: number;
}) {
  // one <img> of an SVG data URI instead of hundreds of <rect> nodes per card
  const src = useMemo(() => coverUri(name, hue, w, rows), [name, hue, w, rows]);
  return <img className="dv-cover" src={src} alt="" aria-hidden="true" draggable={false} />;
}

const COVERS = new Map<string, string>();
function coverUri(name: string, hue: number, w: number, rows: number) {
  const key = `${name}|${hue}|${w}|${rows}`;
  const hit = COVERS.get(key);
  if (hit) return hit;
  let h = hash(`${name}c`);
  let out = '';
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < w; x++) {
      h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
      const l = 10 + (h % 7) * 3 + (y > rows * 0.7 ? -4 : 0) + (y < rows * 0.25 ? 6 : 0);
      out += `<rect x="${x}" y="${y}" width="1.02" height="1.02" fill="hsl(${hue + (h % 30) - 15} 45% ${l}%)"/>`;
    }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${rows}" preserveAspectRatio="none" shape-rendering="crispEdges">${out}</svg>`;
  const uri = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  if (COVERS.size > 400) COVERS.clear();
  COVERS.set(key, uri);
  return uri;
}

/** The item's own icon when it has one, else its pixel identicon. */
function Ico({ name, url, size, r }: { name: string; url?: string | null; size: number; r: number }) {
  const img = httpsOnly(url);
  return (
    <MarketImage
      fallback={<Pixel name={name} hue={hueOf(name)} size={size} r={r} />}
      className="dv-img"
      src={img ?? undefined}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      style={{ borderRadius: r, background: `hsl(${hueOf(name)} 45% 16%)` }}
    />
  );
}

/* ───────── shared bits ───────── */

/** The prototype's `.sec` header: title, a dim line, and controls on the right. */
function SecHead({
  title,
  sub,
  mc,
  children,
}: {
  title: string;
  sub?: string | null;
  mc?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className="dv-sec">
      <h2 className={mc ? 'mc' : undefined}>{title}</h2>
      {sub ? <p>{sub}</p> : null}
      {children ? <span className="dv-more">{children}</span> : null}
    </div>
  );
}

/** The card's action, as the prototype's `actBtn()`: Installed, New instance, View or Install. */
function ActBtn({
  v,
  mine,
  label,
  external,
  onAct,
  onOpen,
}: {
  v: QuickCompat;
  mine: boolean;
  label: string;
  external?: boolean;
  onAct: () => void;
  onOpen: () => void;
}) {
  const copy = useMarketCopy();
  if (mine)
    return (
      <button
        type="button"
        className="mf-btn dv-xs dv-ok"
        onClick={onOpen}
        aria-label={`Installed: open ${label}`}
      >
        <Icon name="check" size={12} />
        {copy('Installed', 'מותקן')}
      </button>
    );
  if (external || (v.action !== 'install' && v.action !== 'setup') || v.tone === 'no')
    return (
      <button type="button" className="mf-btn dv-xs" onClick={onOpen} aria-label={`View ${label}`}>
        {copy('View', 'הצגה')}
      </button>
    );
  if (v.action === 'setup')
    return (
      <button
        type="button"
        className="mf-btn dv-xs"
        onClick={onAct}
        aria-label={`New instance from ${label}`}
      >
        <Icon name="layers" size={12} />
        New instance
      </button>
    );
  return (
    <button type="button" className="mf-btn dv-xs" onClick={onAct} aria-label={`Install ${label}`}>
      <Icon name="plus" size={12} />
      {copy('Install', 'התקנה')}
    </button>
  );
}

/** One `.sc` cover card: pixel cover, 44px icon, kind chip, name, description, footer. */
function CoverCard({
  name,
  icon,
  kind,
  cover,
  onOpen,
  openLabel,
  badges,
  body,
  note,
  foot,
  action,
}: {
  name: string;
  icon?: string | null;
  kind: string;
  cover?: string | null;
  onOpen: () => void;
  openLabel: string;
  badges?: ReactNode;
  body: string;
  note?: string | null;
  foot?: ReactNode;
  action: ReactNode;
}) {
  const look = KIND_LOOK[kind];
  const img = httpsOnly(cover);
  return (
    <article className="dv-sc">
      <button type="button" className="mf-cardbtn" aria-label={openLabel} onClick={onOpen} />
      <div className="dv-cv">
        <MarketImage
          className="dv-cvimg"
          src={img ?? undefined}
          alt=""
          loading="lazy"
          fallback={<Cover name={name} hue={hueOf(name)} w={24} h={9} />}
        />
        <span className="dv-ico">
          <Ico name={name} url={icon} size={44} r={11} />
        </span>
        <span className="dv-kt">
          <Icon name={look?.icon ?? 'plug'} size={12} />
          {TYPE[kind] ?? (kind === 'preset' ? 'Preset' : kind)}
        </span>
      </div>
      <div className="dv-bd">
        <b dir="auto">{name}</b>
        {badges}
        <p dir="auto">{body}</p>
        {note ? <p className="dv-note">“{note}”</p> : null}
        <div className="dv-ft">
          {foot}
          <span className="dv-act">{action}</span>
        </div>
      </div>
    </article>
  );
}

/* ───────── votes (prototype voteWidget(); extension market::social) ───────── */

/** Reads votes for one section's cards in one call (social.ts); cards inside read theirs from the shared cache. */
function SocialScope({ keys, children }: { keys: AddonKey[]; children: ReactNode }) {
  useSocialBatch(keys);
  return <>{children}</>;
}

/** Up/down votes with the score between (prototype voteWidget(it, row)); nothing when votes aren't served. */
function Votes({ k, name }: { k: AddonKey; name: string }) {
  return <VoteWidget k={k} name={name} row />;
}

const listingKey = (l: Listing): AddonKey => ({
  provider: l.provider ?? 'modrinth',
  project_id: l.project_id,
});

function ListingCard({
  l,
  c,
  target,
  has,
  note,
  onOpen,
  onAct,
}: {
  l: Listing;
  c: CategoryId;
  target: T;
  has: Has;
  note?: string;
  onOpen: Act;
  onAct: Act;
}) {
  const v = compat(l, c, target);
  const mine = has(l);
  const provider = l.provider ?? 'modrinth';
  const logo = platformLogo(provider);
  return (
    <CoverCard
      name={l.title}
      icon={l.icon_url}
      kind={c}
      onOpen={() => onOpen(l, c)}
      openLabel={`Open ${l.title}`}
      badges={
        <span className="dv-dl" dir="auto">
          {logo ? <img src={logo} alt="" width={13} height={13} loading="lazy" /> : null}
          {PLATFORM[provider] ?? provider}
          {l.author ? ` · ${l.author}` : ''}
        </span>
      }
      body={l.description}
      note={note}
      foot={
        <>
          {/* the prototype's vote arrows (when the extension serves votes), downloads, and the verdict when it doesn't fit */}
          <Votes k={listingKey(l)} name={l.title} />
          {!mine && v.tone === 'no' ? <Verdict v={v} /> : null}
          <span className="dv-dl">
            <Icon name="download" size={12} />
            {compactNumber(l.downloads)}
          </span>
        </>
      }
      action={
        <ActBtn
          v={v}
          mine={mine}
          label={l.title}
          external={l.provider === 'spigot' && l.external}
          onAct={() => onAct(l, c)}
          onOpen={() => onOpen(l, c)}
        />
      }
    />
  );
}

/** Server presets' compatibility with the target: same software and version, or a new instance. */
export function presetFit(p: PresetCard, target: T): QuickCompat {
  const name = `${p.software[0]?.toUpperCase() ?? ''}${p.software.slice(1)} ${p.version}`;
  if (target?.software === p.software && target?.version === p.version)
    return { tone: 'ok', text: `Works on ${name}`, action: 'setup' };
  return { tone: 'wn', text: `Sets up ${name} as a new instance`, action: 'setup' };
}

function PresetCoverCard({
  p,
  target,
  onPreset,
}: {
  p: PresetCard;
  target: T;
  onPreset: (p: PresetCard) => void;
}) {
  const v = presetFit(p, target);
  const copy = useMarketCopy();
  return (
    <CoverCard
      name={p.name}
      kind="preset"
      cover={p.cover_url}
      onOpen={() => onPreset(p)}
      openLabel={`View ${p.name}`}
      badges={<BadgeTags item={`preset:${p.id}`} official={p.official} small />}
      body={p.summary || p.tags.slice(0, 3).join(' · ')}
      foot={
        <>
          <Votes k={{ provider: 'local', project_id: p.slug }} name={p.name} />
          <span className="dv-dl" title={v.text}>
            <Icon name="download" size={12} />
            {compactNumber(p.downloads)}
            <span className="h0-sr">, {v.text}</span>
          </span>
        </>
      }
      action={
        <button
          type="button"
          className="mf-btn dv-xs"
          onClick={() => onPreset(p)}
          aria-label={`${copy('View details', 'פרטים')} ${p.name}`}
        >
          <Icon name="layers" size={12} />
          {copy('View details', 'פרטים')}
        </button>
      }
    />
  );
}

const usePresets = (q: string, enabled = true) =>
  useQuery({
    queryKey: ['market', 'presets', 'discover', q],
    queryFn: () => listPresets({ q: q || undefined, kind: 'preset', sort: 'popular' }),
    staleTime: 5 * 60_000,
    retry: false,
    enabled,
  });

type Slide =
  | { preset: PresetCard }
  | { l: Listing; kicker?: string | null; why?: string | null; c?: CategoryId };
const slideKey = (x: Slide) => ('preset' in x ? `preset:${x.preset.id}` : x.l.project_id);
const softwareLabel = (s: string) => `${s[0]?.toUpperCase() ?? ''}${s.slice(1)}`;
const reduced = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/* ───────── the page ───────── */

export function Discover({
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
  has: Has;
  onOpen: Act;
  onAct: Act;
  onSeeAll: (c: CategoryId) => void;
  onPreset: (p: PresetCard) => void;
}) {
  const layout = useHomeLayout();
  const admin = useAccount().data?.admin ?? false;
  const qc = useQueryClient();
  const navigate = useNavigate();
  // the in-page editor (D-046 phase 2): admins edit a draft; players see the published layout
  const live = completeLayout(layout.data ?? null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<HomeLayout | null>(null);
  const [busy, setBusy] = useState(false);
  const [secDlg, setSecDlg] = useState<{ at: number; conf: ShelfConf | null } | null>(null);
  const [trendDlg, setTrendDlg] = useState(false);
  const [heroDlg, setHeroDlg] = useState(false);
  const L = editing && draft ? draft : live;
  const copy = useMarketCopy();
  const activeShelves = L.shelves.filter((x) => editing || !x.hidden);
  const needHome =
    (!L.hero.off && !L.hero.picks?.length) ||
    activeShelves.some((x) => ['featured', 'popular', 'new', 'updated', 'creators'].includes(x.kind));
  const home = useQuery({
    queryKey: ['market', 'home', cat],
    queryFn: () => getHome(cat),
    staleTime: 5 * 60_000,
    retry: false,
    enabled: !layout.isPending && needHome,
  });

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
  const rank = (items: Listing[]) =>
    target
      ? [...items].sort((a, b) => {
          const priority = (l: Listing) => {
            const v = compat(l, l.category || cat, target);
            return Number(!has(l)) * 3 + (v.tone === 'ok' ? 2 : v.tone === 'wn' ? 1 : 0);
          };
          return priority(b) - priority(a);
        })
      : items;
  // Browse opened with a server-software or category filter (Browse reads `loader` / `genre` from the URL)
  const browse = (category: CategoryId, extra: { loader?: string; genre?: string }) =>
    void navigate({ to: '/market', search: { category, ...extra } as never });
  // The hero shows the admin's slides, or a server preset (official first, then most installed) and the first
  // non-empty shelf's top items.
  const presetQ = usePresets('', !layout.isPending && !L.hero.off && !L.hero.picks?.length);
  const featPreset = (presetQ.data?.presets ?? [])
    .filter((p) => p.kind === 'preset')
    .sort((a, b) => Number(!!b.official) - Number(!!a.official) || b.downloads - a.downloads)[0];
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
          ...rank(all[0]?.items ?? []).map((l) => ({ l }) as Slide),
        ].slice(0, 4);
  const defaultOrder = JSON.stringify(L.shelves) === JSON.stringify(completeLayout(DEFAULT_LAYOUT).shelves);
  const prioritized = ['kinds', 'recommended', 'top_for', 'featured', 'trending'];
  const shelves =
    !editing && defaultOrder && target
      ? [...activeShelves].sort((a, b) => {
          const position = (kind: string) => {
            const i = prioritized.indexOf(kind);
            return i < 0 ? prioritized.length : i;
          };
          return position(a.kind) - position(b.kind);
        })
      : activeShelves;
  // Automatic catalog shelves share a source, so reserve each project for its first visible section.
  // Admin-curated picks and explicit custom shelf rules are shown as configured.
  const seen = new Set<string>();
  const uniqueCatalog = new Map<string, Listing[]>();
  for (const sc of shelves) {
    if (!['popular', 'new', 'updated'].includes(sc.kind)) continue;
    const sec = all.find((x) => x.id === sc.kind);
    const unique = rank(sec?.items ?? [])
      .filter((l) => !seen.has(`${l.provider ?? 'modrinth'}:${l.project_id}`))
      .slice(0, 12);
    for (const l of unique) seen.add(`${l.provider ?? 'modrinth'}:${l.project_id}`);
    uniqueCatalog.set(sc.kind, unique);
  }
  const firstShelf = shelves.findIndex(
    (x) => x.kind === 'featured' || x.kind === 'popular' || x.kind === 'new' || x.kind === 'updated',
  );
  if (layout.isPending || (needHome && home.isPending)) return <Skeleton w="100%" h={360} />;
  if (needHome && home.data === null && !layout.data)
    return (
      <EmptyState icon="store" title="The marketplace isn’t set up">
        The H0rizon extension on this panel doesn’t serve the catalog yet.
      </EmptyState>
    );
  const homeFailure = needHome && home.isError && !home.data;
  const kindsNav = (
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
          <small>{isSoon(c.id, worlds) ? 'soon' : (countOf(c.id) ?? ' ')}</small>
        </button>
      ))}
    </nav>
  );
  return (
    <>
      {homeFailure ? (
        <EmptyState
          icon="store"
          title={copy('Couldn’t load featured add-ons', 'טעינת תוספים מומלצים נכשלה')}
          actions={
            <button type="button" className="mf-btn" onClick={() => void home.refetch()}>
              {copy('Retry', 'נסה שוב')}
            </button>
          }
        />
      ) : null}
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
        <div className="dv-adminhint">
          <span>
            <Icon name="shield" size={14} />
            You’re an admin: you decide what’s on this page for everyone.
          </span>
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
      {editing ? (
        <div className={`mf-edsec${L.hero.off ? ' off' : ''}`} data-secid="hero">
          <div className="mf-edtools">
            <span className="mf-chip">Banner</span>
            <b>Hero</b>
            {L.hero.off ? <span className="mf-chip wn">Hidden</span> : null}
            <span className="grow" />
            <button type="button" className="mf-btn xs" onClick={() => setHeroDlg(true)}>
              <Icon name="edit" size={12} />
              Edit slides
            </button>
            <button
              type="button"
              className="mf-btn xs"
              onClick={() => draft && setDraft({ ...draft, hero: { ...draft.hero, off: !draft.hero.off } })}
            >
              <Icon name="eye" size={12} />
              {L.hero.off ? 'Show' : 'Hide'}
            </button>
          </div>
          {feat.length ? (
            <Hero
              feat={feat}
              cat={cat}
              target={target}
              has={has}
              onOpen={onOpen}
              onAct={onAct}
              onPreset={onPreset}
            />
          ) : (
            <p className="mf-dim">Hero banner is hidden for players.</p>
          )}
        </div>
      ) : feat.length ? (
        <Hero
          feat={feat}
          cat={cat}
          target={target}
          has={has}
          onOpen={onOpen}
          onAct={onAct}
          onPreset={onPreset}
        />
      ) : null}
      {shelves.map((sc, k) => {
        const t = sc.title?.trim() ? fill(sc.title.trim()) : null;
        const subText = sc.sub?.trim() ? fill(sc.sub.trim()) : undefined;
        const label = t ?? SHELF_KINDS.find((x) => x.kind === sc.kind)?.title ?? sc.kind;
        const sec = all.find((x) => x.id === sc.kind);
        const items =
          !editing && uniqueCatalog.has(sc.kind)
            ? (uniqueCatalog.get(sc.kind) ?? [])
            : rank(sec?.items ?? []);
        const body =
          sc.kind === 'kinds' ? (
            kindsNav
          ) : sc.kind === 'top_for' ? (
            <TopFor
              cat={cat}
              target={target}
              has={has}
              onOpen={onOpen}
              onAct={onAct}
              onSeeAll={onSeeAll}
              title={t ?? undefined}
              sub={subText}
              editing={editing}
            />
          ) : sc.kind === 'jars' ? (
            <Jars onPick={(c, loader) => browse(c, { loader })} title={t ?? undefined} sub={subText} />
          ) : sc.kind === 'genres' ? (
            <Genres
              cat={cat}
              onPick={(genre) => browse(cat, { genre })}
              title={t ?? undefined}
              sub={subText}
              editing={editing}
            />
          ) : sc.kind === 'recommended' ? (
            <RecShelf
              target={target}
              has={has}
              onOpen={onOpen}
              onAct={onAct}
              onSeeAll={onSeeAll}
              title={t ?? undefined}
              sub={subText}
              editing={editing}
            />
          ) : sc.kind === 'creators' ? (
            <Creators
              lists={all.map((s) => s.items)}
              title={t ?? undefined}
              sub={subText}
              editing={editing}
            />
          ) : sc.kind === 'resourcepacks' ? (
            <ResourcePacks
              target={target}
              has={has}
              onOpen={onOpen}
              onAct={onAct}
              onSeeAll={onSeeAll}
              title={t ?? undefined}
              sub={subText}
              editing={editing}
            />
          ) : sc.kind === 'collections' ? (
            <Collections title={t ?? undefined} sub={subText} editing={editing} />
          ) : sc.kind === 'presets' ? (
            <StartFresh
              title={t || 'Start fresh'}
              sub={subText}
              target={target}
              has={has}
              onOpen={onOpen}
              onAct={onAct}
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
              sub={subText}
              conf={L.trending ?? DEFAULT_TREND}
              target={target}
              has={has}
              onOpen={onOpen}
              onAct={onAct}
            />
          ) : sec && items.length ? (
            <Shelf
              title={t || sec.title}
              hint={
                subText ||
                (sc.kind === 'new' ? 'Fresh releases' : k === firstShelf ? 'Most downloaded' : undefined)
              }
              items={items}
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
        if (!editing)
          return (
            <DeferredShelf key={shelfKey(sc)} defer={k > 3}>
              {body}
            </DeferredShelf>
          );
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

function DeferredShelf({ defer, children }: { defer: boolean; children: ReactNode }) {
  const [ready, setReady] = useState(() => !defer || typeof IntersectionObserver === 'undefined');
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!defer || ready || !ref.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setReady(true);
          observer.disconnect();
        }
      },
      { rootMargin: '700px' },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [defer, ready]);
  return !defer || ready ? children : <div ref={ref} aria-hidden="true" style={{ minHeight: 180 }} />;
}

/* ───────── featured slides ───────── */

function Hero({
  feat,
  cat,
  target,
  has,
  onOpen,
  onAct,
  onPreset,
}: {
  feat: Slide[];
  cat: CategoryId;
  target: T;
  has: Has;
  onOpen: Act;
  onAct: Act;
  onPreset: (p: PresetCard) => void;
}) {
  const copy = useMarketCopy();
  const [i0, setI] = useState(0);
  const [hold, setHold] = useState(false);
  const [paused, setPaused] = useState(false);
  const i = i0 % feat.length;
  // The current bar fills over 6 s and its animation's end moves on; hovering or Pause stops the fill where it is.
  // Under reduced motion nothing plays and the slides change only when picked.
  const auto = feat.length > 1 && !reduced();
  const next = () => setI((x) => (x + 1) % feat.length);
  return (
    <section
      className={`dv-hero${hold || paused ? ' dv-paused' : ''}`}
      aria-label="Featured"
      aria-roledescription="carousel"
      onMouseEnter={() => setHold(true)}
      onMouseLeave={() => setHold(false)}
    >
      {feat.length > 1 ? (
        <div className="dv-stories" role="group" aria-label="Featured items">
          {feat.map((x, k) => (
            <button
              key={slideKey(x)}
              type="button"
              className={k < i ? 'dv-done' : k === i ? 'dv-cur' : undefined}
              aria-label={`${'preset' in x ? x.preset.name : x.l.title}${k === i ? ', showing' : ''}`}
              aria-current={k === i ? 'true' : undefined}
              onClick={() => setI(k)}
            >
              <i>{k === i && auto ? <b onAnimationEnd={next} /> : <b />}</i>
            </button>
          ))}
        </div>
      ) : null}
      {feat.map((f, k) => {
        const on = k === i;
        const p = 'preset' in f ? f.preset : null;
        const l = 'preset' in f ? null : f.l;
        const c: CategoryId = l && !('preset' in f) ? (f.c ?? cat) : cat;
        const name = p ? p.name : (l?.title ?? '');
        const fit = p ? presetFit(p, target) : l ? compat(l, c, target) : null;
        const mine = l ? has(l) : false;
        return (
          <div key={slideKey(f)} className={`dv-slide${on ? ' dv-on' : ''}`} aria-hidden={!on} inert={!on}>
            <div className="dv-art">
              <Cover name={`${name}hero`} hue={hueOf(name)} w={40} h={14} />
            </div>
            <div className="dv-copy">
              <span className="dv-eyebrow">
                {p
                  ? p.official
                    ? 'Official preset'
                    : 'Featured preset'
                  : ('kicker' in f && f.kicker) || `Featured ${TYPE[c]?.toLowerCase() ?? ''}`}
              </span>
              <div className="dv-big">{name}</div>
              <p>{p ? p.summary : ('why' in f && f.why) || l?.description}</p>
              <div className="dv-hmeta">
                <span>by {p ? p.publisher.name : l?.author}</span>
                {p ? (
                  <span>
                    · {softwareLabel(p.software)} {p.version}
                  </span>
                ) : null}
                <span>
                  ·{' '}
                  {p
                    ? `${compactNumber(p.downloads)} ${p.downloads === 1 ? 'install' : 'installs'}`
                    : `${compactNumber(l?.downloads)} downloads`}
                </span>
                {mine ? (
                  <span className="mf-chip in">
                    <Icon name="check" size={12} />
                    Installed
                  </span>
                ) : fit?.tone === 'ok' ? (
                  <span className="mf-chip ok">
                    <Icon name="check" size={12} />
                    {fit.text}
                  </span>
                ) : null}
              </div>
              <div className="dv-acts">
                {p ? (
                  <button type="button" className="mf-btn pri" onClick={() => onPreset(p)}>
                    <Icon name="layers" size={14} />
                    {copy('View preset', 'הצגת תבנית')}
                  </button>
                ) : l && !mine && target && fit?.tone !== 'no' && fit?.action === 'install' ? (
                  <button type="button" className="mf-btn pri" onClick={() => onAct(l, c)}>
                    <Icon name="plus" size={14} />
                    {copy('Install on', 'התקנה על')} {target.serverName}
                  </button>
                ) : null}
                {l ? (
                  <button type="button" className="mf-btn" onClick={() => onOpen(l, c)}>
                    {copy('Learn more', 'מידע נוסף')}
                  </button>
                ) : null}
              </div>
            </div>
            <span className="dv-float">
              <Ico name={name} url={l?.icon_url ?? p?.cover_url} size={160} r={32} />
            </span>
          </div>
        );
      })}
      {feat.length > 1 ? (
        <div className="dv-nav">
          <button
            type="button"
            className="mf-btn sm"
            aria-label="Previous"
            onClick={() => setI((x) => (x - 1 + feat.length) % feat.length)}
          >
            <Icon name="arrl" size={14} />
          </button>
          {auto ? (
            <button
              type="button"
              className="mf-btn sm"
              aria-label={paused ? 'Play' : 'Pause'}
              aria-pressed={paused}
              onClick={() => setPaused((x) => !x)}
            >
              {paused ? <PlayGlyph /> : <PauseGlyph />}
            </button>
          ) : null}
          <button type="button" className="mf-btn sm" aria-label="Next" onClick={next}>
            <Icon name="arrr" size={14} />
          </button>
        </div>
      ) : null}
    </section>
  );
}

const PauseGlyph = () => (
  <svg width={13} height={13} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <rect x="6" y="4" width="4" height="16" rx="1" />
    <rect x="14" y="4" width="4" height="16" rx="1" />
  </svg>
);
const PlayGlyph = () => (
  <svg width={13} height={13} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5Z" />
  </svg>
);

/* ───────── fixed sections ───────── */

/** "Top plugins for Paper servers": the most downloaded of the default kind for the target's software. */
function TopFor({
  cat,
  target,
  has,
  onOpen,
  onAct,
  onSeeAll,
  title: titleOverride,
  sub: subOverride,
  editing,
}: {
  cat: CategoryId;
  target: T;
  has: Has;
  onOpen: Act;
  onAct: Act;
  onSeeAll: (c: CategoryId) => void;
  title?: string;
  sub?: string;
  editing?: boolean;
}) {
  const loaders = target?.software ? loadersFor(cat, target.software) : null;
  const q = useQuery({
    queryKey: ['market', 'search', 'top-for', cat, loaders, target?.version ?? null],
    queryFn: ({ signal }) =>
      searchCatalog(
        'modrinth',
        {
          category: cat,
          loaders: loaders ?? undefined,
          gameVersion: target?.version || undefined,
          sort: 'downloads',
        },
        signal,
      ),
    enabled: !!loaders?.length,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const items = ((q.data?.hits ?? []) as Listing[]).slice(0, 8);
  if (!target?.software || !loaders?.length || !items.length)
    return editing ? <p className="mf-dim">Shows top add-ons once a compatible server is picked.</p> : null;
  const plural = (CATS.find((c) => c.id === cat)?.label ?? 'Add-ons').toLowerCase();
  const sw = softwareName(target.software);
  const title = titleOverride || `Top ${plural} for ${sw} servers`;
  const sub = subOverride || `Most downloaded for ${sw}${target.version ? ` ${target.version}` : ''}`;
  return (
    <section className="dv-s" aria-label={title}>
      <SecHead title={title} sub={sub}>
        <button type="button" className="mf-btn sm dv-ghost" onClick={() => onSeeAll(cat)}>
          See all
          <Icon name="arrr" size={13} />
        </button>
      </SecHead>
      <ol className="mf-trend">
        {items.map((l, n) => (
          <TrendItem
            key={l.project_id}
            l={{ ...l, provider: l.provider ?? 'modrinth' }}
            c={cat}
            n={n}
            target={target}
            mine={has(l)}
            onOpen={onOpen}
            onAct={onAct}
            plain
          />
        ))}
      </ol>
    </section>
  );
}

/** The server software, as the New server dialog groups it (prototype `JARS`). */
const JARS: {
  id: string;
  name: string;
  group: 'Plugins' | 'Mods' | 'Vanilla' | 'Proxy';
  line: string;
  eol?: boolean;
}[] = [
  { id: 'paper', name: 'Paper', group: 'Plugins', line: 'Fast, runs Bukkit and Spigot plugins' },
  { id: 'purpur', name: 'Purpur', group: 'Plugins', line: 'Paper plus extra gameplay settings' },
  { id: 'folia', name: 'Folia', group: 'Plugins', line: 'Splits the world across CPU cores' },
  { id: 'spigot', name: 'Spigot', group: 'Plugins', line: 'The original, slower than Paper' },
  { id: 'fabric', name: 'Fabric', group: 'Mods', line: 'Light and fast, updates first' },
  { id: 'neoforge', name: 'NeoForge', group: 'Mods', line: 'Big modpacks on 1.20.2+' },
  { id: 'forge', name: 'Forge', group: 'Mods', line: 'Older modpacks' },
  { id: 'quilt', name: 'Quilt', group: 'Mods', line: 'Fabric-compatible fork' },
  {
    id: 'vanilla',
    name: 'Vanilla',
    group: 'Vanilla',
    line: 'Mojang’s own server jar. Datapacks still work.',
  },
  { id: 'velocity', name: 'Velocity', group: 'Proxy', line: 'Fast and secure. Paper’s own proxy.' },
  { id: 'bungeecord', name: 'BungeeCord', group: 'Proxy', line: 'The old standard' },
  {
    id: 'waterfall',
    name: 'Waterfall',
    group: 'Proxy',
    line: 'No longer updated. Velocity is its successor.',
    eol: true,
  },
];
const JAR_GROUPS = ['Plugins', 'Mods', 'Vanilla', 'Proxy'] as const;

/** "Find by server software": a jar opens Browse for what runs on it; hovering previews its ecosystem & summary. */
function Jars({
  onPick,
  title: titleOverride,
  sub: subOverride,
}: {
  onPick: (c: CategoryId, loader?: string) => void;
  title?: string;
  sub?: string;
}) {
  const title = titleOverride || 'Find by server software';
  const [spot, setSpot] = useState<string | null>(null);
  const active = spot ? (JARS.find((j) => j.id === spot) ?? null) : null;
  const activeLogo = active ? softwareLogo(active.id) : null;
  return (
    <section className="dv-s" aria-label={title}>
      <SecHead title={title} sub={subOverride || 'The same jars as the New server dialog'} />
      <div className="dv-jars-wrap">
        <div className="dv-jars">
          {JAR_GROUPS.map((g) => (
            <div className="dv-grp" key={g}>
              <span className="dv-eyebrow">{g}</span>
              <div className="dv-row">
                {JARS.filter((j) => j.group === g).map((j) => {
                  const src = softwareLogo(j.id);
                  return (
                    <button
                      key={j.id}
                      type="button"
                      className={`dv-jt${j.eol ? ' dv-eol' : ''}${spot === j.id ? ' lit' : ''}`}
                      onMouseEnter={() => setSpot(j.id)}
                      onMouseLeave={() => setSpot((cur) => (cur === j.id ? null : cur))}
                      onFocus={() => setSpot(j.id)}
                      onBlur={() => setSpot((cur) => (cur === j.id ? null : cur))}
                      onClick={() =>
                        g === 'Vanilla' ? onPick('datapack') : onPick(g === 'Mods' ? 'mod' : 'plugin', j.id)
                      }
                    >
                      {src ? <img src={src} alt="" width={30} height={30} loading="lazy" /> : null}
                      <span>{j.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        <div className={`dv-jspot${active ? ' lit' : ''}`} aria-live="polite">
          {active ? (
            <>
              {activeLogo ? <img src={activeLogo} alt="" width={18} height={18} /> : null}
              <b>{active.name}</b>
              <span className={`dv-jgrp${active.eol ? ' eol' : ''}`}>
                {active.eol ? 'End of life' : active.group}
              </span>
              <span className="dv-jline">{active.line}</span>
              <span className="dv-jgo">
                Browse{' '}
                {active.group === 'Vanilla' ? 'datapacks' : active.group === 'Mods' ? 'mods' : 'plugins'}
                <Icon name="arrr" size={12} />
              </span>
            </>
          ) : (
            <span className="dv-jhint">
              Hover a server jar to inspect it, or pick one to browse compatible add-ons
            </span>
          )}
        </div>
      </div>
    </section>
  );
}

/** Icons for the extension's genre ids (the prototype's CAT_ICON, mapped to our icon set). */
const GENRE_ICON: Record<string, IconName> = {
  admin: 'gear',
  'admin-tools': 'gear',
  management: 'gear',
  economy: 'store',
  chat: 'at',
  social: 'at',
  world: 'globe',
  worldgen: 'globe',
  'world-generation': 'globe',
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
} as Record<string, IconName>;

/** "Popular categories": the kind's genres from the extension's registry; one opens Browse with it ticked. */
function Genres({
  cat,
  onPick,
  title: titleOverride,
  sub: subOverride,
  editing,
}: {
  cat: CategoryId;
  onPick: (genre: string) => void;
  title?: string;
  sub?: string;
  editing?: boolean;
}) {
  const cats = useQuery({
    queryKey: ['market', 'categories'],
    queryFn: ({ signal }) => getCatalogRegistry(signal),
    select: (registry) => registry?.categories ?? null,
    staleTime: 600_000,
    retry: false,
  });
  const genres = (cats.data?.find((c) => c.id === cat)?.genres ?? []).slice(0, 12);
  if (!genres.length) return editing ? <p className="mf-dim">No genres configured for this kind.</p> : null;
  const title = titleOverride || 'Popular categories';
  return (
    <section className="dv-s" aria-label={title}>
      <SecHead title={title} sub={subOverride} />
      <div className="dv-catchips">
        {genres.map((g) => (
          <button key={g.id} type="button" className="dv-catchip" onClick={() => onPick(g.id)}>
            <Icon name={GENRE_ICON[g.id] ?? 'layers'} size={14} />
            {g.label}
          </button>
        ))}
      </div>
    </section>
  );
}

/** "Recommended for <server>": the extension's engine ranks add-ons for the "Install into" target (D-045). */
function RecShelf({
  target,
  has,
  onOpen,
  onAct,
  onSeeAll,
  title: titleOverride,
  sub: subOverride,
  editing,
}: {
  target: T;
  has: Has;
  onOpen: Act;
  onAct: Act;
  onSeeAll: (c: CategoryId) => void;
  title?: string;
  sub?: string;
  editing?: boolean;
}) {
  const recs = useRecommendations(target?.server || undefined, target?.instance ?? null);
  const items = recs.data?.items ?? [];
  const first = items[0];
  if (!target || !first)
    return editing ? (
      <p className="mf-dim">Personalized recommendations appear when a server is active.</p>
    ) : null;
  return (
    <Shelf
      title={titleOverride || `Recommended for ${target.serverName}`}
      hint={subOverride || 'From its software, add-ons and stats'}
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

type CreatorSeed = { provider: 'modrinth' | 'hangar'; author: string; dl: number; items: Listing[] };

/** "Creators to follow": the authors behind the most downloaded add-ons on this page. */
function Creators({
  lists,
  title: titleOverride,
  sub: subOverride,
  editing,
}: {
  lists: Listing[][];
  title?: string;
  sub?: string;
  editing?: boolean;
}) {
  const seeds = useMemo(() => {
    const m = new Map<string, CreatorSeed>();
    for (const list of lists)
      for (const l of list) {
        const provider = l.provider ?? 'modrinth';
        if (!l.author || (provider !== 'modrinth' && provider !== 'hangar')) continue;
        const key = `${provider}:${l.author}`;
        const s = m.get(key) ?? { provider, author: l.author, dl: 0, items: [] };
        if (!s.items.some((x) => x.project_id === l.project_id)) {
          s.items.push(l);
          s.dl += l.downloads ?? 0;
        }
        m.set(key, s);
      }
    return [...m.values()].sort((a, b) => b.dl - a.dl).slice(0, 6);
  }, [lists]);
  if (!seeds.length) return editing ? <p className="mf-dim">No featured creators loaded yet.</p> : null;
  const title = titleOverride || 'Creators to follow';
  return (
    <section className="dv-s" aria-label={title}>
      <SecHead title={title} sub={subOverride || 'The people behind what you run'} />
      <div className="dv-crgrid">
        {seeds.map((s) => (
          <CreatorCard key={`${s.provider}:${s.author}`} s={s} />
        ))}
      </div>
    </section>
  );
}

function CreatorCard({ s }: { s: CreatorSeed }) {
  const navigate = useNavigate();
  // the profile gives the creator's id (follows are kept by id), project count and downloads
  const prof = useQuery({
    queryKey: ['market', 'creator-card', s.provider, s.author],
    queryFn: ({ signal }) => (isProvider(s.provider) ? getCreator(s.provider, s.author, signal) : null),
    staleTime: 10 * 60_000,
    retry: false,
  });
  const a = prof.data?.author;
  const id = a?.id || s.author;
  const projects = prof.data?.projects?.length ? prof.data.projects : s.items;
  const dl = prof.data?.projects?.length
    ? prof.data.projects.reduce((n, p) => n + (p.downloads ?? 0), 0)
    : s.dl;
  const name = a?.name || s.author;
  const hue = hueOf(name);
  const avatar = httpsOnly(a?.avatar_url);
  return (
    <article className="dv-crcard">
      <button
        type="button"
        className="mf-cardbtn"
        aria-label={`Open ${name}`}
        onClick={() =>
          void navigate({ to: '/market/creators/$provider/$id', params: { provider: s.provider, id } })
        }
      />
      <div className="dv-crcv">
        <Cover name={`${name}cr`} hue={hue} w={24} h={6} />
      </div>
      <span className="dv-crav">
        {avatar ? (
          <MarketImage
            src={avatar}
            alt=""
            width={52}
            height={52}
            loading="lazy"
            fallback={<Pixel name={name} hue={hue} size={52} r={13} />}
          />
        ) : (
          <Pixel name={name} hue={hue} size={52} r={13} />
        )}
      </span>
      <b>{name}</b>
      <small>
        {projects.length} project{projects.length === 1 ? '' : 's'} · {compactNumber(dl)} downloads
      </small>
      <span className="dv-crmini">
        {projects.slice(0, 4).map((p) => (
          <Ico key={p.project_id} name={p.title} url={p.icon_url} size={22} r={5} />
        ))}
      </span>
      {a ? <FollowBtn provider={s.provider} author={id} name={name} /> : <span className="dv-fspace" />}
    </article>
  );
}

function FollowBtn({ provider, author, name }: { provider: string; author: string; name: string }) {
  const q = useFollow(provider, author, true);
  const set = useSetFollow(provider, author);
  if (!q.data) return <span className="dv-fspace" />;
  const on = q.data.following;
  return (
    <button
      type="button"
      className={`mf-btn dv-xs${on ? ' dv-blue' : ''}`}
      aria-pressed={on}
      aria-label={`${on ? 'Following' : 'Follow'} ${name}`}
      disabled={set.isPending}
      onClick={() =>
        set.mutate(!on, {
          onSuccess: (r) =>
            toast({ title: r.following ? `Following ${name}` : `Unfollowed ${name}`, tone: 'ok' }),
          onError: (e) =>
            toast({ title: 'Couldn’t change that', description: (e as Error).message, tone: 'error' }),
        })
      }
    >
      {on ? 'Following' : 'Follow'}
    </button>
  );
}

/** "Resource packs your players will see": the most downloaded for the target's version. */
function ResourcePacks({
  target,
  has,
  onOpen,
  onAct,
  onSeeAll,
  title: titleOverride,
  sub: subOverride,
  editing,
}: {
  target: T;
  has: Has;
  onOpen: Act;
  onAct: Act;
  onSeeAll: (c: CategoryId) => void;
  title?: string;
  sub?: string;
  editing?: boolean;
}) {
  const q = useQuery({
    queryKey: ['market', 'search', 'discover-rp', target?.version ?? null],
    queryFn: ({ signal }) =>
      searchCatalog(
        'modrinth',
        { category: 'resourcepack', sort: 'downloads', gameVersion: target?.version || undefined },
        signal,
      ),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const items = ((q.data?.hits ?? []) as Listing[]).map((l) => ({
    ...l,
    provider: l.provider ?? 'modrinth',
    category: 'resourcepack' as const,
  }));
  if (!items.length) return editing ? <p className="mf-dim">No resource packs available right now.</p> : null;
  return (
    <Shelf
      title={titleOverride || 'Resource packs your players will see'}
      hint={subOverride || 'Sent when they join'}
      items={items}
      cat="resourcepack"
      target={target}
      has={has}
      onOpen={onOpen}
      onAct={onAct}
      onSeeAll={() => onSeeAll('resourcepack')}
    />
  );
}

/** "Collections": public add-on collections (hand-picked sets). */
function Collections({
  title: titleOverride,
  sub: subOverride,
  editing,
}: {
  title?: string;
  sub?: string;
  editing?: boolean;
}) {
  const q = useQuery({
    queryKey: ['market', 'collections', 'public'],
    queryFn: () => listCollections('public'),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const list = (q.data ?? []).slice(0, 3);
  if (!list.length) return editing ? <p className="mf-dim">No public collections yet.</p> : null;
  const title = titleOverride || 'Collections';
  return (
    <section className="dv-s" aria-label={title}>
      <SecHead title={title} sub={subOverride || 'Hand-picked sets you can install in one go'} />
      <div className="dv-cols3">
        {list.map((c) => (
          <CollCard key={c.id} c={c} />
        ))}
      </div>
    </section>
  );
}

function CollCard({ c }: { c: Collection }) {
  const items = c.items?.length
    ? c.items.slice(0, 8).map((x) => ({
        key: `${x.provider}:${x.project_id}`,
        name: x.title || x.project_id,
        url: x.icon_url,
      }))
    : Array.from({ length: Math.min(c.items_count, 8) }, (_, n) => ({
        key: String(n),
        name: `${c.name}${n}`,
        url: null,
      }));
  return (
    <Link className="dv-coll" to="/market/collections/$id" params={{ id: c.id }}>
      <div className="dv-mosaic">
        {items.map((x) => (
          <Ico key={x.key} name={x.name} url={x.url} size={40} r={9} />
        ))}
      </div>
      <div>
        <h4>{c.name}</h4>
        {c.description ? <p>{c.description}</p> : null}
      </div>
      <div className="dv-ft">
        <span>
          {c.items_count} add-on{c.items_count === 1 ? '' : 's'} · by {c.mine ? 'you' : c.owner_name}
        </span>
        {c.mine ? <span className="mf-chip dv-vio">Yours</span> : null}
      </div>
    </Link>
  );
}

/** "Start fresh": presets and modpacks, each set up as a new instance (the layout's `presets` section). */
function StartFresh({
  title,
  sub,
  target,
  has,
  onOpen,
  onAct,
  onPreset,
  onSeeAll,
}: {
  title: string;
  sub?: string | null;
  target: T;
  has: Has;
  onOpen: Act;
  onAct: Act;
  onPreset: (p: PresetCard) => void;
  onSeeAll: () => void;
}) {
  const pq = usePresets('');
  const mq = useQuery({
    queryKey: ['market', 'home', 'modpack'],
    queryFn: () => getHome('modpack'),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const presets = (pq.data?.presets ?? []).filter((p) => p.kind === 'preset').slice(0, 6);
  const secs = mq.data ?? [];
  const packs =
    (secs.find((s) => s.id === 'popular' && s.items.length) ?? secs.find((s) => s.items.length))?.items ?? [];
  const row = useRef<HTMLDivElement>(null);
  if (!presets.length && !packs.length) return null;
  const cards: ReactNode[] = [];
  for (let n = 0; cards.length < 12 && (presets[n] || packs[n]); n++) {
    const p = presets[n];
    const l = packs[n];
    if (p) cards.push(<PresetCoverCard key={`p:${p.id}`} p={p} target={target} onPreset={onPreset} />);
    if (l)
      cards.push(
        <ListingCard
          key={`m:${l.project_id}`}
          l={l}
          c="modpack"
          target={target}
          has={has}
          onOpen={onOpen}
          onAct={onAct}
        />,
      );
  }
  return (
    <section className="dv-s" aria-label={title}>
      <SecHead title={title} sub={sub || 'Presets and modpacks become a new instance'}>
        <ShelfArrows row={row} />
        <button type="button" className="mf-btn sm dv-ghost" onClick={onSeeAll}>
          See all
          <Icon name="arrr" size={13} />
        </button>
      </SecHead>
      <SocialScope
        keys={[
          ...presets.map((p) => ({ provider: 'local' as const, project_id: p.slug })),
          ...packs.map(listingKey),
        ]}
      >
        <div className="dv-shelf" ref={row}>
          {cards}
        </div>
      </SocialScope>
    </section>
  );
}

/* ───────── trending ───────── */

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
  has: Has;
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
    <section className="dv-s" aria-label={title}>
      <SecHead title={title} sub={hint} mc>
        <span className="mf-filt" role="group" aria-label="Trending kind">
          {(['all', ...TREND_KINDS] as const).map((k) => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>
              {k === 'all' ? 'All' : (CATS.find((c) => c.id === k)?.label ?? k)}
            </button>
          ))}
        </span>
      </SecHead>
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

/**
 * One ranked row: Trending in the Minecraft face, or `plain` (the prototype's `rankedRow()`: name · author in bold,
 * then the admin's note or the description).
 */
function TrendItem({
  l,
  c,
  n,
  target,
  mine,
  onOpen,
  onAct,
  under,
  plain,
  note,
}: {
  l: Listing;
  c: CategoryId;
  n: number;
  target: T;
  mine: boolean;
  onOpen: Act;
  onAct: Act;
  under?: ReactNode;
  plain?: boolean;
  note?: string;
}) {
  const v = compat(l, c, target);
  return (
    <li className={`mf-trow${plain ? ' dv-plain' : ''}`}>
      <button
        type="button"
        className="mf-cardbtn"
        aria-label={`Open ${l.title}`}
        onClick={() => onOpen(l, c)}
      />
      <span className={`mf-rank${n < 3 ? ` r${n + 1}` : ''}`}>{n + 1}</span>
      <span className="dv-tico">
        <Ico name={l.title} url={l.icon_url} size={44} r={11} />
      </span>
      {plain ? (
        <span className="mf-tmain">
          <b>
            {l.title}
            {l.author ? <small> · {l.author}</small> : null}
          </b>
          {note ? <i className="dv-tnote">{note}</i> : <small>{l.description}</small>}
        </span>
      ) : (
        <span className="mf-tmain">
          <b>{l.title}</b>
          <small>
            {TYPE[c]} · {l.author}
          </small>
          {under}
        </span>
      )}
      {mine ? (
        <span className="mf-chip in">
          <Icon name="check" size={12} />
          Installed
        </span>
      ) : v.action === 'install' && v.tone !== 'no' ? (
        <button
          type="button"
          className="mf-btn dv-xs"
          aria-label={`Install ${l.title}`}
          onClick={() => onAct(l, c)}
        >
          <Icon name="plus" size={12} />
          Install
        </button>
      ) : (
        <button
          type="button"
          className="mf-btn dv-xs"
          aria-label={`View ${l.title}`}
          onClick={() => onOpen(l, c)}
        >
          View
        </button>
      )}
    </li>
  );
}

/* ───────── shelves ───────── */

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
  has: Has;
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

function ShelfArrows({ row }: { row: React.RefObject<HTMLDivElement | null> }) {
  const scroll = (d: number) =>
    row.current?.scrollBy({
      left: d * row.current.clientWidth * 0.8,
      behavior: reduced() ? 'auto' : 'smooth',
    });
  return (
    <>
      <button type="button" className="mf-btn sm dv-icon" aria-label="Scroll left" onClick={() => scroll(-1)}>
        <Icon name="arrl" size={14} />
      </button>
      <button type="button" className="mf-btn sm dv-icon" aria-label="Scroll right" onClick={() => scroll(1)}>
        <Icon name="arrr" size={14} />
      </button>
    </>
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
  has: Has;
  onOpen: Act;
  onAct: Act;
  onSeeAll: () => void;
}) {
  const row = useRef<HTMLDivElement>(null);
  return (
    <section className="dv-s" aria-label={title}>
      <SecHead title={title} sub={hint}>
        {display === 'shelf' ? <ShelfArrows row={row} /> : null}
        <button type="button" className="mf-btn sm dv-ghost" onClick={onSeeAll}>
          See all
          <Icon name="arrr" size={13} />
        </button>
      </SecHead>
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
              plain
              note={notes?.[l.project_id]}
            />
          ))}
        </ol>
      ) : (
        <SocialScope keys={items.slice(0, display === 'grid' ? 24 : 12).map(listingKey)}>
          <div className={display === 'grid' ? 'dv-grid' : 'dv-shelf'} ref={row}>
            {items.slice(0, display === 'grid' ? 24 : 12).map((l) => (
              <ListingCard
                key={l.project_id}
                l={l}
                c={(l.category as CategoryId) || cat}
                target={target}
                has={has}
                note={notes?.[l.project_id]}
                onOpen={onOpen}
                onAct={onAct}
              />
            ))}
          </div>
        </SocialScope>
      )}
    </section>
  );
}
