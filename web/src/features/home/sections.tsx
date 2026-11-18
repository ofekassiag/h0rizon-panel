// Home › Updates and Picked for your servers (design system HomeOverview: `.hm-sec` + `.igrp .irow.sm`, and
// `.hm-pick` of `.gc` cards). Updates come from the extension's installed view per server (as the Content page),
// grouped by item across servers; "Update" opens that server's Content page, where updating runs with its restart
// prompt. Picks are the first marketplace home shelf for the first server's software.
import type { ApiServer } from '@h0/core/api/types';
import { contentRows } from '@h0/core/content';
import { compactNumber, getHome, httpsOnly } from '@h0/core/marketCatalog';
import { hueOf } from '@h0/core/marketCompat';
import { instanceRoot, isMultiInstance } from '@h0/core/minecraft/gameRoot';
import { can } from '@h0/core/permissions';
import { Icon } from '@h0/ds';
import { useQueries, useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { fetchInstalled } from '@/features/content/api';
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

export function PickedSection({ list }: { list: ApiServer[] }) {
  const home = useQuery({
    queryKey: ['market', 'home', 'plugin'],
    queryFn: () => getHome('plugin'),
    staleTime: 5 * 60_000,
    retry: false,
    enabled: list.length > 0,
  });
  const items = (home.data ?? []).find((x) => x.items.length)?.items.slice(0, 3) ?? [];
  if (!items.length) return null;
  return (
    <section aria-label="Picked for your servers">
      <div className="hm-sec">
        <h3 className="h0-h3">Picked for your servers</h3>
        <span className="hint">Popular plugins</span>
        <span className="grow" />
        <Link to="/market">Marketplace</Link>
      </div>
      <div className="hm-pick">
        {items.map((l) => (
          <article className="gc" key={l.project_id}>
            <span className="cov" style={{ ['--h' as string]: hueOf(l.title) }}>
              {httpsOnly(l.icon_url) ? (
                <img
                  src={httpsOnly(l.icon_url) ?? ''}
                  alt=""
                  loading="lazy"
                  width={56}
                  height={56}
                  style={{ borderRadius: 12 }}
                />
              ) : (
                <Icon name="plug" size={26} />
              )}
              <span className="typ">Plugin</span>
            </span>
            <div className="gc-b">
              <b>{l.title}</b>
              <span className="by">by {l.author}</span>
              <p>{l.description}</p>
              <div className="gc-f">
                <span className="dl">
                  <Icon name="download" size={12} />
                  {compactNumber(l.downloads)}
                </span>
                <span className="grow" />
                <Link
                  className="pbtn ol"
                  to="/market/$provider/$id"
                  params={{ provider: l.provider ?? 'modrinth', id: l.slug || l.project_id }}
                  search={{ category: 'plugin' } as never}
                  aria-label={`View ${l.title}`}
                >
                  View
                </Link>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
