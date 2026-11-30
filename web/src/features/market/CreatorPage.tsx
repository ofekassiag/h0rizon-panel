// Marketplace › a creator, built one-to-one to the fused Marketplace prototype (D-046, tools/prototypes/market/
// fused.html `creatorPage()`): Back, a pixel banner, the pixel avatar with a 44px name and a round verified badge, a
// meta row (projects · downloads · followers · average · source), Follow / Share / flag; kind pills that filter their
// projects (with counts), the projects as `.sc` cover cards, "What server owners say" (reviews of their projects); an
// About panel on the side (bio, Joined, Projects, Most popular, Builds for, links) and, for admins, a panel to verify
// or hide an H0rizon publisher. Styles in creator.css (scoped `.mkf .mf-crp`).
// Two sources: an H0rizon publisher (someone on this panel, `h0rizon/<user uuid>`, with their presets; "My profile"
// in the account menu opens your own and swaps Follow for Edit profile, edited in the About panel) and a Modrinth or
// Hangar author (`modrinth/<id>`, their projects). Follow and followers come from the extension
// (`market/{provider}/authors/{author}/follow`); without it both are hidden. Cards say Installed for projects in your
// library (`market/library`), Install or New instance for the Install into target, else View.
// [Verified: extension routes/community.rs publisher, put_me, moderate_publisher, reviews; core marketPresets.ts.]

import { platformLogo, softwareLogo } from '@h0/core/logos';
import type { ProviderId } from '@h0/core/market';
import type { CategoryId } from '@h0/core/marketCatalog';
import {
  type CreatorProfile,
  compactNumber,
  getCreator,
  getPublisher,
  httpsOnly,
  isProvider,
  type Listing,
  type PresetCard,
  putMyProfile,
} from '@h0/core/marketCatalog';
import { type QuickCompat, softwareName } from '@h0/core/marketCompat';
import { getLibrary } from '@h0/core/marketEngine';
import { getReviews, moderatePublisher, type Review } from '@h0/core/marketPresets';
import type { AddonKey } from '@h0/core/marketSocial';
import { ago } from '@h0/core/time';
import { Button, EmptyState, Field, Icon, type IconName, Input, RichDialog, Skeleton, toast } from '@h0/ds';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams, useRouter } from '@tanstack/react-router';
import { type ReactNode, useMemo, useState } from 'react';
import { useFollow, useSetFollow } from '@/api/extras';
import { useAccount } from '@/api/queries';
import { ReportDialog, type ReportTarget } from './Community';
import { compat, useChecks } from './checked';
import { loadersOf } from './Fused';
import { InstallDialog, type InstallItem } from './InstallDialog';
import { VoteWidget } from './SocialParts';
import { keyOf, useSocialBatch } from './social';
import { useMarketTarget } from './target';
import './creator.css';

const KIND: Record<string, { label: string; one: string; icon: IconName }> = {
  plugin: { label: 'Plugins', one: 'Plugin', icon: 'plug' },
  mod: { label: 'Mods', one: 'Mod', icon: 'box' },
  modpack: { label: 'Modpacks', one: 'Modpack', icon: 'archive' },
  datapack: { label: 'Data packs', one: 'Data pack', icon: 'file' },
  resourcepack: { label: 'Resource packs', one: 'Resource pack', icon: 'star' },
  world: { label: 'Worlds', one: 'World', icon: 'globe' },
  preset: { label: 'Presets', one: 'Preset', icon: 'layers' },
};
const SOURCE: Record<string, string> = { h0rizon: 'This panel', modrinth: 'Modrinth', hangar: 'Hangar' };

