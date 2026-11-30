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
import { EmptyState, Icon, Skeleton, toast } from '@h0/ds';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useState } from 'react';
import { BadgeTags } from './Badges';
import { Browse } from './Browse';
import { compat, useChecks } from './checked';
import { Discover } from './Discover';
import { ItemIcon, itemRouteId, Mosaic, Verdict } from './Fused';
import { InstallDialog, type InstallItem } from './InstallDialog';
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

type T = ReturnType<typeof useMarketTarget>['target'];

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
  const cover = httpsOnly(p.cover_url);
  return (
    <article className="dv-sc">
      <button
        type="button"
        className="mf-cardbtn"
        aria-label={`Open ${p.name}`}
        onClick={() => onPreset(p)}
      />
      <div className="dv-cv mf-mosaic">
        {cover ? (
          <img className="dv-cvimg" src={cover} alt="" loading="lazy" />
        ) : (
          <Mosaic seed={p.name} cols={28} rows={8} />
        )}
        <span className="dv-ico">
          <ItemIcon title={p.name} />
        </span>
        <span className="dv-kt">
          <Icon name="layers" size={12} />
          Preset
        </span>
      </div>
      <div className="dv-bd">
        <b>{p.name}</b>
        <p>{p.summary || p.tags.slice(0, 3).join(' · ') || `by ${p.publisher.name}`}</p>
        <BadgeTags item={`preset:${p.id}`} official={p.official} small />
        <div style={{ marginTop: 4 }}>
          <Verdict v={v} />
        </div>
        <div className="dv-ft">
          <VoteWidget k={{ provider: 'local', project_id: p.slug }} name={p.name} row />
          <span className="dv-dl" title={`${p.downloads.toLocaleString('en')} installs`}>
            <Icon name="download" size={12} />
            {compactNumber(p.downloads)}
          </span>
          <button
            type="button"
            className="mf-btn xs"
            onClick={() => onPreset(p)}
            aria-label={`New instance from ${p.name}`}
          >
            <Icon name="layers" size={12} />
            New instance
          </button>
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

function PresetBrowse({ q, target, onPreset }: { q: string; target: T; onPreset: (p: PresetCard) => void }) {
  const res = usePresets(q);
  const list = (res.data?.presets ?? []).filter((p) => p.kind === 'preset');
  useSocialBatch(list.map((p) => ({ provider: 'local' as const, project_id: p.slug })));
  return (
    <section className="dv-s" aria-label="Server presets" style={{ minHeight: '60vh', marginTop: 8 }}>
      <div className="dv-sh">
        <div className="dv-sht">
          <h2>{q ? `Presets for “${q}”` : 'Server presets'}</h2>
          <p>Plugins, configs and a world, installed together as a new instance</p>
        </div>
      </div>
      {res.isPending ? (
        <Skeleton w="100%" h={240} />
      ) : res.data === null ? (
        <EmptyState icon="layers" title="Presets aren’t set up">
          This panel’s marketplace doesn’t serve presets yet.
        </EmptyState>
      ) : list.length ? (
        <div className="dv-grid">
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
