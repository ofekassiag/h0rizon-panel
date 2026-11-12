import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Link, useBlocker, useNavigate, useParams } from 'react-router';
import { confirmDialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { Menu } from '@/components/ui/Menu';
import { Loading, Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { useConsole } from '@/features/servers/socket';
import { usePublicSettings, useServer } from '@/lib/api/queries';
import type { ApiServer } from '@/lib/api/types';
import { can } from '@/lib/permissions';
import {
  type Action,
  type ActionType,
  blockLayout,
  type Condition,
  cronFields,
  cronHasExtras,
  defaultAction,
  describeCondition,
  describeStep,
  describeTrigger,
  hasElse,
  matchingEndIf,
  nextCronRuns,
  type Schedule,
  STEP_GROUPS,
  STEP_SPECS,
  type Step,
  stepBadges,
  type Trigger,
  unsetVariables,
} from '@/lib/schedules/model';
import { ago } from '@/lib/time';
import { toast, toastError } from '@/stores/toast';
import {
  errMsg,
  schedKey,
  scheduleApi,
  useSchedule,
  useScheduleOp,
  useScheduleStatus,
  useSchedules,
  useSteps,
} from './api';
import { ConditionEditor, StepFields } from './fields';
import { ScheduleForm } from './ScheduleForm';

export function SchedulePage() {
  const { id = '', scheduleId = '' } = useParams();
  const server = useServer(id);
  if (server.isPending)
    return (
      <Loading label="Loading schedule">
        <Skeleton w={240} h={28} r={8} />
        <div style={{ height: 12 }} />
        <Skeleton h={220} r={14} />
      </Loading>
    );
  if (server.error) return <ErrorState error={server.error} onRetry={() => server.refetch()} />;
  if (!can(server.data, 'schedules.read'))
    return <EmptyState>You don't have permission to view this server's schedules.</EmptyState>;
  return <ScheduleView server={server.data} uuid={scheduleId} />;
}

type Tab = 'actions' | 'conditions' | 'triggers';

function ScheduleView({ server, uuid }: { server: ApiServer; uuid: string }) {
  const id = server.uuid;
  const nav = useNavigate();
  const sched = useSchedule(id, uuid);
  const steps = useSteps(id, uuid);
  const all = useSchedules(id);
  const live = useConsole((s) => s.scheduleRuns[uuid]);
  const status = useScheduleStatus(id, uuid, !!live);
  const [tab, setTab] = useState<Tab>('actions');
  const [editing, setEditing] = useState(false);
  const perm = { update: can(server, 'schedules.update'), del: can(server, 'schedules.delete') };

  const trigger = useScheduleOp(
    id,
    (skip: boolean) => scheduleApi.trigger(id, uuid, skip),
    () => 'Schedule started',
    'Running the schedule failed',
  );
  const abort = useScheduleOp(
    id,
    () => scheduleApi.abort(id, uuid),
    () => 'Schedule aborted',
    'Aborting failed',
  );
  const remove = useScheduleOp(
    id,
    () => scheduleApi.remove(id, uuid),
    () => 'Schedule deleted',
    'Deleting failed',
  );

  if (sched.isPending) return <Skeleton h={220} r={14} />;
  if (sched.error) return <ErrorState error={sched.error} onRetry={() => sched.refetch()} />;
  const s = sched.data;
  const running = !!live || !!status.data?.running;
  const runningStep = live?.step ?? status.data?.step ?? null;
  const liveErrors = { ...(status.data?.errors ?? {}), ...(live?.errors ?? {}) };
  const names = Object.fromEntries(((all.data?.data ?? []) as Schedule[]).map((x) => [x.uuid, x.name]));

  return (
    <>
      <p className="mute" style={{ margin: '0 0 6px' }}>
        <Link to="..">Schedules</Link> /
      </p>
      <div className="hdr">
        <div>
          <h2>
            {s.name} <span className="chip">{s.enabled ? 'Active' : 'Inactive'}</span>
            {running ? <span className="chip"> Running</span> : null}
          </h2>
        </div>
        {perm.update ? (
          running ? (
            <button
              type="button"
              className="pbtn dng"
              disabled={abort.isPending}
              onClick={() => abort.mutate(undefined)}
            >
              <Icon name="stop" size={14} /> Abort
            </button>
          ) : (
            <Menu
              label="Run now"
              placement="bottom-end"
              trigger={(pp) => (
                <button
                  type="button"
                  className="pbtn wh"
                  disabled={!s.enabled}
                  title={s.enabled ? undefined : 'Cannot run a disabled schedule'}
                  {...pp}
                >
                  <Icon name="play" size={14} /> Run now
                </button>
              )}
              entries={[
                {
                  type: 'item',
                  label: 'Run now (check conditions first)',
                  onSelect: () => trigger.mutate(false),
                },
                { type: 'item', label: 'Run now (ignore conditions)', onSelect: () => trigger.mutate(true) },
              ]}
            />
          )
        ) : null}
        {perm.update && !editing ? (
          <button type="button" className="pbtn ol" onClick={() => setEditing(true)}>
            <Icon name="edit" size={14} /> Edit
          </button>
        ) : null}
        {perm.del ? (
          <button
            type="button"
            className="ib"
            aria-label="Delete schedule"
            onClick={async () => {
              const ok = await confirmDialog({
                title: `Delete “${s.name}”?`,
                message: 'The schedule and all its steps are removed.',
                confirmLabel: 'Delete',
                danger: true,
              });
              if (ok) remove.mutate(undefined, { onSuccess: () => nav('..', { relative: 'path' }) });
            }}
          >
            <Icon name="trash" size={16} />
          </button>
        ) : null}
      </div>

      {editing ? (
        <ScheduleForm
          server={server}
          schedule={s}
          schedules={(all.data?.data ?? []) as Schedule[]}
          onCancel={() => setEditing(false)}
          onSaved={() => setEditing(false)}
        />
      ) : null}

      <div className="stats">
        <div className="card stat">
          <small>Last run</small>
          <b>{s.last_run ? ago(s.last_run) : 'Never'}</b>
        </div>
        <div className="card stat">
          <small>Last failure</small>
          <b>{s.last_failure ? ago(s.last_failure) : 'Never'}</b>
        </div>
      </div>

      <div className="tabs" role="tablist" aria-label="Schedule sections">
        {(['actions', 'conditions', 'triggers'] as Tab[]).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            className={tab === t ? 'tab on' : 'tab'}
            onClick={() => setTab(t)}
          >
            {t === 'actions' ? 'Actions' : t === 'conditions' ? 'Conditions' : 'Triggers'}
          </button>
        ))}
      </div>

      {tab === 'actions' ? (
        steps.isPending ? (
          <Skeleton h={160} r={14} />
        ) : steps.error ? (
          <ErrorState error={steps.error} onRetry={() => steps.refetch()} />
        ) : (
          <Actions
            server={server}
            schedule={s}
            steps={steps.data}
            runningStep={runningStep}
            liveErrors={liveErrors}
            editable={perm.update}
          />
        )
      ) : tab === 'conditions' ? (
        <Conditions server={server} schedule={s} editable={perm.update} />
      ) : (
        <div className="lst">
          {s.triggers.length ? (
            (s.triggers as Trigger[]).map((t, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: triggers have no ids
              <div key={i} className="lr">
                <Icon name={t.type === 'cron' ? 'clock' : 'bell'} />
                <div className="grow">
                  <b>{describeTrigger(t, names)}</b>
                  {t.type === 'cron' ? <small className="mono">{t.schedule}</small> : null}
                  {t.type === 'cron' ? (
                    <NextRuns
                      expr={t.schedule}
                      tz={server.timezone || 'UTC'}
                      guessed={!server.timezone}
                      enabled={s.enabled}
                      weeks={t.week_interval ?? 1}
                    />
                  ) : null}
                </div>
              </div>
            ))
          ) : (
            <EmptyState>
              No triggers. This schedule never starts on its own and only runs when started by hand.
            </EmptyState>
          )}
        </div>
      )}
    </>
  );
}

