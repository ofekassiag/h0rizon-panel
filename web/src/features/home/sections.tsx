// Home › Updates and Picked for your servers (design system HomeOverview: `.hm-sec` + `.igrp .irow.sm`, and
// `.hm-pick` of `.gc` cards). Updates come from the extension's installed view per server (as the Content page),
// grouped by item across servers; "Update" opens that server's Content page, where updating runs with its restart
// prompt. Picks: an add-on for the marketplace target's software (Install opens InstallDialog right here), a server
// preset and a modpack, each with its compatibility line.
import type { ApiServer } from '@h0/core/api/types';
import { contentRows } from '@h0/core/content';
import { compactNumber, getHome, httpsOnly, type Listing } from '@h0/core/marketCatalog';
import { hueOf, loadersFor, quickCompat, softwareName } from '@h0/core/marketCompat';
import { listPresets, type PresetCard } from '@h0/core/marketPresets';
import { instanceRoot, isMultiInstance } from '@h0/core/minecraft/gameRoot';
import { can } from '@h0/core/permissions';
import { Button, Icon, type IconName } from '@h0/ds';
import { useQueries, useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { fetchInstalled } from '@/features/content/api';
import { InstallDialog, type InstallItem } from '@/features/market/InstallDialog';
import { useMarketTarget } from '@/features/market/target';
import { readText } from '@/features/server/queries';

interface Upd {
  key: string;
  name: string;
  from: string | null;
  to: string;
  kind: string;
  servers: ApiServer[];
}

/** Every server's waiting updates, one row per item and version (at most 10 servers are checked). */
export function useFleetUpdates(list: ApiServer[]) {
  const mine = list.filter((s) => can(s, 'files.read') && !s.is_suspended).slice(0, 10);
  const res = useQueries({
    queries: mine.map((s) => ({
      queryKey: ['home', 'updates', s.uuid_short],
      queryFn: async () => {
        let target: string | null = null;
        if (isMultiInstance(s)) {
          const root = instanceRoot(await readText(s.uuid_short, '/.h0/active'));
          target = root ? (root.split('/').pop() ?? null) : null;
        }
        return contentRows(await fetchInstalled(s.uuid_short, target), []).filter((r) => r.update);
      },
      staleTime: 10 * 60_000,
      retry: false,
    })),
  });
  const by = new Map<string, Upd>();
  res.forEach((r, i) => {
    const s = mine[i];
    if (!s) return;
    for (const row of r.data ?? []) {
      const key = `${row.name}→${row.update}`;
      const u = by.get(key) ?? {
        key,
        name: row.name,
        from: row.version,
        to: row.update ?? '',
        kind: row.category,
        servers: [],
      };
      u.servers.push(s);
      by.set(key, u);
    }
  });
  return [...by.values()];
}

const KIND: Record<string, string> = { plugin: 'Plugin', mod: 'Mod', datapack: 'Datapack' };

export function UpdatesSection({ list }: { list: ApiServer[] }) {
  const ups = useFleetUpdates(list);
  if (!ups.length) return null;
  const first = ups[0]?.servers[0];
  return (
    <section aria-label="Updates">
      <div className="hm-sec">
        <h3 className="h0-h3">Updates</h3>
        <span className="hint">{ups.length} ready</span>
        <span className="grow" />
        {first && ups.every((u) => u.servers.length === 1 && u.servers[0]?.uuid === first.uuid) ? (
          <Link className="pbtn ol" to="/servers/$id/content" params={{ id: first.uuid_short }}>
            Update all
          </Link>
        ) : null}
      </div>
      <div className="igrp">
        {ups.slice(0, 6).map((u) => (
          <div key={u.key} className="irow sm">
            <span className="irow-m" style={{ background: `hsl(${hueOf(u.name)} 55% 55%/.22)` }}>
              <Icon name="plug" size={16} />
            </span>
            <span className="irow-c">
              <b>
                {u.name} {u.from ? `${u.from} → ` : '→ '}
                {u.to}
              </b>
              <small>
                {KIND[u.kind] ?? 'Add-on'} · {u.servers.map((s) => s.name).join(', ')}
              </small>
            </span>
            <span className="irow-a">
              <Link
                className="pbtn ol"
                to="/servers/$id/content"
                params={{ id: u.servers[0]?.uuid_short ?? '' }}
                aria-label={`Update ${u.name}`}
              >
                Update
              </Link>
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

type Pick =
  | { kind: 'addon'; l: Listing; category: 'plugin' | 'mod' }
  | { kind: 'preset'; p: PresetCard }
  | { kind: 'modpack'; l: Listing };

const MOD_TAGS = ['fabric', 'quilt', 'forge', 'neoforge'];

/** Picked for your servers: an add-on that fits the marketplace target (Install, in place), a server preset and a
 *  modpack (DS HomeOverview `.hm-pick`), each with its compatibility line. */
export function PickedSection({ list }: { list: ApiServer[] }) {
  const nav = useNavigate();
  const t = useMarketTarget();
  const target = t.target;
  const [install, setInstall] = useState<InstallItem | null>(null);
  const category: 'plugin' | 'mod' = target && loadersFor('mod', target.software)?.length ? 'mod' : 'plugin';
  const on = list.length > 0;
  const home = useQuery({
    queryKey: ['market', 'home', category],
    queryFn: () => getHome(category),
    staleTime: 5 * 60_000,
    retry: false,
    enabled: on,
  });
  const packs = useQuery({
    queryKey: ['market', 'home', 'modpack'],
    queryFn: () => getHome('modpack'),
    staleTime: 5 * 60_000,
    retry: false,
    enabled: on,
  });
  const presets = useQuery({
    queryKey: ['market', 'presets', 'list', ''],
    queryFn: () => listPresets({ sort: 'popular' }),
    staleTime: 5 * 60_000,
    retry: false,
    enabled: on,
  });
  const addons = (home.data ?? [])
    .flatMap((x) => x.items)
    .filter((l, k, all) => all.findIndex((y) => y.project_id === l.project_id) === k)
    .filter((l) => quickCompat(l, category, target).tone !== 'no');
  const preset = (presets.data?.presets ?? []).find((p) => p.kind === 'preset');
  const pack = (packs.data ?? []).flatMap((x) => x.items)[0];
  const picks: Pick[] = [];
  if (addons[0]) picks.push({ kind: 'addon', l: addons[0], category });
  if (preset) picks.push({ kind: 'preset', p: preset });
  if (pack) picks.push({ kind: 'modpack', l: pack });
  for (const l of addons.slice(1)) if (picks.length < 3) picks.push({ kind: 'addon', l, category });
  if (!picks.length) return null;

  const sw = target?.software
    ? `${softwareName(target.software)}${target.version ? ` ${target.version}` : ''}`
    : '';
  const instanced = !!target && t.targets.some((x) => x.instance);
  const openPreset = (p: PresetCard) =>
    instanced && target
      ? void nav({
          to: '/servers/$id/instances',
          params: { id: target.server },
          search: { preset: p.slug } as never,
        })
      : void nav({ to: '/market', search: { category: 'preset' } as never });
  const item = (l: Listing, c: string) => ({
    to: '/market/$provider/$id' as const,
    params: { provider: l.provider ?? 'modrinth', id: l.slug || l.project_id },
    search: { category: c } as never,
  });

  const card = (x: Pick) => {
    if (x.kind === 'addon') {
      const v = quickCompat(x.l, x.category, target);
      return {
        key: `a-${x.l.project_id}`,
        name: x.l.title,
        by: x.l.author,
        about: x.l.description,
        icon: httpsOnly(x.l.icon_url),
        typ: x.category === 'mod' ? 'Mod' : 'Plugin',
        glyph: (x.category === 'mod' ? 'box' : 'plug') as IconName,
        cmp: v,
        downloads: x.l.downloads,
        button:
          v.action === 'install' && t.server ? (
            <Button
              variant="accent"
              aria-label={`Install ${x.l.title}`}
              onClick={() =>
                setInstall({
                  provider: (x.l.provider ?? 'modrinth') as InstallItem['provider'],
                  project_id: x.l.project_id,
                  title: x.l.title,
                  category: x.category,
                  author: x.l.author,
                  downloads: x.l.downloads,
                  icon: httpsOnly(x.l.icon_url),
                })
              }
            >
              Install
            </Button>
          ) : (
            <Link className="pbtn ol" {...item(x.l, x.category)} aria-label={`View ${x.l.title}`}>
              View
            </Link>
          ),
      };
    }
    if (x.kind === 'preset') {
      const same = target?.software === x.p.software && target?.version === x.p.version;
      const name = `${softwareName(x.p.software)} ${x.p.version}`;
      return {
        key: `p-${x.p.id}`,
        name: x.p.name,
        by: x.p.publisher.name,
        about: x.p.summary || x.p.tags.slice(0, 3).join(' · '),
        icon: null,
        typ: 'Preset',
        glyph: 'layers' as IconName,
        cmp: { tone: same ? 'ok' : 'wn', text: same ? `Works on ${x.p.version}` : `New ${name} instance` },
        downloads: x.p.downloads,
        button: (
          <Button variant="outline" aria-label={`View ${x.p.name}`} onClick={() => openPreset(x.p)}>
            View
          </Button>
        ),
      };
    }
    const loader = (x.l.categories ?? []).find((c) => MOD_TAGS.includes(c));
    return {
      key: `m-${x.l.project_id}`,
      name: x.l.title,
      by: x.l.author,
      about: x.l.description,
      icon: httpsOnly(x.l.icon_url),
      typ: 'Modpack',
      glyph: 'box' as IconName,
      cmp: {
        tone: 'ok',
        text: loader ? `New ${softwareName(loader)} instance` : 'Installs as a new instance',
      },
      downloads: x.l.downloads,
      button: (
        <Link className="pbtn ol" {...item(x.l, 'modpack')} aria-label={`Set up ${x.l.title}`}>
          Set up
        </Link>
      ),
    };
  };

  return (
    <section aria-label="Picked for your servers">
      <div className="hm-sec">
        <h3 className="h0-h3">Picked for your servers</h3>
        <span className="hint">{sw ? `Works on ${sw}` : 'Popular on the marketplace'}</span>
        <span className="grow" />
        <Link to="/market">Marketplace</Link>
      </div>
      <div className="hm-pick">
        {picks
          .slice(0, 3)
          .map(card)
          .map((c) => (
            <article className="gc" key={c.key}>
              <span className="cov" style={{ ['--h' as string]: hueOf(c.name) }}>
                {c.icon ? (
                  <img
                    src={c.icon}
                    alt=""
                    loading="lazy"
                    width={56}
                    height={56}
                    style={{ borderRadius: 12 }}
                  />
                ) : (
                  <Icon name={c.glyph} size={26} />
                )}
                <span className="typ">{c.typ}</span>
              </span>
              <div className="gc-b">
                <b>{c.name}</b>
                <span className="by">by {c.by}</span>
                <p>{c.about}</p>
                <span className={`cmp ${c.cmp.tone}`}>
                  <Icon name={c.cmp.tone === 'ok' ? 'check' : 'help'} size={13} />
                  {c.cmp.text}
                </span>
                <div className="gc-f">
                  <span className="dl">
                    <Icon name="download" size={12} />
                    {compactNumber(c.downloads)}
                  </span>
                  <span className="grow" />
                  {c.button}
                </div>
              </div>
            </article>
          ))}
      </div>
      <InstallDialog item={install} onClose={() => setInstall(null)} />
    </section>
  );
}
