// New schedule (templates) and the schedule editor (design system Schedules dialogs), built like a sentence:
// When → Then, in order → Only if. Steps people use most are edited here (command, power, backup, wait); other
// Calagopus step types are kept as they are and shown in words. "Only if" is a switch for the common case
// (server running) and the full condition builder (ConditionBuilder) for everything else.
import type { ApiServer } from '@h0/core/api/types';
import { untilText } from '@h0/core/backups';
import { isMultiInstance } from '@h0/core/minecraft/gameRoot';
import { can } from '@h0/core/permissions';
import {
  type Action,
  type Condition,
  conditionProblem,
  defaultAction,
  describeStep,
  describeTrigger,
  type Trigger,
} from '@h0/core/schedules/model';
import { colourSlot, durationText, runsBetween, totalWait } from '@h0/core/schedules/page';
import {
  discordOf,
  discordStep,
  isDiscordWebhook,
  reorder,
  switchInstanceSteps,
  switchTarget,
} from '@h0/core/schedules/steps';
import { Button, ConfirmDialog, Icon, type IconName, Menu, RichDialog, Select, Switch, toast } from '@h0/ds';
import { useEffect, useState } from 'react';
import { useScheduleRuns } from '@/api/extras';
import { useInstances } from '@/features/instances/api';
import { type Draft, type Full, removeSchedule, runNow, saveColour, savedColours, saveSchedule } from './api';
import { ConditionBuilder } from './ConditionBuilder';
import { stepIcon } from './SchedulesPage';

const cmd = (command: string): Action => ({ ...defaultAction('send_command'), command }) as Action;
const wait = (ms: number): Action => ({ ...defaultAction('sleep'), duration: ms }) as Action;
const power = (action: 'start' | 'stop' | 'restart'): Action =>
  ({ ...defaultAction('send_power'), action }) as Action;
const cron = (schedule: string): Trigger => ({ type: 'cron', schedule }) as Trigger;

export interface Tpl {
  id: string;
  c: number;
  icon: IconName;
  name: string;
  what: string;
  when: string;
  popular?: boolean;
  make: (quiet: number | null) => Omit<Draft, 'enabled'>;
}
export const TEMPLATES: Tpl[] = [
  {
    id: 'restart',
    c: 1,
    icon: 'refresh',
    name: 'Nightly restart',
    what: 'Warns players at 5 and 1 minute, then restarts.',
    when: 'Daily at your quietest hour',
    popular: true,
    make: (q) => ({
      name: 'Nightly restart',
      triggers: [cron(`0 0 ${q ?? 4} * * *`)],
      condition: { type: 'server_state', state: 'running' } as Condition,
      steps: [
        cmd('say Restarting in 5 minutes'),
        wait(240_000),
        cmd('say Restarting in 1 minute!'),
        wait(55_000),
        cmd('save-all'),
        wait(5_000),
        power('restart'),
      ].map((action) => ({ action })),
    }),
  },
  {
    id: 'backup',
    c: 3,
    icon: 'shield',
    name: 'Regular backups',
    what: 'Saves the worlds, then a backup every few hours. Old ones follow your backup limit.',
    when: 'Every 6 hours',
    make: () => ({
      name: 'Regular backups',
      triggers: [cron('0 0 */6 * * *')],
      condition: { type: 'none' } as Condition,
      steps: [cmd('save-all'), wait(5_000), defaultAction('create_backup')].map((action) => ({ action })),
    }),
  },
  {
    id: 'announce',
    c: 5,
    icon: 'bell',
    name: 'Announcement',
    what: 'Repeats a message in chat, like a Discord link.',
    when: 'Every 30 minutes',
    make: () => ({
      name: 'Announcement',
      triggers: [cron('0 */30 * * * *')],
      condition: { type: 'server_state', state: 'running' } as Condition,
      steps: [{ action: cmd('say Join our Discord!') }],
    }),
  },
  {
    id: 'open',
    c: 2,
    icon: 'play',
    name: 'Opening hours',
    what: 'Starts the server for the evening on weekdays.',
    when: '18:00, Monday to Friday',
    make: () => ({
      name: 'Opening hours',
      triggers: [cron('0 0 18 * * 1,2,3,4,5')],
      condition: { type: 'none' } as Condition,
      steps: [{ action: power('start') }],
    }),
  },
  {
    id: 'lag',
    c: 4,
    icon: 'bolt',
    name: 'Lag clean-up',
    what: 'save-all, then clears dropped items.',
    when: 'Every 2 hours',
    make: () => ({
      name: 'Lag clean-up',
      triggers: [cron('0 0 */2 * * *')],
      condition: { type: 'server_state', state: 'running' } as Condition,
      steps: [
        cmd('say Clearing dropped items in 30 seconds'),
        wait(30_000),
        cmd('save-all'),
        cmd('kill @e[type=item]'),
      ].map((action) => ({ action })),
    }),
  },
];