function NextRuns({
  guessed,
  expr,
  tz,
  enabled,
  weeks,
}: {
  expr: string;
  tz: string;
  guessed?: boolean;
  enabled: boolean;
  weeks: number;
}) {
  const runs = useMemo(() => nextCronRuns(expr, new Date(), 3, tz), [expr, tz]);
  if (!enabled) return <small className="mute">Disabled: not scheduled to run.</small>;
  if (!runs.length) {
    const f = cronFields(expr);
    return f && cronHasExtras(f) ? (
      <small className="mute">Uses L / W / # rules, so no preview of the next runs here.</small>
    ) : null;
  }
  const fmt = new Intl.DateTimeFormat(undefined, { timeZone: tz, dateStyle: 'medium', timeStyle: 'short' });
  return (
    <small className="mute">
      Next: {runs.map((d) => fmt.format(d)).join(' · ')} ({tz}
      {guessed ? ', assumed: no server timezone is set, the node default applies' : ''})
      {weeks > 1 ? ` · only every ${weeks} weeks, so some of these are skipped` : ''}
    </small>
  );
}

function Conditions({
  server,
  schedule,
  editable,
}: {
  server: ApiServer;
  schedule: Schedule;
  editable: boolean;
}) {
  const qc = useQueryClient();
  const [cond, setCond] = useState<Condition>(schedule.condition as Condition);
  useEffect(() => setCond(schedule.condition as Condition), [schedule.condition]);
  const dirty = JSON.stringify(cond) !== JSON.stringify(schedule.condition);
  const [saving, setSaving] = useState(false);
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname,
  );
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    void confirmDialog({
      title: 'Discard changes?',
      message: 'The pre-condition has unsaved changes.',
      confirmLabel: 'Discard',
      danger: true,
    }).then((ok) => (ok ? blocker.proceed() : blocker.reset()));
  }, [blocker]);
  const save = async () => {
    setSaving(true);
    try {
      await scheduleApi.patch(server.uuid, schedule.uuid, { condition: cond });
      toast('Pre-condition updated');
      await qc.invalidateQueries({ queryKey: schedKey(server.uuid) });
    } catch (e) {
      toastError(errMsg(e, 'Updating the condition failed'));
    } finally {
      setSaving(false);
    }
  };
  return (
    <section className="card" aria-label="Schedule pre-condition">
      <p className="mute" style={{ marginTop: 0 }}>
        Checked right before every run (skipped by “Run now (ignore conditions)”). Currently:{' '}
        <b>{describeCondition(schedule.condition as Condition)}</b>
      </p>
      {editable ? (
        <>
          <ConditionEditor value={cond} onChange={setCond} label="Pre-condition" />
          <div className="hdr" style={{ justifyContent: 'flex-end', marginTop: 10 }}>
            <button
              type="button"
              className="pbtn ol"
              disabled={!dirty || saving}
              onClick={() => setCond(schedule.condition as Condition)}
            >
              Discard
            </button>
            <button type="button" className="pbtn wh" disabled={!dirty || saving} onClick={() => void save()}>
              Update
            </button>
          </div>
        </>
      ) : null}
    </section>
  );
}

