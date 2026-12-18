import { can } from '@h0/core/permissions';
// A marketplace add-on (`/market/:provider/:id`), built to the prototype's item page (D-046,
// tools/prototypes/market/fused.html `itemPage()`): Back, a pixel banner, the 112px icon on a ring, the title with the
// newest version in blue, a meta row (kind, creator with a hover card, rating, downloads, tags); then tabs (Overview,
// Changelog, Reviews, Dependencies, Files) on the left and a sticky install box on the right (target picker, verdict,
// version picker, size, Save/Share/Report, admin tools, details). Provider text is untrusted: rendered with the safe
// Markdown component after `cleanDescription` drops badges, embeds, link bars and Downloads/Support sections.
// Styles: item.css (scoped under .mkf .mf-item).

import { platformLogo, softwareLogo } from '@h0/core/logos';
import type { ProviderId } from '@h0/core/market';
import {
  type CategoryId,
  compactNumber,
  getCreator,
  getDetail,
  getVersions,
  httpsOnly,
  type Listing,
  type ListingDetail,
  type ListingVersion,
  providerPage,
  searchCatalog,
} from '@h0/core/marketCatalog';
import { gameVersionMatches, hueOf, loadersFor, softwareName } from '@h0/core/marketCompat';
import { getInstalled } from '@h0/core/marketEngine';
import { fuse, PLATFORM } from '@h0/core/marketFuse';
import { blockListing, getModeration, unblockListing } from '@h0/core/marketPresets';
import { type AddonKey, getTogether } from '@h0/core/marketSocial';
import { cleanDescription } from '@h0/core/marketText';
import { isMultiInstance } from '@h0/core/minecraft/gameRoot';
import { descriptionRequirements, type Mention } from '@h0/core/requirements';
import { searchSpigot, toListing } from '@h0/core/spiget';
import { ago } from '@h0/core/time';
import { EmptyState, Icon, Skeleton, toast } from '@h0/ds';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { type KeyboardEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { useFollow, useSetFollow } from '@/api/extras';
import { useAccount } from '@/api/queries';
import { Markdown } from '@/shell/Markdown';
import { BadgeTags } from './Badges';
import { ReportDialog, type ReportTarget } from './Community';
import { compat, useChecks } from './checked';
import { ForPicker } from './ForPicker';
import { itemRouteId, KIND_LOOK, MarketImage, Mosaic, mcRange, Verdict } from './Fused';
import { InstallDialog, type InstallItem } from './InstallDialog';
import { useMarketCopy } from './i18n';
import { modKey } from './modCount';
import { SavePop, VoteWidget, WatchButton } from './SocialParts';
import { SpigotItemPage } from './Spigot';
import { useSocialBatch } from './social';
import { useMarketTarget } from './target';
import './item.css';

const KIND_NAME: Record<string, string> = {
  plugin: 'Plugin',
  mod: 'Mod',
  modpack: 'Modpack',
  datapack: 'Datapack',
  resourcepack: 'Resource pack',
  world: 'World',
  preset: 'Preset',
};
const PLUGIN_LOADERS = [
  'paper',
  'purpur',
  'spigot',
  'bukkit',
  'folia',
  'velocity',
  'waterfall',
  'bungeecord',
];
const MOD_LOADERS = ['fabric', 'forge', 'neoforge', 'quilt'];
/** Where an add-on's files land on the server (the prototype's Files tab). */
const ROOT: Record<string, string> = {
  plugin: 'plugins',
  mod: 'mods',
  datapack: 'world/datapacks',
  resourcepack: 'resource pack',
  world: 'worlds',
  modpack: 'a new instance',
};
const BLOCK_REASONS = [
  'Malware or a security risk',
  'Breaks servers',
  'Breaks the panel’s rules',
  'Re-upload of someone else’s work',
];

/**
 * Which category to treat a project as. Modrinth calls a project that ships both mods and plugins (Simple Voice
 * Chat) a "mod"; opened from Plugins, or for a server that runs plugins, it's a plugin.
 */
export function itemCategory(
  reported: string | undefined,
  loaders: string[],
  from: string | undefined,
  software: string | null | undefined,
): string {
  const plugin = loaders.some((l) => PLUGIN_LOADERS.includes(l));
  const mod = loaders.some((l) => MOD_LOADERS.includes(l));
  if (plugin && mod) {
    if (from === 'plugin' || from === 'mod') return from;
    const s = (software ?? '').toLowerCase();
    if (loadersFor('plugin', s)?.length) return 'plugin';
    if (loadersFor('mod', s)?.length) return 'mod';
  }
  return reported ?? from ?? 'plugin';
}

/** The loaders to ask versions for: the target's (when the project has them), else the project's for the category. */
export function versionLoaders(cat: string, projectLoaders: string[], software: string | null | undefined) {
  const pool = cat === 'plugin' ? PLUGIN_LOADERS : cat === 'mod' || cat === 'modpack' ? MOD_LOADERS : [];
  const own = projectLoaders.filter((l) => pool.includes(l));
  const fits = (loadersFor(cat as CategoryId, software ?? null) ?? []).filter((l) => own.includes(l));
  return fits.length ? fits : own;
}

/** "2 MiB", "340 KiB" from bytes. */
export function fileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1).replace(/\.0$/, '')} MiB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KiB`;
}

/** Whole days since an ISO date ("7d"), for the version picker. */
const daysAgo = (iso?: string | null) =>
  iso ? `${Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 86_400_000))}d` : '';

/** The newest release id in a version's game versions ("26.3"). */
const newestMc = (vs: string[]) => {
  const r = mcRange(vs);
  return r.includes('–') ? (r.split('–')[1] ?? r) : r;
};

type Tab = 'overview' | 'changelog' | 'deps' | 'files';

/** The prototype's `px()`: a 6×6 mirrored pixel identicon in the item's hue, for items without an icon. */
export function PixelIcon({ seed, size, radius }: { seed: string; size: number; radius: number }) {
  const cells = useMemo(() => {
    let h = 2166136261;
    for (const c of seed) {
      h ^= c.charCodeAt(0);
      h = Math.imul(h, 16777619);
    }
    h >>>= 0;
    const out: [number, number][] = [];
    for (let y = 0; y < 6; y++)
      for (let x = 0; x < 3; x++) {
        h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
        if (h % 100 < 52) out.push([x, y], [5 - x, y]);
      }
    return out;
  }, [seed]);
  const hue = hueOf(seed);
  const bg = `hsl(${hue} 45% 16%)`;
  return (
    <svg
      className="mf-px"
      width={size}
      height={size}
      viewBox="-1 -1 8 8"
      shapeRendering="crispEdges"
      aria-hidden="true"
      style={{ borderRadius: radius, background: bg }}
    >
      <rect x={-1} y={-1} width={8} height={8} fill={bg} />
      {cells.map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={`hsl(${hue} 80% 66%)`} />
      ))}
    </svg>
  );
}

/** An add-on's icon at a size: its image, else the pixel identicon. */
function Ico({
  title,
  url,
  size,
  radius,
}: {
  title: string;
  url?: string | null;
  size: number;
  radius: number;
}) {
  const img = httpsOnly(url);
  return img ? (
    <MarketImage
      className="mf-px"
      src={img}
      alt=""
      width={size}
      height={size}
      style={{ borderRadius: radius }}
      fallback={<PixelIcon seed={title} size={size} radius={radius} />}
    />
  ) : (
    <PixelIcon seed={title} size={size} radius={radius} />
  );
}

/** Small line icons the design system doesn't have (prototype `ic()`: bookmark, link, flag, ban). */
function Glyph({
  name,
  size = 13,
}: {
  name: 'bookmark' | 'link' | 'flag' | 'ban' | 'folder';
  size?: number;
}) {
  const d = {
    bookmark: <path d="M6 3h12v18l-6-4-6 4z" />,
    link: (
      <>
        <path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1" />
        <path d="M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1" />
      </>
    ),
    flag: <path d="M5 21V4h11l-1.5 4L16 12H5" />,
    ban: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M5.6 5.6l12.8 12.8" />
      </>
    ),
    folder: <path d="M3 6h6l2 2h10v11H3z" />,
  }[name];
  return (
    <svg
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
      {d}
    </svg>
  );
}

/** `/market/:provider/:id`: SpigotMC resources are read in the browser (Spigot.tsx); the rest come from the extension. */
export function ItemPage() {
  useChecks();
  const { provider } = useParams({ strict: false }) as { provider: string };
  return provider === 'spigot' ? <SpigotItemPage /> : <ProviderItemPage />;
}

function ProviderItemPage() {
  const copy = useMarketCopy();
  const { provider, id } = useParams({ strict: false }) as { provider: ProviderId; id: string };
  const search = useSearch({ strict: false }) as { category?: string; tab?: string };
  const navigate = useNavigate();
  const t = useMarketTarget();
  const target = t.target;
  const detail = useQuery({
    queryKey: ['market', 'detail', provider, id],
    queryFn: () => getDetail(provider, id),
    retry: false,
    staleTime: 5 * 60_000,
  });
  const d = detail.data;
  const cat = itemCategory(
    d?.category ?? undefined,
    d?.loaders ?? [],
    search.category,
    target?.software,
  ) as CategoryId;
  // big projects have thousands of versions (Modrinth's full list is several MB): always ask for the loaders that matter
  const vLoaders = versionLoaders(cat, d?.loaders ?? [], target?.software);
  const versions = useQuery({
    queryKey: ['market', 'versions', provider, id, cat, vLoaders],
    queryFn: () => getVersions(provider, id, { category: cat, loaders: vLoaders }),
    enabled: !!d,
    retry: false,
    staleTime: 5 * 60_000,
  });
  // the same project on other platforms, for Details
  const others = useQueries({
    queries: (['hangar', 'spigot'] as const).map((p) => ({
      queryKey: ['market', 'also', p, d?.title],
      queryFn: async ({ signal }: { signal: AbortSignal }): Promise<Listing[]> => {
        const q = d?.title ?? '';
        if (p === 'spigot')
          return (await searchSpigot({ q, page: 0, size: 10 }, signal)).hits.map((r) => toListing(r));
        const r = await searchCatalog('hangar', { category: 'plugin', q }, signal);
        return ((r?.hits ?? []) as Listing[]).map((x) => ({ ...x, provider: 'hangar' as const }));
      },
      enabled: !!d && cat === 'plugin' && p !== provider,
      staleTime: 30 * 60_000,
      retry: false,
    })),
  });
  const sources = useMemo(() => {
    if (!d) return [];
    const self: Listing = {
      provider,
      project_id: d.project_id,
      slug: d.slug,
      title: d.title,
      description: d.description,
      // every author, so a platform listing that names any one of them matches (marketFuse compares by inclusion)
      author: d.authors.map((x) => x.name).join(' '),
      downloads: d.downloads,
    };
    const row = fuse([[self], ...others.map((o) => o.data ?? [])])[0];
    return row?.sources ?? [];
  }, [d, provider, others]);
  const body = useMemo(() => (d ? cleanDescription(d.body || '', d.title, 20_000, { rich: true }) : ''), [d]);
  // what the description says it needs (a hint: providers can't list things hosted elsewhere, like Vault)
  const mentions = useMemo(() => (d ? descriptionRequirements(d.body || '', d.title) : []), [d]);
  // ?tab=changelog opens on that tab (Watching's Changelog)
  const [tab, setTab] = useState<Tab>(
    (['overview', 'changelog', 'deps', 'files'] as const).find((x) => x === search.tab) ?? 'overview',
  );
  const [pick, setPick] = useState<string | null>(null);
  const [install, setInstall] = useState<InstallItem | null>(null);
  const [reporting, setReporting] = useState<ReportTarget | null>(null);
  const [shot, setShot] = useState<number | null>(null);
  const installed = useQuery({
    queryKey: ['server', target?.server, 'content', 'market-installed', target?.instance ?? null],
    queryFn: () => getInstalled(target?.server ?? '', target?.instance ?? null),
    enabled: !!target,
    staleTime: 60_000,
    retry: false,
  });
  if (detail.isPending)
    return (
      <div className="scr">
        <Skeleton w="100%" h={300} />
      </div>
    );
  if (!d)
    return (
      <div className="scr">
        <EmptyState
          icon="store"
          title={copy('This item couldn’t be loaded', 'טעינת הפריט נכשלה')}
          actions={
            detail.isError ? (
              <button type="button" className="mf-btn" onClick={() => void detail.refetch()}>
                {copy('Retry', 'נסה שוב')}
              </button>
            ) : null
          }
        >
          {detail.error ? (detail.error as Error).message : 'It may have been removed from the provider.'}
        </EmptyState>
      </div>
    );
  const v = compat(
    {
      provider,
      category: cat,
      project_id: d.project_id,
      slug: d.slug,
      title: d.title,
      description: d.description,
      author: d.authors[0]?.name ?? '',
      downloads: d.downloads,
      versions: d.game_versions,
      categories: [...d.loaders, ...d.categories],
    },
    cat,
    target,
  );
  const vs = (versions.data ?? []) as ListingVersion[];
  const latest = vs.find((x) => x.files.length) ?? vs[0];
  const compatible = target?.version
    ? vs.filter((x) => x.game_versions.some((version) => gameVersionMatches(version, target.version ?? '')))
    : vs;
  const recommended =
    compatible.find((x) => x.files.length && (!x.version_type || x.version_type === 'release')) ??
    compatible.find((x) => x.files.length);
  const picked = vs.find((x) => x.id === pick) ?? recommended ?? latest;
  const pickedFits =
    !target?.version ||
    !picked?.game_versions?.length ||
    picked.game_versions.some((version) => gameVersionMatches(version, target.version ?? ''));
  const multiServer =
    t.server &&
    can(t.server, 'settings.install') &&
    (isMultiInstance(t.server) || t.targets.some((x) => x.instance))
      ? t.server
      : undefined;
  const deps = (latest?.dependencies ?? []).filter(
    (x) => x.dependency_type === 'required' || x.dependency_type === 'optional',
  );
  const icon = httpsOnly(d.icon_url);
  const mine = (installed.data?.items ?? []).find(
    (x) => x.provider === provider && x.project_id === d.project_id && x.category === cat,
  );
  const back = () => {
    if (window.history.length > 1) window.history.back();
    else void navigate({ to: '/market' });
  };
  const doInstall = () =>
    setInstall({
      provider,
      project_id: d.project_id,
      title: d.title,
      category: cat,
      author: d.authors[0]?.name,
      downloads: d.downloads,
      icon,
      version_id: picked && pickedFits && (pick || recommended) ? picked.id : null,
      mentions,
    });
  const share = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast({ title: 'Link copied', tone: 'ok' });
    } catch {
      toast({ title: 'Couldn’t copy the link', description: window.location.href, tone: 'error' });
    }
  };
  const tabs: [Tab, string, number | undefined][] = [
    ['overview', copy('Overview', 'סקירה'), undefined],
    ['changelog', copy('Changelog', 'יומן שינויים'), vs.length || undefined],
    ['deps', copy('Dependencies', 'תלויות'), deps.length],
    ['files', copy('Files', 'קבצים'), undefined],
  ];
  const onTabKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    const n = tabs.findIndex(([k]) => k === tab);
    const next =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? tabs.length - 1
          : (n + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    const k = tabs[next]?.[0] ?? 'overview';
    setTab(k);
    document.getElementById(`mf-itab-${k}`)?.focus();
  };
  const plugish = cat === 'plugin' || cat === 'mod';
  const size = picked?.files.find((f) => f.primary)?.size ?? picked?.files[0]?.size;
  const meta: ReactNode[] = [];
  if (d.authors[0])
    meta.push(
      <span key="by" className="by">
        by&nbsp;
        {d.authors.map((a, i) => (
          <span key={a.id || a.name}>
            {i ? ', ' : ''}
            <Creator provider={provider} id={a.id} name={a.name} />
          </span>
        ))}
      </span>,
    );
  if (provider !== 'atlauncher' && typeof d.downloads === 'number')
    meta.push(<span key="dl">{compactNumber(d.downloads)} downloads</span>);
  if (d.updated) meta.push(<span key="up">Updated {ago(d.updated)}</span>);
  return (
    <div className="scr mkf mf-item">
      <button type="button" className="mf-back" onClick={back}>
        <Icon name="arrl" size={14} />
        {copy('Back', 'חזרה')}
      </button>
      <div className="mf-banner" aria-hidden="true">
        <Mosaic seed={`${d.title}b`} cols={48} rows={9} />
      </div>
      <div className="mf-ihead">
        <span className="mf-iico">
          <Ico title={d.title} url={icon} size={112} radius={22} />
        </span>
        <div className="t">
          <h1 className="mf-big" dir="auto">
            {d.title}
            {latest ? <span className="v"> {latest.version_number}</span> : null}
          </h1>
          <div className="mf-imeta">
            <span className="mf-chip">
              <Icon name={KIND_LOOK[cat]?.icon ?? 'plug'} size={12} />
              {KIND_NAME[cat] ?? 'Add-on'}
            </span>
            <span className="mf-chip">
              <MarketImage src={platformLogo(provider) ?? undefined} alt="" width={13} height={13} />
              {PLATFORM[provider] ?? provider}
            </span>
            {meta.map((m, i) => (
              <span key={(m as { key: string }).key} className="mf-mi">
                {i ? <span className="sep" aria-hidden="true" /> : null}
                {m}
              </span>
            ))}
            {d.categories.length ? <span className="sep" aria-hidden="true" /> : null}
            {d.categories.slice(0, 4).map((c) => (
              <span key={c} className="mf-chip">
                {c.replace(/-/g, ' ')}
              </span>
            ))}
            <BadgeTags item={`${provider}:${d.project_id}`} max={4} />
          </div>
        </div>
        <div className="mf-ivote">
          <VoteWidget k={{ provider, project_id: d.project_id }} name={d.title} fetch />
        </div>
      </div>

      <div className="mf-ilayout">
        <aside className="mf-ibox" aria-label={copy('Install', 'התקנה')}>
          <div className="mf-ipan">
            <label className="l" htmlFor="mf-isrv">
              {copy('Install on', 'התקנה על')}
            </label>
            <ForPicker t={t} variant="field" id="mf-isrv" />
            <div className="mf-iverd">
              <Verdict v={v} installed={!!mine} />
              {v.tone === 'ok' || v.unchecked || mine ? (
                <span>{mine ? `${mine.version_number} is on this server` : v.text}</span>
              ) : null}
            </div>
            {vs.length ? (
              <>
                <span className="l" id="mf-ivl">
                  {copy('Version', 'גרסה')}
                </span>
                <div className="mf-vpick" role="radiogroup" aria-labelledby="mf-ivl">
                  {vs.slice(0, 30).map((x) => (
                    <button
                      key={x.id}
                      type="button"
                      role="radio"
                      aria-checked={x.id === picked?.id}
                      disabled={
                        !!target?.version &&
                        !!x.game_versions.length &&
                        !x.game_versions.some((version) => gameVersionMatches(version, target.version ?? ''))
                      }
                      onClick={() => setPick(x.id)}
                    >
                      <span className="vn">{x.version_number}</span>
                      {x.version_type && x.version_type !== 'release' ? (
                        <span className="mf-chip wn xs">{x.version_type === 'beta' ? 'Beta' : 'Alpha'}</span>
                      ) : null}
                      {x.id === recommended?.id ? <span className="mf-chip in xs">Recommended</span> : null}
                      <small>
                        {[newestMc(x.game_versions), daysAgo(x.date_published)].filter(Boolean).join(' · ')}
                      </small>
                    </button>
                  ))}
                </div>
              </>
            ) : versions.isPending ? (
              <Skeleton w="100%" h={80} />
            ) : null}
            {mine ? (
              <button type="button" className="mf-btn mf-ibig ok" disabled>
                <Icon name="check" size={16} />
                Installed {mine.version_number}
              </button>
            ) : v.action === 'install' && target ? (
              <button
                type="button"
                className="mf-btn pri mf-ibig"
                disabled={t.loading || (!!pick && !pickedFits)}
                onClick={doInstall}
              >
                {copy('Install', 'התקנה')}
                {picked && pickedFits ? ` ${picked.version_number}` : ''}
              </button>
            ) : v.action === 'install' ? (
              <button type="button" className="mf-btn mf-ibig" disabled>
                {copy('Pick a server first', 'בחר שרת תחילה')}
              </button>
            ) : v.action === 'setup' &&
              multiServer &&
              (provider === 'modrinth' ||
                provider === 'curseforge' ||
                provider === 'ftb' ||
                provider === 'atlauncher') ? (
              <Link
                className="mf-btn pri mf-ibig"
                to="/servers/$id/instances"
                params={{ id: multiServer.uuid_short }}
                search={{ modpack: `${provider}/${d.project_id}` } as never}
              >
                {copy('Start as a new instance', 'יצירת מופע חדש')}
              </Link>
            ) : (
              <button type="button" className="mf-btn mf-ibig" disabled>
                {v.action === 'setup'
                  ? t.server && !can(t.server, 'settings.install')
                    ? copy('Instance installation permission required', 'נדרשת הרשאת התקנת מופעים')
                    : copy('Choose a server with instances', 'בחר שרת עם מופעים')
                  : `${copy('Doesn’t run on', 'לא פועל על')} ${softwareName(target?.software)}`}
              </button>
            )}
            {size ? (
              <div className="mf-isize">
                {fileSize(size)} download{plugish ? ' · restart after' : ''}
              </div>
            ) : null}
          </div>
          <div className="mf-irow">
            <WatchButton
              k={{ provider, project_id: d.project_id }}
              meta={{ category: cat, title: d.title, icon_url: icon }}
              className="mf-btn sm"
            />
            <SavePop
              items={[{ provider, project_id: d.project_id, category: cat, title: d.title, icon_url: icon }]}
              trigger={
                <button type="button" className="mf-btn sm">
                  <Glyph name="bookmark" />
                  {copy('Save', 'שמירה')}
                </button>
              }
            />
            <button type="button" className="mf-btn sm" onClick={share}>
              <Glyph name="link" />
              {copy('Share', 'שיתוף')}
            </button>
            <button
              type="button"
              className="mf-btn sm icon"
              aria-label={`Report ${d.title}`}
              title="Report"
              onClick={() =>
                setReporting({ kind: 'listing', ref: `${provider}/${d.project_id}`, name: d.title })
              }
            >
              <Glyph name="flag" />
            </button>
          </div>
          <AdminPanel provider={provider} d={d} />
          <Details d={d} provider={provider} cat={cat} sources={sources} id={id} />
        </aside>
        <div className="mf-imain">
          <div
            className="mf-itabs"
            role="tablist"
            aria-label={copy('About this add-on', 'מידע על התוסף')}
            tabIndex={-1}
            onKeyDown={onTabKey}
          >
            {tabs.map(([k, l, n]) => (
              <button
                key={k}
                id={`mf-itab-${k}`}
                type="button"
                role="tab"
                aria-selected={tab === k}
                aria-controls="mf-ipanel"
                tabIndex={tab === k ? 0 : -1}
                onClick={() => setTab(k)}
              >
                {l}
                {n !== undefined ? <small>{compactNumber(n)}</small> : null}
              </button>
            ))}
          </div>
          <div
            id="mf-ipanel"
            role="tabpanel"
            aria-labelledby={`mf-itab-${tab}`}
            className="mf-ipanel"
            key={tab}
          >
            {tab === 'overview' ? (
              <>
                <Gallery d={d} onOpen={setShot} />
                <div className="mf-prose">
                  {body ? <Markdown text={body} rich /> : <p dir="auto">{d.description}</p>}
                </div>
              </>
            ) : tab === 'changelog' ? (
              <Changelog
                vs={vs}
                pending={versions.isPending}
                error={versions.isError ? (versions.error as Error).message : null}
                empty={
                  vLoaders.length
                    ? `Nothing published for ${vLoaders.map(softwareName).join(' or ')}.`
                    : 'Nothing published yet.'
                }
              />
            ) : tab === 'deps' ? (
              <Deps
                provider={provider}
                deps={deps}
                pending={versions.isPending}
                cat={cat}
                title={d.title}
                icon={icon}
                mentions={mentions}
              />
            ) : (
              <Files cat={cat} version={picked} pending={versions.isPending} />
            )}
          </div>
          <Together
            provider={provider}
            project={d.project_id}
            title={d.title}
            fallback={
              <MoreLike
                provider={provider}
                project={d.project_id}
                cat={cat}
                tags={d.categories}
                title={d.title}
              />
            }
          />
        </div>
      </div>
      {shot !== null ? <Lightbox d={d} at={shot} onAt={setShot} onClose={() => setShot(null)} /> : null}
      <InstallDialog item={install} onClose={() => setInstall(null)} />
      <ReportDialog target={reporting} onClose={() => setReporting(null)} />
    </div>
  );
}

/** The creator's name, with the prototype's hover card (projects and downloads, from the creator route). */
function Creator({ provider, id, name }: { provider: ProviderId; id: string; name: string }) {
  const [warm, setWarm] = useState(false);
  const linked = (provider === 'modrinth' || provider === 'hangar') && !!id;
  const q = useQuery({
    queryKey: ['market', 'creator', provider, id],
    queryFn: ({ signal }) => getCreator(provider, id, signal),
    enabled: linked && warm,
    staleTime: 10 * 60_000,
    retry: false,
  });
  const follow = useFollow(provider, id, linked && warm);
  const setFollow = useSetFollow(provider, id);
  if (!linked) return <span className="mf-creator plain">{name}</span>;
  const c = q.data;
  const on = follow.data?.following ?? false;
  const dl = c?.projects.reduce((n, p) => n + (p.downloads ?? 0), 0) ?? 0;
  return (
    <span className="mf-creator">
      <Link
        to="/market/creators/$provider/$id"
        params={{ provider, id }}
        aria-describedby={`mf-hc-${id}`}
        onMouseEnter={() => setWarm(true)}
        onFocus={() => setWarm(true)}
      >
        {name}
      </Link>
      <span className="mf-hcard" id={`mf-hc-${id}`}>
        <span className="hh">
          <Ico title={name} url={c?.author.avatar_url} size={40} radius={20} />
          <span>
            <b>{c?.author.name ?? name}</b>
            <small>
              {c
                ? `${c.projects.length} ${c.projects.length === 1 ? 'project' : 'projects'} · ${compactNumber(dl)} downloads`
                : q.isFetching
                  ? 'Loading…'
                  : 'Creator'}
            </small>
          </span>
        </span>
        {c?.author.bio ? <span className="bio">{c.author.bio}</span> : null}
        {follow.data ? (
          <button
            type="button"
            className={`mf-btn sm fol${on ? ' blue' : ''}`}
            aria-pressed={on}
            disabled={setFollow.isPending}
            onClick={() =>
              setFollow.mutate(!on, {
                onSuccess: (r) =>
                  toast({ title: r.following ? `Following ${name}` : 'Unfollowed', tone: 'ok' }),
                onError: (e) =>
                  toast({ title: 'Couldn’t change that', description: (e as Error).message, tone: 'error' }),
              })
            }
          >
            <Icon name={on ? 'check' : 'plus'} size={13} />
            {on ? 'Following' : 'Follow'}
          </button>
        ) : (
          <span className="go">Open their page</span>
        )}
      </span>
    </span>
  );
}

/** The prototype's gallery: a big shot and two small ones (2fr 1fr 1fr), the last saying "+n more". */
function Gallery({ d, onOpen }: { d: ListingDetail; onOpen: (n: number) => void }) {
  const shots = d.gallery.filter((g) => httpsOnly(g.url));
  if (!shots.length) return null;
  const show = shots.slice(0, 3);
  return (
    <div className={`mf-gallery n${show.length}`}>
      {show.map((g, n) => (
        <button
          type="button"
          key={g.url}
          onClick={() => onOpen(n)}
          aria-label={`Open screenshot ${n + 1}${g.title ? `: ${g.title}` : ''}`}
        >
          <MarketImage
            src={httpsOnly(g.url) ?? undefined}
            alt=""
            loading="lazy"
            fallback={<span>{g.title || 'Screenshot unavailable'}</span>}
          />
          {g.title ? <span className="cap">{g.title}</span> : null}
          {n === 2 && shots.length > 3 ? <span className="more">+{shots.length - 3} more</span> : null}
        </button>
      ))}
    </div>
  );
}

/** Full-screen screenshots with a strip, arrows and Escape (prototype `.lb`). */
function Lightbox({
  d,
  at,
  onAt,
  onClose,
}: {
  d: ListingDetail;
  at: number;
  onAt: (n: number) => void;
  onClose: () => void;
}) {
  const shots = d.gallery.filter((g) => httpsOnly(g.url));
  const close = useRef<HTMLButtonElement>(null);
  const n = shots.length;
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    close.current?.focus();
    return () => prev?.focus();
  }, []);
  useEffect(() => {
    const k = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') onAt((at + 1) % n);
      if (e.key === 'ArrowLeft') onAt((at - 1 + n) % n);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [at, n, onAt, onClose]);
  const g = shots[at];
  if (!g) return null;
  return (
    <div className="mf-lb" role="dialog" aria-modal="true" aria-label={`Screenshots of ${d.title}`}>
      <div className="lt">
        <span>
          {g.title || d.title} · {at + 1} of {n}
        </span>
        <button type="button" className="mf-btn sm icon" ref={close} onClick={onClose} aria-label="Close">
          <Icon name="x" size={14} />
        </button>
      </div>
      <div className="lm">
        <button
          type="button"
          className="mf-btn icon"
          onClick={() => onAt((at - 1 + n) % n)}
          aria-label="Previous screenshot"
          disabled={n < 2}
        >
          <Icon name="arrl" size={16} />
        </button>
        <MarketImage
          src={httpsOnly(g.url) ?? undefined}
          alt={g.title ?? `Screenshot ${at + 1}`}
          fallback={<span>{g.title || 'Screenshot unavailable'}</span>}
        />
        <button
          type="button"
          className="mf-btn icon"
          onClick={() => onAt((at + 1) % n)}
          aria-label="Next screenshot"
          disabled={n < 2}
        >
          <Icon name="arrr" size={16} />
        </button>
      </div>
      <div className="strip">
        {shots.map((s, i) => (
          <button
            type="button"
            key={s.url}
            aria-current={i === at}
            aria-label={`Screenshot ${i + 1}`}
            onClick={() => onAt(i)}
          >
            <MarketImage
              src={httpsOnly(s.url) ?? undefined}
              alt=""
              loading="lazy"
              fallback={<span>{s.title || 'Unavailable'}</span>}
            />
          </button>
        ))}
      </div>
    </div>
  );
}

/** Every version as a timeline, newest first (prototype `changelog()`). */
function Changelog({
  vs,
  pending,
  error,
  empty,
}: {
  vs: ListingVersion[];
  pending: boolean;
  error: string | null;
  empty: string;
}) {
  if (pending) return <Skeleton w="100%" h={200} />;
  if (error)
    return (
      <EmptyState icon="list" title="Versions couldn’t be loaded">
        {error}
      </EmptyState>
    );
  if (!vs.length)
    return (
      <EmptyState icon="list" title="No versions for this server">
        {empty}
      </EmptyState>
    );
  return (
    <ol className="mf-tl">
      {vs.slice(0, 40).map((x, n) => (
        <li key={x.id} className={n === 0 ? 'latest' : undefined}>
          <div className="vh">
            <b>{x.version_number}</b>
            {x.version_type && x.version_type !== 'release' ? (
              <span className="mf-chip wn">{x.version_type === 'beta' ? 'Beta' : 'Alpha'}</span>
            ) : (
              <span className="mf-chip ok">Release</span>
            )}
            <small>
              {[
                x.date_published ? ago(x.date_published) : null,
                `for ${mcRange(x.game_versions)}`,
                x.loaders.length ? x.loaders.map(softwareName).join(', ') : null,
                x.downloads != null ? `${compactNumber(x.downloads)} downloads` : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </small>
          </div>
          {x.changelog?.trim() ? (
            <div className="notes">
              <Markdown text={x.changelog.slice(0, 4000)} />
            </div>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

/** What lands on the server: the chosen version's files under the kind's folder (prototype `filesTab()`). */
function Files({ cat, version, pending }: { cat: string; version?: ListingVersion; pending: boolean }) {
  if (pending) return <Skeleton w="100%" h={120} />;
  const files = version?.files ?? [];
  return (
    <>
      <p className="mf-ilead">What lands on the server{version ? ` with ${version.version_number}` : ''}.</p>
      <ul className="mf-tree">
        <li>
          <span className="node">
            <Icon name="chev" size={14} />
            <span className="fo">
              <Glyph name="folder" size={15} />
            </span>
            {ROOT[cat] ?? 'the server'}
          </span>
          <ul>
            {files.length ? (
              files.map((f) => (
                <li key={f.filename}>
                  <span className="node">
                    <span className="tw" />
                    <span className="fi">
                      <Icon name="file" size={14} />
                    </span>
                    {f.filename}
                    <small>{f.size ? fileSize(f.size) : ''}</small>
                  </span>
                </li>
              ))
            ) : (
              <li>
                <span className="node mute">
                  <span className="tw" />
                  No files listed for this version
                </span>
              </li>
            )}
          </ul>
        </li>
      </ul>
    </>
  );
}

type Dep = NonNullable<ListingVersion['dependencies']>[number];

/** Dependencies of the newest version as a tree under the add-on (prototype `depsTab()`). */
function Deps({
  provider,
  deps,
  pending,
  cat,
  title,
  icon,
  mentions,
}: {
  provider: ProviderId;
  deps: Dep[];
  pending: boolean;
  cat: string;
  title: string;
  icon: string | null;
  mentions: Mention[];
}) {
  const named = useQueries({
    queries: deps.map((x) => ({
      queryKey: ['market', 'detail', provider, x.project_id],
      queryFn: () => getDetail(provider, x.project_id ?? ''),
      enabled: !!x.project_id && !x.name,
      staleTime: 30 * 60_000,
      retry: false,
    })),
  });
  if (pending) return <Skeleton w="100%" h={120} />;
  const sorted = deps
    .map((x, i) => ({ x, d: named[i]?.data }))
    .sort(
      (a, b) => (a.x.dependency_type === 'required' ? 0 : 1) - (b.x.dependency_type === 'required' ? 0 : 1),
    );
  // names already shown above, so the description's mentions only add what is new
  const shown = new Set(
    sorted.flatMap(({ x, d }) =>
      [x.name, d?.title, d?.slug].filter(Boolean).map((n) => (n as string).toLowerCase()),
    ),
  );
  const more = mentions.filter((m) => !shown.has(m.name.toLowerCase()));
  return (
    <>
      <p className="mf-ilead">
        {deps.length
          ? `What ${title} needs. Required ones from the marketplace install with it.`
          : more.length
            ? `${title} lists nothing it needs, but its description mentions something (below).`
            : `${title} needs nothing else: it works on its own.`}
      </p>
      <ul className="mf-tree">
        <li>
          <span className="node">
            {deps.length ? <Icon name="chev" size={14} /> : <span className="tw" />}
            <Ico title={title} url={icon} size={22} radius={5} />
            {title}
          </span>
          {sorted.length ? (
            <ul>
              {sorted.map(({ x, d }) => {
                const name = x.name ?? d?.title ?? 'A project';
                const req = x.dependency_type === 'required';
                return (
                  <li key={`${x.project_id}${x.version_id}${x.name}`}>
                    <span className="node">
                      <span className="tw" />
                      <Ico title={name} url={d?.icon_url} size={22} radius={5} />
                      {x.project_id ? (
                        <Link
                          className="lnk"
                          to="/market/$provider/$id"
                          params={{ provider, id: x.project_id }}
                          search={{ category: cat } as never}
                        >
                          {name}
                        </Link>
                      ) : (
                        name
                      )}
                      <span className={`mf-chip xs${req ? ' in' : ''}`}>{req ? 'Required' : 'Optional'}</span>
                      <small>
                        {x.project_id
                          ? req
                            ? 'Comes along'
                            : 'Your choice'
                          : (x.note ?? (req ? 'Install it yourself' : 'Your choice'))}
                      </small>
                      {!x.project_id && x.url && httpsOnly(x.url) ? (
                        <a
                          className="lnk"
                          href={httpsOnly(x.url) as string}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Get it
                        </a>
                      ) : null}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </li>
      </ul>
      {more.length ? (
        <>
          <p className="mf-ilead">
            Also mentioned in the description. This is read from the text, so check it before relying on it.
          </p>
          <ul className="mf-tree">
            <li>
              <span className="node">
                <Icon name="chev" size={14} />
                {title}
              </span>
              <ul>
                {more.map((m) => (
                  <li key={m.name}>
                    <span className="node">
                      <span className="tw" />
                      {m.url ? (
                        <a className="lnk" href={m.url} target="_blank" rel="noopener noreferrer">
                          {m.name}
                        </a>
                      ) : (
                        m.name
                      )}
                      <span className="mf-chip xs">{m.strength === 'needs' ? 'Needed' : 'Recommended'}</span>
                      <small>{m.reason}</small>
                    </span>
                  </li>
                ))}
              </ul>
            </li>
          </ul>
        </>
      ) : null}
    </>
  );
}

/** Admin tools (prototype `adminItemPanel()`): block or unblock the add-on for this panel. */
function AdminPanel({ provider, d }: { provider: ProviderId; d: ListingDetail }) {
  const admin = useAccount().data?.admin ?? false;
  const qc = useQueryClient();
  const mod = useQuery({
    queryKey: modKey,
    queryFn: getModeration,
    enabled: admin,
    retry: false,
    staleTime: 60_000,
  });
  const [asking, setAsking] = useState(false);
  const [other, setOther] = useState('');
  const [busy, setBusy] = useState(false);
  if (!admin || !mod.data) return null;
  const blocked = mod.data.blocked.find((b) => b.provider === provider && b.project_id === d.project_id);
  const run = async (f: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await f();
      toast({ title: done, tone: 'ok' });
      setAsking(false);
      setOther('');
      await qc.invalidateQueries({ queryKey: modKey });
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const block = (reason: string) =>
    run(
      () => blockListing({ provider, project_id: d.project_id, title: d.title, reason }),
      `${d.title} is blocked`,
    );
  return (
    <div className="mf-ipan mf-adminp">
      <div className="eb">
        <Icon name="shield" size={13} />
        Admin
      </div>
      {blocked ? (
        <div className="blk">
          <Glyph name="ban" size={14} />
          Blocked: {blocked.reason}
        </div>
      ) : null}
      <div className="abtns">
        {blocked ? (
          <button
            type="button"
            className="mf-btn sm"
            disabled={busy}
            onClick={() => run(() => unblockListing(provider, d.project_id), `${d.title} is unblocked`)}
          >
            <Glyph name="ban" />
            Unblock
          </button>
        ) : (
          <button
            type="button"
            className="mf-btn sm dng"
            aria-expanded={asking}
            disabled={busy}
            onClick={() => setAsking((a) => !a)}
          >
            <Glyph name="ban" />
            Block
          </button>
        )}
      </div>
      {asking && !blocked ? (
        <div className="mf-reasons">
          <span className="lab">Why block it?</span>
          {BLOCK_REASONS.map((r) => (
            <button key={r} type="button" disabled={busy} onClick={() => block(r)}>
              {r}
            </button>
          ))}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (other.trim()) void block(other.trim());
            }}
          >
            <input
              aria-label="Or type a reason"
              placeholder="Or type a reason"
              value={other}
              maxLength={200}
              onChange={(e) => setOther(e.target.value)}
            />
            <button type="submit" className="mf-btn sm" disabled={busy || !other.trim()}>
              OK
            </button>
          </form>
        </div>
      ) : null}
      <small className="hint">Changes go live right away.</small>
    </div>
  );
}

/** The untitled key-value panel: runs on, Minecraft, environment, license, source and links. */
function Details({
  d,
  provider,
  cat,
  sources,
  id,
}: {
  d: ListingDetail;
  provider: ProviderId;
  cat: CategoryId;
  sources: { provider: string; slug?: string; project_id: string }[];
  id: string;
}) {
  const links = { ...d.links, page: d.links.page || providerPage(provider, d.project_id, d.slug, d.title) };
  const env = [
    d.server_side && d.server_side !== 'unsupported' ? 'Server' : null,
    d.client_side && d.client_side !== 'unsupported' ? 'Client' : null,
  ].filter(Boolean);
  const also = sources.filter((x) => x.provider !== provider);
  const logo = platformLogo(provider);
  const linkList = (['source', 'issues', 'wiki', 'discord'] as const).filter((k) => httpsOnly(links[k]));
  return (
    <div className="mf-ipan mf-ikv">
      <dl>
        <dt>Runs on</dt>
        <dd>
          {d.loaders.length ? (
            <span className="mf-runson">
              {d.loaders.map((l) => {
                const src = softwareLogo(l);
                return (
                  <span key={l}>
                    {src ? <img src={src} alt="" width={16} height={16} /> : null}
                    {softwareName(l)}
                  </span>
                );
              })}
            </span>
          ) : cat === 'plugin' || cat === 'mod' || cat === 'modpack' ? (
            'Not specified'
          ) : (
            'Any server'
          )}
        </dd>
        <dt>Minecraft</dt>
        <dd className="mcv">{mcRange(d.game_versions).replace('–', ' – ')}</dd>
        {env.length && (cat === 'mod' || cat === 'modpack') ? (
          <>
            <dt>Environment</dt>
            <dd>{env.join(' and ')}</dd>
          </>
        ) : null}
        <dt>License</dt>
        <dd>{d.license?.name || d.license?.id || '—'}</dd>
        <dt>Source</dt>
        <dd className="src">
          {logo ? <img src={logo} alt="" width={14} height={14} /> : null}
          {httpsOnly(links.page) ? (
            <a href={httpsOnly(links.page) ?? undefined} target="_blank" rel="noreferrer noopener">
              {PLATFORM[provider] ?? provider}
            </a>
          ) : (
            (PLATFORM[provider] ?? provider)
          )}
        </dd>
        {also.length ? (
          <>
            <dt>Also on</dt>
            <dd className="src">
              {also.map((x) => {
                const l = platformLogo(x.provider);
                return (
                  <Link
                    key={x.provider}
                    to="/market/$provider/$id"
                    params={{ provider: x.provider, id: itemRouteId(x.provider, x.project_id || id, x.slug) }}
                    search={{ category: cat } as never}
                    title={`Open it on ${PLATFORM[x.provider] ?? x.provider}`}
                  >
                    {l ? <img src={l} alt="" width={14} height={14} /> : null}
                    {PLATFORM[x.provider] ?? x.provider}
                  </Link>
                );
              })}
            </dd>
          </>
        ) : null}
        {linkList.length ? (
          <>
            <dt>Links</dt>
            <dd>
              {linkList.map((k, i) => (
                <span key={k}>
                  {i ? ' · ' : ''}
                  <a href={httpsOnly(links[k]) ?? undefined} target="_blank" rel="noreferrer noopener">
                    {k === 'source' ? 'Code' : k[0]?.toUpperCase() + k.slice(1)}
                  </a>
                </span>
              ))}
            </dd>
          </>
        ) : null}
      </dl>
    </div>
  );
}

/**
 * The shelf under the tabs (prototype "Installed together"). There is no install-together data yet, so it shows
 * popular add-ons of the same kind that share this one's main tag, and says so.
 */
function MoreLike({
  provider,
  project,
  cat,
  tags,
  title,
}: {
  provider: ProviderId;
  project: string;
  cat: CategoryId;
  tags: string[];
  title: string;
}) {
  const tag = tags[0] ?? '';
  const q = useQuery({
    queryKey: ['market', 'alternatives', provider, cat, tag],
    queryFn: ({ signal }) => searchCatalog(provider, { category: cat, q: tag, sort: 'downloads' }, signal),
    retry: false,
    staleTime: 10 * 60_000,
  });
  const hits = ((q.data?.hits ?? []) as Listing[])
    .filter((h) => h.project_id !== project && h.slug !== project)
    .slice(0, 8);
  useSocialBatch(hits.map((h) => ({ provider, project_id: h.project_id })));
  if (!hits.length) return null;
  return (
    <section className="mf-more" aria-labelledby="mf-more-h">
      <div className="mf-isec">
        <h2 id="mf-more-h">More like this</h2>
        <p>
          {tag
            ? `Popular ${KIND_NAME[cat]?.toLowerCase() ?? 'add-on'}s also tagged ${tag.replace(/-/g, ' ')}`
            : `Popular next to ${title}`}
        </p>
      </div>
      <div className="mf-ishelf">
        {hits.map((h) => (
          <ShelfCard
            key={h.project_id}
            k={{ provider, project_id: h.project_id }}
            title={h.title}
            description={h.description}
            icon={h.icon_url}
            cat={cat}
            to={{ provider, id: itemRouteId(provider, h.project_id, h.slug) }}
            meta={
              provider !== 'atlauncher' ? (
                <>
                  <Icon name="download" size={12} />
                  {compactNumber(h.downloads)}
                </>
              ) : null
            }
          />
        ))}
      </div>
    </section>
  );
}

/** A shelf card (the prototype's `card()`): cover, icon, kind chip, name, two lines, then votes and a fact. */
function ShelfCard({
  k,
  title,
  description,
  icon,
  cat,
  to,
  meta,
}: {
  k: AddonKey;
  title: string;
  description?: string | null;
  icon?: string | null;
  cat: string;
  to: { provider: string; id: string } | null;
  meta: ReactNode;
}) {
  return (
    <article className="mf-isc">
      {to ? (
        <Link
          className="lk"
          to="/market/$provider/$id"
          params={to}
          search={{ category: cat } as never}
          aria-label={title}
        />
      ) : null}
      <span className="cv" aria-hidden="true">
        <Mosaic seed={`${title}c`} cols={28} rows={8} />
        <span className="ico">
          <Ico title={title} url={icon} size={36} radius={9} />
        </span>
        <span className="mf-chip kt">
          <Icon name={KIND_LOOK[cat]?.icon ?? 'plug'} size={12} />
          {KIND_NAME[cat] ?? 'Add-on'}
        </span>
      </span>
      <span className="bd">
        <b>{title}</b>
        {description ? <span className="p">{description}</span> : null}
        <span className="sft">
          <VoteWidget k={k} name={title} row />
          <span className="fm">{meta}</span>
        </span>
      </span>
    </article>
  );
}

/**
 * "Installed together" (the prototype's shelf under the tabs): add-ons most often installed on the same servers as
 * this one, panel-wide (GET together). Falls back to "More like this" when the panel has none (or no route).
 */
function Together({
  provider,
  project,
  title,
  fallback,
}: {
  provider: ProviderId;
  project: string;
  title: string;
  fallback: ReactNode;
}) {
  const q = useQuery({
    queryKey: ['market', 'social', 'together', provider, project],
    queryFn: () => getTogether(provider, project),
    staleTime: 10 * 60_000,
    retry: false,
  });
  const items = q.data?.items ?? [];
  useSocialBatch(items);
  if (q.isPending) return null;
  if (!items.length) return <>{fallback}</>;
  return (
    <section className="mf-more" aria-labelledby="mf-together-h">
      <div className="mf-isec">
        <h2 id="mf-together-h">Installed together</h2>
        <p>Servers with {title} often run these</p>
      </div>
      <div className="mf-ishelf">
        {items.map((x) => {
          const name = x.title || x.project_id;
          return (
            <ShelfCard
              key={`${x.provider}:${x.project_id}`}
              k={x}
              title={name}
              icon={x.icon_url}
              cat={x.category}
              to={x.provider === 'local' ? null : { provider: x.provider, id: x.project_id }}
              meta={`On ${x.servers} server${x.servers === 1 ? '' : 's'}`}
            />
          );
        })}
      </div>
    </section>
  );
}
