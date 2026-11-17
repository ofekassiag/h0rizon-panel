// Admin › Software › Egg configurations, from the admin templates (D-031: T1 list + a Dialog): rules that change how
// servers behave by egg, nest, node or location (allocations, custom startup, page order, firewall and private
// network), applied in order. Each row says in words which servers it applies to and what it changes; New / Edit is
// EggConfigEdit.tsx (nested matchers, port deployment and page order stay in the classic admin); Delete.
// Routes [Verified: openapi 1.2.9]: GET/POST /api/admin/egg-configurations, PATCH/DELETE …/{egg_configuration}.
import { api, unwrap } from '@h0/core/api/client';
import { canAdmin } from '@h0/core/permissions';
import { Button, ConfirmDialog, EmptyState, Icon, IconButton, Menu, Skeleton, toast } from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { CLASSIC } from '@/app/handoff';
import { all } from './api';
import { DuplicateDialog, type DupTarget, dupSimple } from './Duplicate';
import { type EggConfig, EggConfigDialog } from './EggConfigEdit';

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
  const [dup, setDup] = useState<DupTarget | null>(null);
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['admin', 'egg-configurations'],
    queryFn: () =>
      all<Config>('/api/admin/egg-configurations', 'egg_configurations').then((l) =>
        [...l].sort((a, b) => a.order - b.order),
      ),
  });
  const [edit, setEdit] = useState<EggConfig | 'new' | null>(null);
  const [del, setDel] = useState<Config | null>(null);
  const [busy, setBusy] = useState(false);
  const remove = async () => {
    if (!del) return;
    setBusy(true);
    try {
      await unwrap(
        api.DELETE('/api/admin/egg-configurations/{egg_configuration}', {
          params: { path: { egg_configuration: del.uuid } },
        } as never),
      );
      toast({ title: `${del.name} deleted`, tone: 'ok' });
      setDel(null);
      await qc.invalidateQueries({ queryKey: ['admin', 'egg-configurations'] });
    } catch (e) {
      toast({ title: 'Couldn’t delete it', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="adm2">
      <DuplicateDialog key={dup?.url ?? 'none'} target={dup} onOpenChange={(o) => !o && setDup(null)} />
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
          Classic admin
        </a>
        {canAdmin('egg-configurations.create') ? (
          <Button variant="primary" icon="plus" onClick={() => setEdit('new')}>
            New configuration
          </Button>
        ) : null}
      </div>
      <div
        className="acard atb"
        style={{ ['--cols' as string]: '28px minmax(0,1.3fr) minmax(0,1.1fr) minmax(0,1.4fr) 32px' }}
      >
        <div className="r h">
          <span />
          <span>Configuration</span>
          <span className="x">Applies to</span>
          <span className="x">Changes</span>
          <span />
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
                <span className="acts">
                  {canAdmin('egg-configurations.update') || canAdmin('egg-configurations.delete') ? (
                    <Menu
                      trigger={<IconButton icon="dots" label={`Actions for ${c.name}`} />}
                      items={[
                        ...(canAdmin('egg-configurations.update')
                          ? [
                              {
                                label: 'Edit…',
                                icon: 'edit' as const,
                                onSelect: () => setEdit(c as EggConfig),
                              },
                            ]
                          : []),
                        ...(canAdmin('egg-configurations.create')
                          ? [
                              {
                                label: 'Duplicate…',
                                icon: 'copy' as const,
                                onSelect: () =>
                                  setDup(
                                    dupSimple('egg-configurations', c.uuid, c.name, [
                                      'admin',
                                      'egg-configurations',
                                    ]),
                                  ),
                              },
                            ]
                          : []),
                        ...(canAdmin('egg-configurations.delete')
                          ? [
                              { kind: 'separator' as const },
                              {
                                label: 'Delete…',
                                icon: 'trash' as const,
                                danger: true,
                                onSelect: () => setDel(c),
                              },
                            ]
                          : []),
                      ]}
                    />
                  ) : null}
                </span>
              </div>
            );
          })
        ) : (
          <EmptyState icon="spark" title="No egg configurations">
            Every server follows its egg as is. Add a rule to change that for some of them.
          </EmptyState>
        )}
      </div>
      <span className="hint">
        Rules apply from the lowest order number up, so a later rule overrides an earlier one.
      </span>
      <EggConfigDialog
        config={edit === 'new' ? null : edit}
        open={!!edit}
        onOpenChange={(o) => !o && setEdit(null)}
      />
      <ConfirmDialog
        open={!!del}
        onOpenChange={(o) => !o && setDel(null)}
        tone="bad"
        icon="trash"
        title={`Delete ${del?.name}?`}
        description="Servers it applied to fall back to the other rules and their egg."
        confirmLabel="Delete"
        busy={busy}
        onConfirm={() => void remove()}
      />
    </div>
  );
}
