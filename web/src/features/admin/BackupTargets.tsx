// Admin › Backups: where backups are stored (Calagopus "backup configurations"). T1 list with per-target stats and a
// row menu (Edit, Duplicate, Delete), and a T2 page per target (Backups, Used by). New / Edit is TargetDialog
// (BackupTargetEdit.tsx). The responses carry each target's storage settings (`backup_configs`), which hold
// credentials: they are only ever passed back to the API, never rendered.
// Core routes [Verified: openapi 1.2.9]: GET/POST /api/admin/backup-configurations, GET/PATCH/DELETE
// …/{backup_configuration}, POST …/duplicate {name}, GET …/stats, …/backups (+ POST delete-failed,
// retry-failed-deletions), …/nodes, …/locations, …/servers.
import { api, unwrap } from '@h0/core/api/client';
import { bytes } from '@h0/core/format';
import { canAdmin } from '@h0/core/permissions';
import { ago } from '@h0/core/time';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  Field,
  Icon,
  IconButton,
  Input,
  Menu,
  RichDialog,
  Skeleton,
  TabPanel,
  Tabs,
  toast,
} from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { useState } from 'react';
import { all } from './api';
import { DISK, TargetDialog, type TargetFull } from './BackupTargetEdit';

type Target = TargetFull & { description?: string | null };
interface Period {
  total: number;
  successful: number;
  successful_bytes: number;
  failed: number;
}
const KEY = ['admin', 'backup-configurations'];
const path = (id: string) => ({ params: { path: { backup_configuration: id } } });

function useStats(id: string) {
  return useQuery({
    queryKey: [...KEY, id, 'stats'],
    queryFn: () =>
      unwrap(
        api.GET('/api/admin/backup-configurations/{backup_configuration}/stats', path(id) as never),
      ).then((d) => d as { month: Period; all_time: Period }),
    retry: false,
    staleTime: 60_000,
  });
}

function Stats({ id }: { id: string }) {
  const q = useStats(id);
  const m = q.data?.month;
  const a = q.data?.all_time;
  return (
    <>
      <span className="x">
        {m ? (
          <span className="chip">
            <span
              className={`dot ${m.failed > m.total / 10 ? 'error' : m.failed ? 'starting' : m.total ? 'running' : ''}`}
            />
            {m.total ? `${m.successful} of ${m.total}` : 'None'}
          </span>
        ) : (
          '—'
        )}
      </span>
      <span className="x">{a ? bytes(a.successful_bytes, 1) : '—'}</span>
    </>
  );
}

