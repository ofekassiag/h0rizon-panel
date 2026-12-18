// Marketplace (design system MarketplaceHome): search, Install into, category pills with counts, a featured hero,
// shelves (hint, arrows, See all), the Server presets shelf, and the browse area with filters and result rows.
// Plugins come from Modrinth, Hangar and SpigotMC at once, one row per project (marketFuse). Presets install as a
// new instance: View opens New instance on the target server with the preset chosen. Catalog from the extension (@h0/core/marketCatalog); verdicts per
// card from @h0/core/marketCompat; Install opens InstallDialog (the engine's plan is the exact check).

import type { ProviderId } from '@h0/core/market';
import { type CategoryId, compactNumber, httpsOnly, type Listing } from '@h0/core/marketCatalog';
import { loadersFor, type QuickCompat } from '@h0/core/marketCompat';
import { getInstalled } from '@h0/core/marketEngine';
import type { Fused } from '@h0/core/marketFuse';
import { listPresets, type PresetCard } from '@h0/core/marketPresets';
import { EmptyState, Icon, Skeleton } from '@h0/ds';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useState } from 'react';
import { BadgeTags } from './Badges';
import { Browse } from './Browse';
import { compat, useChecks } from './checked';
import { Discover } from './Discover';
import { ItemIcon, itemRouteId, MarketImage, Mosaic, Verdict } from './Fused';
import { InstallDialog, type InstallItem } from './InstallDialog';
import { useMarketCopy } from './i18n';
import { CATS, isSoon, useWorldsOn } from './MarketShell';
import { VoteWidget } from './SocialParts';
import { SpigotInstallDialog, type SpigotItem } from './Spigot';
import { useSocialBatch } from './social';
import { useMarketTarget } from './target';

type Search = { category?: string; q?: string };

/** Engine providers, best first: a merged row installs from the first one it's on. */
const ENGINE: ProviderId[] = ['modrinth', 'hangar'];

export function MarketPage() {
  useChecks();
  const search = useSearch({ strict: false }) as Search;
  const navigate = useNavigate();
  const t = useMarketTarget();
  const target = t.target;
  const worlds = useWorldsOn();
  const cat =
    search.category === 'all'
      ? 'all'
      : ((CATS.find((c) => c.id === search.category && !isSoon(c.id, worlds))?.id ?? 'discover') as
          | CategoryId
          | 'discover');
  const [install, setInstall] = useState<InstallItem | null>(null);
  const [spigot, setSpigot] = useState<SpigotItem | null>(null);
  const go = (category: string | undefined, query?: string) =>
    void navigate({ to: '/market', search: { category, q: query || undefined } as never });
  const defCat: CategoryId = target && loadersFor('mod', target.software)?.length ? 'mod' : 'plugin';
  const browseCat = cat === 'discover' ? (search.q ? 'all' : defCat) : cat;
  const open = (l: Listing, c: CategoryId) =>
    void navigate({
      to: '/market/$provider/$id',
      params: { provider: l.provider ?? 'modrinth', id: itemRouteId(l.provider, l.project_id, l.slug) },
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
    return srcs.some((x) =>
      items.some(
        (i) =>
          i.provider === x.provider &&
          i.project_id === x.project_id &&
          (!l.category || i.category === l.category),
      ),
    );
  };
  const openPreset = (p: PresetCard) =>
    void navigate({ to: '/market/presets/$slug', params: { slug: p.slug } });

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
        <PresetBrowse key={search.q ?? ''} q={search.q ?? ''} target={target} onPreset={openPreset} />
      ) : cat !== 'discover' || search.q ? (
        <Browse
          key={browseCat}
          cat={browseCat}
          q={search.q ?? ''}
          target={target}
          targetLoading={t.loading}
          full
          has={has}
          onAct={act}
        />
      ) : null}
      {browseCat === 'all' && search.q ? (
        <PresetSearch
          q={search.q}
          target={target}
          onPreset={openPreset}
          onSeeAll={() => go('preset', search.q)}
        />
      ) : null}
      <InstallDialog item={install} onClose={() => setInstall(null)} />
      <SpigotInstallDialog item={spigot} target={target} onClose={() => setSpigot(null)} />
    </>
  );
}

type T = ReturnType<typeof useMarketTarget>['target'];

