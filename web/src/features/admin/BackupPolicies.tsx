// Admin › Backups › Policies (CLASSIC_PARITY item 13): Calagopus' system backup policies back up whole nodes,
// locations, servers or database agents on a schedule, to a backup target, with a retention. Each policy is a card,
// not a table row, because what matters is the story: when it runs (in words), what it keeps, what it covers and
// how the last run went (one segmented bar: done / failed / skipped / waiting / running). Run now and Stop act on the
// card; Runs opens the history in place; Covers is a dialog of nodes and locations to tick. New / Edit is a dialog.
// Core routes [Verified: openapi 1.2.9]: GET/POST /api/admin/system-backup-policies, GET …/latest-runs,
// PATCH/DELETE …/{p} {delete_backups}, POST …/{p}/trigger, GET …/{p}/runs, POST …/{p}/runs/{r}/cancel,
// GET/POST …/{p}/nodes {node_uuid}, DELETE …/{p}/nodes/{n}, GET/POST …/{p}/locations {location_uuid},
// DELETE …/{p}/locations/{l}; backup targets from /api/admin/backup-configurations.
import { api, unwrap } from '@h0/core/api/client';
import { canAdmin } from '@h0/core/permissions';
import { cronError, describeCron } from '@h0/core/schedules/model';
import { ago } from '@h0/core/time';
import {
  Button,
  CheckField,
  ConfirmDialog,
  EmptyState,
  Field,
  Icon,
  IconButton,
  Input,
  Menu,
  RichDialog,
  Select,
  Skeleton,
  Switch,
  toast,
} from '@h0/ds';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { adminKey, all } from './api';

type Retention = {
  count: number;
  days: number;
  daily: number;
  weekly: number;
  monthly: number;
  yearly: number;
};
interface Policy {
  uuid: string;
  backup_configuration?: { uuid: string; name: string } | null;
  name: string;
  description?: string | null;
  enabled: boolean;
  kind: 'server' | 'database_instance';
  cron: string;
  retention: Retention;
  parallelism: number;
  total_nodes: number;
  total_database_agent_hosts: number;
  total_locations: number;
  total_servers: number;
  total_backups: number;
}
export interface Run {
  uuid: string;
  manual: boolean;
  occurrence: string;
  total_targets: number;
  pending_targets: number;
  running_targets: number;
  successful_targets: number;
  failed_targets: number;
  skipped_targets: number;
  cancelled?: string | null;
  completed?: string | null;
  created: string;
}

const K = ['admin', 'backup-policies'] as const;
const fail = (title: string) => (e: unknown) =>
  toast({ title, description: (e as Error).message, tone: 'error' });
const PRESETS = [
  { label: 'Every night at 03:00', cron: '0 0 3 * * *' },
  { label: 'Every 6 hours', cron: '0 0 */6 * * *' },
  { label: 'Sundays at 04:00', cron: '0 0 4 * * 0' },
];

