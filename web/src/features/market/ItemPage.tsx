// A marketplace item (design system MarketItemPage): header, tabs (Overview, Gallery, Versions, Dependencies,
// Alternatives, Reviews), the
// description on the left; Install card, Details and actions on the right. Provider text is untrusted: rendered
// with the safe Markdown component (rich: headings, lists, links, https images, tables; no HTML) after
// `cleanDescription` drops badges, embeds,
// link bars and Downloads/Support sections. The header names every platform the project is on (marketFuse).

import { platformLogo } from '@h0/core/logos';
import type { ProviderId } from '@h0/core/market';
import {
  type CategoryId,
  compactNumber,
  getDetail,
  getVersions,
  httpsOnly,
  type Listing,
  type ListingVersion,
  providerPage,
  searchCatalog,
} from '@h0/core/marketCatalog';
import { hueOf, loadersFor, softwareName } from '@h0/core/marketCompat';
import { fuse, PLATFORM } from '@h0/core/marketFuse';
import { getReviews } from '@h0/core/marketPresets';
import { cleanDescription } from '@h0/core/marketText';
import { searchSpigot, toListing } from '@h0/core/spiget';
import { ago } from '@h0/core/time';
import { Button, EmptyState, Icon, Skeleton, TabPanel, Tabs } from '@h0/ds';
import { useQueries, useQuery } from '@tanstack/react-query';
import { Link, useParams, useSearch } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { Markdown } from '@/shell/Markdown';
import { BadgeTags } from './Badges';
import {
  AddToCollectionDialog,
  AlternativesPanel,
  type CollectionItem,
  ReportDialog,
  type ReportTarget,
  ReviewsPanel,
} from './Community';
import { compat, useChecks } from './checked';
import { InstallDialog, type InstallItem } from './InstallDialog';
import { SpigotItemPage } from './Spigot';
import { targetLabel, useMarketTarget } from './target';