interface Card {
  key: string;
  kind: string;
  title: string;
  description: string;
  downloads: number;
  icon?: string | null;
  rating?: number | null;
  /** the item page, for marketplace projects (presets have no page yet) */
  open?: { provider: string; id: string };
  listing?: Listing;
  preset?: PresetCard;
  /** where its reviews live: `market/{provider}/projects/{project}/reviews` */
  reviews: { provider: string; project: string };
}
interface Profile {
  name: string;
  bio: string;
  verified: boolean;
  /** moderators only (an H0rizon publisher an admin hid) */
  suspended?: boolean;
  joined?: string | null;
  avatar?: string | null;
  url?: string | null;
  cards: Card[];
}

const fromPublisher = (p: {
  publisher: { name: string; bio: string; verified: boolean; joined: string; suspended?: boolean };
  presets: PresetCard[];
}): Profile => ({
  name: p.publisher.name,
  bio: p.publisher.bio,
  verified: p.publisher.verified,
  suspended: p.publisher.suspended,
  joined: p.publisher.joined,
  cards: p.presets.map((c) => ({
    key: c.id,
    kind: 'preset',
    title: c.name,
    description: c.summary,
    downloads: c.downloads,
    icon: c.cover_url,
    rating: c.rating?.avg ?? null,
    preset: c,
    // presets are `local` listings [Verified: community.rs check_local]
    reviews: { provider: 'local', project: c.id },
  })),
});
const fromCreator = (provider: string, c: CreatorProfile): Profile => ({
  name: c.author.name,
  bio: c.author.bio ?? '',
  verified: false,
  joined: c.author.joined,
  avatar: c.author.avatar_url,
  url: c.author.url,
  cards: c.projects.map((l: Listing) => ({
    key: l.project_id,
    kind: l.category ?? 'plugin',
    title: l.title,
    description: l.description,
    downloads: l.downloads,
    icon: l.icon_url,
    open: { provider: l.provider ?? provider, id: l.slug || l.project_id },
    listing: { ...l, provider: (l.provider ?? provider) as ProviderId },
    reviews: { provider: l.provider ?? provider, project: l.project_id },
  })),
});

/** The card's add-on key for votes: its listing, or `local` + slug for a preset. */
const socialOf = (c: Card): AddonKey | null =>
  c.listing
    ? keyOf(c.listing.provider, c.listing.project_id)
    : c.preset
      ? { provider: 'local', project_id: c.preset.slug }
      : null;

/* ── Pixel art, as the prototype's hash() / px() / cover() ── */
function fnv(s: string) {
  let h = 2166136261;
  for (const c of s) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
export const hueFor = (name: string) => fnv(name) % 360;

/** A 6×6 mirrored pixel avatar on an 8×8 tile. */
export function Px({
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
    let h = fnv(name);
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
      className="mf-px"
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

/** A stretched pixel field (banners and card covers). */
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
  const rects = useMemo(() => {
    let h = fnv(`${name}c`);
    const out: { x: number; y: number; f: string }[] = [];
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < w; x++) {
        h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
        const l = 10 + (h % 7) * 3 + (y > rows * 0.7 ? -4 : 0) + (y < rows * 0.25 ? 6 : 0);
        out.push({ x, y, f: `hsl(${hue + (h % 30) - 15} 45% ${l}%)` });
      }
    return out;
  }, [name, hue, w, rows]);
  return (
    <svg
      viewBox={`0 0 ${w} ${rows}`}
      preserveAspectRatio="none"
      shapeRendering="crispEdges"
      width="100%"
      height="100%"
      aria-hidden="true"
      style={{ display: 'block' }}
    >
      {rects.map((c) => (
        <rect key={`${c.x}-${c.y}`} x={c.x} y={c.y} width={1} height={1} fill={c.f} />
      ))}
    </svg>
  );
}

/* lucide paths the design-system icon set doesn't have */
const LU: Record<string, ReactNode> = {
  flag: (
    <path d="M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.33 2q2 0 3.67-.8a1 1 0 0 1 1.4.9v9.8a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.53" />
  ),
  link: (
    <>
      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
    </>
  ),
  grid: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
    </>
  ),
  ext: (
    <>
      <path d="M15 3h6v6" />
      <path d="M10 14 21 3" />
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    </>
  ),
};
function Lu({ name, size = 14 }: { name: keyof typeof LU; size?: number }) {
  return (
    <svg
      className="i"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {LU[name]}
    </svg>
  );
}