/** What a retention keeps, in words ("last 7 · 14 days · 4 weekly"). Zeros are left out. */
export function keepsWords(r: Retention): string {
  const parts = [
    r.count ? `last ${r.count}` : '',
    r.days ? `${r.days} days` : '',
    r.daily ? `${r.daily} daily` : '',
    r.weekly ? `${r.weekly} weekly` : '',
    r.monthly ? `${r.monthly} monthly` : '',
    r.yearly ? `${r.yearly} yearly` : '',
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : 'everything';
}

export const runOpen = (r: Run) => !r.completed && !r.cancelled;

/** One run as a segmented bar. */
export function RunBar({ r }: { r: Run }) {
  const t = Math.max(1, r.total_targets);
  const seg = [
    ['s-ok', r.successful_targets, 'done'],
    ['s-bad', r.failed_targets, 'failed'],
    ['s-skp', r.skipped_targets, 'skipped'],
    ['s-run', r.running_targets, 'running'],
    ['s-wait', r.pending_targets, 'waiting'],
  ] as const;
  const words = seg
    .filter(([, n]) => n)
    .map(([, n, w]) => `${n} ${w}`)
    .join(', ');
  return (
    <span className="h0-bp-bar" role="img" aria-label={words || 'No targets'}>
      {seg.map(([c, n]) => (n ? <i key={c} className={c} style={{ width: `${(n / t) * 100}%` }} /> : null))}
    </span>
  );
}

function PolicyDialog({
  open,
  p,
  onOpenChange,
}: {
  open: boolean;
  p?: Policy | null;
  onOpenChange: (o: boolean) => void;
}) {
  const qc = useQueryClient();
  const targets = useQuery({
    queryKey: ['admin', 'backup-configurations', 'names'],
    queryFn: () =>
      all<{ uuid: string; name: string }>('/api/admin/backup-configurations', 'backup_configurations'),
  });
  const r = p?.retention ?? { count: 7, days: 0, daily: 0, weekly: 4, monthly: 0, yearly: 0 };
  const [f, setF] = useState({
    name: p?.name ?? '',
    description: p?.description ?? '',
    target: p?.backup_configuration?.uuid ?? '',
    kind: p?.kind ?? ('server' as Policy['kind']),
    cron: p?.cron ?? PRESETS[0]?.cron ?? '',
    parallelism: String(p?.parallelism ?? 2),
    ret: Object.fromEntries(Object.entries(r).map(([k, v]) => [k, String(v)])) as Record<
      keyof Retention,
      string
    >,
  });
  const cerr = cronError(f.cron);
  const save = useMutation({
    mutationFn: async () => {
      const body = {
        name: f.name.trim(),
        description: f.description.trim() || null,
        backup_configuration_uuid: f.target || null,
        cron: f.cron.trim(),
        parallelism: Math.max(1, Number(f.parallelism) || 1),
        retention: Object.fromEntries(Object.entries(f.ret).map(([k, v]) => [k, Number(v) || 0])),
      };
      if (p)
        await unwrap(
          api.PATCH('/api/admin/system-backup-policies/{system_backup_policy}', {
            params: { path: { system_backup_policy: p.uuid } },
            body: body as never,
          }),
        );
      else
        await unwrap(
          api.POST('/api/admin/system-backup-policies', {
            body: { ...body, kind: f.kind, enabled: true } as never,
          }),
        );
    },
    onSuccess: () => {
      toast({
        title: p ? `${f.name} saved` : `${f.name} made`,
        description: p ? undefined : 'Pick what it covers next.',
        tone: 'ok',
      });
      void qc.invalidateQueries({ queryKey: K });
      onOpenChange(false);
    },
    onError: fail('Couldn’t save the policy'),
  });
  const num = (k: keyof Retention) => (e: { target: { value: string } }) =>
    setF({ ...f, ret: { ...f.ret, [k]: e.target.value.replace(/\D/g, '') } });
  const ok = f.name.trim() && !cerr;
  return (
    <RichDialog
      open={open}
      onOpenChange={onOpenChange}
      size="md"
      icon="archive"
      iconTone="acc"
      title={p ? `Edit ${p.name}` : 'New backup policy'}
      description="Backs up everything it covers on a schedule and keeps what the retention says."
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="primary" busy={save.isPending} disabled={!ok} onClick={() => save.mutate()}>
            {p ? 'Save' : 'Make policy'}
          </Button>
        </>
      }
    >
      <Field label="Name">
        {({ id }) => <Input id={id} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />}
      </Field>
      <Field label="Description">
        {({ id }) => (
          <Input
            id={id}
            value={f.description}
            onChange={(e) => setF({ ...f, description: e.target.value })}
          />
        )}
      </Field>
      {p ? null : (
        <Field label="What it backs up">
          {() => (
            <div className="seg" role="radiogroup" aria-label="What it backs up">
              {(
                [
                  ['server', 'Servers'],
                  ['database_instance', 'Databases'],
                ] as const
              ).map(([v, l]) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={f.kind === v}
                  className={f.kind === v ? 'on' : ''}
                  onClick={() => setF({ ...f, kind: v })}
                >
                  {l}
                </button>
              ))}
            </div>
          )}
        </Field>
      )}
      <Select
        label="Stored on"
        value={f.target}
        onChange={(v) => setF({ ...f, target: v })}
        placeholder={targets.isPending ? 'Loading…' : 'Each server’s own target'}
        options={[
          { value: '', label: 'Each server’s own target' },
          ...(targets.data ?? []).map((t) => ({ value: t.uuid, label: t.name })),
        ]}
      />
      <Field label="When" hint={describeCron(f.cron)} error={cerr ?? undefined}>
        {({ id }) => (
          <Input id={id} mono value={f.cron} onChange={(e) => setF({ ...f, cron: e.target.value })} />
        )}
      </Field>
      <div className="h0-bp-pre">
        {PRESETS.map((x) => (
          <button
            key={x.cron}
            type="button"
            className={f.cron === x.cron ? 'chip on' : 'chip'}
            onClick={() => setF({ ...f, cron: x.cron })}
          >
            {x.label}
          </button>
        ))}
      </div>
      <span className="h0-lbl">Keep</span>
      <div className="h0-row4">
        {(
          [
            ['count', 'Last'],
            ['days', 'Days'],
            ['daily', 'Daily'],
            ['weekly', 'Weekly'],
            ['monthly', 'Monthly'],
            ['yearly', 'Yearly'],
          ] as const
        ).map(([k, l]) => (
          <Field key={k} label={l}>
            {({ id }) => <Input id={id} inputMode="numeric" value={f.ret[k]} onChange={num(k)} />}
          </Field>
        ))}
        <Field label="At once">
          {({ id }) => (
            <Input
              id={id}
              inputMode="numeric"
              value={f.parallelism}
              onChange={(e) => setF({ ...f, parallelism: e.target.value.replace(/\D/g, '') })}
            />
          )}
        </Field>
      </div>
      <span className="hint">
        Keeps{' '}
        {keepsWords(
          Object.fromEntries(Object.entries(f.ret).map(([k, v]) => [k, Number(v) || 0])) as Retention,
        )}
        . 0 means no limit of that kind. “At once” is how many back up in parallel.
      </span>
    </RichDialog>
  );
}

