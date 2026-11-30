// Home › Marketplace: "Shelf" (a scrolling row of add-ons, modpacks and presets for the chosen server, by the
// marketplace's own home sections, led by "For <server>") and "Spotlight" (one suggestion at a time, each with a
// reason taken from that server's real state). Both use the extension's recommendation engine
// (features/market/recommend.ts) and install through InstallDialog for the marketplace target, as the Marketplace page does. Prototype: tools/prototypes/home-marketplace.html.
import type { ApiServer } from '@h0/core/api/types';
import { compactNumber, getHome, httpsOnly, type Listing } from '@h0/core/marketCatalog';
import { hueOf, loadersFor, quickCompat, softwareName } from '@h0/core/marketCompat';
import { listPresets, type PresetCard } from '@h0/core/marketPresets';
import { Icon, type IconName, Skeleton } from '@h0/ds';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { type CSSProperties, useRef, useState } from 'react';
import { itemRouteId } from '@/features/market/Fused';
import { InstallDialog, type InstallItem } from '@/features/market/InstallDialog';
import { type Rec, recInstall, recListing, useRecommendations } from '@/features/market/recommend';
import { useMarketTarget } from '@/features/market/target';
import { Card } from './HomeCard';

type Target = ReturnType<typeof useMarketTarget>;
const MIN = 5 * 60_000;

const swLabel = (t: Target['target']) =>
  t?.software ? `${softwareName(t.software)}${t.version ? ` ${t.version}` : ''}` : '';
const addonKind = (t: Target['target']): 'plugin' | 'mod' =>
  t && loadersFor('mod', t.software)?.length ? 'mod' : 'plugin';
const itemLink = (l: Listing, c: string) => ({
  to: '/market/$provider/$id' as const,
  params: { provider: l.provider ?? 'modrinth', id: itemRouteId(l.provider, l.project_id, l.slug) },
  search: { category: c } as never,
});
const toInstall = (l: Listing, category: 'plugin' | 'mod'): InstallItem => ({
  provider: (l.provider ?? 'modrinth') as InstallItem['provider'],
  project_id: l.project_id,
  title: l.title,
  category,
  author: l.author,
  downloads: l.downloads,
  icon: httpsOnly(l.icon_url),
});

/** Which server the picks are for: the marketplace's own "Install into" choice, so both pages agree. */
function ServerPick({ t }: { t: Target }) {
  if (t.servers.length < 2) return null;
  return (
    <select
      className="hx-sel"
      aria-label="Show picks for"
      value={t.server?.uuid_short ?? ''}
      onChange={(e) => t.set({ server: e.target.value, instance: null })}
    >
      {t.servers.map((s) => (
        <option key={s.uuid} value={s.uuid_short}>
          {`For ${s.name}`}
        </option>
      ))}
    </select>
  );
}

function Pic({
  src,
  name,
  glyph,
  size,
}: {
  src: string | null;
  name: string;
  glyph: IconName;
  size: number;
}) {
  return src ? (
    <img className="hx-mpic" src={src} alt="" loading="lazy" width={size} height={size} />
  ) : (
    <span
      className="hx-mpic"
      style={{ width: size, height: size, ['--h' as string]: hueOf(name) } as CSSProperties}
      aria-hidden="true"
    >
      <Icon name={glyph} size={size > 44 ? 26 : 20} />
    </span>
  );
}

type Tile = {
  key: string;
  name: string;
  by: string;
  about: string;
  icon: string | null;
  glyph: IconName;
  downloads: number;
  action: React.ReactNode;
};

