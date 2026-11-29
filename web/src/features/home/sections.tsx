// Home › Updates, in the "Coded" prototype's card. Updates come from the extension's installed view per server (as
// the Content page), grouped by item across servers; "Update" opens that server's Content page, where updating runs
// with its restart prompt. (Picked for your servers left Home with the prototype, owner 2026-11-29.)
import type { ApiServer } from '@h0/core/api/types';
import { contentRows } from '@h0/core/content';
import { instanceRoot, isMultiInstance } from '@h0/core/minecraft/gameRoot';
import { can } from '@h0/core/permissions';
import { Icon } from '@h0/ds';
import { useQueries } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { fetchInstalled } from '@/features/content/api';
import { readText } from '@/features/server/queries';
import { Card } from './HomeCard';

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
    <Card
      label="Updates"
      title={
        <>
          Updates <span className="n">{ups.length} ready</span>
        </>
      }
      action={
        first && ups.every((u) => u.servers.length === 1 && u.servers[0]?.uuid === first.uuid) ? (
          <Link className="hx-btn sm" to="/servers/$id/content" params={{ id: first.uuid_short }}>
            Update all
          </Link>
        ) : null
      }
    >
      <div className="hx-items">
        {ups.slice(0, 6).map((u) => (
          <div key={u.key} className="hx-item">
            <span className="hx-ic violet" aria-hidden="true">
              <Icon name="plug" size={16} />
            </span>
            <span className="grow">
              <div>
                <span className="t">{u.name}</span>{' '}
                <span className="num" style={{ color: 'var(--mute)' }}>
                  {u.from ? `${u.from} → ` : '→ '}
                  {u.to}
                </span>
              </div>
              <small>
                {KIND[u.kind] ?? 'Add-on'} · {u.servers.map((s) => s.name).join(', ')}
              </small>
            </span>
            <Link
              className="hx-btn sm"
              to="/servers/$id/content"
              params={{ id: u.servers[0]?.uuid_short ?? '' }}
              aria-label={`Update ${u.name}`}
            >
              Update
            </Link>
          </div>
        ))}
      </div>
    </Card>
  );
}