const CAT_LABEL: Record<string, string> = {
  plugin: 'Plugins',
  mod: 'Mods',
  modpack: 'Modpacks',
  datapack: 'Datapacks',
  resourcepack: 'Resource packs',
  world: 'Worlds',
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
type Tab = 'overview' | 'gallery' | 'versions' | 'deps' | 'alts' | 'reviews';

/** "1.20.6 – 1.21.4" from a version list (release ids only). */
function range(vs: string[]) {
  const rel = vs.filter((v) => /^\d+\.\d+(\.\d+)?$/.test(v));
  if (!rel.length) return '—';
  const key = (v: string) =>
    v
      .split('.')
      .map((x) => x.padStart(3, '0'))
      .join('.');
  const s = [...rel].sort((a, b) => key(a).localeCompare(key(b)));
  return s.length === 1 ? s[0] : `${s[0]} – ${s[s.length - 1]}`;
}

/** `/market/:provider/:id`: SpigotMC resources are read in the browser (Spigot.tsx); the rest come from the extension. */
export function ItemPage() {
  useChecks();
  const { provider } = useParams({ strict: false }) as { provider: string };
  return provider === 'spigot' ? <SpigotItemPage /> : <ProviderItemPage />;
}

function ProviderItemPage() {
  const { provider, id } = useParams({ strict: false }) as { provider: ProviderId; id: string };
  const search = useSearch({ strict: false }) as { category?: string };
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
  // the same project on other platforms, for the header chips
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
  const [tab, setTab] = useState<Tab>('overview');
  const [install, setInstall] = useState<InstallItem | null>(null);
  const [reporting, setReporting] = useState<ReportTarget | null>(null);
  const [collect, setCollect] = useState<CollectionItem | null>(null);
  const reviews = useQuery({
    queryKey: ['market', 'reviews', provider, d?.project_id],
    queryFn: () => getReviews(provider, d?.project_id ?? id),
    enabled: !!d,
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
        <EmptyState icon="store" title="This item couldn’t be loaded">
          {detail.error ? (detail.error as Error).message : 'It may have been removed from the provider.'}
        </EmptyState>
      </div>
    );
  const v = compat(
    {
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
  const deps = (latest?.dependencies ?? []).filter(
    (x) => x.dependency_type === 'required' || x.dependency_type === 'optional',
  );
  const icon = httpsOnly(d.icon_url);
  const links = { ...d.links, page: d.links.page || providerPage(provider, d.project_id, d.slug, d.title) };
  const doInstall = () =>
    setInstall({
      provider,
      project_id: d.project_id,
      title: d.title,
      category: cat,
      author: d.authors[0]?.name,
      downloads: d.downloads,
      icon,
    });
  return (
    <div className="scr">
      <nav className="crumb" aria-label="Breadcrumb">
        <Link className="cr" to="/market">
          Marketplace
        </Link>
        <Icon name="chevr" size={12} />
        <Link className="cr" to="/market" search={{ category: cat } as never}>
          {CAT_LABEL[cat] ?? 'Items'}
        </Link>
        <Icon name="chevr" size={12} />
        <span>{d.title}</span>
      </nav>
      <div className="itm-h">
        <span
          className="ptile"
          style={{
            background: `linear-gradient(135deg,hsl(${hueOf(d.title)} 55% 45%/.45),hsl(${(hueOf(d.title) + 60) % 360} 55% 35%/.2))`,
          }}
        >
          {icon ? (
            <img src={icon} alt="" width={40} height={40} style={{ borderRadius: 10 }} />
          ) : (
            <Icon name="plug" size={26} />
          )}
        </span>
        <div className="grow">
          <h2>{d.title}</h2>
          <BadgeTags item={`${provider}:${d.project_id}`} max={6} />
          <div className="mute">{d.description}</div>
          <div className="ex" style={{ marginTop: 6, gap: 14, fontSize: 13 }}>
            {d.authors[0] ? (
              <span style={{ color: 'var(--text)' }}>
                {d.authors.map((a, i) => (
                  <span key={a.id || a.name}>
                    {i ? ', ' : ''}
                    {provider !== 'modrinth' && provider !== 'hangar' ? (
                      a.name
                    ) : (
                      <Link
                        className="lnk"
                        to="/market/creators/$provider/$id"
                        params={{ provider, id: a.id }}
                      >
                        {a.name}
                      </Link>
                    )}
                  </span>
                ))}
              </span>
            ) : null}
            {provider !== 'atlauncher' && typeof d.downloads === 'number' ? (
              <span className="mute">
                <Icon name="download" size={12} /> {compactNumber(d.downloads)} downloads
              </span>
            ) : null}
            {reviews.data?.summary.count && reviews.data.summary.avg != null ? (
              <button type="button" className="mute h0-bare" onClick={() => setTab('reviews')}>
                <Icon name="star" size={12} /> {reviews.data.summary.avg.toFixed(1)}
              </button>
            ) : null}
            {d.followers != null ? (
              <span className="mute" title="Followers">
                <Icon name="users" size={12} /> {compactNumber(d.followers)}
              </span>
            ) : null}
            {d.updated ? <span className="mute">Updated {ago(d.updated)}</span> : null}
            {(sources.length ? sources : [{ provider, slug: id, project_id: id }]).map((x) =>
              x.provider === provider ? (
                <span key={x.provider} className="chip">
                  {platformLogo(x.provider) ? (
                    <img src={platformLogo(x.provider) ?? ''} alt="" width={12} height={12} />
                  ) : null}
                  {PLATFORM[x.provider] ?? x.provider}
                </span>
              ) : (
                <Link
                  key={x.provider}
                  className="chip h0-plain"
                  to="/market/$provider/$id"
                  params={{ provider: x.provider, id: x.slug || x.project_id }}
                  search={{ category: cat } as never}
                  title={`Open it on ${PLATFORM[x.provider] ?? x.provider}`}
                >
                  {PLATFORM[x.provider] ?? x.provider}
                </Link>
              ),
            )}
          </div>
        </div>
      </div>
      <Tabs
        label="Item"
        value={tab}
        onChange={setTab}
        items={[
          { value: 'overview', label: 'Overview' },
          { value: 'gallery', label: 'Gallery', count: d.gallery.length || undefined },
          { value: 'versions', label: 'Versions', count: vs.length || undefined },
          { value: 'deps', label: 'Dependencies', count: deps.length || undefined },
          { value: 'alts', label: 'Alternatives' },
          { value: 'reviews', label: 'Reviews', count: reviews.data?.summary.count || undefined },
        ]}
      >
        <TabPanel value={tab}>
          <div className="two" style={{ gridTemplateColumns: 'minmax(0,1fr) 320px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }} className="tpanel">
              {tab === 'overview' ? (
                <>
                  {d.gallery.length ? (
                    <div className="h0-shots">
                      {d.gallery.slice(0, 2).map((g) =>
                        httpsOnly(g.url) ? (
                          <button
                            type="button"
                            key={g.url}
                            onClick={() => setTab('gallery')}
                            aria-label={g.title ? `See ${g.title}` : 'See the gallery'}
                          >
                            <img src={httpsOnly(g.url) ?? ''} alt={g.title ?? ''} loading="lazy" />
                          </button>
                        ) : null,
                      )}
                      {d.gallery.length > 2 ? (
                        <button type="button" onClick={() => setTab('gallery')} className="mute">
                          +{d.gallery.length - 2} more
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                  <div className="card prose" style={{ padding: '16px 20px' }}>
                    {body ? <Markdown text={body} rich /> : <p>{d.description}</p>}
                  </div>
                </>
              ) : tab === 'gallery' ? (
                <div className="h0-gal">
                  {d.gallery.map((g) =>
                    httpsOnly(g.url) ? (
                      <figure key={g.url}>
                        <a href={httpsOnly(g.url) ?? undefined} target="_blank" rel="noreferrer noopener">
                          <img src={httpsOnly(g.url) ?? ''} alt={g.title ?? ''} loading="lazy" />
                        </a>
                        {g.title ? <figcaption className="hint">{g.title}</figcaption> : null}
                      </figure>
                    ) : null,
                  )}
                </div>
              ) : tab === 'versions' ? (
                versions.isPending ? (
                  <Skeleton w="100%" h={200} />
                ) : versions.isError ? (
                  <EmptyState icon="list" title="Versions couldn’t be loaded">
                    {(versions.error as Error).message}
                  </EmptyState>
                ) : !vs.length ? (
                  <EmptyState icon="list" title="No versions for this server">
                    {vLoaders.length
                      ? `Nothing published for ${vLoaders.map(softwareName).join(' or ')}.`
                      : 'Nothing published yet.'}
                  </EmptyState>
                ) : (
                  <div
                    className="acard atb"
                    style={{ ['--cols' as string]: 'minmax(0,1fr) minmax(0,1.2fr) 120px' }}
                  >
                    <div className="r h">
                      <span>
                        Version{vLoaders.length ? ` · ${vLoaders.map(softwareName).join(', ')}` : ''}
                      </span>
                      <span className="x">Runs on</span>
                      <span className="x">Published</span>
                    </div>
                    {vs.slice(0, 50).map((x) => (
                      <div className="r" key={x.id}>
                        <span>
                          <b>{x.version_number}</b>{' '}
                          {x.version_type && x.version_type !== 'release' ? (
                            <span className="chip">{x.version_type}</span>
                          ) : null}
                        </span>
                        <span className="x mute">
                          {x.loaders.map(softwareName).join(', ')} · {range(x.game_versions)}
                        </span>
                        <span className="x mute">{x.date_published ? ago(x.date_published) : ''}</span>
                      </div>
                    ))}
                  </div>
                )
              ) : tab === 'deps' ? (
                <Deps provider={provider} deps={deps} pending={versions.isPending} cat={cat} />
              ) : tab === 'alts' ? (
                <AlternativesPanel
                  provider={provider}
                  project={d.project_id}
                  category={cat}
                  tags={d.categories}
                />
              ) : (
                <ReviewsPanel
                  provider={provider}
                  project={d.project_id}
                  title={d.title}
                  onReport={setReporting}
                />
              )}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div
                className="card"
                style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 16 }}
              >
                <b>Install</b>
                <div className="ex" style={{ gap: 10 }}>
                  <span className="mute">Into</span>
                  <span className="strig" style={{ flex: 1, minWidth: 0 }}>
                    <span>{targetLabel(target)}</span>
                  </span>
                </div>
                <div className="ex" style={{ gap: 8 }}>
                  <span
                    className="chip"
                    style={{
                      color: v.tone === 'ok' ? 'var(--ok)' : v.tone === 'no' ? 'var(--bad)' : 'var(--warn)',
                    }}
                  >
                    <Icon name={v.tone === 'ok' ? 'check' : v.tone === 'no' ? 'x' : 'help'} size={13} />
                    {v.tone === 'ok' ? 'Compatible' : v.text}
                  </span>
                  {latest ? <span className="cap">{latest.version_number}</span> : null}
                </div>
                {v.action === 'install' ? (
                  <Button variant="primary" className="wfull" onClick={doInstall}>
                    Install
                  </Button>
                ) : v.action === 'setup' &&
                  target &&
                  (provider === 'modrinth' ||
                    provider === 'curseforge' ||
                    provider === 'ftb' ||
                    provider === 'atlauncher') ? (
                  <>
                    <Link
                      className="pbtn wh wfull"
                      to="/servers/$id/instances"
                      params={{ id: target.server }}
                      search={{ modpack: `${provider}/${d.project_id}` } as never}
                    >
                      Set up
                    </Link>
                    <span className="hint">It becomes a new instance on {target.serverName}.</span>
                  </>
                ) : (
                  <span className="hint">
                    {v.action === 'setup'
                      ? 'Pick a server to set this modpack up on.'
                      : `Pick a server that runs ${d.loaders.map(softwareName).join(' or ')}.`}
                  </span>
                )}
                {target ? (
                  <Link className="hint lnk" to="/servers/$id/content" params={{ id: target.server }}>
                    Open {target.instance ? target.name : target.serverName}
                  </Link>
                ) : null}
              </div>
              <div>
                <div className="side-h" style={{ marginBottom: 8 }}>
                  <h3>Details</h3>
                </div>
                <dl className="kvl h0-wrapdd" style={{ margin: 0 }}>
                  <div>
                    <dt>Category</dt>
                    <dd>
                      {[CAT_LABEL[cat]?.replace(/s$/, ''), ...d.categories.slice(0, 2)]
                        .filter(Boolean)
                        .join(' · ')}
                    </dd>
                  </div>
                  <div>
                    <dt>Runs on</dt>
                    <dd>{d.loaders.map(softwareName).join(', ') || '—'}</dd>
                  </div>
                  <div>
                    <dt>Minecraft</dt>
                    <dd>{range(d.game_versions)}</dd>
                  </div>
                  <div>
                    <dt>License</dt>
                    <dd>{d.license?.name || d.license?.id || '—'}</dd>
                  </div>
                  {d.published ? (
                    <div>
                      <dt>Published</dt>
                      <dd>
                        {new Date(d.published).toLocaleDateString(undefined, {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </dd>
                    </div>
                  ) : null}
                  <div>
                    <dt>Links</dt>
                    <dd>
                      {(['page', 'source', 'issues', 'wiki'] as const)
                        .filter((k) => httpsOnly(links[k]))
                        .map((k, i) => (
                          <span key={k}>
                            {i ? ' · ' : ''}
                            <a
                              className="lnk"
                              href={httpsOnly(links[k]) ?? undefined}
                              target="_blank"
                              rel="noreferrer noopener"
                            >
                              {k === 'page' ? 'Project' : k[0]?.toUpperCase() + k.slice(1)}
                            </a>
                          </span>
                        ))}
                    </dd>
                  </div>
                </dl>
              </div>
              <div className="ex" style={{ gap: 8 }}>
                <Button
                  variant="outline"
                  icon="plus"
                  onClick={() =>
                    setCollect({ provider, project_id: d.project_id, category: cat, title: d.title })
                  }
                >
                  Add to collection
                </Button>
                <Button
                  variant="outline"
                  icon="shield"
                  onClick={() =>
                    setReporting({ kind: 'listing', ref: `${provider}/${d.project_id}`, name: d.title })
                  }
                >
                  Report
                </Button>
              </div>
            </div>
          </div>
        </TabPanel>
      </Tabs>
      <InstallDialog item={install} onClose={() => setInstall(null)} />
      <ReportDialog target={reporting} onClose={() => setReporting(null)} />
      <AddToCollectionDialog item={collect} onClose={() => setCollect(null)} />
    </div>
  );
}

type Dep = NonNullable<ListingVersion['dependencies']>[number];

/** Dependencies of the newest version, as a container like Details: name (linked) and Required / Optional. */
function Deps({
  provider,
  deps,
  pending,
  cat,
}: {
  provider: ProviderId;
  deps: Dep[];
  pending: boolean;
  cat: string;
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
  if (!deps.length)
    return (
      <dl className="kvl" style={{ margin: 0 }}>
        <div>
          <dt>Needs</dt>
          <dd>Nothing else: it works on its own.</dd>
        </div>
      </dl>
    );
  const sorted = deps
    .map((x, i) => ({ x, d: named[i]?.data }))
    .sort(
      (a, b) => (a.x.dependency_type === 'required' ? 0 : 1) - (b.x.dependency_type === 'required' ? 0 : 1),
    );
  return (
    <>
      <span className="hint">
        What the newest version uses. Required ones are added for you when you install.
      </span>
      <dl className="kvl h0-deps" style={{ margin: 0 }}>
        {sorted.map(({ x, d }) => {
          const name = x.name ?? d?.title ?? 'A project';
          const icon = httpsOnly(d?.icon_url);
          return (
            <div key={`${x.project_id}${x.version_id}${x.name}`}>
              <dt style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                {icon ? (
                  <img src={icon} alt="" width={20} height={20} style={{ borderRadius: 5 }} />
                ) : (
                  <Icon name="plug" size={16} />
                )}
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
              </dt>
              <dd>
                <span className={`chip${x.dependency_type === 'required' ? '' : ' mute'}`}>
                  {x.dependency_type === 'required' ? 'Required' : 'Optional'}
                </span>
              </dd>
            </div>
          );
        })}
      </dl>
    </>
  );
}