function CoversDialog({ p, onClose }: { p: Policy; onClose: () => void }) {
  const qc = useQueryClient();
  const P = { params: { path: { system_backup_policy: p.uuid } } };
  const nodes = useQuery({
    queryKey: adminKey.nodes,
    queryFn: () => all<{ uuid: string; name: string }>('/api/admin/nodes', 'nodes'),
  });
  const locs = useQuery({
    queryKey: ['admin', 'locations', 'names'],
    queryFn: () => all<{ uuid: string; name: string }>('/api/admin/locations', 'locations'),
  });
  const onNodes = useQuery({
    queryKey: [...K, p.uuid, 'nodes'],
    queryFn: () =>
      unwrap(
        api.GET('/api/admin/system-backup-policies/{system_backup_policy}/nodes', {
          ...P,
          params: { ...P.params, query: { page: 1, per_page: 100 } },
        } as never),
      ).then((d) =>
        (d as { nodes: { data: { node: { uuid: string } }[] } }).nodes.data.map((x) => x.node.uuid),
      ),
  });
  const onLocs = useQuery({
    queryKey: [...K, p.uuid, 'locations'],
    queryFn: () =>
      unwrap(
        api.GET('/api/admin/system-backup-policies/{system_backup_policy}/locations', {
          ...P,
          params: { ...P.params, query: { page: 1, per_page: 100 } },
        } as never),
      ).then((d) =>
        (d as { locations: { data: { location: { uuid: string } }[] } }).locations.data.map(
          (x) => x.location.uuid,
        ),
      ),
  });
  const flip = useMutation({
    mutationFn: async ({ kind, id, on }: { kind: 'nodes' | 'locations'; id: string; on: boolean }) => {
      const base = `/api/admin/system-backup-policies/${p.uuid}/${kind}`;
      if (on)
        await unwrap(
          api.POST(
            base as never,
            { body: kind === 'nodes' ? { node_uuid: id } : { location_uuid: id } } as never,
          ),
        );
      else await unwrap(api.DELETE(`${base}/${id}` as never, {} as never));
    },
    onSuccess: (_d, v) => {
      void qc.invalidateQueries({ queryKey: [...K, p.uuid, v.kind] });
      void qc.invalidateQueries({ queryKey: K, exact: true });
    },
    onError: fail('Couldn’t change what it covers'),
  });
  const list = (
    kind: 'nodes' | 'locations',
    items: { uuid: string; name: string }[] | undefined,
    on: string[] | undefined,
  ) => (
    <div className="h0-bp-cov">
      {(items ?? []).map((x) => (
        <CheckField
          key={x.uuid}
          title={x.name}
          checked={!!on?.includes(x.uuid)}
          disabled={flip.isPending || !on}
          onChange={(v) => flip.mutate({ kind, id: x.uuid, on: v })}
        />
      ))}
      {items && !items.length ? <span className="hint">None yet.</span> : null}
    </div>
  );
  return (
    <RichDialog
      open
      onOpenChange={(o) => !o && onClose()}
      size="md"
      icon="map"
      iconTone="acc"
      title={`What ${p.name} covers`}
      description="Every server on a ticked node or in a ticked location is backed up. Changes save as you tick."
      footer={
        <Button variant="primary" onClick={onClose}>
          Done
        </Button>
      }
    >
      <span className="h0-lbl">Nodes</span>
      {list('nodes', nodes.data, onNodes.data)}
      <span className="h0-lbl">Locations</span>
      {list('locations', locs.data, onLocs.data)}
      {p.total_servers || p.total_database_agent_hosts ? (
        <span className="hint">
          Also {p.total_servers ? `${p.total_servers} single servers` : ''}
          {p.total_servers && p.total_database_agent_hosts ? ' and ' : ''}
          {p.total_database_agent_hosts ? `${p.total_database_agent_hosts} database agents` : ''}, set in the
          classic admin.
        </span>
      ) : null}
    </RichDialog>
  );
}