/** Duplicate (asks for the new name) and Delete, shared by the list and the target page. */
function useTargetActions() {
  const qc = useQueryClient();
  const nav = useNavigate();
  const [dup, setDup] = useState<Target | null>(null);
  const [drop, setDrop] = useState<Target | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (f: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await f();
      toast({ title: ok, tone: 'ok' });
      setDup(null);
      setDrop(null);
      await qc.invalidateQueries({ queryKey: KEY });
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const dialogs = (
    <>
      <RichDialog
        open={!!dup}
        onOpenChange={(o) => !o && setDup(null)}
        size="sm"
        icon="copy"
        iconTone="neutral"
        title={`Duplicate ${dup?.name ?? ''}`}
        description="A copy with the same storage settings, credentials included."
        footer={
          <>
            <Button variant="outline" size="lg" onClick={() => setDup(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="lg"
              busy={busy}
              disabled={!name.trim()}
              onClick={() =>
                dup &&
                void run(
                  () =>
                    unwrap(
                      api.POST('/api/admin/backup-configurations/{backup_configuration}/duplicate', {
                        ...path(dup.uuid),
                        body: { name: name.trim() },
                      } as never),
                    ),
                  `${name.trim()} added`,
                )
              }
            >
              Duplicate
            </Button>
          </>
        }
      >
        <Field label="Name of the copy">
          {({ id }) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
      </RichDialog>
      <ConfirmDialog
        open={!!drop}
        onOpenChange={(o) => !o && setDrop(null)}
        tone="bad"
        title={`Delete ${drop?.name ?? ''}?`}
        description="Servers, nodes and locations using it fall back to their next target. Backups already stored there stay where they are."
        typeToConfirm={drop?.name}
        confirmLabel="Delete target"
        busy={busy}
        onConfirm={() =>
          drop &&
          void run(async () => {
            await unwrap(
              api.DELETE('/api/admin/backup-configurations/{backup_configuration}', path(drop.uuid) as never),
            );
            await nav({ to: '/manage/backups' });
          }, `${drop.name} deleted`)
        }
      />
    </>
  );
  return {
    dialogs,
    duplicate: (t: Target) => {
      setName(`${t.name} (copy)`);
      setDup(t);
    },
    remove: setDrop,
  };
}

export function BackupTargets() {
  const may = canAdmin('backup-configurations.create');
  const q = useQuery({
    queryKey: KEY,
    queryFn: () => all<Target>('/api/admin/backup-configurations', 'backup_configurations'),
  });
  const [edit, setEdit] = useState<Target | 'new' | null>(null);
  const acts = useTargetActions();
  const nav = useNavigate();
  return (
    <div className="adm2">
      <nav className="crumb" aria-label="Breadcrumb">
        <span>Manage</span>
        <Icon name="chevr" size={14} />
        <span>Backups</span>
      </nav>
      <div className="scr-h">
        <div className="grow">
          <h2>
            Backups <small>{q.data?.length ?? ''}</small>
          </h2>
          <p>Where server backups are stored, and how the last 30 days went.</p>
        </div>
        {may ? (
          <Button variant="primary" icon="plus" onClick={() => setEdit('new')}>
            New target
          </Button>
        ) : null}
      </div>
      <div
        className="acard atb"
        style={{ ['--cols' as string]: '28px minmax(0,1.6fr) minmax(0,1fr) 140px 130px 100px 44px' }}
      >
        <div className="r h">
          <span />
          <span>Target</span>
          <span className="x">Storage</span>
          <span className="x">Last 30 days</span>
          <span className="x">Stored</span>
          <span className="x" />
          <span />
        </div>
        {q.isPending ? (
          <Skeleton w="100%" h={100} />
        ) : q.isError ? (
          <div className="erow">
            <b>Backup targets aren’t available</b>
            {(q.error as Error).message}
          </div>
        ) : q.data.length ? (
          q.data.map((t) => (
            <div className="r" key={t.uuid}>
              <span className="tile h0-tile28" style={{ background: 'var(--w2)' }}>
                <Icon name="archive" size={14} />
              </span>
              <span className="nm">
                <Link to="/manage/backups/$id" params={{ id: t.uuid }}>
                  <b>{t.name}</b>
                </Link>
                <small>{t.description || (t.shared ? 'Reachable from every node' : 'Per node')}</small>
              </span>
              <span className="x">{DISK[t.backup_disk] ?? t.backup_disk}</span>
              <Stats id={t.uuid} />
              <span className="x">
                {t.maintenance_enabled ? (
                  <span className="atag">
                    <Icon name="lock" size={12} />
                    Paused
                  </span>
                ) : null}
              </span>
              <span className="acts">
                <Menu
                  trigger={<IconButton icon="dots" label={`Actions for ${t.name}`} />}
                  items={[
                    {
                      label: 'Open',
                      icon: 'out',
                      onSelect: () => void nav({ to: '/manage/backups/$id', params: { id: t.uuid } }),
                    },
                    ...(canAdmin('backup-configurations.update')
                      ? [{ label: 'Edit…', icon: 'edit' as const, onSelect: () => setEdit(t) }]
                      : []),
                    ...(may
                      ? [{ label: 'Duplicate…', icon: 'copy' as const, onSelect: () => acts.duplicate(t) }]
                      : []),
                    ...(canAdmin('backup-configurations.delete')
                      ? [
                          {
                            label: 'Delete…',
                            icon: 'trash' as const,
                            danger: true,
                            onSelect: () => acts.remove(t),
                          },
                        ]
                      : []),
                  ]}
                />
              </span>
            </div>
          ))
        ) : (
          <EmptyState icon="archive" title="No backup targets">
            Servers can’t make backups until a node, its location or the panel has one.
          </EmptyState>
        )}
      </div>
      <span className="hint">“Last 30 days” counts successful backups out of all that ran.</span>
      <TargetDialog
        key={edit === 'new' ? 'new' : (edit?.uuid ?? 'none')}
        target={edit === 'new' ? null : edit}
        open={!!edit}
        onOpenChange={(o) => !o && setEdit(null)}
      />
      {acts.dialogs}
    </div>
  );
}

interface Backup {
  uuid: string;
  name: string;
  bytes: number;
  is_successful: boolean;
  completed?: string | null;
  created: string;
  node?: { name: string } | null;
  server?: { name: string; uuid: string } | null;
}

export function BackupTargetDetail() {
  const { id } = useParams({ strict: false }) as { id: string };
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: [...KEY, id],
    queryFn: () =>
      unwrap(api.GET('/api/admin/backup-configurations/{backup_configuration}', path(id) as never)).then(
        (d) => (d as { backup_configuration: Target }).backup_configuration,
      ),
    retry: false,
  });
  const stats = useStats(id);
  const [tab, setTab] = useState<'backups' | 'used'>('backups');
  const [edit, setEdit] = useState(false);
  const acts = useTargetActions();
  const backups = useQuery({
    queryKey: [...KEY, id, 'backups'],
    queryFn: () =>
      unwrap(
        api.GET('/api/admin/backup-configurations/{backup_configuration}/backups', {
          params: { path: { backup_configuration: id }, query: { page: 1, per_page: 100 } },
        } as never),
      ).then(
        (d) =>
          d as unknown as {
            backups: { total: number; data: Backup[] };
            failed: number;
            failed_deletions: number;
          },
      ),
  });
  const used = useQuery({
    queryKey: [...KEY, id, 'used'],
    enabled: tab === 'used',
    queryFn: async () => {
      const [nodes, locations, servers] = await Promise.all([
        all<{ uuid: string; name: string }>(`/api/admin/backup-configurations/${id}/nodes`, 'nodes'),
        all<{ uuid: string; name: string }>(`/api/admin/backup-configurations/${id}/locations`, 'locations'),
        all<{ uuid: string; name: string; uuid_short: string }>(
          `/api/admin/backup-configurations/${id}/servers`,
          'servers',
        ),
      ]);
      return { nodes, locations, servers };
    },
  });
  const [busy, setBusy] = useState(false);
  const tidy = async (what: 'delete-failed' | 'retry-failed-deletions') => {
    setBusy(true);
    try {
      await unwrap(
        api.POST(
          `/api/admin/backup-configurations/{backup_configuration}/backups/${what}` as never,
          path(id) as never,
        ),
      );
      toast({
        title: what === 'delete-failed' ? 'Failed backups deleted' : 'Deleting them again',
        tone: 'ok',
      });
      await qc.invalidateQueries({ queryKey: [...KEY, id, 'backups'] });
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  if (q.isError)
    return (
      <div className="adm2">
        <EmptyState icon="x" title="This backup target couldn’t be loaded">
          {(q.error as Error).message}
        </EmptyState>
      </div>
    );
  const t = q.data;
  if (!t)
    return (
      <div className="adm2" aria-busy="true">
        <Skeleton w={240} h={28} />
        <Skeleton w="100%" h={240} />
      </div>
    );
  const m = stats.data?.month;
  const list = backups.data?.backups.data ?? [];
  return (
    <div className="adm2">
      <nav className="crumb" aria-label="Breadcrumb">
        <Link className="cr" to="/manage/backups">
          Backups
        </Link>
        <Icon name="chevr" size={14} />
        <span>{t.name}</span>
      </nav>
      <div className="ahd">
        <span className="tile" style={{ width: 48, height: 48, borderRadius: 12, background: 'var(--w2)' }}>
          <Icon name="archive" size={20} />
        </span>
        <div className="grow">
          <h2>
            {t.name}
            {t.maintenance_enabled ? <span className="atag">Paused</span> : null}
          </h2>
          <div className="meta">
            <span>{DISK[t.backup_disk] ?? t.backup_disk}</span>
            <span>{t.shared ? 'Reachable from every node' : 'Per node'}</span>
          </div>
        </div>
        <div className="acts">
          {canAdmin('backup-configurations.update') ? (
            <Button variant="outline" icon="edit" onClick={() => setEdit(true)}>
              Edit
            </Button>
          ) : null}
          <Menu
            trigger={<IconButton icon="dots" label="More actions" />}
            items={[
              { label: 'Duplicate…', icon: 'copy', onSelect: () => acts.duplicate(t) },
              { label: 'Delete…', icon: 'trash', danger: true, onSelect: () => acts.remove(t) },
            ]}
          />
        </div>
      </div>
      <div className="astrip">
        <div>
          <small>Last 30 days</small>
          <b>{m ? `${m.successful} of ${m.total}` : '—'}</b>
        </div>
        <div>
          <small>Failed this month</small>
          <b>{m?.failed ?? '—'}</b>
        </div>
        <div>
          <small>Stored</small>
          <b>{stats.data ? bytes(stats.data.all_time.successful_bytes, 1) : '—'}</b>
        </div>
        <div>
          <small>Backups</small>
          <b>{backups.data?.backups.total ?? '—'}</b>
        </div>
      </div>
      <Tabs
        label="Target sections"
        value={tab}
        onChange={setTab}
        items={[
          { value: 'backups', label: 'Backups' },
          { value: 'used', label: 'Used by' },
        ]}
      >
        <TabPanel value="backups">
          <div
            className="acard atb"
            style={{ ['--cols' as string]: '28px minmax(0,1.4fr) minmax(0,1fr) 110px 110px 120px' }}
          >
            <div className="r h">
              <span />
              <span>Backup</span>
              <span>Server</span>
              <span className="x">State</span>
              <span className="x">Size</span>
              <span className="x">Made</span>
            </div>
            {backups.isPending ? (
              <Skeleton w="100%" h={80} />
            ) : backups.isError ? (
              <div className="erow">
                <b>Backups aren’t available</b>
                {(backups.error as Error).message}
              </div>
            ) : list.length ? (
              list.map((b) => (
                <div className="r" key={b.uuid}>
                  <span className="tile h0-tile28" style={{ background: 'var(--w2)' }}>
                    <Icon name="archive" size={14} />
                  </span>
                  <span className="nm">
                    <b>{b.name}</b>
                    <small>{b.node?.name ?? ''}</small>
                  </span>
                  <span>{b.server?.name ?? <span className="mute">Detached</span>}</span>
                  <span className="x">
                    <span className="chip">
                      <span
                        className={`dot ${!b.completed ? 'starting' : b.is_successful ? 'running' : 'error'}`}
                      />
                      {!b.completed ? 'Running' : b.is_successful ? 'Done' : 'Failed'}
                    </span>
                  </span>
                  <span className="x">{b.is_successful ? bytes(b.bytes, 1) : '—'}</span>
                  <span className="x">{ago(b.created)}</span>
                </div>
              ))
            ) : (
              <EmptyState icon="archive" title="No backups here yet" />
            )}
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 12, alignItems: 'center' }}>
            <span className="hint grow">
              {backups.data?.failed ? `${backups.data.failed} failed` : 'None failed'}
              {backups.data?.failed_deletions
                ? ` · ${backups.data.failed_deletions} couldn’t be deleted`
                : ''}
            </span>
            {backups.data?.failed ? (
              <Button variant="outline" size="sm" busy={busy} onClick={() => void tidy('delete-failed')}>
                Delete failed backups
              </Button>
            ) : null}
            {backups.data?.failed_deletions ? (
              <Button
                variant="outline"
                size="sm"
                busy={busy}
                onClick={() => void tidy('retry-failed-deletions')}
              >
                Retry deletions
              </Button>
            ) : null}
          </div>
        </TabPanel>
        <TabPanel value="used">
          {used.isPending ? (
            <Skeleton w="100%" h={120} />
          ) : used.isError ? (
            <div className="erow">
              <b>Couldn’t load what uses it</b>
              {(used.error as Error).message}
            </div>
          ) : (
            <div className="ag3">
              {(
                [
                  [
                    'Nodes',
                    used.data.nodes.map((n) => ({
                      key: n.uuid,
                      name: n.name,
                      to: `/manage/nodes/${n.uuid}`,
                    })),
                  ],
                  [
                    'Locations',
                    used.data.locations.map((l) => ({ key: l.uuid, name: l.name, to: '/manage/locations' })),
                  ],
                  [
                    'Servers',
                    used.data.servers.map((s) => ({
                      key: s.uuid,
                      name: s.name,
                      to: `/manage/servers/${s.uuid}`,
                    })),
                  ],
                ] as const
              ).map(([title, rows]) => (
                <div className="acard" key={title}>
                  <div className="acard-h">
                    <div className="grow">
                      <h3>{title}</h3>
                      <small>{rows.length ? `${rows.length} use it` : 'None'}</small>
                    </div>
                  </div>
                  {rows.map((r) => (
                    <div className="frow" key={r.key}>
                      <Link className="lnk" to={r.to as never}>
                        {r.name}
                      </Link>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </TabPanel>
      </Tabs>
      <TargetDialog key={`${t.uuid}-${edit}`} target={t} open={edit} onOpenChange={setEdit} />
      {acts.dialogs}
    </div>
  );
}