/** Shelf: chips for the marketplace's home sections (Popular, New…) plus Modpacks and Presets, a scrolling row. */
export function MarketShelf({ list }: { list: ApiServer[] }) {
  const t = useMarketTarget();
  const nav = useNavigate();
  const target = t.target;
  const kind = addonKind(target);
  const on = list.length > 0;
  const [chip, setChip] = useState<string | null>(null);
  const [install, setInstall] = useState<InstallItem | null>(null);
  const row = useRef<HTMLDivElement>(null);
  const home = useQuery({
    queryKey: ['market', 'home', kind],
    queryFn: () => getHome(kind),
    staleTime: MIN,
    retry: false,
    enabled: on,
  });
  const packs = useQuery({
    queryKey: ['market', 'home', 'modpack'],
    queryFn: () => getHome('modpack'),
    staleTime: MIN,
    retry: false,
    enabled: on && chip === 'modpacks',
  });
  const presets = useQuery({
    queryKey: ['market', 'presets', 'list', ''],
    queryFn: () => listPresets({ sort: 'popular' }),
    staleTime: MIN,
    retry: false,
    enabled: on && chip === 'presets',
  });
  const recs = useRecommendations(on ? t.server?.uuid_short : undefined, target?.instance ?? null);
  if (!on || home.isError) return null;
  // `trending-month` only feeds the Marketplace's Trending window (D-046 phase 2)
  const sections = (home.data ?? []).filter((s) => s.items.length && s.id !== 'trending-month');
  const forYou = recs.data?.items ?? [];
  const pick = chip ?? (forYou.length ? 'for' : (sections[0]?.id ?? null));
  const fits = (l: Listing) => quickCompat(l, kind, target).tone !== 'no';
  const unique = (ls: Listing[]) =>
    ls.filter((l, k, all) => all.findIndex((y) => y.project_id === l.project_id) === k);

  const addonTile = (l: Listing): Tile => {
    const v = quickCompat(l, kind, target);
    return {
      key: `a-${l.project_id}`,
      name: l.title,
      by: l.author,
      about: l.description,
      icon: httpsOnly(l.icon_url),
      glyph: kind === 'mod' ? 'box' : 'plug',
      downloads: l.downloads,
      action:
        v.action === 'install' && t.server && !l.external ? (
          <button
            type="button"
            className="hx-btn xs"
            aria-label={`Install ${l.title}`}
            onClick={() => setInstall(toInstall(l, kind))}
          >
            Install
          </button>
        ) : (
          <Link className="hx-btn xs" {...itemLink(l, kind)} aria-label={`View ${l.title}`}>
            View
          </Link>
        ),
    };
  };
  // the engine already checked the loader and the version, so these always install
  const recTile = (r: Rec): Tile => ({
    key: `r-${r.project_id}`,
    name: r.title,
    by: '',
    about: r.reason,
    icon: httpsOnly(r.icon_url),
    glyph: r.category === 'mod' ? 'box' : 'plug',
    downloads: r.downloads,
    action: (
      <button
        type="button"
        className="hx-btn xs"
        aria-label={`Install ${r.title}`}
        onClick={() => setInstall(recInstall(r))}
      >
        Install
      </button>
    ),
  });
  const packTile = (l: Listing): Tile => ({
    key: `m-${l.project_id}`,
    name: l.title,
    by: l.author,
    about: l.description,
    icon: httpsOnly(l.icon_url),
    glyph: 'box',
    downloads: l.downloads,
    action: (
      <Link className="hx-btn xs" {...itemLink(l, 'modpack')} aria-label={`Set up ${l.title}`}>
        Set up
      </Link>
    ),
  });
  const presetTile = (p: PresetCard): Tile => ({
    key: `p-${p.id}`,
    name: p.name,
    by: p.publisher.name,
    about: p.summary || `${softwareName(p.software)} ${p.version}`,
    icon: null,
    glyph: 'layers',
    downloads: p.downloads,
    action: (
      <button
        type="button"
        className="hx-btn xs"
        aria-label={`View ${p.name}`}
        onClick={() => void nav({ to: '/market', search: { category: 'preset' } as never })}
      >
        View
      </button>
    ),
  });

  const pending =
    pick === 'modpacks'
      ? packs.isPending
      : pick === 'presets'
        ? presets.isPending
        : pick === 'for'
          ? recs.isPending
          : home.isPending;
  const tiles: Tile[] =
    pick === 'for'
      ? forYou.map(recTile)
      : pick === 'modpacks'
        ? unique((packs.data ?? []).flatMap((s) => s.items))
            .slice(0, 10)
            .map(packTile)
        : pick === 'presets'
          ? (presets.data?.presets ?? []).slice(0, 10).map(presetTile)
          : unique((sections.find((s) => s.id === pick)?.items ?? []).filter(fits))
              .slice(0, 10)
              .map(addonTile);
  const chips: [string, string][] = [
    ...(forYou.length && t.server ? [['for', `For ${t.server.name}`] as [string, string]] : []),
    ...sections.map((s) => [s.id, s.title] as [string, string]),
    ['modpacks', 'Modpacks'],
    ['presets', 'Presets'],
  ];
  const sw = swLabel(target);
  const scroll = (d: number) => row.current?.scrollBy({ left: d * (row.current.clientWidth - 40) });

  return (
    <Card
      label="Marketplace"
      title="Marketplace"
      desc={t.server ? `Picked for ${t.server.name}${sw ? ` · ${sw}` : ''}` : 'Popular on the marketplace'}
      action={
        <>
          <ServerPick t={t} />
          <button
            type="button"
            className="hx-btn sm icon"
            aria-label="Scroll left"
            onClick={() => scroll(-1)}
          >
            <Icon name="arrl" size={14} />
          </button>
          <button
            type="button"
            className="hx-btn sm icon"
            aria-label="Scroll right"
            onClick={() => scroll(1)}
          >
            <Icon name="arrr" size={14} />
          </button>
        </>
      }
    >
      <div className="hx-chips2" role="radiogroup" aria-label="Show">
        {chips.map(([id, label]) => (
          <button key={id} type="button" role="radio" aria-checked={pick === id} onClick={() => setChip(id)}>
            {label}
          </button>
        ))}
      </div>
      {pending ? (
        <div className="hx-shelf" aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="hx-tile">
              <Skeleton w={40} h={40} />
              <Skeleton w="70%" h={14} />
              <Skeleton w="100%" h={30} />
            </div>
          ))}
        </div>
      ) : tiles.length ? (
        <div className="hx-shelf" ref={row} key={pick ?? ''}>
          {tiles.map((c, i) => (
            <article
              key={c.key}
              className="hx-tile h0-in-up"
              style={{ ['--h' as string]: hueOf(c.name), animationDelay: `${i * 35}ms` } as CSSProperties}
            >
              <Pic src={c.icon} name={c.name} glyph={c.glyph} size={40} />
              <div>
                <div className="t">{c.name}</div>
                {c.by ? <div className="by">{`by ${c.by}`}</div> : null}
              </div>
              <p>{c.about}</p>
              <div className="f">
                <span className="dl">
                  <Icon name="download" size={12} />
                  {compactNumber(c.downloads)}
                </span>
                {c.action}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <p className="hx-none">{sw ? `Nothing here fits ${sw} yet.` : 'Nothing here yet.'}</p>
      )}
      <InstallDialog item={install} onClose={() => setInstall(null)} />
    </Card>
  );
}

