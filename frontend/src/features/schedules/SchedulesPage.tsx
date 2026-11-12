import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { confirmDialog, promptDialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { Menu, type MenuEntry } from '@/components/ui/Menu';
import { Loading, Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { useConsole } from '@/features/servers/socket';
import { useServer } from '@/lib/api/queries';
import type { ApiServer } from '@/lib/api/types';
import { can } from '@/lib/permissions';
import { describeTrigger, earliestCronRun, type Schedule, type Trigger } from '@/lib/schedules/model';
import { TEMPLATES, type Template } from '@/lib/schedules/templates';
import { ago } from '@/lib/time';
import { toast, toastError } from '@/stores/toast';
import { errMsg, scheduleApi, useScheduleOp, useSchedules } from './api';
import { ScheduleForm } from './ScheduleForm';
import { parseScheduleFile, SCHEDULE_FILE_ACCEPT, scheduleFileText } from './scheduleFile';

export function SchedulesPage() {
  const { id = '' } = useParams();
  const server = useServer(id);
  if (server.isPending)
    return (
      <Loading label="Loading schedules">
        <Skeleton w={200} h={28} r={8} />
        <div style={{ height: 12 }} />
        <Skeleton h={160} r={14} />
      </Loading>
    );
  if (server.error) return <ErrorState error={server.error} onRetry={() => server.refetch()} />;
  if (server.data.is_suspended)
    return (
      <div className="card ck2 wn" role="status">
        <Icon name="lock" />
        <span>This server is suspended. Schedules are locked until it is unsuspended.</span>
      </div>
    );
  if (!can(server.data, 'schedules.read'))
    return <EmptyState>You don't have permission to view this server's schedules.</EmptyState>;
  return <Schedules server={server.data} />;
}

function Schedules({ server }: { server: ApiServer }) {
  const id = server.uuid;
  const nav = useNavigate();
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const runs = useConsole((s) => s.scheduleRuns);
  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);
  const list = useSchedules(id, q);
  const items = (list.data?.data ?? []) as Schedule[];
  const total = list.data?.total ?? 0;
  const limit = server.feature_limits.schedules;
  const atLimit = total >= limit;
  const names = Object.fromEntries(items.map((s) => [s.uuid, s.name]));
  const perm = {
    create: can(server, 'schedules.create'),
    update: can(server, 'schedules.update'),
    del: can(server, 'schedules.delete'),
  };

  const trigger = useScheduleOp(
    id,
    (v: { s: Schedule; skip: boolean }) => scheduleApi.trigger(id, v.s.uuid, v.skip),
    (v) => `Started “${v.s.name}”`,
    'Running the schedule failed',
  );
  const toggle = useScheduleOp(
    id,
    (s: Schedule) => scheduleApi.patch(id, s.uuid, { enabled: !s.enabled }),
    (s) => `${s.name} ${s.enabled ? 'disabled' : 'enabled'}`,
    'Updating the schedule failed',
  );
  const remove = useScheduleOp(id, (s: Schedule) => scheduleApi.remove(id, s.uuid), null, 'Deleting failed');
  const duplicate = useScheduleOp(
    id,
    (v: { s: Schedule; name: string }) => scheduleApi.duplicate(id, v.s.uuid, v.name),
    (v) => `Created “${v.name}”`,
    'Duplicating failed',
  );

  const bulk = async (label: string, targets: Schedule[], fn: (s: Schedule) => Promise<unknown>) => {
    let ok = 0;
    let failed = 0;
    for (const s of targets) {
      try {
        await fn(s);
        ok++;
      } catch {
        failed++;
      }
    }
    toast(
      `${label}: ${ok} done${failed ? `, ${failed} failed` : ''}${targets.length < selected.size ? `, ${selected.size - targets.length} skipped` : ''}`,
    );
    setSelected(new Set());
    void list.refetch();
  };
  const sel = items.filter((s) => selected.has(s.uuid));

  const del = async (targets: Schedule[]) => {
    const ok = await confirmDialog({
      title: targets.length === 1 ? `Delete “${targets[0]?.name}”?` : `Delete ${targets.length} schedules?`,
      message: 'The schedule and all its steps are removed. Export it first if you may want it back.',
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    if (targets.length === 1 && targets[0])
      remove.mutate(targets[0], { onSuccess: () => toast('Schedule deleted') });
    else void bulk('Delete', targets, (s) => scheduleApi.remove(id, s.uuid));
  };
  const dup = async (s: Schedule) => {
    const name = await promptDialog({
      title: 'Duplicate schedule',
      confirmLabel: 'Duplicate',
      input: {
        label: 'New name',
        value: `${s.name} (copy)`,
        validate: (v) => (v.trim() ? null : 'A name is required.'),
      },
    });
    if (name) duplicate.mutate({ s, name: name.trim() });
  };
  const exportOne = async (s: Schedule, format: 'json' | 'yaml' = 'json') => {
    try {
      const data = await scheduleApi.export(id, s.uuid);
      const text = await scheduleFileText(data, format);
      const url = URL.createObjectURL(
        new Blob([text], { type: format === 'json' ? 'application/json' : 'application/yaml' }),
      );
      const a = document.createElement('a');
      a.href = url;
      a.download = `schedule-${s.uuid}.${format === 'json' ? 'json' : 'yml'}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      toastError(errMsg(e, 'Export failed'));
    }
  };
  const fromTemplate = async (t: Template) => {
    const ok = await confirmDialog({
      title: `Create “${t.name}”?`,
      message: `${t.description} It is created enabled; you can change the time, the messages or any step afterwards.`,
      confirmLabel: 'Create',
    });
    if (!ok) return;
    try {
      const s = await scheduleApi.create(id, {
        name: t.name,
        enabled: true,
        triggers: t.triggers,
        condition: { type: 'none' },
      });
      for (const [i, a] of t.actions.entries()) await scheduleApi.addStep(id, s.uuid, a, i + 1);
      toast(`Created “${t.name}”`);
      nav(s.uuid);
    } catch (e) {
      toastError(errMsg(e, 'Creating the schedule failed'));
    }
  };

  const importFiles = async (files: FileList | File[]) => {
    let ok = 0;
    for (const f of Array.from(files)) {
      try {
        await scheduleApi.import(id, (await parseScheduleFile(f.name, await f.text())) as never);
        ok++;
      } catch (e) {
        toastError(
          `${f.name}: ${e instanceof Error && !(e as { status?: number }).status ? e.message : errMsg(e, 'import failed')}`,
        );
      }
    }
    if (ok) toast(`Imported ${ok} schedule${ok > 1 ? 's' : ''}`);
    void list.refetch();
  };

  const runEntries = (s: Schedule): MenuEntry[] =>
    perm.update
      ? [
          {
            type: 'item',
            label: 'Run now (check conditions first)',
            disabled: !s.enabled,
            onSelect: () => trigger.mutate({ s, skip: false }),
          },
          {
            type: 'item',
            label: 'Run now (ignore conditions)',
            disabled: !s.enabled,
            onSelect: () => trigger.mutate({ s, skip: true }),
          },
        ]
      : [];

  return (
    <section
      aria-label="Schedules"
      onDragOver={(e) => {
        if (!perm.create || !e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        if (!perm.create) return;
        e.preventDefault();
        setDragging(false);
        void importFiles(e.dataTransfer.files);
      }}
      style={
        dragging ? { outline: '2px dashed var(--accent)', outlineOffset: 6, borderRadius: 14 } : undefined
      }
    >
      <div className="hdr">
        <div>
          <h2>Schedules</h2>
          <p className="mute">
            {total} of {limit} maximum schedules · triggers, conditions and steps
          </p>
        </div>
        <label className="spill">
          <Icon name="search" size={14} />
          <input
            aria-label="Search schedules"
            placeholder="Search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        {perm.create ? (
          <>
            <input
              ref={fileRef}
              type="file"
              accept={SCHEDULE_FILE_ACCEPT}
              multiple
              hidden
              aria-label="Import schedule files"
              onChange={(e) => {
                if (e.target.files?.length) void importFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              className="pbtn ol"
              disabled={atLimit}
              onClick={() => fileRef.current?.click()}
            >
              <Icon name="upload" size={14} /> Import
            </button>
            <Menu
              label="Schedule templates"
              placement="bottom-end"
              trigger={(p) => (
                <button type="button" className="pbtn" disabled={atLimit || creating} {...p}>
                  <Icon name="bulb" size={14} /> From template
                </button>
              )}
              entries={TEMPLATES.map((t) => ({
                type: 'item' as const,
                label: t.name,
                hint: t.actions.length === 1 ? '1 step' : `${t.actions.length} steps`,
                onSelect: () => void fromTemplate(t),
              }))}
            />
            <button
              type="button"
              className="pbtn wh"
              disabled={atLimit || creating}
              title={atLimit ? `This server is limited to ${limit} schedules.` : undefined}
              onClick={() => setCreating(true)}
            >
              <Icon name="plus" size={14} /> Create
            </button>
          </>
        ) : null}
      </div>

      {selected.size ? (
        <div
          className="card ck2"
          role="toolbar"
          aria-label="Bulk actions"
          style={{ alignItems: 'center', gap: 8 }}
        >
          <span className="grow">{selected.size} selected</span>
          {perm.update ? (
            <>
              <Menu
                label="Run selected"
                trigger={(pp) => (
                  <button type="button" className="pbtn ol" {...pp}>
                    <Icon name="play" size={14} /> Run now
                  </button>
                )}
                entries={[
                  {
                    type: 'item',
                    label: 'Run now (check conditions first)',
                    onSelect: () =>
                      void bulk(
                        'Run',
                        sel.filter((s) => s.enabled),
                        (s) => scheduleApi.trigger(id, s.uuid, false),
                      ),
                  },
                  {
                    type: 'item',
                    label: 'Run now (ignore conditions)',
                    onSelect: () =>
                      void bulk(
                        'Run',
                        sel.filter((s) => s.enabled),
                        (s) => scheduleApi.trigger(id, s.uuid, true),
                      ),
                  },
                ]}
              />
              <button
                type="button"
                className="pbtn ol"
                disabled={!sel.some((s) => !s.enabled)}
                onClick={() =>
                  void bulk(
                    'Enable',
                    sel.filter((s) => !s.enabled),
                    (s) => scheduleApi.patch(id, s.uuid, { enabled: true }),
                  )
                }
              >
                Enable ({sel.filter((s) => !s.enabled).length})
              </button>
              <button
                type="button"
                className="pbtn ol"
                disabled={!sel.some((s) => s.enabled)}
                onClick={() =>
                  void bulk(
                    'Disable',
                    sel.filter((s) => s.enabled),
                    (s) => scheduleApi.patch(id, s.uuid, { enabled: false }),
                  )
                }
              >
                Disable ({sel.filter((s) => s.enabled).length})
              </button>
            </>
          ) : null}
          {perm.del ? (
            <button type="button" className="pbtn dng" onClick={() => void del(sel)}>
              <Icon name="trash" size={14} /> Delete
            </button>
          ) : null}
          <button type="button" className="pbtn" onClick={() => setSelected(new Set())}>
            Clear
          </button>
        </div>
      ) : null}

      {creating ? (
        <ScheduleForm
          server={server}
          schedules={items}
          onCancel={() => setCreating(false)}
          onSaved={(s) => {
            setCreating(false);
            nav(s.uuid);
          }}
        />
      ) : null}

      {list.isPending ? (
        <Skeleton h={140} r={14} />
      ) : list.error ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : !items.length ? (
        <EmptyState>
          {q
            ? `No schedules match “${q}”.`
            : 'No schedules yet. Create one to restart nightly, back up before updates, or react to crashes.'}
          {perm.create && !q ? ' You can also drop exported .json or .yml files here to import them.' : ''}
        </EmptyState>
      ) : (
        <div className="lst">
          {items.map((s) => {
            const running = !!runs[s.uuid];
            const checked = selected.has(s.uuid);
            return (
              <div key={s.uuid} className={checked ? 'lr on' : 'lr'}>
                {perm.update || perm.del ? (
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={checked}
                    aria-label={`Select ${s.name}`}
                    className={checked ? 'cb on' : 'cb'}
                    onClick={() =>
                      setSelected((cur) => {
                        const n = new Set(cur);
                        if (n.has(s.uuid)) n.delete(s.uuid);
                        else n.add(s.uuid);
                        return n;
                      })
                    }
                  />
                ) : null}
                <Link
                  to={s.uuid}
                  className="grow"
                  style={{ minWidth: 0, color: 'inherit', textDecoration: 'none' }}
                >
                  <b>{s.name}</b>
                  <small>
                    {s.triggers.length
                      ? (s.triggers as Trigger[]).map((t) => describeTrigger(t, names)).join(' · ')
                      : 'No triggers: runs only when started by hand'}
                  </small>
                  <small className="mute">
                    {(() => {
                      const next = s.enabled
                        ? earliestCronRun(s.triggers as Trigger[], server.timezone || 'UTC')
                        : null;
                      return next ? `Next run ${ago(next.toISOString())} · ` : '';
                    })()}
                    Last run {s.last_run ? ago(s.last_run) : 'never'} · Last failure{' '}
                    {s.last_failure ? ago(s.last_failure) : 'never'}
                  </small>
                </Link>
                {running ? <span className="chip">Running</span> : null}
                <span className="chip">{s.enabled ? 'Active' : 'Inactive'}</span>
                <Menu
                  label={`Actions for ${s.name}`}
                  placement="bottom-end"
                  trigger={(pp) => (
                    <button type="button" className="ib" aria-label={`Actions for ${s.name}`} {...pp}>
                      <Icon name="dots" />
                    </button>
                  )}
                  entries={[
                    { type: 'item', label: 'Open', onSelect: () => nav(s.uuid) },
                    ...runEntries(s),
                    ...(perm.update
                      ? [
                          {
                            type: 'item' as const,
                            label: s.enabled ? 'Disable' : 'Enable',
                            onSelect: () => toggle.mutate(s),
                          },
                        ]
                      : []),
                    { type: 'item', label: 'Export (.json)', onSelect: () => void exportOne(s) },
                    { type: 'item', label: 'Export (.yml)', onSelect: () => void exportOne(s, 'yaml') },
                    ...(perm.create
                      ? [
                          {
                            type: 'item' as const,
                            label: 'Duplicate',
                            disabled: atLimit,
                            onSelect: () => void dup(s),
                          },
                        ]
                      : []),
                    ...(perm.del
                      ? [
                          { type: 'sep' as const },
                          {
                            type: 'item' as const,
                            label: 'Delete',
                            danger: true,
                            onSelect: () => void del([s]),
                          },
                        ]
                      : []),
                  ]}
                />
              </div>
            );
          })}
        </div>
      )}
      <p className="cap" style={{ marginTop: 10 }}>
        Cron times use the server timezone ({server.timezone || 'node default'}). Calagopus cron puts seconds
        first: <code>0 0 4 * * *</code> is daily at 04:00.
      </p>
    </section>
  );
}
