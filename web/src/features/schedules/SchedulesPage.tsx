// Schedules (design system Schedules): a 24-hour / 7-day timeline with one coloured lane per schedule, the quiet
// window from player history, the list with filters, Best time to restart and Recent runs. Creating and editing
// happen in dialogs (./Editor.tsx), so the timeline stays put.
import type { ApiServer } from '@h0/core/api/types';
import { can } from '@h0/core/permissions';
import { platform } from '@h0/core/platform';
import { type Action, describeStep, describeTrigger } from '@h0/core/schedules/model';
import {
  colourSlot,
  hourlyAverage,
  kindOf,
  lastResult,
  quietWindow,
  runsBetween,
} from '@h0/core/schedules/page';
import {
  Alert,
  Button,
  Dot,
  EmptyState,
  Icon,
  IconButton,
  type IconName,
  Menu,
  Skeleton,
  Switch,
  ToggleGroup,
  toast,
} from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useScheduleRuns } from '@/api/extras';
import { getPlayerHistory } from '@/api/h0rizon';
import { useServer } from '@/features/server/queries';
import { LockBanner } from '@/features/server/ServerLayout';
import { Announcements } from '@/shell/Announcements';
import {
  abortSchedule,
  duplicateSchedule,
  exportSchedule,
  type Full,
  importSchedule,
  removeSchedule,
  runNow,
  savedColours,
  schedKey,
  setEnabled,
  useRunStates,
  useSchedules,
} from './api';
import { Editor, NewScheduleDialog, TEMPLATES } from './Editor';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
type Tab = 'all' | 'restart' | 'backup' | 'command' | 'paused';

/** Minutes the zone is ahead of UTC at `d`. */
function tzOffset(tz: string, d: Date): number {
  try {
    const p = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'longOffset' }).formatToParts(d);
    const m = /GMT([+-])(\d{2}):?(\d{2})?/.exec(p.find((x) => x.type === 'timeZoneName')?.value ?? '');
    return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0)) : 0;
  } catch {
    return 0;
  }
}
/** Midnight of `now`'s day in `tz`, as an instant. */
function dayStart(tz: string, now: Date): Date {
  const off = tzOffset(tz, now);
  const local = new Date(now.getTime() + off * 60_000);
  const mid = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  return new Date(mid - off * 60_000);
}
const hhmm = (d: Date, tz: string) =>
  d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz });

export const ICON: Record<string, IconName> = { restart: 'refresh', backup: 'shield', command: 'list' };
export function stepIcon(a: Action): IconName {
  switch (a.type) {
    case 'send_command':
      return 'list';
    case 'send_power':
      return 'refresh';
    case 'create_backup':
      return 'shield';
    case 'sleep':
      return 'clock';
    default:
      return 'bolt';
  }
}
/** A short label for a lane mark: the power action, Backup, or the schedule's first word. */
function markLabel(f: Full): string {
  const p = f.steps.find((x) => x.action.type === 'send_power')?.action as { action?: string } | undefined;
  if (p?.action) return p.action[0]?.toUpperCase() + p.action.slice(1);
  if (f.steps.some((x) => x.action.type === 'create_backup')) return 'Backup';
  return f.s.name.split(/\s+/)[0] ?? 'Run';
}