/* ---------------- Spotlight ---------------- */

/** One suggestion at a time for the chosen server, ranked by the extension's engine (software and version, what
 *  the server already has, its memory, crashes and players, and what servers like it on this panel use). */
export function Spotlight({ list }: { list: ApiServer[] }) {
  const t = useMarketTarget();
  const target = t.target;
  const s = t.server;
  const [i, setI] = useState(0);
  const [dir, setDir] = useState(1);
  const [install, setInstall] = useState<InstallItem | null>(null);
  const recs = useRecommendations(s?.uuid_short, target?.instance ?? null);
  const all = recs.data?.items ?? [];
  if (!list.length || !s || !all.length) return null;
  const n = ((i % all.length) + all.length) % all.length;
  const cur = all[n] as Rec;
  const go = (d: number) => {
    setDir(d);
    setI((x) => x + d);
  };
  const sw = swLabel(target);
  const more = cur.reasons.filter((r) => r !== cur.reason);

  return (
    <section
      className="hx-card hx-spot"
      aria-label="Marketplace suggestion"
      style={{ ['--h' as string]: hueOf(cur.title) } as CSSProperties}
    >
      <div key={`l-${cur.project_id}`} className={`l hx-swap${dir < 0 ? ' back' : ''}`} aria-live="polite">
        <div className="kick">{`Suggested for ${s.name}`}</div>
        <h3>{cur.headline}</h3>
        <p className="why">{cur.reason}</p>
        {more.length ? (
          <ul className="hx-why">
            {more.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        ) : null}
        <div className="row">
          <button
            type="button"
            className="hx-btn sm pri"
            aria-label={`Install ${cur.title} on ${s.name}`}
            onClick={() => setInstall(recInstall(cur))}
          >
            {`Install ${cur.title}`}
          </button>
          {all.length > 1 ? (
            <>
              <span className="dots" aria-hidden="true">
                {all.map((x, k) => (
                  <b key={x.project_id} className={k === n ? 'on' : ''} />
                ))}
              </span>
              <span className="hx-sr">{`Suggestion ${n + 1} of ${all.length}`}</span>
              <button
                type="button"
                className="hx-btn sm icon"
                aria-label="Previous suggestion"
                onClick={() => go(-1)}
              >
                <Icon name="arrl" size={14} />
              </button>
              <button
                type="button"
                className="hx-btn sm icon"
                aria-label="Next suggestion"
                onClick={() => go(1)}
              >
                <Icon name="arrr" size={14} />
              </button>
            </>
          ) : null}
        </div>
      </div>
      <div key={`r-${cur.project_id}`} className={`r hx-swap${dir < 0 ? ' back' : ''}`}>
        <div className="who">
          <Pic
            src={httpsOnly(cur.icon_url)}
            name={cur.title}
            glyph={cur.category === 'mod' ? 'box' : 'plug'}
            size={56}
          />
          <div>
            <Link className="t" {...itemLink(recListing(cur), cur.category)}>
              {cur.title}
            </Link>
          </div>
        </div>
        <p className="about">{cur.description}</p>
        <dl>
          <dt>Downloads</dt>
          <dd>{compactNumber(cur.downloads)}</dd>
          {sw ? (
            <>
              <dt>Works with</dt>
              <dd>
                <span className="hx-badge green">{sw}</span>
              </dd>
            </>
          ) : null}
          <dt>Source</dt>
          <dd>Modrinth</dd>
        </dl>
      </div>
      <InstallDialog item={install} onClose={() => setInstall(null)} />
    </section>
  );
}