function VerBadge({ size = 16 }: { size?: number }) {
  return (
    <span className="mf-verb" style={{ width: size, height: size }} title="Verified creator">
      <svg
        width={size - 6}
        height={size - 6}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={3.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M20 6 9 17l-5-5" />
      </svg>
      <span className="h0-sr">Verified</span>
    </span>
  );
}

function Stars({ value, size = 12 }: { value: number; size?: number }) {
  const n = Math.round(value);
  return (
    <span className="mf-stars" role="img" aria-label={`${value.toFixed(1)} out of 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <svg
          key={i}
          className={i <= n ? 'on' : undefined}
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill={i <= n ? 'currentColor' : 'none'}
          stroke="currentColor"
          strokeWidth={2}
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9Z" />
        </svg>
      ))}
    </span>
  );
}

const year = (iso?: string | null) => {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? String(d.getUTCFullYear()) : null;
};
const initials = (n: string) => (n.replace(/[^A-Za-z0-9]/g, '').slice(0, 2) || n.slice(0, 2)).toUpperCase();

export function CreatorPage() {
  useChecks();
  const { provider, id } = useParams({ strict: false }) as { provider: string; id: string };
  const navigate = useNavigate();
  const router = useRouter();
  const t = useMarketTarget();
  const target = t.target;
  const [install, setInstall] = useState<InstallItem | null>(null);
  const [reporting, setReporting] = useState<ReportTarget | null>(null);
  // everything installed on servers you can open (null without the engine: no stat, no Installed buttons)
  const lib = useQuery({ queryKey: ['market', 'library'], queryFn: () => getLibrary(), retry: false });
  const me = useAccount().data;
  const admin = me?.admin ?? false;
  const mine = provider === 'h0rizon' && me?.uuid === id;
  const qc = useQueryClient();
  const key = ['market', 'creator', provider, id];
  const q = useQuery({
    queryKey: key,
    queryFn: async ({ signal }): Promise<Profile | null> => {
      if (provider === 'h0rizon') {
        const p = await getPublisher(id, signal);
        return p ? fromPublisher(p) : null;
      }
      if (!isProvider(provider)) return null;
      const c = await getCreator(provider, id, signal);
      return c ? fromCreator(provider, c) : null;
    },
    retry: false,
  });
  // follow state and followers (null = extension without follows: no Follow, no followers)
  const follow = useFollow(provider, id, !!q.data);
  // votes for every card, in one request (D-046 social)
  useSocialBatch((q.data?.cards ?? []).map(socialOf).filter((k): k is AddonKey => !!k));
  // "What server owners say": the newest reviews of their four most downloaded projects
  const top4 = useMemo(
    () => [...(q.data?.cards ?? [])].sort((a, b) => b.downloads - a.downloads).slice(0, 4),
    [q.data],
  );
  const revQs = useQueries({
    queries: top4.map((c) => ({
      queryKey: ['market', 'reviews', c.reviews.provider, c.reviews.project],
      queryFn: () => getReviews(c.reviews.provider, c.reviews.project),
      retry: false,
      staleTime: 60_000,
    })),
  });
  const [tab, setTab] = useState('all');
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [busy, setBusy] = useState(false);
  const [hiding, setHiding] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      await putMyProfile(name.trim(), bio.trim());
      toast({ title: 'Profile saved', tone: 'ok' });
      setEditing(false);
      await qc.invalidateQueries({ queryKey: key });
    } catch (e) {
      toast({ title: 'Couldn’t save your profile', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const share = async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      toast({ title: 'Link copied', tone: 'ok' });
    } catch {
      toast({ title: 'Couldn’t copy the link', tone: 'error' });
    }
  };
  const back = () => (window.history.length > 1 ? router.history.back() : void navigate({ to: '/market' }));
  const moderate = async (action: 'verify' | 'unsuspend', done: string) => {
    try {
      await moderatePublisher(id, action);
      toast({ title: done, tone: 'ok' });
      await qc.invalidateQueries({ queryKey: key });
    } catch (e) {
      toast({ title: 'Couldn’t change that', description: (e as Error).message, tone: 'error' });
    }
  };

  const backBtn = (
    <button type="button" className="mf-back" onClick={back}>
      <Icon name="arrl" size={14} />
      Back
    </button>
  );
  if (q.isPending)
    return (
      <div className="mf-crp" aria-busy="true">
        {backBtn}
        <Skeleton w="100%" h={190} />
        <Skeleton w={260} h={44} />
        <Skeleton w="100%" h={240} />
      </div>
    );
  const p = q.data;
  if (q.isError || !p)
    return (
      <div className="mf-crp">
        {backBtn}
        <EmptyState icon="users" title="This profile isn’t here">
          {q.isError ? (q.error as Error).message : 'It may have been removed, or the link is wrong.'}{' '}
          <Link className="lnk" to="/market">
            Back to the marketplace
          </Link>
        </EmptyState>
      </div>
    );
  const hue = hueFor(p.name);
  const kinds = [...new Set(p.cards.map((c) => c.kind))];
  const shown = (tab === 'all' ? p.cards : p.cards.filter((c) => c.kind === tab)).sort(
    (a, b) => b.downloads - a.downloads,
  );
  const downloads = p.cards.reduce((a, c) => a + (c.downloads || 0), 0);
  const rated = p.cards.filter((c) => (c.rating ?? 0) > 0);
  const rating = rated.length ? rated.reduce((a, c) => a + (c.rating ?? 0), 0) / rated.length : null;
  const top = top4[0];
  const avatar = httpsOnly(p.avatar);
  const installed = new Set((lib.data ?? []).map((r) => `${r.provider}:${r.project_id}`));
  const isInstalled = (c: Card) =>
    !!c.listing && installed.has(`${c.listing.provider}:${c.listing.project_id}`);
  const onServers = lib.data ? p.cards.filter(isInstalled).length : null;
  const builds = [
    ...new Set(
      p.cards.flatMap((c) =>
        c.listing ? loadersOf(c.listing) : c.preset?.software ? [c.preset.software] : [],
      ),
    ),
  ];
  const verdictOf = (c: Card): QuickCompat | null =>
    c.preset
      ? presetFit(c.preset, target)
      : c.listing
        ? compat(c.listing, c.kind as CategoryId, target)
        : null;
  const act = (c: Card, v: QuickCompat) => {
    if (c.preset) {
      const srv = target && t.targets.some((x) => x.instance) ? target.server : null;
      if (!srv) {
        toast({
          title: 'Presets need a server with instances',
          description: 'Pick a server with instances under Install into.',
          tone: 'error',
        });
        return;
      }
      void navigate({
        to: '/servers/$id/instances',
        params: { id: srv },
        search: { preset: c.preset.slug } as never,
      });
    } else if (c.listing && v.action === 'install')
      setInstall({
        provider: c.listing.provider as ProviderId,
        project_id: c.listing.project_id,
        title: c.title,
        category: c.kind as CategoryId,
        author: p.name,
        downloads: c.downloads,
        icon: httpsOnly(c.icon),
      });
  };
  const revs = top4
    .flatMap((c, n) => (revQs[n]?.data?.reviews ?? []).slice(0, 2).map((r) => ({ r, c })))
    .sort((a, b) => b.r.created_at.localeCompare(a.r.created_at))
    .slice(0, 4);
  const reportRef = provider === 'h0rizon' ? id : `${provider}/${id}`;
  const src = SOURCE[provider] ?? provider;
  const srcLogo = platformLogo(provider);
  const following = follow.data?.following ?? false;
  const followers = follow.data ? follow.data.followers : null;
  const links: { label: string; href: string; icon: ReactNode }[] = [];
  const url = httpsOnly(p.url);
  if (url) links.push({ label: src, href: url, icon: <Icon name="globe" size={13} /> });

  return (
    <div className="mf-crp">
      {backBtn}
      {admin && p.suspended ? (
        <div className="mf-blk">
          <Icon name="eye" size={14} />
          Hidden from players by an admin
        </div>
      ) : null}
      <div className="mf-crban">
        <Cover name={`${p.name}banner`} hue={hue} w={48} h={9} />
      </div>
      <div className="mf-crhead">
        <span className="mf-crav">
          {avatar ? (
            <img src={avatar} alt="" width={112} height={112} />
          ) : (
            <Px name={p.name} hue={hue} size={112} r={22} />
          )}
        </span>
        <div className="crt">
          <h1 className="mf-big">
            {p.name}
            {p.verified ? <VerBadge size={24} /> : null}
          </h1>
          <div className="mf-crmeta">
            <span>
              {p.cards.length} project{p.cards.length === 1 ? '' : 's'}
            </span>
            <span className="sep" />
            <span>{compactNumber(downloads)} downloads</span>
            {followers != null ? (
              <>
                <span className="sep" />
                <span>
                  {compactNumber(followers)} follower{followers === 1 ? '' : 's'}
                </span>
              </>
            ) : null}
            {rating != null ? (
              <>
                <span className="sep" />
                <span className="il">
                  <Stars value={rating} /> {rating.toFixed(1)} average
                </span>
              </>
            ) : null}
            {onServers ? (
              <>
                <span className="sep" />
                <span>{onServers} on your servers</span>
              </>
            ) : null}
            <span className="sep" />
            <span className="il">
              {srcLogo ? <img src={srcLogo} alt="" width={13} height={13} /> : null}
              {src}
            </span>
          </div>
        </div>
        <div className="cracts">
          {mine ? (
            editing ? null : (
              <button
                type="button"
                className="mf-btn pri"
                onClick={() => {
                  setName(p.name);
                  setBio(p.bio);
                  setEditing(true);
                }}
              >
                <Icon name="edit" size={14} />
                Edit profile
              </button>
            )
          ) : (
            <FollowButton provider={provider} author={id} on={following} shown={!!follow.data} />
          )}
          <button type="button" className="mf-btn" onClick={() => void share()}>
            <Lu name="link" />
            Share
          </button>
          {mine ? null : (
            <button
              type="button"
              className="mf-btn icon"
              aria-label="Report creator"
              title="Report creator"
              onClick={() =>
                setReporting({ kind: 'publisher', ref: reportRef, name: `the creator ${p.name}` })
              }
            >
              <Lu name="flag" />
            </button>
          )}
        </div>
      </div>
      <div className="mf-crlay">
        <div className="mf-crmain">
          {p.cards.length ? (
            <div className="mf-ckinds" role="group" aria-label="Show">
              {[
                ['all', 'Everything', p.cards.length] as const,
                ...kinds.map(
                  (k) => [k, KIND[k]?.label ?? k, p.cards.filter((c) => c.kind === k).length] as const,
                ),
              ].map(([k, label, n]) => (
                <button
                  key={k}
                  type="button"
                  className="mf-ckind"
                  aria-pressed={tab === k}
                  onClick={() => setTab(k)}
                >
                  {k === 'all' ? (
                    <Lu name="grid" size={15} />
                  ) : (
                    <Icon name={KIND[k]?.icon ?? 'plug'} size={14} />
                  )}
                  {label}
                  <small>{n}</small>
                </button>
              ))}
            </div>
          ) : null}
          {shown.length ? (
            <div className="mf-crgrid">
              {shown.map((c) => (
                <ProjectCard
                  key={c.key}
                  c={c}
                  v={verdictOf(c)}
                  installed={isInstalled(c)}
                  target={!!target}
                  onAct={act}
                />
              ))}
            </div>
          ) : (
            <div className="mf-empty">
              {mine
                ? 'Nothing published yet. Presets you publish from a server show up here for everyone.'
                : 'Nothing here.'}
            </div>
          )}
          {revs.length ? (
            <>
              <div className="mf-crsec">
                <h2>What server owners say</h2>
                <p>Recent reviews across {p.name}’s projects</p>
              </div>
              {revs.map(({ r, c }) => (
                <ReviewRow key={r.id} r={r} c={c} />
              ))}
            </>
          ) : null}
        </div>
        <aside className="mf-crbox">
          <div className="mf-panel">
            <b className="hd">About</b>
            {editing ? (
              <div className="mf-credit">
                <Field label="Name people see" hint="2 to 40 characters.">
                  {({ id: fid }) => (
                    <Input id={fid} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
                  )}
                </Field>
                <Field label="About you" hint="A few lines about what you make. Optional.">
                  {({ id: fid }) => (
                    <textarea
                      id={fid}
                      className="inp"
                      rows={3}
                      maxLength={1000}
                      style={{ height: 'auto', padding: 10, resize: 'vertical' }}
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                    />
                  )}
                </Field>
                <div className="crrow">
                  <button
                    type="button"
                    className="mf-btn sm pri"
                    disabled={busy || name.trim().length < 2}
                    onClick={() => void save()}
                  >
                    {busy ? 'Saving…' : 'Save'}
                  </button>
                  <button type="button" className="mf-btn sm" onClick={() => setEditing(false)}>
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <p className="bio">
                {p.bio || (mine ? 'Tell people what you make: press Edit profile.' : 'No bio yet.')}
              </p>
            )}
            <dl className="mf-kv">
              {year(p.joined) ? (
                <>
                  <dt>Joined</dt>
                  <dd>{year(p.joined)}</dd>
                </>
              ) : null}
              <dt>Projects</dt>
              <dd>{p.cards.length}</dd>
              {top ? (
                <>
                  <dt>Most popular</dt>
                  <dd>{top.title}</dd>
                </>
              ) : null}
              {builds.length ? (
                <>
                  <dt>Builds for</dt>
                  <dd>
                    <span className="mf-runson">
                      {builds.slice(0, 6).map((b) => {
                        const logo = softwareLogo(b);
                        return (
                          <span key={b}>
                            {logo ? <img src={logo} alt="" width={16} height={16} /> : null}
                            {softwareName(b)}
                          </span>
                        );
                      })}
                    </span>
                  </dd>
                </>
              ) : null}
            </dl>
            {links.length ? (
              <div className="mf-links">
                {links.map((l) => (
                  <a
                    key={l.href}
                    className="mf-btn sm"
                    href={l.href}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {l.icon}
                    {l.label}
                    <Lu name="ext" size={11} />
                    <span className="h0-sr"> (opens in a new tab)</span>
                  </a>
                ))}
              </div>
            ) : null}
          </div>
          {admin && provider === 'h0rizon' && !mine ? (
            <div className="mf-panel mf-adminp">
              <div className="creb">
                <Icon name="shield" size={13} />
                Admin
              </div>
              <div className="crbtns">
                {p.verified ? null : (
                  <button
                    type="button"
                    className="mf-btn sm"
                    onClick={() => void moderate('verify', `${p.name} is verified`)}
                  >
                    Mark as verified
                  </button>
                )}
                {p.suspended ? (
                  <button
                    type="button"
                    className="mf-btn sm"
                    onClick={() => void moderate('unsuspend', 'Their projects are back')}
                  >
                    Show their projects
                  </button>
                ) : (
                  <button type="button" className="mf-btn sm danger" onClick={() => setHiding(true)}>
                    Hide their projects
                  </button>
                )}
              </div>
            </div>
          ) : null}
        </aside>
      </div>
      <InstallDialog item={install} onClose={() => setInstall(null)} />
      <ReportDialog target={reporting} onClose={() => setReporting(null)} />
      <HideDialog
        open={hiding}
        name={p.name}
        onClose={() => setHiding(false)}
        onDone={() => qc.invalidateQueries({ queryKey: key })}
        uuid={id}
      />
    </div>
  );
}

/** A project as the prototype's `.sc` cover card: cover, pixel icon, kind chip, name, two lines, footer. */
function ProjectCard({
  c,
  v,
  installed,
  target,
  onAct,
}: {
  c: Card;
  v: QuickCompat | null;
  installed: boolean;
  target: boolean;
  onAct: (c: Card, v: QuickCompat) => void;
}) {
  const hue = hueFor(c.title);
  const icon = httpsOnly(c.icon);
  const k = KIND[c.kind];
  const open = c.open
    ? ({
        to: '/market/$provider/$id',
        params: { provider: c.open.provider, id: c.open.id },
        search: { category: c.kind } as never,
      } as const)
    : null;
  let btn: ReactNode = null;
  if (installed)
    btn = (
      <span className="mf-btn xs ok">
        <Icon name="check" size={12} />
        Installed
      </span>
    );
  else if (v && target && v.action === 'install' && !v.unchecked)
    btn = (
      <button
        type="button"
        className="mf-btn xs"
        aria-label={`Install ${c.title}`}
        onClick={() => onAct(c, v)}
      >
        <Icon name="plus" size={12} />
        Install
      </button>
    );
  else if (v && target && v.action === 'setup' && c.preset)
    btn = (
      <button
        type="button"
        className="mf-btn xs"
        aria-label={`New instance from ${c.title}`}
        onClick={() => onAct(c, v)}
      >
        <Icon name="layers" size={12} />
        New instance
      </button>
    );
  else if (open) btn = <span className="mf-btn xs">View</span>;
  return (
    <article className="mf-sc">
      {open ? <Link className="mf-scl" aria-label={`Open ${c.title}`} {...open} /> : null}
      <div className="scv">
        <Cover name={c.title} hue={hue} w={24} h={9} />
        <span className="sci">
          {icon ? (
            <img src={icon} alt="" loading="lazy" width={44} height={44} />
          ) : (
            <Px name={c.title} hue={hue} size={44} r={11} />
          )}
        </span>
        <span className="sck">
          <Icon name={k?.icon ?? 'plug'} size={12} />
          {k?.one ?? c.kind}
        </span>
      </div>
      <div className="scb">
        <b>{c.title}</b>
        <p>{c.description}</p>
        <div className="scf">
          {socialOf(c) ? <VoteWidget k={socialOf(c) as AddonKey} name={c.title} row /> : null}
          <span className="scd" title={`${c.downloads.toLocaleString('en')} downloads`}>
            <Icon name="download" size={12} />
            {compactNumber(c.downloads)}
          </span>
          <span className="scg">{btn}</span>
        </div>
      </div>
    </article>
  );
}

function ReviewRow({ r, c }: { r: Review; c: Card }) {
  const h = hueFor(r.user_name);
  return (
    <div className="mf-rv">
      <div className="rh">
        <span className="avs" style={{ background: `hsl(${h} 35% 22%)` }} aria-hidden="true">
          {initials(r.user_name)}
        </span>
        <b>{r.user_name}</b>
        <Stars value={r.rating} />
        {c.open ? (
          <Link
            className="mf-crchip"
            to="/market/$provider/$id"
            params={{ provider: c.open.provider, id: c.open.id }}
            search={{ category: c.kind } as never}
          >
            {c.title}
          </Link>
        ) : (
          <span className="mf-crchip">{c.title}</span>
        )}
        {r.verified_install ? (
          <span className="imp">
            <Icon name="check" size={12} />
            Installed it
          </span>
        ) : null}
        <span className="when">{ago(r.created_at)}</span>
      </div>
      <p>{r.body}</p>
    </div>
  );
}

/** Admin › Hide their projects: suspends the publisher (a reason is required, it goes in the audit log). */
function HideDialog({
  open,
  name,
  uuid,
  onClose,
  onDone,
}: {
  open: boolean;
  name: string;
  uuid: string;
  onClose: () => void;
  onDone: () => Promise<unknown>;
}) {
  const [pick, setPick] = useState('');
  const [own, setOwn] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const reason = (pick === 'own' ? own : pick).trim();
  const close = () => {
    setPick('');
    setOwn('');
    setError('');
    onClose();
  };
  const go = async () => {
    if (!reason) return;
    setBusy(true);
    setError('');
    try {
      await moderatePublisher(uuid, 'suspend', reason);
      toast({ title: `${name}’s projects are hidden`, tone: 'ok' });
      await onDone();
      close();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => !o && close()}
      title={`Hide ${name}’s projects`}
      description="Players stop seeing their presets. The reason goes in the audit log."
      icon="shield"
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={close}>
            Cancel
          </Button>
          <Button variant="danger" busy={busy} disabled={!reason} onClick={go}>
            Hide
          </Button>
        </>
      }
    >
      <div className="mkf">
        <div className="mf-whys" role="radiogroup" aria-label="Reason">
          {['Impersonation', 'Spam', 'Stolen projects', 'Abusive', 'own'].map((x) => (
            <button
              key={x}
              type="button"
              role="radio"
              aria-checked={pick === x}
              className="mf-btn sm"
              onClick={() => setPick(x)}
            >
              {x === 'own' ? 'Something else' : x}
            </button>
          ))}
        </div>
      </div>
      {pick === 'own' ? (
        <Field label="Reason" error={error || undefined}>
          {({ id }) => <Input id={id} value={own} maxLength={500} onChange={(e) => setOwn(e.target.value)} />}
        </Field>
      ) : error ? (
        <p className="err">{error}</p>
      ) : null}
    </RichDialog>
  );
}

/** A preset fits when the target runs its software and version; otherwise it sets up a new instance. */
function presetFit(
  p: PresetCard,
  target: { software?: string | null; version?: string | null } | null,
): QuickCompat {
  const sw = p.software ?? '';
  const name = `${sw[0]?.toUpperCase() ?? ''}${sw.slice(1)} ${p.version ?? ''}`.trim();
  if (sw && target?.software === sw && target?.version === p.version)
    return { tone: 'ok', text: `Works on ${name}`, action: 'install' };
  return { tone: 'wn', text: `Sets up ${name} as a new instance`, action: 'setup' };
}

/** The account's own creator page (account menu › Profile). */
export const myProfilePath = (uuid: string) => `/market/creators/h0rizon/${uuid}`;

/** Follow (white) / Following (blue outline), as the prototype. */
function FollowButton({
  provider,
  author,
  on,
  shown,
}: {
  provider: string;
  author: string;
  on: boolean;
  shown: boolean;
}) {
  const set = useSetFollow(provider, author);
  if (!shown) return null;
  return (
    <button
      type="button"
      className={`mf-btn ${on ? 'blue' : 'pri'}`}
      aria-pressed={on}
      disabled={set.isPending}
      onClick={() =>
        set.mutate(!on, {
          onSuccess: (r) =>
            toast({
              title: r.following ? 'Following' : 'Unfollowed',
              description:
                r.following && provider === 'h0rizon'
                  ? 'New presets from them show up in your notifications.'
                  : undefined,
              tone: 'ok',
            }),
          onError: (e) =>
            toast({ title: 'Couldn’t change that', description: (e as Error).message, tone: 'error' }),
        })
      }
    >
      <Icon name={on ? 'check' : 'plus'} size={14} />
      {on ? 'Following' : 'Follow'}
    </button>
  );
}
