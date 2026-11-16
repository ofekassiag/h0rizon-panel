// Admin › Software › Egg configurations, from the admin templates (D-031: T1 list, read only): rules that change how
// servers behave by egg, nest, node or location (allocations, custom startup, page order, firewall and private
// network), applied in order. Each row says in words which servers it applies to and what it changes. Editing the
// matcher tree and the sections stays in the classic admin.
// Route [Verified: openapi 1.2.9]: GET /api/admin/egg-configurations (AdminApiEggConfiguration, EggConfigurationMatcher).
import { EmptyState, Icon, Skeleton } from '@h0/ds';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { CLASSIC } from '@/app/handoff';
import { all } from './api';

export type Matcher =
  | { type: 'never' | 'all' }
  | { type: 'and' | 'or'; matchers: Matcher[] }
  | { type: 'not'; matcher: Matcher }
  | { type: 'eggs'; eggs: string[] }
  | { type: 'nests'; nests: string[] }
  | { type: 'nodes'; nodes: string[] }
  | { type: 'locations'; locations: string[] };

interface Config {
  uuid: string;
  name: string;
  description?: string | null;
  order: number;
  matcher: Matcher;
  config_allocations?: object | null;
  config_startup?: { allow_custom_startup_command: boolean } | null;
  config_routes?: object | null;
  config_features?: { firewall?: boolean | null; private_network?: boolean | null } | null;
}

const n = (k: number, one: string) => `${k} ${k === 1 ? one : `${one}s`}`;

/** The matcher tree in words: "All servers", "2 eggs", "1 node and not 1 location"… */
export function describeMatcher(m: Matcher): string {
  switch (m.type) {
    case 'all':
      return 'All servers';
    case 'never':
      return 'No servers';
    case 'eggs':
      return n(m.eggs.length, 'egg');
    case 'nests':
      return n(m.nests.length, 'nest');
    case 'nodes':
      return n(m.nodes.length, 'node');
    case 'locations':
      return n(m.locations.length, 'location');
    case 'not': {
      const inner = describeMatcher(m.matcher);
      return inner === 'All servers' ? 'No servers' : `Not ${inner[0]?.toLowerCase()}${inner.slice(1)}`;
    }
    case 'and':
    case 'or': {
      const parts = m.matchers.map(describeMatcher);
      if (!parts.length) return m.type === 'and' ? 'All servers' : 'No servers';
      const word = m.type === 'and' ? ' and ' : ' or ';
      return parts.map((p, i) => (i ? p[0]?.toLowerCase() + p.slice(1) : p)).join(word);
    }
  }
}

/** What a configuration changes, from the sections it sets. */
export function describeChanges(c: Config): string[] {
  const out: string[] = [];
  if (c.config_allocations) out.push('Ports');
  if (c.config_startup)
    out.push(
      c.config_startup.allow_custom_startup_command ? 'Custom startup allowed' : 'Custom startup blocked',
    );
  if (c.config_routes) out.push('Page order');
  const f = c.config_features;
  if (f?.firewall != null) out.push(f.firewall ? 'Firewall on' : 'Firewall off');
  if (f?.private_network != null) out.push(f.private_network ? 'Private network on' : 'Private network off');
  return out;
}

export function EggConfigList() {
  const q = useQuery({
    queryKey: ['admin', 'egg-configurations'],
    queryFn: () =>
      all<Config>('/api/admin/egg-configurations', 'egg_configurations').then((l) =>
        [...l].sort((a, b) => a.order - b.order),
      ),
  });
  return (
    <div className="adm2">
      <nav className="crumb" aria-label="Breadcrumb">
        <Link className="cr" to="/manage/eggs">
          Software
        </Link>
        <Icon name="chevr" size={14} />
        <span>Egg configurations</span>
      </nav>
      <div className="scr-h">
        <div className="grow">
          <h2>
            Egg configurations <small>{q.data?.length ?? ''}</small>
          </h2>
          <p>Rules that change how servers behave by egg, nest, node or location. Later rules win.</p>
        </div>
        <a className="pbtn ol" href={`${CLASSIC}/admin/egg-configurations`}>
          <Icon name="out" size={14} />
          Add or edit in classic admin
        </a>
      </div>
      <div
        className="acard atb"
        style={{ ['--cols' as string]: '28px minmax(0,1.3fr) minmax(0,1.1fr) minmax(0,1.4fr)' }}
      >
        <div className="r h">
          <span />
          <span>Configuration</span>
          <span className="x">Applies to</span>
          <span className="x">Changes</span>
        </div>
        {q.isPending ? (
          <Skeleton w="100%" h={100} />
        ) : q.isError ? (
          <div className="erow">
            <b>Egg configurations aren’t available</b>
            {(q.error as Error).message}
          </div>
        ) : q.data.length ? (
          q.data.map((c) => {
            const ch = describeChanges(c);
            return (
              <div className="r" key={c.uuid}>
                <span className="tile h0-tile28 mono" style={{ background: 'var(--w2)', fontSize: 12 }}>
                  {c.order}
                </span>
                <span className="nm">
                  <b>{c.name}</b>
                  <small>{c.description || `Order ${c.order}`}</small>
                </span>
                <span className="x">{describeMatcher(c.matcher)}</span>
                <span className="x">
                  {ch.length ? (
                    ch.map((t) => (
                      <span className="atag" key={t} style={{ marginRight: 6 }}>
                        {t}
                      </span>
                    ))
                  ) : (
                    <span className="mute">Nothing yet</span>
                  )}
                </span>
              </div>
            );
          })
        ) : (
          <EmptyState icon="spark" title="No egg configurations">
            Every server follows its egg as is. Add a rule in the classic admin to change that for some of
            them.
          </EmptyState>
        )}
      </div>
      <span className="hint">
        Rules apply from the lowest order number up, so a later rule overrides an earlier one.
      </span>
    </div>
  );
}