function StepEditor({
  initial,
  onCancel,
  onSave,
  saving,
}: {
  initial: Action | null;
  onCancel: () => void;
  onSave: (a: Action) => void;
  saving: boolean;
}) {
  const [action, setAction] = useState<Action>(initial ?? defaultAction('send_command'));
  const spec = STEP_SPECS[action.type];
  return (
    <section className="card" aria-label={initial ? 'Edit step' : 'Add step'}>
      <div className="hdr">
        <h3 style={{ margin: 0 }} className="grow">
          {initial ? `Edit step: ${spec.label}` : 'Add step'}
        </h3>
        {!initial ? (
          <select
            className="sel"
            aria-label="Action type"
            value={action.type}
            onChange={(e) => setAction(defaultAction(e.target.value as ActionType))}
          >
            {STEP_GROUPS.map((g) => (
              <optgroup key={g} label={g}>
                {(Object.keys(STEP_SPECS) as ActionType[])
                  .filter(
                    (t) => STEP_SPECS[t].group === g && t !== 'else' && t !== 'else_if' && t !== 'end_if',
                  )
                  .map((t) => (
                    <option key={t} value={t}>
                      {STEP_SPECS[t].label}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        ) : null}
      </div>
      <p className="mute">{spec.help}</p>
      {action.type === 'if' && !initial ? (
        <p className="mute">A matching “End if” step is added automatically.</p>
      ) : null}
      <StepFields action={action} onChange={setAction} />
      <div className="hdr" style={{ justifyContent: 'flex-end', marginTop: 10 }}>
        <button type="button" className="pbtn ol" disabled={saving} onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="pbtn wh" disabled={saving} onClick={() => onSave(action)}>
          {saving ? 'Saving…' : initial ? 'Save step' : 'Add step'}
        </button>
      </div>
    </section>
  );
}

function Actions({
  server,
  schedule,
  steps,
  runningStep,
  liveErrors,
  editable,
}: {
  server: ApiServer;
  schedule: Schedule;
  steps: Step[];
  runningStep: string | null;
  liveErrors: Record<string, string>;
  editable: boolean;
}) {
  const id = server.uuid;
  const qc = useQueryClient();
  const settings = usePublicSettings();
  const [editor, setEditor] = useState<{ step: Step | null; insertAt?: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const max = settings.data?.server?.max_schedule_step_count ?? null;
  const atLimit = max !== null && steps.length >= max;
  const actions = steps.map((s) => s.action as Action);
  const layout = useMemo(() => blockLayout(actions), [actions]);
  const unset = useMemo(
    () => unsetVariables(schedule.triggers as Trigger[], actions, schedule.condition as Condition),
    [schedule.triggers, schedule.condition, actions],
  );
  const refresh = () => qc.invalidateQueries({ queryKey: schedKey(id) });

  const run = async (fn: () => Promise<unknown>, ok: string, fail: string) => {
    setBusy(true);
    try {
      await fn();
      toast(ok);
      setEditor(null);
    } catch (e) {
      toastError(errMsg(e, fail));
    } finally {
      setBusy(false);
      void refresh();
    }
  };
  const nextOrder = () => (steps.length ? Math.max(...steps.map((s) => s.order)) + 1 : 1);
  const add = (a: Action, at?: number) =>
    run(
      async () => {
        const insertAt = at ?? steps.length;
        const created: Step[] = [await scheduleApi.addStep(id, schedule.uuid, a, nextOrder())];
        if (a.type === 'if')
          created.push(
            await scheduleApi.addStep(id, schedule.uuid, defaultAction('end_if'), nextOrder() + 1),
          );
        if (insertAt < steps.length) {
          const ids = steps.map((s) => s.uuid);
          ids.splice(insertAt, 0, ...created.map((c) => c.uuid));
          await scheduleApi.order(id, schedule.uuid, ids);
        }
      },
      'Step added',
      'Adding the step failed',
    );
  const move = (i: number, d: -1 | 1) => {
    const ids = steps.map((s) => s.uuid);
    const j = i + d;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j] as string, ids[i] as string];
    void run(() => scheduleApi.order(id, schedule.uuid, ids), 'Step moved', 'Reordering failed');
  };
  const del = async (s: Step) => {
    const actions = steps.map((x) => x.action as Action);
    const i = steps.findIndex((x) => x.uuid === s.uuid);
    const type = (s.action as Action).type;
    // An If goes with its whole block (branches, contents, End If) so nothing is left unbalanced.
    const end = type === 'if' ? matchingEndIf(actions, i) : -1;
    const block = end > i ? steps.slice(i, end + 1) : [s];
    const ok = await confirmDialog({
      title:
        block.length > 1
          ? `Delete this “If” block (${block.length} steps)?`
          : `Delete step “${STEP_SPECS[type].label}”?`,
      message:
        block.length > 1
          ? 'The If, its branches, the steps inside and its End If are all removed.'
          : undefined,
      confirmLabel: 'Delete',
      danger: true,
    });
    if (ok)
      void run(
        async () => {
          for (const x of [...block].reverse()) await scheduleApi.removeStep(id, schedule.uuid, x.uuid);
        },
        block.length > 1 ? 'Block deleted' : 'Step deleted',
        'Deleting the step failed',
      );
  };
  const addBranch = (i: number, type: 'else_if' | 'else') => {
    // insert before the matching End If / next branch of this If
    let depth = 0;
    let at = steps.length;
    for (let k = i + 1; k < steps.length; k++) {
      const t = (steps[k]?.action as Action | undefined)?.type;
      if (t === 'if') depth++;
      else if (t === 'end_if' && depth-- === 0) {
        at = k;
        break;
      } else if (depth === 0 && (t === 'else' || t === 'else_if') && type === 'else_if') {
        at = k;
        break;
      }
    }
    void add(defaultAction(type), at);
  };

  return (
    <>
      {unset.length ? (
        <div className="card ck2 wn" role="status">
          <Icon name="bell" />
          <span>
            {unset
              .map((v) => `The variable “${v}” is never set by this schedule, so it will not resolve.`)
              .join(' ')}
          </span>
        </div>
      ) : null}
      {editor ? (
        <StepEditor
          key={editor.step?.uuid ?? 'new'}
          initial={(editor.step?.action as Action) ?? null}
          saving={busy}
          onCancel={() => setEditor(null)}
          onSave={(a) =>
            editor.step
              ? void run(
                  () => scheduleApi.patchStep(id, schedule.uuid, editor.step?.uuid ?? '', a),
                  'Step saved',
                  'Saving the step failed',
                )
              : void add(a, editor.insertAt)
          }
        />
      ) : null}
      {!steps.length ? (
        <EmptyState
          action={
            editable ? (
              <button
                type="button"
                className="pbtn wh"
                disabled={atLimit}
                onClick={() => setEditor({ step: null })}
              >
                Create first step
              </button>
            ) : undefined
          }
        >
          This schedule has no steps yet.
        </EmptyState>
      ) : (
        <ol className="lst" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {steps.map((s, i) => {
            const a = s.action as Action;
            const spec = STEP_SPECS[a.type];
            const err = liveErrors[s.uuid] ?? s.error ?? null;
            const blockErr = layout.errors[i];
            const branch = a.type === 'if' || a.type === 'else_if';
            return (
              <li key={s.uuid} className="lr" style={{ paddingLeft: 12 + (layout.depth[i] ?? 0) * 24 }}>
                <span className="mute mono" style={{ minWidth: 22 }}>
                  {i + 1}
                </span>
                <div className="grow" style={{ minWidth: 0 }}>
                  <b>{spec.label}</b>{' '}
                  {stepBadges(a).map((b) => (
                    <span key={b} className="chip">
                      {b}
                    </span>
                  ))}
                  {runningStep === s.uuid ? <span className="chip">Running</span> : null}
                  {spec.fields && Object.keys(spec.fields).length ? (
                    <small
                      className="mono"
                      style={{
                        display: 'block',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {describeStep(a)}
                    </small>
                  ) : null}
                  {err ? <span className="bad">Last run: {err}</span> : null}
                  {blockErr ? (
                    <span style={{ color: 'var(--warn)', display: 'block' }}>{blockErr}</span>
                  ) : null}
                </div>
                {editable ? (
                  <Menu
                    label={`Actions for step ${i + 1}`}
                    placement="bottom-end"
                    trigger={(pp) => (
                      <button type="button" className="ib" aria-label={`Actions for step ${i + 1}`} {...pp}>
                        <Icon name="dots" />
                      </button>
                    )}
                    entries={[
                      ...(Object.keys(spec.fields).length
                        ? [{ type: 'item' as const, label: 'Edit', onSelect: () => setEditor({ step: s }) }]
                        : []),
                      {
                        type: 'item',
                        label: 'Insert step after',
                        disabled: atLimit,
                        onSelect: () => setEditor({ step: null, insertAt: i + 1 }),
                      },
                      ...(branch
                        ? [
                            {
                              type: 'item' as const,
                              label: 'Add else if',
                              disabled: atLimit,
                              onSelect: () => addBranch(i, 'else_if'),
                            },
                            {
                              type: 'item' as const,
                              label: 'Add else',
                              disabled:
                                atLimit ||
                                hasElse(
                                  steps.map((x) => x.action as Action),
                                  i,
                                ),
                              onSelect: () => addBranch(i, 'else'),
                            },
                          ]
                        : []),
                      ...(a.type === 'end_if' || a.type === 'else' || a.type === 'else_if'
                        ? []
                        : [
                            {
                              type: 'item' as const,
                              label: 'Duplicate',
                              disabled:
                                atLimit || (a.type === 'if' && max !== null && steps.length + 2 > max),
                              onSelect: () => void add(structuredClone(a), i + 1),
                            },
                          ]),
                      {
                        type: 'item',
                        label: 'Move up',
                        disabled: i === 0 || busy,
                        onSelect: () => move(i, -1),
                      },
                      {
                        type: 'item',
                        label: 'Move down',
                        disabled: i === steps.length - 1 || busy,
                        onSelect: () => move(i, 1),
                      },
                      { type: 'sep' },
                      a.type === 'end_if'
                        ? {
                            type: 'item',
                            label: 'Delete (delete its If instead)',
                            danger: true,
                            disabled: true,
                            onSelect: () => {},
                          }
                        : { type: 'item', label: 'Delete', danger: true, onSelect: () => void del(s) },
                    ]}
                  />
                ) : null}
              </li>
            );
          })}
        </ol>
      )}
      {editable && steps.length ? (
        <div className="hdr" style={{ marginTop: 8 }}>
          <button
            type="button"
            className="pbtn wh"
            disabled={atLimit || !!editor}
            title={atLimit ? `This schedule is limited to ${max} steps.` : undefined}
            onClick={() => setEditor({ step: null })}
          >
            <Icon name="plus" size={14} /> Add step
          </button>
          <small className="mute">
            {steps.length}
            {max !== null ? ` of ${max}` : ''} steps
          </small>
        </div>
      ) : null}
    </>
  );
}