export function presetFit(p: PresetCard, target: T): QuickCompat {
  const name = `${p.software[0]?.toUpperCase() ?? ''}${p.software.slice(1)} ${p.version}`;
  return {
    tone: target?.software === p.software && target?.version === p.version ? 'ok' : 'wn',
    text:
      target?.software === p.software && target?.version === p.version
        ? `Works on ${name}`
        : `Sets up ${name} as a new instance`,
    action: 'setup',
  };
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
  const copy = useMarketCopy();
  const v = presetFit(p, target);
  const cover = httpsOnly(p.cover_url);
  return (
    <article className="dv-sc">
      <button
        type="button"
        className="mf-cardbtn"
        aria-label={`${copy('Open', 'פתיחה')} ${p.name}`}
        onClick={() => onPreset(p)}
      />
      <div className="dv-cv mf-mosaic">
        <MarketImage
          className="dv-cvimg"
          src={cover ?? undefined}
          alt=""
          loading="lazy"
          fallback={<Mosaic seed={p.name} cols={28} rows={8} />}
        />
        <span className="dv-ico">
          <ItemIcon title={p.name} />
        </span>
        <span className="dv-kt">
          <Icon name="layers" size={12} />
          {p.kind === 'bundle' ? copy('Bundle', 'חבילה') : copy('Preset', 'תבנית')}
        </span>
      </div>
      <div className="dv-bd">
        <b dir="auto">{p.name}</b>
        <p dir="auto">
          {p.summary || p.tags.slice(0, 3).join(' · ') || `${copy('by', 'מאת')} ${p.publisher.name}`}
        </p>
        <BadgeTags item={`preset:${p.id}`} official={p.official} small />
        <div style={{ marginTop: 4 }}>
          <Verdict v={v} />
        </div>
        <div className="dv-ft">
          <VoteWidget k={{ provider: 'local', project_id: p.slug }} name={p.name} row />
          <span className="dv-dl" title={`${p.downloads.toLocaleString()} ${copy('installs', 'התקנות')}`}>
            <Icon name="download" size={12} />
            {compactNumber(p.downloads)}
          </span>
          <button
            type="button"
            className="mf-btn xs"
            onClick={() => onPreset(p)}
            aria-label={`${copy('View details', 'פרטים')} ${p.name}`}
          >
            {copy('View details', 'פרטים')}
          </button>
        </div>
      </div>
    </article>
  );
}

const PAGE = 20;