export function NewScheduleDialog({
  open,
  s,
  tz,
  quietStart,
  count,
  onClose,
  onPick,
}: {
  open: boolean;
  s: ApiServer;
  tz: string;
  quietStart: number | null;
  count: number;
  onClose: () => void;
  onPick: (tpl: string | null) => void;
}) {
  const [pick, setPick] = useState<string>('restart');
  const limit = s.feature_limits.schedules;
  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title="New schedule"
      description="Start from a common one, or build your own."
      icon="calendar"
      iconTone="acc"
      size="lg"
      meta={
        <>
          <span>
            <Icon name="box" size={12} />
            {s.name}
          </span>
          <span>{tz}</span>
          {limit ? (
            <span>
              {count} of {limit} schedules
            </span>
          ) : null}
        </>
      }
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={!!limit && count >= limit}
            onClick={() => onPick(pick === 'blank' ? null : pick)}
          >
            Continue
          </Button>
        </>
      }
    >
      <div className="s2-tpls" role="radiogroup" aria-label="Template">
        {TEMPLATES.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`s2-tpl c${t.c}`}
            role="radio"
            aria-checked={pick === t.id}
            onClick={() => setPick(t.id)}
          >
            {t.popular ? <span className="chip">Popular</span> : null}
            <span className="ti">
              <Icon name={t.icon} size={18} />
            </span>
            <b>{t.name}</b>
            <small>{t.what}</small>
            <span className="when">
              <Icon name="clock" size={12} />
              {t.id === 'restart'
                ? `Daily at ${String(quietStart ?? 4).padStart(2, '0')}:00${quietStart !== null ? ' (your quietest hour)' : ''}`
                : t.when}
            </span>
          </button>
        ))}
        <button
          type="button"
          className="s2-tpl blank"
          role="radio"
          aria-checked={pick === 'blank'}
          onClick={() => setPick('blank')}
        >
          <span className="ti">
            <Icon name="plus" size={18} />
          </span>
          <b>Blank schedule</b>
          <small>Pick the time and the steps yourself.</small>
        </button>
      </div>
    </RichDialog>
  );
}

/* ---------------- When ---------------- */