/** "in 36 m", "in 14 h 36 m", "in 2 d 3 h" (the preview's wording). */
export function inText(at: Date, now: Date): string {
  const m = Math.max(0, Math.round((at.getTime() - now.getTime()) / 60000));
  if (m < 60) return `in ${m} m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `in ${h} h${m % 60 ? ` ${m % 60} m` : ''}`;
  return `in ${Math.floor(h / 24)} d${h % 24 ? ` ${h % 24} h` : ''}`;
}

/** "04:00", "04:00 tomorrow" or "Mon 04:00", in the server's time zone. */
function whenText(at: Date, now: Date, tz: string): string {
  const day = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: tz });
  const t = at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: tz });
  if (day(at) === day(now)) return t;
  if (day(at) === day(new Date(now.getTime() + DAY))) return `${t} tomorrow`;
  return `${at.toLocaleDateString('en-GB', { weekday: 'short', timeZone: tz })} ${t}`;
}

export function SchedulesPage() {
  const { id } = useParams({ strict: false }) as { id: string };
  const server = useServer(id);
  if (!server.data) return <div className="s2" aria-busy="true" />;
  return <Schedules s={server.data} />;
}

function Schedules({ s }: { s: ApiServer }) {
  const id = s.uuid_short;
  const qc = useQueryClient();
  const tz = s.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const list = useSchedules(id, can(s, 'schedules.read'));
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);
  const hist = useQuery({
    queryKey: ['server', id, 'players', 'history', '28d'],
    queryFn: () => getPlayerHistory(id, Date.now() - 28 * DAY, Date.now(), 28 * 24),
    staleTime: 10 * 60_000,
    retry: false,
  });
  const avg = useMemo(() => (hist.data?.length ? hourlyAverage(hist.data, tz) : null), [hist.data, tz]);
  const quiet = avg ? quietWindow(avg, 4) : null;
  const [range, setRange] = useState<'24h' | '7d'>('24h');
  const [tab, setTab] = useState<Tab>('all');
  const [find, setFind] = useState('');
  const [editing, setEditing] = useState<Full | 'new' | null>(null);
  const [picking, setPicking] = useState(false);
  const [draftTpl, setDraftTpl] = useState<string | null>(null);
  const colours = savedColours();
  const all = list.data ?? [];
  const slot = (f: Full) => colourSlot(f.s.uuid, colours[f.s.uuid]);
  const refresh = () => qc.invalidateQueries({ queryKey: schedKey(id) });

  const from = dayStart(tz, now);
  const span = range === '24h' ? DAY : 7 * DAY;
  const to = new Date(from.getTime() + span);
  const pct = (d: Date) => ((d.getTime() - from.getTime()) / span) * 100;
  const nexts = all
    .filter((f) => f.s.enabled)
    .map((f) => ({ f, at: runsBetween(f.s.triggers, now, new Date(now.getTime() + 8 * DAY), tz, 1)[0] }))
    .filter((x): x is { f: Full; at: Date } => !!x.at)
    .sort((a, b) => a.at.getTime() - b.at.getTime());
  const failedToday = all.filter((f) => f.s.last_failure && new Date(f.s.last_failure) >= from).length;
  const counts = {
    all: all.length,
    restart: all.filter((f) => kindOf(f.steps.map((x) => x.action)) === 'restart').length,
    backup: all.filter((f) => kindOf(f.steps.map((x) => x.action)) === 'backup').length,
    command: all.filter((f) => kindOf(f.steps.map((x) => x.action)) === 'command').length,
    paused: all.filter((f) => !f.s.enabled).length,
  };
  const shown = all.filter(
    (f) =>
      (tab === 'all' || (tab === 'paused' ? !f.s.enabled : kindOf(f.steps.map((x) => x.action)) === tab)) &&
      (!find || f.s.name.toLowerCase().includes(find.toLowerCase())),
  );
  // extension v1.0 run history (null = not installed: one result per schedule from core's last_run/last_failure)
  const runs = useScheduleRuns(id, can(s, 'schedules.read')).data ?? null;
  const byId = new Map(all.map((f) => [f.s.uuid, f]));
  const fromExt = runs
    ? Object.entries(runs.schedules)
        .flatMap(([sid, h]) => {
          const f = byId.get(sid);
          return f ? h.runs.map((r) => ({ f, at: r.at, ok: r.ok })) : [];
        })
        .sort((a, b) => b.at.localeCompare(a.at))
        .slice(0, 5)
    : null;
  const recent =
    (fromExt?.length ? fromExt : null) ??
    all
      .flatMap((f) => [
        ...(f.s.last_run ? [{ f, at: f.s.last_run, ok: lastResult(f.s) !== 'failed' }] : []),
        ...(f.s.last_failure && f.s.last_failure !== f.s.last_run
          ? [{ f, at: f.s.last_failure, ok: false }]
          : []),
      ])
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, 5);
  const latestFail = recent.find((r) => !r.ok);
  // a restart that already runs inside the quiet window (the Best time card says so)
  const hourIn = (d: Date) =>
    Number(d.toLocaleTimeString('en-GB', { hour: '2-digit', hour12: false, timeZone: tz }));
  const inWindow = quiet
    ? nexts.find(
        (x) =>
          kindOf(x.f.steps.map((st) => st.action)) === 'restart' &&
          (hourIn(x.at) - quiet.start + 24) % 24 < 4,
      )?.f
    : undefined;
  const canEdit = can(s, 'schedules.update');
  const canCreate = can(s, 'schedules.create');
  const states = useRunStates(
    id,
    all.map((f) => f.s.uuid),
    can(s, 'schedules.read'),
  );
  const fileIn = useRef<HTMLInputElement>(null);
  const fail = (title: string) => (e: unknown) =>
    toast({ title, description: (e as Error).message, tone: 'error' });
  const onImport = async (file: File | undefined) => {
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      await importSchedule(id, data);
      toast({ title: `${data?.name ?? 'Schedule'} imported`, tone: 'ok' });
      void refresh();
    } catch (e) {
      fail('Couldn’t import that file')(
        e instanceof SyntaxError ? new Error('It isn’t a schedule file.') : e,
      );
    }
  };
  const toggle = async (f: Full, on: boolean) => {
    try {
      await setEnabled(id, f.s.uuid, on);
      await refresh();
    } catch (e) {
      toast({ title: 'Couldn’t change it', description: (e as Error).message, tone: 'error' });
    }
  };

  return (
    <div className="s2">
      <div className="fm2-h">
        <div className="grow">
          <h2>Schedules</h2>
          <div className="meta">
            <span>
              <Icon name="calendar" size={13} />
              {all.length} {all.length === 1 ? 'schedule' : 'schedules'}
            </span>
            <span>·</span>
            <span>{all.filter((f) => f.s.enabled).length} on</span>
            <span>·</span>
            <span>{tz}</span>
            {failedToday ? (
              <>
                <span>·</span>
                <span className="cn-st">
                  <Dot tone="error" />
                  {failedToday} failed today
                </span>
              </>
            ) : null}
          </div>
        </div>
        <Link
          className="pbtn ol"
          to="/servers/$id/activity"
          params={{ id }}
          search={{ q: 'schedule' } as never}
          aria-label="Run history"
        >
          <Icon name="clock" size={14} />
          <span className="lbx">Run history</span>
        </Link>
        {canCreate ? (
          <>
            <Button
              variant="outline"
              icon="upload"
              aria-label="Import a schedule"
              onClick={() => fileIn.current?.click()}
            >
              <span className="lbx">Import</span>
            </Button>
            <input
              ref={fileIn}
              type="file"
              accept="application/json,.json"
              hidden
              aria-label="Import a schedule file"
              onChange={(e) => {
                void onImport(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <Button variant="primary" icon="plus" onClick={() => setPicking(true)}>
              New schedule
            </Button>
          </>
        ) : null}
      </div>
      <Announcements server={s.uuid} />
      <LockBanner s={s} />
      {!list.isPending && !all.length ? (
        <StartHere
          canCreate={canCreate}
          quietStart={quiet?.start ?? null}
          onPick={(tpl) => {
            setDraftTpl(tpl);
            setEditing('new');
          }}
        />
      ) : null}
      {!list.isPending && !all.length ? null : (
        <section className="card s2-tl">
          <div className="hd" style={{ marginBottom: 8 }}>
            <h3>{range === '24h' ? 'Next 24 hours' : 'This week'}</h3>
            <small>{tz}</small>
            <span className="grow" />
            <ToggleGroup
              label="Range"
              outline
              value={range}
              onChange={(v) => setRange(v as '24h' | '7d')}
              options={[
                { value: '24h', label: '24 hours' },
                { value: '7d', label: '7 days' },
              ]}
            />
          </div>
          <div className="s2-lanes" dir="ltr">
            {all.map((f) => {
              const runs = runsBetween(f.s.triggers, from, to, tz, 400);
              const c = `c${slot(f)}`;
              const many = runs.length > 8;
              return (
                <Lane key={f.s.uuid} c={c} off={!f.s.enabled} name={f.s.name}>
                  {f.s.enabled
                    ? runs.map((d) =>
                        many ? (
                          <span
                            key={d.getTime()}
                            className={d < now ? 't past' : 't'}
                            style={{ insetInlineStart: `${pct(d).toFixed(2)}%` }}
                          />
                        ) : (
                          <span
                            key={d.getTime()}
                            className={d < now ? 'm past' : 'm'}
                            style={{ insetInlineStart: `${pct(d).toFixed(2)}%` }}
                          >
                            <span>
                              {hhmm(d, tz)}{' '}
                              {d < now &&
                              lastResult(f.s) === 'failed' &&
                              f.s.last_failure &&
                              Math.abs(new Date(f.s.last_failure).getTime() - d.getTime()) < HOUR
                                ? 'Failed'
                                : markLabel(f)}
                            </span>
                          </span>
                        ),
                      )
                    : null}
                </Lane>
              );
            })}
            <div className="s2-ov">
              {quiet && range === '24h' ? (
                <div
                  className="s2-quiet"
                  style={{ insetInlineStart: `${(quiet.start / 24) * 100}%`, width: `${(4 / 24) * 100}%` }}
                >
                  <span>Quiet · fewest players</span>
                </div>
              ) : null}
              <div className="s2-now" style={{ insetInlineStart: `${pct(now).toFixed(2)}%` }}>
                <b>Now {hhmm(now, tz)}</b>
              </div>
            </div>
            <span />
            <div className="s2-hrs">
              {range === '24h'
                ? ['00', '04', '08', '12', '16', '20', '24'].map((h) => <span key={h}>{h}</span>)
                : Array.from({ length: 8 }, (_, k) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: one label per day of the week shown
                    <span key={k}>
                      {k === 7
                        ? ''
                        : new Date(from.getTime() + k * DAY).toLocaleDateString('en-GB', {
                            weekday: 'short',
                            timeZone: tz,
                          })}
                    </span>
                  ))}
            </div>
          </div>
          {nexts.length ? (
            <div className="s2-up">
              <span className="lb">Coming up</span>
              {nexts.slice(0, 3).map((n) => (
                <span key={n.f.s.uuid} className={`u c${slot(n.f)}`}>
                  <i />
                  {n.f.s.name}
                  <small>{inText(n.at, now)}</small>
                </span>
              ))}
            </div>
          ) : null}
        </section>
      )}
      <div className={!list.isPending && !all.length ? 's2-g h0-s2-empty' : 's2-g'}>
        {!list.isPending && !all.length ? null : (
          <div>
            <div className="s2-tb">
              <div
                className="tline"
                role="tablist"
                aria-label="Filter schedules"
                style={{ boxShadow: 'none', flex: 1 }}
              >
                {(
                  [
                    ['all', 'All'],
                    ['restart', 'Restarts'],
                    ['backup', 'Backups'],
                    ['command', 'Commands'],
                    ['paused', 'Paused'],
                  ] as [Tab, string][]
                ).map(([k, l]) => (
                  <button
                    key={k}
                    type="button"
                    role="tab"
                    aria-selected={tab === k}
                    className={tab === k ? 'on' : undefined}
                    onClick={() => setTab(k)}
                  >
                    {l}
                    <small>{counts[k]}</small>
                  </button>
                ))}
              </div>
              <div className="spill">
                <Icon name="search" size={14} />
                <input
                  placeholder="Find a schedule"
                  aria-label="Find a schedule"
                  value={find}
                  onChange={(e) => setFind(e.target.value)}
                />
              </div>
            </div>
            <div className="s2-list">
              {list.isPending ? (
                <Skeleton w="100%" h={90} />
              ) : !all.length ? (
                <EmptyState icon="calendar" title="No schedules yet">
                  Restart every night, back up every few hours, or post a message in chat on a timer.
                </EmptyState>
              ) : (
                shown.map((f) => (
                  <Row
                    key={f.s.uuid}
                    f={f}
                    c={`c${slot(f)}`}
                    tz={tz}
                    now={now}
                    canEdit={canEdit}
                    history={runs?.schedules[f.s.uuid] ?? null}
                    run={states.data?.[f.s.uuid]}
                    onOpen={() => setEditing(f)}
                    onToggle={(on) => void toggle(f, on)}
                    menu={[
                      ...(canEdit
                        ? [{ label: 'Edit…', icon: 'edit' as const, onSelect: () => setEditing(f) }]
                        : []),
                      {
                        label: 'Run now',
                        icon: 'play' as const,
                        onSelect: () =>
                          void runNow(id, f.s.uuid).then(
                            () => {
                              toast({ title: `${f.s.name} started`, tone: 'working' });
                              void states.refetch();
                            },
                            (e) =>
                              toast({
                                title: 'Couldn’t run it',
                                description: (e as Error).message,
                                tone: 'error',
                              }),
                          ),
                      },
                      ...(states.data?.[f.s.uuid]?.running && canEdit
                        ? [
                            {
                              label: 'Stop this run',
                              icon: 'stop' as const,
                              onSelect: () =>
                                void abortSchedule(id, f.s.uuid).then(() => {
                                  toast({ title: `${f.s.name} stopped`, tone: 'ok' });
                                  void states.refetch();
                                  void refresh();
                                }, fail('Couldn’t stop it')),
                            },
                          ]
                        : []),
                      {
                        label: 'Export',
                        icon: 'download' as const,
                        onSelect: () =>
                          void exportSchedule(id, f.s.uuid).then(
                            (data) =>
                              platform().saveFile(
                                `${f.s.name.replace(/[^\w.-]+/g, '-') || 'schedule'}.json`,
                                new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
                              ),
                            fail('Couldn’t export it'),
                          ),
                      },
                      ...(canCreate
                        ? [
                            {
                              label: 'Duplicate',
                              icon: 'copy' as const,
                              onSelect: () =>
                                void duplicateSchedule(id, f.s.uuid, `${f.s.name} copy`).then(refresh),
                            },
                          ]
                        : []),
                      ...(can(s, 'schedules.delete')
                        ? [
                            { kind: 'separator' as const },
                            {
                              label: 'Delete',
                              icon: 'trash' as const,
                              danger: true,
                              onSelect: () =>
                                void removeSchedule(id, f.s.uuid).then(
                                  () => {
                                    toast({ title: `${f.s.name} deleted`, tone: 'ok' });
                                    void refresh();
                                  },
                                  (e) =>
                                    toast({
                                      title: 'Couldn’t delete it',
                                      description: (e as Error).message,
                                      tone: 'error',
                                    }),
                                ),
                            },
                          ]
                        : []),
                    ]}
                  />
                ))
              )}
            </div>
            <span className="hint">
              Click a schedule to edit it. Each one has its colour on the timeline.
            </span>
          </div>
        )}
        <div>
          <section className="s2-side s2-best">
            <h3>Best time to restart</h3>
            {avg && quiet ? (
              <>
                <div className="bres">
                  <b>
                    {String(quiet.start).padStart(2, '0')}:00 –{' '}
                    {String((quiet.start + 4) % 24).padStart(2, '0')}:00
                  </b>
                  <span className="chip">
                    <Icon name="users" size={12} />
                    {quiet.avg.toFixed(1)} players on average
                  </span>
                </div>
                <div
                  className="bh"
                  role="img"
                  aria-label={`Average players by hour, lowest between ${quiet.start}:00 and ${(quiet.start + 4) % 24}:00`}
                >
                  {avg.map((v, h) => {
                    const max = Math.max(...avg, 1);
                    const inQ = (h - quiet.start + 24) % 24 < 4;
                    return (
                      <i
                        // biome-ignore lint/suspicious/noArrayIndexKey: one bar per hour
                        key={h}
                        className={inQ ? 'q' : ''}
                        style={{ height: `${Math.max(3, (v / max) * 100)}%` }}
                      />
                    );
                  })}
                </div>
                <div className="ax">
                  <span>00</span>
                  <span>06</span>
                  <span>12</span>
                  <span>18</span>
                  <span>24</span>
                </div>
                <span className="hint">
                  From the last 4 weeks of players.
                  {inWindow ? ` ${inWindow.s.name} already runs in this window.` : ''}
                </span>
              </>
            ) : (
              <span className="hint">
                Player history builds up while the server runs; check back in a few days.
              </span>
            )}
          </section>
          <section className="s2-side">
            <div className="side-h">
              <h3>Recent runs</h3>
              <Link to="/servers/$id/activity" params={{ id }} search={{ q: 'schedule' } as never}>
                All
              </Link>
            </div>
            <div className="s2-log">
              {recent.length ? (
                recent.map((r, k) => {
                  // Marker separators where the day changes (owner 2026-11-17: Markers on run history too)
                  const day = new Date(r.at).toLocaleDateString('en-CA', { timeZone: tz });
                  const prev = recent[k - 1];
                  const sep =
                    !prev || new Date(prev.at).toLocaleDateString('en-CA', { timeZone: tz }) !== day;
                  return [
                    sep ? (
                      <div key={`d${r.at}`} className="mkr sep h0-runsep" role="separator">
                        {runDay(r.at, tz)}
                      </div>
                    ) : null,
                    <div key={`${r.f.s.uuid}${r.at}`} className={`c${slot(r.f)}`}>
                      <time dateTime={r.at}>{hhmm(new Date(r.at), tz)}</time>
                      <i />
                      <span className="n">{r.f.s.name}</span>
                      <span className={r.ok ? 'r ok' : 'r f'}>
                        <Icon name={r.ok ? 'check' : 'x'} size={12} />
                        {r.ok ? 'Ran' : 'Failed'}
                      </span>
                    </div>,
                  ];
                })
              ) : (
                <span className="hint">Nothing has run yet.</span>
              )}
            </div>
            {latestFail ? (
              <Alert icon="x" title={`${latestFail.f.s.name} failed`}>
                {latestFail.f.steps.find((x) => x.error)?.error ?? 'A step stopped the run.'}{' '}
                <Link className="lnk" to="/servers/$id" params={{ id }}>
                  View log
                </Link>
              </Alert>
            ) : null}
          </section>
        </div>
      </div>
      <NewScheduleDialog
        open={picking}
        s={s}
        tz={tz}
        quietStart={quiet?.start ?? null}
        count={all.length}
        onClose={() => setPicking(false)}
        onPick={(tpl) => {
          setPicking(false);
          setDraftTpl(tpl);
          setEditing('new');
        }}
      />
      <Editor
        s={s}
        tz={tz}
        f={editing === 'new' ? null : editing}
        template={editing === 'new' ? draftTpl : null}
        quietStart={quiet?.start ?? null}
        open={!!editing}
        onClose={() => setEditing(null)}
        onSaved={refresh}
      />
    </div>
  );
}

function Lane({
  c,
  off,
  name,
  children,
}: {
  c: string;
  off: boolean;
  name: string;
  children: React.ReactNode;
}) {
  return (
    <>
      <span className={`s2-nm ${c}${off ? ' off' : ''}`}>
        <i />
        {name}
      </span>
      <div
        className={`s2-tr ${c}${off ? ' off' : ''}`}
        role="img"
        aria-label={off ? `${name}, paused` : name}
      >
        {children}
      </div>
    </>
  );
}

function Row({
  f,
  c,
  tz,
  now,
  canEdit,
  history,
  run,
  onOpen,
  onToggle,
  menu,
}: {
  f: Full;
  c: string;
  tz: string;
  now: Date;
  canEdit: boolean;
  /** extension v1.0 run history, newest first (null = only core's last result) */
  history: { runs: { at: string; ok: boolean }[]; total: number; failed: number } | null;
  /** live state from …/status (undefined until it loads) */
  run?: { running: boolean; step?: string | null };
  onOpen: () => void;
  onToggle: (on: boolean) => void;
  menu: Parameters<typeof Menu>[0]['items'];
}) {
  const kind = kindOf(f.steps.map((x) => x.action));
  const next = f.s.enabled
    ? runsBetween(f.s.triggers, now, new Date(now.getTime() + 8 * DAY), tz, 1)[0]
    : undefined;
  const res = lastResult(f.s);
  const failStep = f.steps.findIndex((x) => x.error);
  // oldest → newest, like the design's squares
  const last5 = (history?.runs ?? []).slice(0, 5).reverse();
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: a mouse shortcut; the name below is the keyboard target
    // biome-ignore lint/a11y/useKeyWithClickEvents: the name button handles the keyboard
    <div
      className={`s2-row ${c}${f.s.enabled ? '' : ' off'}`}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('button,[role=switch],[role=menu],a')) return;
        onOpen();
      }}
    >
      <span className="ic">
        <Icon name={ICON[kind] ?? 'calendar'} size={18} />
      </span>
      <div style={{ minWidth: 0 }}>
        <button type="button" className="h0-rowbtn" aria-label={`Edit ${f.s.name}`} onClick={onOpen}>
          <b>{f.s.name}</b>
        </button>
        <span className="tm">{f.s.triggers.map((t) => describeTrigger(t)).join(' · ') || 'No trigger'}</span>
        <div className="s2-chain">
          {f.steps.slice(0, 4).map((st, k) => (
            <span key={st.uuid} style={{ display: 'contents' }}>
              {k ? <Icon name="arrr" size={12} /> : null}
              <span className="chip">
                <Icon name={stepIcon(st.action)} size={12} />
                {describeStep(st.action)}
              </span>
            </span>
          ))}
          {f.steps.length > 4 ? <span className="mute">+{f.steps.length - 4}</span> : null}
        </div>
      </div>
      {run?.running ? (
        <div className="s2-runs" role="status">
          <Dot tone="starting" />
          <span>
            Running
            {(() => {
              const k = f.steps.findIndex((x) => x.uuid === run.step);
              return k >= 0 ? ` · step ${k + 1} of ${f.steps.length}` : '';
            })()}
          </span>
        </div>
      ) : !f.s.enabled ? (
        <div className="s2-runs">
          <span>Paused</span>
        </div>
      ) : (
        <div className="s2-runs">
          <span className="dts" aria-hidden="true">
            {last5.length ? (
              last5.map((r) => (
                <i key={r.at} className={r.ok ? undefined : 'f'} title={r.ok ? 'OK' : 'Failed'}>
                  <Icon name={r.ok ? 'check' : 'x'} size={12} />
                </i>
              ))
            ) : res === 'never' ? (
              <i style={{ background: 'none', boxShadow: 'inset 0 0 0 1px var(--w3)' }} />
            ) : (
              <i className={res === 'failed' ? 'f' : undefined}>
                <Icon name={res === 'failed' ? 'x' : 'check'} size={12} />
              </i>
            )}
          </span>
          <span className={res === 'failed' ? 'bad' : undefined}>
            {res === 'never'
              ? 'Hasn’t run yet'
              : res === 'failed'
                ? `Failed${failStep >= 0 ? ` at step ${failStep + 1}` : ''} · ${new Date(f.s.last_failure ?? '').toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: tz })}`
                : last5.length > 1 && last5.every((r) => r.ok)
                  ? `Last ${last5.length} ran fine`
                  : 'Last run went fine'}
          </span>
        </div>
      )}
      {f.s.enabled ? (
        <div className="s2-nx">
          Next
          <b>{next ? inText(next, now) : 'Not timed'}</b>
          {next ? whenText(next, now, tz) : '—'}
        </div>
      ) : (
        <div className="s2-nx">
          Status
          <b>Paused</b>—
        </div>
      )}
      <Switch label={f.s.name} checked={f.s.enabled} disabled={!canEdit} onChange={onToggle} />
      <Menu
        trigger={<IconButton icon="dots" label={`Actions for ${f.s.name}`} className="dm" />}
        items={menu}
      />
    </div>
  );
}

/**
 * No schedules yet (owner 2026-11-17: the empty page "looks ugly"): instead of an empty timeline, zero counts and a
 * search with nothing to find, one friendly card with the three recipes most servers want. A recipe opens the editor
 * already filled in (the restart at this server's quietest hour); "Start from scratch" opens it blank.
 */
function StartHere({
  canCreate,
  quietStart,
  onPick,
}: {
  canCreate: boolean;
  quietStart: number | null;
  onPick: (template: string | null) => void;
}) {
  return (
    <section className="card h0-sched-start" aria-labelledby="h0-sched-start-t">
      <div className="h0-sched-hero">
        <span className="h0-sched-ic" aria-hidden="true">
          <Icon name="calendar" size={24} />
        </span>
        <div>
          <h3 id="h0-sched-start-t">Put your server on autopilot</h3>
          <p>
            Schedules do the chores for you: restart while nobody plays, keep backups fresh, remind players of
            things.
            {canCreate
              ? ' Pick one to start; you can change everything before saving.'
              : ' Ask the owner to add one.'}
          </p>
        </div>
      </div>
      {canCreate ? (
        <div className="s2-tpls h0-sched-recipes">
          {TEMPLATES.map((t) => (
            <button key={t.id} type="button" className={`s2-tpl c${t.c}`} onClick={() => onPick(t.id)}>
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
          <button type="button" className="s2-tpl blank" onClick={() => onPick(null)}>
            <span className="ti">
              <Icon name="plus" size={18} />
            </span>
            <b>Start from scratch</b>
            <small>Pick when it runs and what it does, step by step.</small>
          </button>
        </div>
      ) : null}
    </section>
  );
}

/** "Today", "Yesterday" or "Mon 16 Nov" in the server's time zone. */
function runDay(iso: string, tz: string) {
  const key = (t: number) => new Date(t).toLocaleDateString('en-CA', { timeZone: tz });
  const d = key(Date.parse(iso));
  if (d === key(Date.now())) return 'Today';
  if (d === key(Date.now() - 86_400_000)) return 'Yesterday';
  return new Date(iso).toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: tz,
  });
}