function PresetBrowse({ q, target, onPreset }: { q: string; target: T; onPreset: (p: PresetCard) => void }) {
  const copy = useMarketCopy();
  const [kind, setKind] = useState('');
  const [software, setSoftware] = useState('');
  const [matchVersion, setMatchVersion] = useState(false);
  const version = matchVersion ? (target?.version ?? '') : '';
  const [sort, setSort] = useState('popular');
  const [page, setPage] = useState(0);
  const res = useQuery({
    queryKey: ['market', 'presets', 'list', q, kind, software, version, sort, page],
    queryFn: () => listPresets({ q, kind, software, version, sort, offset: page * PAGE, limit: PAGE }),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const list = res.data?.presets ?? [];
  const total = res.data?.total ?? 0;
  useSocialBatch(list.map((p) => ({ provider: 'local' as const, project_id: p.slug })));
  const reset = () => {
    setKind('');
    setSoftware('');
    setMatchVersion(false);
    setSort('popular');
    setPage(0);
  };
  return (
    <section
      className="dv-s"
      aria-label={copy('Server presets', 'תבניות שרת')}
      style={{ minHeight: '60vh', marginTop: 8 }}
    >
      <div className="dv-sh">
        <div className="dv-sht">
          <h2>{q ? `${copy('Presets for', 'תבניות עבור')} “${q}”` : copy('Server presets', 'תבניות שרת')}</h2>
          <p>
            {copy(
              'Server setups and add-on bundles, installed together as a new instance',
              'הגדרות שרת וחבילות תוספים להתקנה במופע חדש',
            )}
          </p>
        </div>
      </div>
      <div className="mf-lib-tools" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        <label>
          {copy('Kind', 'סוג')}{' '}
          <select
            className="mf-btn"
            aria-label={copy('Kind', 'סוג')}
            value={kind}
            onChange={(e) => {
              setKind(e.target.value);
              setPage(0);
            }}
          >
            <option value="">{copy('All', 'הכל')}</option>
            <option value="preset">{copy('Server presets', 'תבניות שרת')}</option>
            <option value="bundle">{copy('Add-on bundles', 'חבילות תוספים')}</option>
          </select>
        </label>
        <label>
          {copy('Software', 'תוכנה')}{' '}
          <select
            className="mf-btn"
            aria-label={copy('Software', 'תוכנה')}
            value={software}
            onChange={(e) => {
              setSoftware(e.target.value);
              setPage(0);
            }}
          >
            <option value="">{copy('Any software', 'כל תוכנה')}</option>
            {['paper', 'purpur', 'vanilla', 'fabric'].map((s) => (
              <option key={s} value={s}>
                {s[0]?.toUpperCase()}
                {s.slice(1)}
              </option>
            ))}
          </select>
        </label>
        {target?.version ? (
          <label>
            <input
              type="checkbox"
              checked={matchVersion}
              onChange={(e) => {
                setMatchVersion(e.target.checked);
                setPage(0);
              }}
            />{' '}
            {copy('My game version', 'גרסת המשחק שלי')} ({target.version})
          </label>
        ) : null}
        <label>
          {copy('Sort', 'מיון')}{' '}
          <select
            className="mf-btn"
            aria-label={copy('Sort', 'מיון')}
            value={sort}
            onChange={(e) => {
              setSort(e.target.value);
              setPage(0);
            }}
          >
            <option value="popular">{copy('Most installed', 'הכי מותקן')}</option>
            <option value="new">{copy('Newest', 'החדש ביותר')}</option>
            <option value="updated">{copy('Recently updated', 'עודכן לאחרונה')}</option>
          </select>
        </label>
        <button type="button" className="mf-btn" onClick={reset}>
          {copy('Clear filters', 'ניקוי מסננים')}
        </button>
      </div>
      {res.isPending ? (
        <Skeleton w="100%" h={240} />
      ) : res.isError ? (
        <EmptyState
          icon="layers"
          title={copy('Couldn’t load presets', 'טעינת תבניות נכשלה')}
          actions={
            <button type="button" className="mf-btn" onClick={() => void res.refetch()}>
              {copy('Retry', 'נסה שוב')}
            </button>
          }
        >
          {res.error.message}
        </EmptyState>
      ) : res.data === null ? (
        <EmptyState icon="layers" title={copy('Presets aren’t available', 'תבניות לא זמינות')}>
          {copy('This panel’s marketplace doesn’t serve presets yet.', 'חנות השרת לא מציעה תבניות עדיין.')}
        </EmptyState>
      ) : list.length ? (
        <div className="dv-grid">
          {list.map((p) => (
            <PresetCardView key={p.id} p={p} target={target} onPreset={onPreset} />
          ))}
        </div>
      ) : (
        <EmptyState
          icon="layers"
          title={
            q || kind || software || version
              ? copy('No matching presets', 'אין תבניות מתאימות')
              : copy('No presets yet', 'אין תבניות עדיין')
          }
        >
          {q || kind || software || version
            ? copy('Try different filters or search terms.', 'נסה מסננים או מונחי חיפוש אחרים.')
            : copy(
                'Published server presets and bundles will appear here.',
                'תבניות שרת וחבילות שפורסמו יופיעו כאן.',
              )}
        </EmptyState>
      )}
      {total > 0 ? (
        <div
          role="group"
          className="dv-sh"
          aria-label={copy('Preset pages', 'דפי תבניות')}
          style={{ marginTop: 16 }}
        >
          <button
            type="button"
            className="mf-btn"
            disabled={!page || res.isPending}
            onClick={() => setPage((n) => n - 1)}
          >
            {copy('Previous', 'הקודם')}
          </button>
          <span aria-live="polite">
            {page * PAGE + 1}–{Math.min(total, (page + 1) * PAGE)} / {total}
          </span>
          <button
            type="button"
            className="mf-btn"
            disabled={(page + 1) * PAGE >= total || res.isPending}
            onClick={() => setPage((n) => n + 1)}
          >
            {copy('Next', 'הבא')}
          </button>
        </div>
      ) : null}
    </section>
  );
}

function PresetSearch({
  q,
  target,
  onPreset,
  onSeeAll,
}: {
  q: string;
  target: T;
  onPreset: (p: PresetCard) => void;
  onSeeAll: () => void;
}) {
  const copy = useMarketCopy();
  const res = useQuery({
    queryKey: ['market', 'presets', 'search-preview', q],
    queryFn: () => listPresets({ q, limit: 4, sort: 'popular' }),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const list = res.data?.presets ?? [];
  useSocialBatch(list.map((p) => ({ provider: 'local' as const, project_id: p.slug })));
  return (
    <section className="dv-s" aria-label={copy('Matching presets and bundles', 'תבניות וחבילות מתאימות')}>
      <div className="dv-sh">
        <div className="dv-sht">
          <h2>{copy('Matching presets and bundles', 'תבניות וחבילות מתאימות')}</h2>
        </div>
        <button type="button" className="mf-btn" onClick={onSeeAll}>
          {copy('See all presets', 'כל התבניות')}
        </button>
      </div>
      {res.isPending ? (
        <Skeleton w="100%" h={140} />
      ) : res.isError ? (
        <EmptyState
          icon="layers"
          title={copy('Couldn’t load presets', 'טעינת תבניות נכשלה')}
          actions={
            <button type="button" className="mf-btn" onClick={() => void res.refetch()}>
              {copy('Retry', 'נסה שוב')}
            </button>
          }
        />
      ) : list.length ? (
        <div className="dv-grid">
          {list.map((p) => (
            <PresetCardView key={p.id} p={p} target={target} onPreset={onPreset} />
          ))}
        </div>
      ) : (
        <p className="mf-dim">{copy('No matching presets or bundles.', 'אין תבניות או חבילות מתאימות.')}</p>
      )}
    </section>
  );
}