type Repeat = 'hourly' | 'daily' | 'weekly' | 'cron';
interface When {
  repeat: Repeat;
  minute: number;
  hour: number;
  days: number[];
  cron: string;
}
const DAYS: [number, string, string][] = [
  [1, 'M', 'Monday'],
  [2, 'T', 'Tuesday'],
  [3, 'W', 'Wednesday'],
  [4, 'T', 'Thursday'],
  [5, 'F', 'Friday'],
  [6, 'S', 'Saturday'],
  [0, 'S', 'Sunday'],
];
function whenFromCron(expr: string): When {
  const f = expr.trim().split(/\s+/);
  const base: When = { repeat: 'cron', minute: 0, hour: 4, days: [0, 1, 2, 3, 4, 5, 6], cron: expr };
  if (f.length !== 6 || f[0] !== '0' || f[3] !== '*' || f[4] !== '*') return base;
  const m = /^\d+$/.test(f[1] ?? '') ? Number(f[1]) : null;
  if (m === null) return base;
  if (f[2] === '*' && f[5] === '*') return { ...base, repeat: 'hourly', minute: m };
  const h = /^\d+$/.test(f[2] ?? '') ? Number(f[2]) : null;
  if (h === null) return base;
  if (f[5] === '*') return { ...base, repeat: 'daily', minute: m, hour: h };
  if (/^[0-7](,[0-7])*$/.test(f[5] ?? ''))
    return {
      ...base,
      repeat: 'weekly',
      minute: m,
      hour: h,
      days: (f[5] ?? '').split(',').map((d) => Number(d) % 7),
    };
  return base;
}
function cronFromWhen(w: When): string {
  if (w.repeat === 'cron') return w.cron.trim();
  if (w.repeat === 'hourly') return `0 ${w.minute} * * * *`;
  if (w.repeat === 'daily' || w.days.length === 7) return `0 ${w.minute} ${w.hour} * * *`;
  return `0 ${w.minute} ${w.hour} * * ${[...w.days].sort().join(',')}`;
}

/* ---------------- Editor ---------------- */

const ADD: { label: string; icon: IconName; make: () => Action; group: string }[] = [
  { label: 'Send a command', icon: 'list', make: () => cmd(''), group: 'Server' },
  { label: 'Restart, start or stop', icon: 'refresh', make: () => power('restart'), group: 'Server' },
  { label: 'Back up', icon: 'shield', make: () => defaultAction('create_backup'), group: 'Server' },
  { label: 'Wait', icon: 'clock', make: () => wait(60_000), group: 'Flow' },
  { label: 'Discord message', icon: 'bell', make: () => discordStep('', ''), group: 'Flow' },
];

