// A marketplace item (design system MarketItemPage): header, tabs (Overview, Gallery, Versions, Dependencies), the
// description on the left; Install card, Details and actions on the right. Provider text is untrusted: rendered
// with the safe Markdown component (paragraphs, lists, links, no HTML).
import type { ProviderId } from '@h0/core/market';
import {
  type CategoryId,
  compactNumber,
  getDetail,
  getVersions,
  httpsOnly,
  type ListingVersion,
} from '@h0/core/marketCatalog';
import { hueOf, quickCompat, softwareName } from '@h0/core/marketCompat';
import { ago } from '@h0/core/time';
import { Button, EmptyState, Icon, Skeleton, TabPanel, Tabs } from '@h0/ds';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams, useSearch } from '@tanstack/react-router';
import { useState } from 'react';
import { Markdown } from '@/shell/Markdown';
import { InstallDialog, type InstallItem } from './InstallDialog';
import { SpigotItemPage } from './Spigot';
import { targetLabel, useMarketTarget } from './target';

const CAT_LABEL: Record<string, string> = {
  plugin: 'Plugins',
  mod: 'Mods',
  modpack: 'Modpacks',
  datapack: 'Datapacks',
  resourcepack: 'Resource packs',
};
const PROVIDER: Record<string, string> = { modrinth: 'Modrinth', hangar: 'Hangar', curseforge: 'CurseForge' };
type Tab = 'overview' | 'gallery' | 'versions' | 'deps';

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
  const cat = (d?.category ?? search.category ?? 'plugin') as CategoryId;
  const versions = useQuery({
    queryKey: ['market', 'versions', provider, id, cat],
    queryFn: () => getVersions(provider, id, { category: cat }),
    enabled: !!d,
    retry: false,
    staleTime: 5 * 60_000,
  });
  const [tab, setTab] = useState<Tab>('overview');
  const [install, setInstall] = useState<InstallItem | null>(null);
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
  const v = quickCompat(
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
  const latest = vs[0];
  const deps = (latest?.dependencies ?? []).filter(
    (x) => x.dependency_type === 'required' || x.dependency_type === 'optional',
  );
  const icon = httpsOnly(d.icon_url);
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
          <div className="mute">{d.description}</div>
          <div className="ex" style={{ marginTop: 6, gap: 14, fontSize: 13 }}>
            {d.authors[0] ? (
              <span style={{ color: 'var(--text)' }}>
                {d.authors.map((a, i) => (
                  <span key={a.id}>
                    {i ? ', ' : ''}
                    {provider === 'curseforge' ? (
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
            <span className="mute">
              <Icon name="download" size={12} /> {compactNumber(d.downloads)} downloads
            </span>
            {d.followers != null ? (
              <span className="mute">
                <Icon name="star" size={12} /> {compactNumber(d.followers)}
              </span>
            ) : null}
            {d.updated ? <span className="mute">Updated {ago(d.updated)}</span> : null}
            <span className="chip">{PROVIDER[provider] ?? provider}</span>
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
        ]}
      >
        <TabPanel value={tab}>
          <div className="two" style={{ gridTemplateColumns: 'minmax(0,1fr) 320px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }} className="tpanel">
              {tab === 'overview' ? (
                <>
                  {d.gallery.length ? (
                    <div className="g" style={{ gridTemplateColumns: 'repeat(3,1fr)', gap: 8 }}>
                      {d.gallery
                        .slice(0, 2)
                        .map((g) =>
                          httpsOnly(g.url) ? (
                            <img
                              key={g.url}
                              src={httpsOnly(g.url) ?? ''}
                              alt={g.title ?? ''}
                              loading="lazy"
                              style={{ height: 120, width: '100%', objectFit: 'cover', borderRadius: 12 }}
                            />
                          ) : null,
                        )}
                      {d.gallery.length > 2 ? (
                        <button
                          type="button"
                          onClick={() => setTab('gallery')}
                          className="mute"
                          style={{
                            height: 120,
                            borderRadius: 12,
                            background: 'var(--w2)',
                            display: 'grid',
                            placeItems: 'center',
                          }}
                        >
                          +{d.gallery.length - 2} more
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                  <div className="card prose" style={{ padding: '16px 20px' }}>
                    {d.body_format === 'html' ? (
                      <p>{d.description}</p>
                    ) : (
                      <Markdown text={d.body.slice(0, 20_000)} />
                    )}
                  </div>
                </>
              ) : tab === 'gallery' ? (
                <div className="g" style={{ gridTemplateColumns: 'repeat(2,1fr)', gap: 8 }}>
                  {d.gallery.map((g) =>
                    httpsOnly(g.url) ? (
                      <figure key={g.url} style={{ margin: 0 }}>
                        <img
                          src={httpsOnly(g.url) ?? ''}
                          alt={g.title ?? ''}
                          loading="lazy"
                          style={{ width: '100%', borderRadius: 12 }}
                        />
                        {g.title ? <figcaption className="hint">{g.title}</figcaption> : null}
                      </figure>
                    ) : null,
                  )}
                </div>
              ) : tab === 'versions' ? (
                <div
                  className="acard atb"
                  style={{ ['--cols' as string]: 'minmax(0,1fr) minmax(0,1.2fr) 120px' }}
                >
                  <div className="r h">
                    <span>Version</span>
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
              ) : (
                <div className="card" style={{ padding: 16 }}>
                  {deps.length ? (
                    <ul style={{ margin: 0, paddingInlineStart: 18 }}>
                      {deps.map((x) => (
                        <li key={`${x.project_id}${x.version_id}`}>
                          {x.name ?? x.project_id} <span className="mute">· {x.dependency_type}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <span className="mute">The latest version needs nothing else.</span>
                  )}
                </div>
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
                ) : (
                  <span className="hint">
                    {v.action === 'setup'
                      ? 'Modpacks set up a new instance; that comes with presets.'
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
                <dl className="kvl" style={{ margin: 0 }}>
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
                        .filter((k) => httpsOnly(d.links[k]))
                        .map((k, i) => (
                          <span key={k}>
                            {i ? ' · ' : ''}
                            <a
                              className="lnk"
                              href={httpsOnly(d.links[k]) ?? undefined}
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
            </div>
          </div>
        </TabPanel>
      </Tabs>
      <InstallDialog item={install} onClose={() => setInstall(null)} />
    </div>
  );
}