function Runs({ p }: { p: Policy }) {
  const q = useQuery({
    queryKey: [...K, p.uuid, 'runs'],
    queryFn: () =>
      unwrap(
        api.GET('/api/admin/system-backup-policies/{system_backup_policy}/runs', {
          params: { path: { system_backup_policy: p.uuid }, query: { page: 1, per_page: 10 } },
        } as never),
      ).then((d) => (d as { runs: { data: Run[] } }).runs.data),
  });
  if (q.isPending) return <Skeleton w="100%" h={60} />;
  if (!q.data?.length) return <span className="hint">No runs yet.</span>;
  return (
    <ol className="h0-bp-runs">
      {q.data.map((r) => (
        <li key={r.uuid}>
          <time dateTime={r.created}>{ago(r.created)}</time>
          <RunBar r={r} />
          <span className="mute">
            {r.cancelled
              ? 'Stopped'
              : r.completed
                ? `${r.successful_targets}/${r.total_targets} done`
                : 'Running'}
            {r.manual ? ' · by hand' : ''}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function BackupPolicies() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: K,
    queryFn: () => all<Policy>('/api/admin/system-backup-policies', 'system_backup_policies'),
  });
  const latest = useQuery({
    queryKey: [...K, 'latest'],
    queryFn: () =>
      unwrap(api.GET('/api/admin/system-backup-policies/latest-runs')).then(
        (d) => (d as unknown as { latest_runs: Record<string, Run> }).latest_runs,
      ),
    refetchInterval: (x) => (Object.values(x.state.data ?? {}).some(runOpen) ? 5000 : false),
  });
  const ro = !canAdmin('system-backup-policies.update');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Policy | null>(null);
  const [covers, setCovers] = useState<Policy | null>(null);
  const [del, setDel] = useState<Policy | null>(null);
  const [dropBackups, setDropBackups] = useState(false);
  const [runsOf, setRunsOf] = useState<string | null>(null);
  const refresh = () => void qc.invalidateQueries({ queryKey: K });
  const act = useMutation({
    mutationFn: async ({
      p,
      op,
      run,
    }: {
      p: Policy;
      op: 'on' | 'off' | 'run' | 'stop' | 'del';
      run?: Run;
    }) => {
      const P = { params: { path: { system_backup_policy: p.uuid } } };
      if (op === 'run')
        return unwrap(
          api.POST('/api/admin/system-backup-policies/{system_backup_policy}/trigger', P as never),
        );
      if (op === 'stop')
        return unwrap(
          api.POST('/api/admin/system-backup-policies/{system_backup_policy}/runs/{run}/cancel', {
            params: { path: { system_backup_policy: p.uuid, run: run?.uuid ?? '' } },
          } as never),
        );
      if (op === 'del')
        return unwrap(
          api.DELETE('/api/admin/system-backup-policies/{system_backup_policy}', {
            ...P,
            body: { delete_backups: dropBackups },
          } as never),
        );
      return unwrap(
        api.PATCH('/api/admin/system-backup-policies/{system_backup_policy}', {
          ...P,
          body: { enabled: op === 'on' },
        } as never),
      );
    },
    onSuccess: (_d, { p, op }) => {
      if (op === 'del') setDel(null);
      toast({
        title:
          op === 'run'
            ? `${p.name} is running`
            : op === 'stop'
              ? `${p.name} stopped`
              : op === 'del'
                ? `${p.name} deleted`
                : op === 'on'
                  ? `${p.name} is on`
                  : `${p.name} is paused`,
        tone: op === 'run' ? 'working' : 'ok',
      });
      refresh();
    },
    onError: fail('That didn’t work'),
  });

  return (
    <div className="adm2">
      <nav className="crumb" aria-label="Breadcrumb">
        <Link className="cr" to="/manage/backups">
          Backups
        </Link>
        <Icon name="chevr" size={14} />
        <span>Policies</span>
      </nav>
      <div className="scr-h">
        <div className="grow">
          <h2>
            Backup policies <small>{q.data?.length ?? ''}</small>
          </h2>
          <p>
            Backups the panel makes by itself for whole nodes or locations, on a schedule, separate from
            owners’ own.
          </p>
        </div>
        {canAdmin('system-backup-policies.create') ? (
          <Button variant="primary" icon="plus" onClick={() => setAdding(true)}>
            New policy
          </Button>
        ) : null}
      </div>
      {q.isPending ? (
        <Skeleton w="100%" h={140} />
      ) : q.isError ? (
        <div className="acard erow">
          <b>Backup policies aren’t available</b>
          {(q.error as Error).message}
        </div>
      ) : q.data.length ? (
        <div className="h0-bp-g">
          {q.data.map((p) => {
            const r = latest.data?.[p.uuid];
            const running = !!r && runOpen(r);
            const cov = [
              p.total_nodes ? `${p.total_nodes} ${p.total_nodes === 1 ? 'node' : 'nodes'}` : '',
              p.total_locations
                ? `${p.total_locations} ${p.total_locations === 1 ? 'location' : 'locations'}`
                : '',
              p.total_servers ? `${p.total_servers} ${p.total_servers === 1 ? 'server' : 'servers'}` : '',
              p.total_database_agent_hosts
                ? `${p.total_database_agent_hosts} ${p.total_database_agent_hosts === 1 ? 'agent' : 'agents'}`
                : '',
            ].filter(Boolean);
            return (
              <section
                key={p.uuid}
                className={p.enabled ? 'acard h0-bp' : 'acard h0-bp off'}
                aria-label={p.name}
              >
                <div className="h0-bp-h">
                  <span className="aic">
                    <Icon name={p.kind === 'server' ? 'archive' : 'layers'} size={16} />
                  </span>
                  <div className="grow">
                    <h3>{p.name}</h3>
                    <small>
                      {describeCron(p.cron)}
                      {p.enabled ? '' : ' · paused'}
                    </small>
                  </div>
                  <Switch
                    label={`${p.name} on`}
                    checked={p.enabled}
                    disabled={ro || act.isPending}
                    onChange={(v) => act.mutate({ p, op: v ? 'on' : 'off' })}
                  />
                  <Menu
                    trigger={<IconButton icon="dots" label={`Actions for ${p.name}`} />}
                    items={[
                      ...(ro
                        ? []
                        : [
                            { label: 'Edit…', icon: 'edit' as const, onSelect: () => setEditing(p) },
                            { label: 'What it covers…', icon: 'map' as const, onSelect: () => setCovers(p) },
                          ]),
                      ...(canAdmin('system-backup-policies.delete')
                        ? [
                            { kind: 'separator' as const },
                            {
                              label: 'Delete…',
                              icon: 'trash' as const,
                              danger: true,
                              onSelect: () => {
                                setDropBackups(false);
                                setDel(p);
                              },
                            },
                          ]
                        : []),
                    ]}
                  />
                </div>
                <dl className="h0-bp-dl">
                  <div>
                    <dt>Covers</dt>
                    <dd>
                      {cov.length ? (
                        cov.join(' · ')
                      ) : ro ? (
                        'Nothing yet'
                      ) : (
                        <button type="button" className="lnk" onClick={() => setCovers(p)}>
                          Nothing yet: pick nodes or locations
                        </button>
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>Keeps</dt>
                    <dd>{keepsWords(p.retention)}</dd>
                  </div>
                  <div>
                    <dt>Stored on</dt>
                    <dd>{p.backup_configuration?.name ?? 'Each server’s own target'}</dd>
                  </div>
                  <div>
                    <dt>Backups</dt>
                    <dd>{p.total_backups}</dd>
                  </div>
                </dl>
                <div className="h0-bp-last">
                  {r ? (
                    <>
                      <span className="hint">
                        {running ? 'Running now' : r.cancelled ? 'Last run stopped' : 'Last run'} ·{' '}
                        {ago(r.created)}
                      </span>
                      <RunBar r={r} />
                    </>
                  ) : (
                    <span className="hint">Hasn’t run yet.</span>
                  )}
                </div>
                <div className="h0-bp-act">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setRunsOf(runsOf === p.uuid ? null : p.uuid)}
                    aria-expanded={runsOf === p.uuid}
                  >
                    {runsOf === p.uuid ? 'Hide runs' : 'Runs'}
                  </Button>
                  <span className="grow" />
                  {running && r ? (
                    <Button
                      variant="outline"
                      size="sm"
                      icon="stop"
                      disabled={ro}
                      onClick={() => act.mutate({ p, op: 'stop', run: r })}
                    >
                      Stop
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      icon="play"
                      disabled={ro || !cov.length}
                      onClick={() => act.mutate({ p, op: 'run' })}
                    >
                      Run now
                    </Button>
                  )}
                </div>
                {runsOf === p.uuid ? <Runs p={p} /> : null}
              </section>
            );
          })}
        </div>
      ) : (
        <div className="acard">
          <EmptyState icon="archive" title="No backup policies">
            Make one to back up every server on a node every night, whatever their owners do.
          </EmptyState>
        </div>
      )}
      {adding ? <PolicyDialog open onOpenChange={setAdding} /> : null}
      {editing ? <PolicyDialog open p={editing} onOpenChange={(o) => !o && setEditing(null)} /> : null}
      {covers ? <CoversDialog p={covers} onClose={() => setCovers(null)} /> : null}
      <ConfirmDialog
        open={!!del}
        onOpenChange={(o) => !o && setDel(null)}
        tone="bad"
        title={`Delete ${del?.name}?`}
        description="It stops running. Backups it made stay unless you tick below."
        confirmLabel="Delete policy"
        typeToConfirm={dropBackups ? del?.name : undefined}
        busy={act.isPending}
        onConfirm={() => del && act.mutate({ p: del, op: 'del' })}
      >
        <CheckField
          title={`Also delete its ${del?.total_backups ?? 0} backups`}
          description="They can’t be restored afterwards."
          checked={dropBackups}
          onChange={setDropBackups}
        />
      </ConfirmDialog>
    </div>
  );
}