export function Editor({
  s,
  tz,
  f,
  template,
  quietStart,
  open,
  onClose,
  onSaved,
}: {
  s: ApiServer;
  tz: string;
  f: Full | null;
  template: string | null;
  quietStart: number | null;
  open: boolean;
  onClose: () => void;
  onSaved: () => unknown;
}) {
  const id = s.uuid_short;
  const [d, setD] = useState<Draft | null>(null);
  const [slot, setSlot] = useState(1);
  const [when, setWhen] = useState<When | null>(null);
  const [editStep, setEditStep] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState(false);
  const [drag, setDrag] = useState<{ from: number; over: number } | null>(null);
  // The builder stays open once shown, even if the condition becomes simple again while editing
  const [advanced, setAdvanced] = useState(false);
  // extension v1.0 records every run: "Ran N times" in the header
  const ran = useScheduleRuns(id, open && !!f && can(s, 'schedules.read')).data?.schedules[f?.s.uuid ?? '']
    ?.total;
  // Switch instance steps: one Add menu row per instance (H0rizon egg servers only)
  const multi = isMultiInstance(s);
  const inst = useInstances(id, open && multi && can(s, 'files.read-content'), false).data;
  useEffect(() => {
    if (!open) return;
    const tpl = TEMPLATES.find((t) => t.id === template);
    const draft: Draft = f
      ? {
          name: f.s.name,
          enabled: f.s.enabled,
          triggers: f.s.triggers,
          condition: f.s.condition,
          steps: f.steps.map((x) => ({ uuid: x.uuid, action: x.action })),
        }
      : tpl
        ? { ...tpl.make(quietStart), enabled: true }
        : {
            name: '',
            enabled: true,
            triggers: [cron('0 0 4 * * *')],
            condition: { type: 'none' } as Condition,
            steps: [],
          };
    setD(draft);
    const c = draft.triggers.find((t) => t.type === 'cron') as { schedule: string } | undefined;
    setWhen(c ? whenFromCron(c.schedule) : null);
    setSlot(f ? colourSlot(f.s.uuid, savedColours()[f.s.uuid]) : (tpl?.c ?? 1));
    setEditStep(null);
    setAdvanced(!isSimple(draft.condition));
  }, [open, f, template, quietStart]);
  if (!d) return null;
  const cronStr = when ? cronFromWhen(when) : null;
  const triggers: Trigger[] = [
    ...(cronStr ? [cron(cronStr)] : []),
    ...d.triggers.filter((t) => t.type !== 'cron'),
  ];
  const next = runsBetween(triggers, new Date(), new Date(Date.now() + 30 * 86_400_000), tz, 4);
  const running = d.condition.type === 'server_state';
  const set = (p: Partial<Draft>) => setD({ ...d, ...p });
  const setStep = (i: number, a: Action) =>
    set({ steps: d.steps.map((x, k) => (k === i ? { ...x, action: a } : x)) });
  const insert = (i: number, a: Action) => {
    const steps = [...d.steps];
    steps.splice(i, 0, { action: a });
    set({ steps });
    setEditStep(i);
  };
  const insertMany = (i: number, as: Action[]) => {
    const steps = [...d.steps];
    steps.splice(i, 0, ...as.map((action) => ({ action })));
    set({ steps });
  };
  const drop = (to: number) => {
    if (drag) set({ steps: reorder(d.steps, drag.from, to) });
    setDrag(null);
  };
  const switchRows = (at: () => number) =>
    (inst?.items ?? []).map((x) => ({
      label: `Switch to ${x.meta?.name || x.slug}`,
      icon: 'layers' as const,
      onSelect: () => insertMany(at(), switchInstanceSteps(x.slug)),
    }));
  const move = (i: number, dir: -1 | 1) => {
    const steps = [...d.steps];
    const j = i + dir;
    if (j < 0 || j >= steps.length) return;
    [steps[i], steps[j]] = [steps[j] as Draft['steps'][number], steps[i] as Draft['steps'][number]];
    set({ steps });
  };
  const bad = !d.name.trim()
    ? 'Give it a name.'
    : !triggers.length
      ? 'Pick when it runs.'
      : !d.steps.length
        ? 'Add at least one step.'
        : conditionProblem(d.condition, s.limits);
  const save = async () => {
    if (bad) return toast({ title: bad, tone: 'error' });
    setBusy(true);
    try {
      const uuid = await saveSchedule(id, f, { ...d, name: d.name.trim(), triggers });
      saveColour(uuid, slot);
      toast({ title: f ? 'Schedule saved' : 'Schedule created', tone: 'ok' });
      onClose();
      await onSaved();
    } catch (e) {
      toast({ title: 'Couldn’t save the schedule', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const hh = (n: number) => String(n).padStart(2, '0');
  return (
    <>
      <RichDialog
        open={open}
        onOpenChange={(o) => !o && onClose()}
        title={f ? `Edit ${f.s.name}` : 'New schedule'}
        description={`Runs on ${s.name}. Changes apply from the next run.`}
        tile={
          <span
            className={`dic c${slot}`}
            style={{ background: 'color-mix(in srgb,var(--cc) 22%,transparent)', color: 'var(--text)' }}
          >
            <Icon name="calendar" size={18} />
          </span>
        }
        meta={
          f?.s.last_run || ran ? (
            <>
              {ran ? (
                <span>
                  <Icon name="check" size={12} />
                  Ran {ran} {ran === 1 ? 'time' : 'times'}
                </span>
              ) : null}
              {f?.s.last_run ? (
                <span>
                  Last ran{' '}
                  {new Date(f.s.last_run).toLocaleString('en-GB', {
                    timeZone: tz,
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                </span>
              ) : null}
            </>
          ) : undefined
        }
        size="xl"
        bodyClass="h0-p0"
        footerStart={
          <>
            {f && can(s, 'schedules.delete') ? (
              <Button variant="ghost" className="dng" icon="trash" onClick={() => setDel(true)}>
                Delete…
              </Button>
            ) : null}
            <span className="keys">
              <kbd>Ctrl S</kbd>Save
            </span>
          </>
        }
        footer={
          <>
            {f ? (
              <Button
                variant="outline"
                icon="play"
                onClick={() =>
                  void runNow(id, f.s.uuid).then(
                    () => toast({ title: `${f.s.name} started`, tone: 'working' }),
                    (e) =>
                      toast({ title: 'Couldn’t run it', description: (e as Error).message, tone: 'error' }),
                  )
                }
              >
                Run now
              </Button>
            ) : null}
            <Button variant="primary" busy={busy} onClick={() => void save()}>
              Save
            </Button>
          </>
        }
      >
        {/* biome-ignore lint/a11y/noStaticElementInteractions: Ctrl S saves, as the footer hint says */}
        <div
          className="s2-ed"
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
              e.preventDefault();
              void save();
            }
          }}
        >
          <div className="l">
            <div className="s2-nmrow">
              <div className="fl">
                <label htmlFor="sn">Name</label>
                <input
                  id="sn"
                  className="inp"
                  value={d.name}
                  maxLength={255}
                  onChange={(e) => set({ name: e.target.value })}
                  placeholder="Daily restart"
                />
              </div>
              <div className="fl">
                <span className="h0-lbl">Colour</span>
                <div className="s2-sw" role="radiogroup" aria-label="Colour">
                  {[1, 2, 3, 4, 5].map((c) => (
                    <button
                      key={c}
                      type="button"
                      className={`c${c}`}
                      role="radio"
                      aria-checked={slot === c}
                      aria-label={`Colour ${c}`}
                      onClick={() => setSlot(c)}
                    />
                  ))}
                </div>
              </div>
            </div>
            <section className="s2-blk">
              <div className="bh2">
                <span className="tg3">
                  <Icon name="clock" size={14} />
                </span>
                When
                <small>{triggers.map((t) => describeTrigger(t)).join(' · ')}</small>
              </div>
              {when ? (
                <>
                  <div className="s2-when">
                    <div className="fl">
                      <span className="h0-lbl" id="rep">
                        Repeats
                      </span>
                      <div className="seg" role="radiogroup" aria-labelledby="rep">
                        {(['hourly', 'daily', 'weekly', 'cron'] as Repeat[]).map((r) => (
                          <button
                            key={r}
                            type="button"
                            role="radio"
                            aria-checked={when.repeat === r}
                            className={when.repeat === r ? 'on' : undefined}
                            onClick={() =>
                              setWhen({
                                ...when,
                                repeat: r,
                                cron: r === 'cron' ? cronFromWhen(when) : when.cron,
                              })
                            }
                          >
                            {r[0]?.toUpperCase()}
                            {r.slice(1)}
                          </button>
                        ))}
                      </div>
                    </div>
                    {when.repeat === 'cron' ? (
                      <div className="fl">
                        <label htmlFor="scron">Cron (seconds first)</label>
                        <input
                          id="scron"
                          className="inp mono"
                          value={when.cron}
                          onChange={(e) => setWhen({ ...when, cron: e.target.value })}
                        />
                      </div>
                    ) : (
                      <div className="fl">
                        <label htmlFor="sat">At</label>
                        <input
                          id="sat"
                          className="inp mono"
                          type="time"
                          value={
                            when.repeat === 'hourly'
                              ? `00:${hh(when.minute)}`
                              : `${hh(when.hour)}:${hh(when.minute)}`
                          }
                          onChange={(e) => {
                            const [h = '0', m = '0'] = e.target.value.split(':');
                            setWhen({ ...when, hour: Number(h), minute: Number(m) });
                          }}
                        />
                      </div>
                    )}
                    {when.repeat === 'weekly' ? (
                      <div className="fl">
                        <span className="h0-lbl" id="don">
                          On
                        </span>
                        <div className="dpk" role="group" aria-labelledby="don">
                          {DAYS.map(([n, l, full]) => (
                            <button
                              key={n}
                              type="button"
                              aria-pressed={when.days.includes(n)}
                              aria-label={full}
                              onClick={() =>
                                setWhen({
                                  ...when,
                                  days: when.days.includes(n)
                                    ? when.days.filter((x) => x !== n)
                                    : [...when.days, n],
                                })
                              }
                            >
                              {l}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </div>
                  <div className="cronp">
                    <Icon name="bulb" size={14} />
                    <span className="grow">
                      {quietStart !== null && when.repeat !== 'hourly' && when.repeat !== 'cron'
                        ? (when.hour - quietStart + 24) % 24 < 4
                          ? `${hh(when.hour)}:${hh(when.minute)} is in your quietest hours`
                          : `Fewest players between ${hh(quietStart)}:00 and ${hh((quietStart + 4) % 24)}:00`
                        : `Times are in ${tz}`}
                    </span>
                    <code>{cronStr}</code>
                  </div>
                </>
              ) : (
                <span className="hint">Starts on an event, not a time.</span>
              )}
            </section>
            <section className="s2-blk">
              <div className="bh2">
                <span className="tg3">
                  <Icon name="bolt" size={14} />
                </span>
                Then, in order
                <small>
                  {totalWait(d.steps.map((x) => x.action))
                    ? `about ${durationText(totalWait(d.steps.map((x) => x.action)))}`
                    : ''}
                </small>
              </div>
              <div className="s2-steps">
                {d.steps.map((st, i) => (
                  <div key={st.uuid ?? `n${i}`} style={{ display: 'contents' }}>
                    {i ? (
                      <div className="s2-ins">
                        <Menu
                          align="start"
                          trigger={
                            <button type="button" aria-label={`Insert a step before step ${i + 1}`}>
                              <Icon name="plus" size={12} />
                            </button>
                          }
                          items={ADD.map((a) => ({
                            label: a.label,
                            icon: a.icon,
                            onSelect: () => insert(i, a.make()),
                          }))}
                        />
                      </div>
                    ) : null}
                    {/* biome-ignore lint/a11y/noStaticElementInteractions: dragging is a mouse shortcut; the grip menu (Move up, Move down) is the keyboard way */}
                    <div
                      className={`s2-step${drag?.from === i ? ' h0-dragging' : ''}${drag && drag.over === i && drag.from !== i ? ' h0-dropin' : ''}`}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', String(i));
                        setDrag({ from: i, over: i });
                      }}
                      onDragOver={(e) => {
                        if (!drag) return;
                        e.preventDefault();
                        if (drag.over !== i) setDrag({ ...drag, over: i });
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        drop(drag && i > drag.from ? i + 1 : i);
                      }}
                      onDragEnd={() => setDrag(null)}
                    >
                      <span className="n">{i + 1}</span>
                      <span className="si">
                        <Icon name={stepIcon(st.action)} size={14} />
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <b>{stepTitle(st.action)}</b>
                        {editStep === i ? (
                          <StepFields a={st.action} onChange={(a) => setStep(i, a)} />
                        ) : switchTarget(st.action) ? (
                          <small>
                            Runs{' '}
                            {inst?.items.find((x) => x.slug === switchTarget(st.action))?.meta?.name ||
                              switchTarget(st.action)}{' '}
                            from now on
                          </small>
                        ) : discordOf(st.action) ? (
                          <small>
                            {discordOf(st.action)?.message ||
                              (isDiscordWebhook(discordOf(st.action)?.url ?? '')
                                ? '(no message yet)'
                                : 'Add the webhook link and a message')}
                          </small>
                        ) : st.action.type === 'send_command' ? (
                          <code>{(st.action as { command?: string }).command || '(empty)'}</code>
                        ) : (
                          <small>{describeStep(st.action)}</small>
                        )}
                      </div>
                      <span className="acts">
                        {EDITABLE.has(st.action.type) || discordOf(st.action) ? (
                          <button
                            type="button"
                            className="ib"
                            aria-label={`Edit step ${i + 1}`}
                            onClick={() => setEditStep(editStep === i ? null : i)}
                          >
                            <Icon name={editStep === i ? 'check' : 'edit'} size={14} />
                          </button>
                        ) : null}
                        <Menu
                          trigger={
                            <button
                              type="button"
                              className="ib h0-grip"
                              aria-label={`Move step ${i + 1}`}
                              title="Drag to reorder, or click for Move up and down"
                            >
                              <Icon name="grip" size={14} />
                            </button>
                          }
                          items={[
                            ...(i > 0
                              ? [{ label: 'Move up', icon: 'up' as const, onSelect: () => move(i, -1) }]
                              : []),
                            ...(i < d.steps.length - 1
                              ? [{ label: 'Move down', icon: 'chev' as const, onSelect: () => move(i, 1) }]
                              : []),
                            { kind: 'separator' as const },
                            {
                              label: 'Remove step',
                              icon: 'trash' as const,
                              danger: true,
                              onSelect: () => set({ steps: d.steps.filter((_, k) => k !== i) }),
                            },
                          ]}
                        />
                      </span>
                    </div>
                  </div>
                ))}
              </div>
              <div className="s2-add">
                <Menu
                  align="start"
                  trigger={
                    <Button variant="outline" size="sm" icon="plus">
                      Add step
                    </Button>
                  }
                  items={[
                    { kind: 'label' as const, label: 'Server' },
                    ...ADD.filter((a) => a.group === 'Server').map((a) => ({
                      label: a.label,
                      icon: a.icon,
                      onSelect: () => insert(d.steps.length, a.make()),
                    })),
                    ...switchRows(() => d.steps.length),
                    { kind: 'separator' as const },
                    { kind: 'label' as const, label: 'Flow' },
                    ...ADD.filter((a) => a.group === 'Flow').map((a) => ({
                      label: a.label,
                      icon: a.icon,
                      onSelect: () => insert(d.steps.length, a.make()),
                    })),
                  ]}
                />
              </div>
            </section>
            <section className="s2-blk">
              <div className="bh2">
                <span className="tg3">
                  <Icon name="help" size={14} />
                </span>
                Only if
                <small>Skipped runs don’t count as failures</small>
              </div>
              <div className="s2-cond">
                {!advanced ? (
                  <div className="swr">
                    <div className="grow">
                      <b>The server is running</b>
                      <small className="hint" style={{ display: 'block' }}>
                        Otherwise there’s nothing to restart or tell.
                      </small>
                    </div>
                    <Switch
                      label="Only if running"
                      checked={running}
                      onChange={(on) =>
                        set({
                          condition: (on
                            ? { type: 'server_state', state: 'running' }
                            : { type: 'none' }) as Condition,
                        })
                      }
                    />
                  </div>
                ) : (
                  <ConditionBuilder
                    value={d.condition}
                    onChange={(condition) => set({ condition })}
                    limits={s.limits}
                  />
                )}
                {!advanced ? (
                  <button
                    type="button"
                    className="h0-cb-add"
                    onClick={() => {
                      setAdvanced(true);
                      set({ condition: { type: 'and', conditions: running ? [d.condition] : [] } });
                    }}
                  >
                    <Icon name="plus" size={14} />
                    More checks (uptime, usage, files, variables)
                  </button>
                ) : null}
              </div>
            </section>
          </div>
          <div className="r">
            <span className="s2-rh">Next runs</span>
            <div className={`s2-nr c${slot}`}>
              {next.length ? (
                next.map((n, k) => (
                  <div key={n.getTime()}>
                    <span className="d" />
                    {n.toLocaleString('en-GB', {
                      weekday: 'short',
                      day: 'numeric',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                      timeZone: tz,
                    })}
                    <small>{k === 0 ? untilText(n) : ''}</small>
                  </div>
                ))
              ) : (
                <div>
                  <span className="d" />
                  No timed runs
                </div>
              )}
            </div>
            {f ? (
              <div className="s2-mini">
                <small>Last run</small>
                <span className="cn-st">
                  {f.s.last_run
                    ? new Date(f.s.last_run).toLocaleString('en-GB', {
                        timeZone: tz,
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })
                    : 'Hasn’t run yet'}
                </span>
              </div>
            ) : null}
            <div className="s2-mini">
              <small>Enabled</small>
              <Switch label="Schedule on" checked={d.enabled} onChange={(on) => set({ enabled: on })} />
            </div>
          </div>
        </div>
      </RichDialog>
      <ConfirmDialog
        open={del}
        onOpenChange={setDel}
        title={`Delete ${f?.s.name ?? ''}?`}
        description="It stops running. Backups it made stay."
        icon="trash"
        tone="bad"
        confirmLabel="Delete schedule"
        onConfirm={async () => {
          setDel(false);
          if (!f) return;
          try {
            await removeSchedule(id, f.s.uuid);
            toast({ title: `${f.s.name} deleted`, tone: 'ok' });
            onClose();
            await onSaved();
          } catch (e) {
            toast({ title: 'Couldn’t delete it', description: (e as Error).message, tone: 'error' });
          }
        }}
      />
    </>
  );
}

/** The switch covers "always" and "only while running"; anything else opens the builder. */
const isSimple = (c: Condition) =>
  c.type === 'none' || (c.type === 'server_state' && (c as { state: string }).state === 'running');

const STEP_TITLE: Record<string, string> = {
  send_command: 'Send a command',
  send_power: 'Power',
  create_backup: 'Back up',
  sleep: 'Wait',
};
const EDITABLE = new Set(['send_command', 'send_power', 'sleep']);
const stepTitle = (a: Action) =>
  switchTarget(a)
    ? 'Switch instance'
    : discordOf(a)
      ? 'Discord message'
      : (STEP_TITLE[a.type] ?? describeStep(a));

function StepFields({ a, onChange }: { a: Action; onChange: (a: Action) => void }) {
  const dc = discordOf(a);
  if (dc)
    return (
      <div style={{ display: 'grid', gap: 6, width: '100%' }}>
        <input
          className="inp mono"
          aria-label="Discord webhook link"
          value={dc.url}
          placeholder="https://discord.com/api/webhooks/…"
          aria-invalid={dc.url && !isDiscordWebhook(dc.url) ? true : undefined}
          onChange={(e) => onChange(discordStep(e.target.value, dc.message))}
        />
        <input
          className="inp"
          aria-label="Message"
          value={dc.message}
          maxLength={2000}
          placeholder="The server restarts in 5 minutes"
          onChange={(e) => onChange(discordStep(dc.url, e.target.value))}
        />
        <small className="hint">Discord › Server Settings › Integrations › Webhooks › Copy Webhook URL</small>
      </div>
    );
  if (a.type === 'send_command')
    return (
      <input
        className="inp mono"
        aria-label="Command"
        value={(a as { command?: string }).command ?? ''}
        placeholder="say Hello"
        onChange={(e) => onChange({ ...a, command: e.target.value } as Action)}
      />
    );
  if (a.type === 'send_power')
    return (
      <Select
        label="Power action"
        value={(a as { action?: string }).action ?? 'restart'}
        onChange={(v) => onChange({ ...a, action: v } as Action)}
        options={[
          { value: 'restart', label: 'Restart' },
          { value: 'start', label: 'Start' },
          { value: 'stop', label: 'Stop' },
          { value: 'kill', label: 'Kill' },
        ]}
      />
    );
  if (a.type === 'sleep')
    return (
      <div className="ig2" style={{ flex: '0 0 160px' }}>
        <input
          aria-label="Seconds"
          inputMode="numeric"
          value={String(Math.round(Number((a as { duration?: number }).duration ?? 0) / 1000))}
          onChange={(e) =>
            onChange({ ...a, duration: Number(e.target.value.replace(/\D/g, '') || 0) * 1000 } as Action)
          }
        />
        <span>seconds</span>
      </div>
    );
  return null;
}
