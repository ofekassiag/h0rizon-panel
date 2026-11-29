// Home › Marketplace: "Shelf" (a scrolling row of add-ons, modpacks and presets for the chosen server, by the
// marketplace's own home sections) and "Spotlight" (one suggestion at a time, each with a reason taken from that
// server's real state: its live memory, and which add-ons it already has). Both install through InstallDialog for
// the marketplace target, as the Marketplace page does. Prototype: tools/prototypes/home-marketplace.html.
import type { ApiServer, ResourceUsage } from '@h0/core/api/types';
import { contentRows } from '@h0/core/content';
import { compactNumber, getHome, httpsOnly, type Listing, searchCatalog } from '@h0/core/marketCatalog';
import { hueOf, loadersFor, quickCompat, softwareName } from '@h0/core/marketCompat';
import { listPresets, type PresetCard } from '@h0/core/marketPresets';
import { Icon, type IconName, Skeleton } from '@h0/ds';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { type CSSProperties, useRef, useState } from 'react';
import { fetchInstalled } from '@/features/content/api';
import { InstallDialog, type InstallItem } from '@/features/market/InstallDialog';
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
  params: { provider: l.provider ?? 'modrinth', id: l.slug || l.project_id },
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
  if (!on || home.isError) return null;
  const sections = (home.data ?? []).filter((s) => s.items.length);
  const pick = chip ?? sections[0]?.id ?? null;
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
    pick === 'modpacks' ? packs.isPending : pick === 'presets' ? presets.isPending : home.isPending;
  const tiles: Tile[] =
    pick === 'modpacks'
      ? unique((packs.data ?? []).flatMap((s) => s.items))
          .slice(0, 10)
          .map(packTile)
      : pick === 'presets'
        ? (presets.data?.presets ?? []).slice(0, 10).map(presetTile)
        : unique((sections.find((s) => s.id === pick)?.items ?? []).filter(fits))
            .slice(0, 10)
            .map(addonTile);
  const chips: [string, string][] = [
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
                <div className="by">{`by ${c.by}`}</div>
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

/** A suggestion: the Modrinth project it points at, when it applies, and the reason in plain words. */
interface Rule {
  slug: string;
  title: string;
  /** add-ons whose presence means the need is already covered (matched against installed names) */
  covered: RegExp;
  plugin: boolean;
  mod: boolean;
  /** null when it doesn't apply to this server right now */
  why: (f: Facts) => { head: string; body: string } | null;
}
interface Facts {
  name: string;
  memPct: number | null;
  running: boolean;
}
export const RULES: Rule[] = [
  {
    slug: 'spark',
    title: 'spark',
    covered: /\bspark\b/i,
    plugin: true,
    mod: true,
    why: (f) =>
      f.memPct != null && f.memPct >= 80
        ? {
            head: `${f.name} is using ${Math.round(f.memPct)} % of its memory`,
            body: 'spark is a profiler: it shows which add-on, chunk or entity is using the memory and the CPU, so you know what to fix before adding more.',
          }
        : null,
  },
  {
    slug: 'coreprotect',
    title: 'CoreProtect',
    covered: /coreprotect|prism|logblock|ledger/i,
    plugin: true,
    mod: false,
    why: (f) => ({
      head: `No block logger found on ${f.name}`,
      body: 'None of its add-ons is CoreProtect, Prism or LogBlock. CoreProtect logs every block placed, broken or taken from a chest, so you can see who did it and roll griefing back with one command.',
    }),
  },
  {
    slug: 'ledger',
    title: 'Ledger',
    covered: /ledger|coreprotect|prism/i,
    plugin: false,
    mod: true,
    why: (f) => ({
      head: `No block logger found on ${f.name}`,
      body: 'None of its mods is Ledger or CoreProtect. Ledger logs every block placed, broken or taken from a chest, so you can see who did it and roll griefing back.',
    }),
  },
  {
    slug: 'chunky',
    title: 'Chunky',
    covered: /chunky|chunk-?pregen/i,
    plugin: true,
    mod: true,
    why: (f) => ({
      head: `Pre-generate ${f.name}’s world`,
      body: 'Chunky isn’t installed. It generates the world ahead of time, at a quiet hour, so exploring players don’t make the server build new chunks while they play.',
    }),
  },
  {
    slug: 'geyser',
    title: 'Geyser',
    covered: /geyser/i,
    plugin: true,
    mod: false,
    why: (f) => ({
      head: `Let Bedrock players join ${f.name}`,
      body: 'Geyser isn’t installed. It lets Bedrock players (phones, Xbox, PlayStation, Switch) join this Java server and play in the same world.',
    }),
  },
];

/** The suggestions that apply: the rule fits the server's software, isn't covered, and has a reason now. */
export function spotlights(
  kind: 'plugin' | 'mod',
  installed: string[],
  f: Facts,
): { rule: Rule; head: string; body: string }[] {
  const out: { rule: Rule; head: string; body: string }[] = [];
  for (const rule of RULES) {
    if (!(kind === 'plugin' ? rule.plugin : rule.mod)) continue;
    if (installed.some((n) => rule.covered.test(n))) continue;
    const w = rule.why(f);
    if (w) out.push({ rule, ...w });
  }
  return out;
}

export function Spotlight({
  list,
  byId,
}: {
  list: ApiServer[];
  byId: Map<string, ResourceUsage | undefined>;
}) {
  const t = useMarketTarget();
  const target = t.target;
  const s = t.server;
  const kind = addonKind(target);
  const [i, setI] = useState(0);
  const [dir, setDir] = useState(1);
  const [install, setInstall] = useState<InstallItem | null>(null);
  const loaders = target ? (loadersFor(kind, target.software) ?? []) : [];
  const canLoad = !!target && loaders.length > 0;
  const installed = useQuery({
    queryKey: ['home', 'installed', s?.uuid_short, target?.instance ?? null],
    queryFn: async () => contentRows(await fetchInstalled(s?.uuid_short ?? '', target?.instance ?? null), []),
    enabled: !!s && canLoad,
    staleTime: MIN,
    retry: false,
  });
  const r = s ? byId.get(s.uuid) : undefined;
  const running = r?.state === 'running';
  const memPct =
    s && r && running && s.limits.memory > 0
      ? (r.memory_bytes / (s.limits.memory * 1024 * 1024)) * 100
      : null;
  const all =
    s && installed.data
      ? spotlights(
          kind,
          installed.data.map((x) => x.name),
          { name: s.name, memPct, running },
        )
      : [];
  const cur = all.length ? all[((i % all.length) + all.length) % all.length] : undefined;
  const hit = useQuery({
    queryKey: ['home', 'spotlight', cur?.rule.slug, kind, loaders.join(','), target?.version ?? ''],
    queryFn: async () => {
      const res = await searchCatalog('modrinth', {
        category: kind,
        q: cur?.rule.title ?? '',
        loaders,
        gameVersion: target?.version ?? undefined,
      });
      return res?.hits.find((h) => h.slug === cur?.rule.slug) ?? null;
    },
    enabled: !!cur,
    staleTime: 30 * MIN,
    retry: false,
  });
  if (!list.length || !s || !canLoad || installed.isError || (installed.data && !cur)) return null;
  if (installed.isPending || !cur) return null;
  const l = hit.data;
  const go = (d: number) => {
    setDir(d);
    setI((x) => x + d);
  };
  const sw = swLabel(target);
  const n = ((i % all.length) + all.length) % all.length;

  return (
    <section
      className="hx-card hx-spot"
      aria-label="Marketplace suggestion"
      style={{ ['--h' as string]: hueOf(cur.rule.title) } as CSSProperties}
    >
      <div key={`l-${cur.rule.slug}`} className={`l hx-swap${dir < 0 ? ' back' : ''}`} aria-live="polite">
        <div className="kick">{`Suggested for ${s.name}`}</div>
        <h3>{cur.head}</h3>
        <p className="why">{cur.body}</p>
        <div className="row">
          {l && !l.external ? (
            <button
              type="button"
              className="hx-btn sm pri"
              aria-label={`Install ${l.title} on ${s.name}`}
              onClick={() => setInstall(toInstall(l, kind))}
            >
              {`Install ${l.title}`}
            </button>
          ) : hit.isPending ? (
            <button type="button" className="hx-btn sm pri" disabled>
              <span className="hx-spin" aria-hidden="true" />
              {`Install ${cur.rule.title}`}
            </button>
          ) : (
            <Link className="hx-btn sm" to="/market" search={{ category: kind, q: cur.rule.title } as never}>
              {`Find ${cur.rule.title}`}
            </Link>
          )}
          {all.length > 1 ? (
            <>
              <span className="dots" aria-hidden="true">
                {all.map((x, k) => (
                  <b key={x.rule.slug} className={k === n ? 'on' : ''} />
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
      <div key={`r-${cur.rule.slug}`} className={`r hx-swap${dir < 0 ? ' back' : ''}`}>
        <div className="who">
          <Pic
            src={l ? httpsOnly(l.icon_url) : null}
            name={cur.rule.title}
            glyph={kind === 'mod' ? 'box' : 'plug'}
            size={56}
          />
          <div>
            <div className="t">{l?.title ?? cur.rule.title}</div>
            {l ? <div className="by">{`by ${l.author}`}</div> : null}
          </div>
        </div>
        {l ? <p className="about">{l.description}</p> : null}
        <dl>
          {l ? (
            <>
              <dt>Downloads</dt>
              <dd>{compactNumber(l.downloads)}</dd>
            </>
          ) : null}
          {sw ? (
            <>
              <dt>Works with</dt>
              <dd>
                <span className={`hx-badge ${l ? 'green' : 'sec'}`}>{sw}</span>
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
