// The Backups tab of Files (design system Backups): three stat tiles (Slots, Storage, Next automatic), the backup
// table (lock, name with time and short checksum, size, status chip, Restore / Retry / Cancel and ⋯), and the
// automatic-backups card (a Calagopus schedule with a create_backup step). Routes [Verified: openapi 1.2.9;
// permissions from backend backups/*.rs]: list/usage backups.read, create backups.create, restore backups.restore,
// download backups.download, rename/lock backups.update, delete backups.delete; schedules.* for the card.
import { api, unwrap } from '@h0/core/api/client';
import type { ApiServer, BackupGroup } from '@h0/core/api/types';
import {
  type Backup,
  backupState,
  INTERVALS,
  type Interval,
  intervalOf,
  nextAuto,
  parseIgnored,
  pickAutoSchedule,
  STATE_CHIP,
  shortSum,
  untilText,
} from '@h0/core/backups';
import { bytes } from '@h0/core/format';
import { isMultiInstance } from '@h0/core/minecraft/gameRoot';
import { can } from '@h0/core/permissions';
import { platform } from '@h0/core/platform';
import { defaultAction } from '@h0/core/schedules/model';
import { ago } from '@h0/core/time';
import {
  Alert,
  Button,
  CheckField,
  ConfirmDialog,
  EmptyState,
  Field,
  Icon,
  IconButton,
  Input,
  Menu,
  type MenuEntry,
  RichDialog,
  Segmented,
  Skeleton,
  Switch,
  toast,
} from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useServerStore } from '@/features/server/ServerLayout';
import { useConsole } from '@/features/server/socket';
import { ALL, FolderBar, FolderSelect, inFolder, MoveDialog, useBackupGroups } from './BackupGroups';

const P = (id: string) => ({ path: { server: id } });
const fail = (title: string) => (e: unknown) =>
  toast({ title, description: (e as Error).message, tone: 'error' });

export const bk = {
  all: (id: string) => ['server', id, 'backups'] as const,
  list: (id: string) => ['server', id, 'backups', 'list'] as const,
  usage: (id: string) => ['server', id, 'backups', 'usage'] as const,
  auto: (id: string) => ['server', id, 'backups', 'auto'] as const,
};

function useBackups(id: string, enabled = true) {
  return useQuery({
    enabled,
    queryKey: bk.list(id),
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/backups', {
          params: { path: { server: id }, query: { page: 1, per_page: 100, kind: 'server' } as never },
        }),
      ).then((d) => d.backups.data as Backup[]),
    staleTime: 10_000,
    // a running backup without a socket frame still finishes: poll while one runs
    refetchInterval: (q) =>
      (q.state.data as Backup[] | undefined)?.some((b) => !b.completed) ? 5000 : false,
    retry: false,
  });
}

function useUsage(id: string) {
  return useQuery({
    queryKey: bk.usage(id),
    queryFn: () =>
      unwrap(api.GET('/api/client/servers/{server}/backups/usage', { params: P(id) })).then(
        (d) => d.usage.server,
      ),
    staleTime: 30_000,
    retry: false,
  });
}

interface AutoSched {
  uuid: string;
  name: string;
  enabled: boolean;
  triggers: { type: string; schedule?: string }[];
  stepUuid?: string;
  ignored: string[];
}

/** The automatic-backups schedule, if any (schedules.read). */
export function useAuto(s: ApiServer) {
  const id = s.uuid_short;
  return useQuery({
    queryKey: bk.auto(id),
    queryFn: async (): Promise<AutoSched | null> => {
      const list = await unwrap(
        api.GET('/api/client/servers/{server}/schedules', {
          params: { path: { server: id }, query: { page: 1, per_page: 100 } as never },
        }),
      );
      const scheds = ((list as unknown as { schedules: { data: AutoSched[] } }).schedules?.data ?? []).filter(
        (x) => x.triggers.some((t) => t.type === 'cron'),
      );
      const withSteps = await Promise.all(
        scheds.map(async (sc) => ({
          s: sc,
          steps: await unwrap(
            api.GET('/api/client/servers/{server}/schedules/{schedule}/steps', {
              params: { path: { server: id, schedule: sc.uuid } },
            }),
          ).then(
            (d) =>
              (
                d as {
                  schedule_steps: { uuid: string; action: { type: string; ignored_files?: string[] } }[];
                }
              ).schedule_steps,
          ),
        })),
      );
      const pick = pickAutoSchedule(withSteps);
      if (!pick) return null;
      const step = withSteps
        .find((x) => x.s.uuid === pick.uuid)
        ?.steps.find((st) => st.action.type === 'create_backup');
      return { ...pick, stepUuid: step?.uuid, ignored: step?.action.ignored_files ?? [] };
    },
    enabled: can(s, 'schedules.read'),
    staleTime: 60_000,
    retry: false,
  });
}

const fmtWhen = (iso: string) => {
  const d = new Date(iso);
  const today = new Date();
  const hm = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
  if (d.toDateString() === today.toDateString()) return `Today ${hm}`;
  return `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${hm}`;
};

export function useBackupTabState(s: ApiServer) {
  const backups = useBackups(s.uuid_short, can(s, 'backups.read'));
  const running = (backups.data ?? []).some((b) => backupState(b) === 'progress');
  return { backups, running };
}

/** Header actions on the Backups tab: the one white Create backup (disabled while one runs). */
export function BackupHeaderActions({ s, onCreate }: { s: ApiServer; onCreate: () => void }) {
  const { running } = useBackupTabState(s);
  if (!can(s, 'backups.create')) return null;
  return (
    <Button
      variant="primary"
      icon="plus"
      onClick={onCreate}
      disabled={running}
      title={running ? 'One backup runs at a time' : undefined}
    >
      Create backup
    </Button>
  );
}

export function BackupsTab({
  s,
  create,
  setCreate,
}: {
  s: ApiServer;
  create: boolean;
  setCreate: (v: boolean) => void;
}) {
  const id = s.uuid_short;
  const qc = useQueryClient();
  const store = useServerStore();
  const progress = useConsole(store, (x) => x.backups);
  const list = useBackups(id);
  const usage = useUsage(id);
  const auto = useAuto(s);
  const [restore, setRestore] = useState<Backup | null>(null);
  const [del, setDel] = useState<Backup | null>(null);
  const [rename, setRename] = useState<Backup | null>(null);
  const [move, setMove] = useState<Backup | null>(null);
  const groups = useBackupGroups(s).data ?? [];
  const [folder, setFolder] = useState(ALL);
  const refresh = () => qc.invalidateQueries({ queryKey: bk.all(id) });
  const all = list.data ?? [];
  const shown = inFolder(all, groups.some((g) => g.uuid === folder) ? folder : ALL);
  const limit = s.feature_limits?.backups ?? 0;
  const kept = all.filter((b) => backupState(b) !== 'failed').length;
  const running = all.some((b) => backupState(b) === 'progress');
  const next = nextAuto(auto.data ?? null);
  const cronText = auto.data?.triggers.find((t) => t.type === 'cron')?.schedule;
  const iv = cronText ? intervalOf(cronText) : null;

  const patch = async (b: Backup, body: { name?: string; locked?: boolean }, ok: string) => {
    try {
      await unwrap(
        api.PATCH('/api/client/servers/{server}/backups/{backup}', {
          params: { path: { server: id, backup: b.uuid } },
          body: body as never,
        }),
      );
      toast({ title: ok, tone: 'ok' });
      await refresh();
    } catch (e) {
      fail('That didn’t work')(e);
    }
  };
  const download = async (b: Backup) => {
    try {
      const r = await unwrap(
        api.GET('/api/client/servers/{server}/backups/{backup}/download', {
          params: { path: { server: id, backup: b.uuid }, query: { archive_format: 'tar_gz' } as never },
        }),
      );
      platform().download((r as { url: string }).url);
    } catch (e) {
      fail('Couldn’t start the download')(e);
    }
  };
  const retry = async (b: Backup) => {
    try {
      await createBackup(id, b.name, b.ignored_files ?? [], b.backup_group_uuid ?? null);
      toast({ title: 'Backup started', tone: 'working' });
      await refresh();
    } catch (e) {
      fail('Couldn’t start the backup')(e);
    }
  };
  const menu = (b: Backup): MenuEntry[] => {
    const st = backupState(b);
    const items: MenuEntry[] = [];
    if (st === 'ok' && can(s, 'backups.download'))
      items.push({ label: 'Download', icon: 'download', onSelect: () => void download(b) });
    if (can(s, 'backups.update')) {
      items.push({ label: 'Rename', icon: 'edit', onSelect: () => setRename(b) });
      if (groups.length) items.push({ label: 'Move to folder…', icon: 'folder', onSelect: () => setMove(b) });
      items.push({
        label: b.is_locked ? 'Unlock' : 'Lock',
        icon: 'lock',
        onSelect: () =>
          void patch(
            b,
            { locked: !b.is_locked },
            b.is_locked ? 'Unlocked' : 'Locked: never removed automatically',
          ),
      });
    }
    if (can(s, 'backups.delete'))
      items.push(
        { kind: 'separator' },
        { label: 'Delete', icon: 'trash', danger: true, onSelect: () => setDel(b) },
      );
    return items;
  };

  if (!can(s, 'backups.read'))
    return (
      <EmptyState icon="lock" title="You can’t see this server’s backups">
        Ask the owner for backup access.
      </EmptyState>
    );

  return (
    <>
      <div className="bk-sum">
        <div className="st2 pad">
          <div className="top2">
            Slots<span>{limit ? `${kept} of ${limit}` : `${kept}`}</span>
          </div>
          <b>
            {kept}
            <small>backups kept</small>
          </b>
          {limit ? (
            <div className="slots" style={{ margin: '8px 0 0' }} aria-hidden="true">
              {Array.from({ length: Math.min(limit, 20) }, (_, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: slot pips
                <i key={i} className={i < kept ? 'on' : undefined} />
              ))}
            </div>
          ) : null}
        </div>
        <div className="st2 pad">
          <div className="top2">
            Storage<span>{all.length ? `${all.length} total` : ''}</span>
          </div>
          <b>
            {usage.data !== undefined ? bytes(usage.data) : '—'}
            <small>in backups</small>
          </b>
        </div>
        <div className="st2 pad">
          <div className="top2">
            Next automatic
            {auto.data?.enabled ? (
              <span>{iv ? INTERVALS.find((x) => x.value === iv)?.text : 'custom'}</span>
            ) : null}
          </div>
          <b>
            {next ? untilText(next) : 'Off'}
            <small>
              {next
                ? `at ${next.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })}`
                : 'no automatic backups'}
            </small>
          </b>
        </div>
      </div>

      <div className="two2">
        <div>
          {list.data?.length ? (
            <FolderBar s={s} groups={groups} backups={all} value={folder} onChange={setFolder} />
          ) : null}
          <div
            className="acard atb"
            style={{ ['--cols' as string]: '24px minmax(0,1.6fr) 90px minmax(0,1fr) 150px' }}
          >
            <div className="r h">
              <span />
              <span>Backup</span>
              <span className="x" style={{ textAlign: 'end' }}>
                Size
              </span>
              <span className="x">Status</span>
              <span />
            </div>
            {list.isPending ? (
              [0, 1, 2].map((i) => (
                <div key={i} className="r">
                  <span />
                  <Skeleton w="60%" h={14} />
                  <span />
                  <span />
                  <span />
                </div>
              ))
            ) : shown.length === 0 ? (
              <div className="h0-fm-empty">
                <EmptyState
                  icon="shield"
                  title={all.length ? 'This folder is empty' : 'No backups yet'}
                  small
                >
                  {all.length
                    ? 'Move a backup here from its ⋯ menu, or create one with this folder picked.'
                    : can(s, 'backups.create')
                      ? 'Create one before you change anything big.'
                      : null}
                </EmptyState>
              </div>
            ) : (
              shown.map((b) => {
                const st = backupState(b);
                const chip = STATE_CHIP[st];
                const p = progress[b.uuid];
                const pct = p?.total ? Math.round((p.done / p.total) * 100) : null;
                return (
                  <div key={b.uuid} className="r">
                    {b.is_locked ? (
                      <span className="lk on" role="img" aria-label="Locked: never deleted automatically">
                        <Icon name="lock" size={14} />
                      </span>
                    ) : (
                      <span className="lk" />
                    )}
                    {st === 'progress' ? (
                      <span className="bprog">
                        <b>{b.name}</b>
                        <div
                          className="pbar"
                          role="progressbar"
                          aria-label={`${b.name} progress`}
                          aria-valuenow={pct ?? undefined}
                          aria-valuemin={0}
                          aria-valuemax={100}
                        >
                          <i style={{ width: `${pct ?? 8}%` }} />
                        </div>
                        <span className="hint">
                          {pct !== null ? `${pct} % · ${p?.files ?? 0} files` : `Started ${ago(b.created)}`}
                        </span>
                      </span>
                    ) : (
                      <span className="nm">
                        <b>{b.name}</b>
                        <span className="mono">
                          {fmtWhen(b.created)}
                          {st === 'failed'
                            ? ' · didn’t finish'
                            : shortSum(b.checksum)
                              ? ` · ${shortSum(b.checksum)}`
                              : ''}
                        </span>
                      </span>
                    )}
                    <span className="x" style={{ textAlign: 'end' }}>
                      {st === 'ok' ? bytes(b.bytes) : '—'}
                    </span>
                    <span className="x">
                      <span className="chip">
                        <span className={`dot ${chip.dot}`} />
                        {chip.label}
                      </span>
                    </span>
                    <span className="acts" style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                      {st === 'progress' ? (
                        can(s, 'backups.delete') ? (
                          <Button variant="ghost" onClick={() => setDel(b)}>
                            Cancel
                          </Button>
                        ) : null
                      ) : st === 'failed' ? (
                        can(s, 'backups.create') ? (
                          <Button variant="outline" onClick={() => void retry(b)} disabled={running}>
                            Retry
                          </Button>
                        ) : null
                      ) : st === 'ok' && can(s, 'backups.restore') ? (
                        <Button variant="outline" onClick={() => setRestore(b)}>
                          Restore
                        </Button>
                      ) : null}
                      {st !== 'progress' && menu(b).length ? (
                        <Menu
                          trigger={<IconButton icon="dots" label={`Actions for ${b.name}`} />}
                          items={menu(b)}
                        />
                      ) : null}
                    </span>
                  </div>
                );
              })
            )}
          </div>
          <span className="hint">
            <Icon name="lock" size={12} /> Locked backups are never removed to make room. Unlock one from its
            ⋯ menu.
          </span>
        </div>
        <div>
          <AutoCard
            s={s}
            auto={auto.data ?? null}
            loading={auto.isPending && can(s, 'schedules.read')}
            iv={iv}
          />
        </div>
      </div>

      <CreateDialog
        s={s}
        open={create}
        onClose={() => setCreate(false)}
        ignored={auto.data?.ignored ?? []}
        onDone={refresh}
        groups={groups}
        folder={groups.some((g) => g.uuid === folder) ? folder : null}
      />
      <MoveDialog s={s} b={move} groups={groups} onClose={() => setMove(null)} />
      <RestoreDialog s={s} b={restore} onClose={() => setRestore(null)} free={!limit || kept < limit} />
      <ConfirmDialog
        open={!!del}
        onOpenChange={(o) => !o && setDel(null)}
        title={del && backupState(del) === 'progress' ? `Cancel ${del.name}?` : `Delete ${del?.name ?? ''}?`}
        description={
          del && backupState(del) === 'progress'
            ? 'The backup stops and what was copied so far is removed.'
            : 'The backup is removed from the node for good. Your server files aren’t touched.'
        }
        icon="trash"
        tone="bad"
        confirmLabel={del && backupState(del) === 'progress' ? 'Cancel backup' : 'Delete backup'}
        onConfirm={async () => {
          const b = del;
          setDel(null);
          if (!b) return;
          try {
            await unwrap(
              api.DELETE('/api/client/servers/{server}/backups/{backup}', {
                params: { path: { server: id, backup: b.uuid } },
              }),
            );
            toast({
              title: backupState(b) === 'progress' ? 'Backup cancelled' : 'Backup deleted',
              tone: 'ok',
            });
            await refresh();
          } catch (e) {
            fail('Couldn’t delete the backup')(e);
          }
        }}
      />
      <RenameDialog
        b={rename}
        onClose={() => setRename(null)}
        onSave={(b, name) => patch(b, { name }, 'Renamed')}
      />
    </>
  );
}

export async function createBackup(
  id: string,
  name: string | null,
  ignored: string[],
  group: string | null = null,
): Promise<string | null> {
  const r = await unwrap(
    api.POST('/api/client/servers/{server}/backups', {
      params: P(id),
      body: {
        name: name || null,
        ignored_files: ignored,
        backup_group_uuid: group,
        database_instance_uuid: null,
      } as never,
    }),
  );
  return (r as { backup?: { uuid: string } }).backup?.uuid ?? null;
}

/* ---------------- automatic backups card ---------------- */

function AutoCard({
  s,
  auto,
  loading,
  iv,
}: {
  s: ApiServer;
  auto: AutoSched | null;
  loading: boolean;
  iv: Interval | null;
}) {
  const id = s.uuid_short;
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [add, setAdd] = useState('');
  const canEdit = auto ? can(s, 'schedules.update') : can(s, 'schedules.create');
  const ignored = auto?.ignored ?? [];
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try {
      await fn();
      if (ok) toast({ title: ok, tone: 'ok' });
      await qc.invalidateQueries({ queryKey: bk.auto(id) });
    } catch (e) {
      fail('Couldn’t change automatic backups')(e);
    } finally {
      setBusy(false);
    }
  };
  const setCron = (cron: string) =>
    unwrap(
      api.PATCH('/api/client/servers/{server}/schedules/{schedule}', {
        params: { path: { server: id, schedule: auto?.uuid ?? '' } },
        body: { triggers: [{ type: 'cron', schedule: cron, week_interval: 1 }] } as never,
      }),
    );
  const setIgnored = (list: string[]) =>
    auto?.stepUuid
      ? unwrap(
          api.PATCH('/api/client/servers/{server}/schedules/{schedule}/steps/{step}', {
            params: { path: { server: id, schedule: auto.uuid, step: auto.stepUuid } },
            body: { action: { ...defaultAction('create_backup'), ignored_files: list } } as never,
          }),
        )
      : Promise.resolve();
  const turn = async (on: boolean) => {
    if (auto)
      return run(
        () =>
          unwrap(
            api.PATCH('/api/client/servers/{server}/schedules/{schedule}', {
              params: { path: { server: id, schedule: auto.uuid } },
              body: { enabled: on } as never,
            }),
          ),
        on ? 'Automatic backups on' : 'Automatic backups off',
      );
    if (!on) return;
    // first time: an ordinary schedule (save the worlds, wait, back up), like the v1 template
    return run(async () => {
      const sc = await unwrap(
        api.POST('/api/client/servers/{server}/schedules', {
          params: P(id),
          body: {
            name: 'Automatic backups',
            enabled: true,
            triggers: [{ type: 'cron', schedule: INTERVALS[1]?.cron ?? '0 0 */6 * * *', week_interval: 1 }],
            condition: { type: 'none' },
          } as never,
        }),
      );
      const uuid = (sc as { schedule: { uuid: string } }).schedule.uuid;
      const steps = [
        { ...defaultAction('send_command'), command: 'save-all' },
        { ...defaultAction('sleep'), duration: 5000 },
        { ...defaultAction('create_backup'), ignored_files: ['logs/', 'cache/'] },
      ];
      for (const [i, action] of steps.entries())
        await unwrap(
          api.POST('/api/client/servers/{server}/schedules/{schedule}/steps', {
            params: { path: { server: id, schedule: uuid } },
            body: { action, order: i + 1 } as never,
          }),
        );
    }, 'Automatic backups on');
  };
  if (!can(s, 'schedules.read'))
    return (
      <div className="card h0-bk-card">
        <Alert tone="info" icon="lock" title="Automatic backups">
          You can’t see this server’s schedules, so automatic backups can’t be shown here.
        </Alert>
      </div>
    );
  return (
    <div className="card h0-bk-card">
      <div className="swr h0-swr-flat">
        <div className="grow">
          <b>Automatic backups</b>
          <small className="hint" style={{ display: 'block' }}>
            The oldest unlocked one is removed when slots are full.
          </small>
        </div>
        <Switch
          checked={!!auto?.enabled}
          onChange={(v) => void turn(v)}
          label="Automatic backups"
          disabled={busy || loading || !canEdit}
        />
      </div>
      <div className="fl">
        {/* biome-ignore lint/a11y/noLabelWithoutControl: the Segmented below names itself */}
        <label>Every</label>
        {iv || !auto ? (
          <Segmented
            label="Every"
            value={iv ?? '6h'}
            options={INTERVALS.map((x) => ({
              value: x.value,
              label: x.label,
              disabled: !auto?.enabled || busy || !can(s, 'schedules.update'),
            }))}
            onChange={(v) => {
              const c = INTERVALS.find((x) => x.value === v)?.cron;
              if (c && auto)
                void run(() => setCron(c), `Backups ${INTERVALS.find((x) => x.value === v)?.text}`);
            }}
          />
        ) : (
          <span className="hint">A custom time set under Schedules</span>
        )}
      </div>
      <div className="fl">
        {/* biome-ignore lint/a11y/noLabelWithoutControl: a heading for the list below */}
        <label>Leave out</label>
        <div className="ign">
          {ignored.map((x) => (
            <code key={x}>
              {x}
              {auto?.stepUuid && can(s, 'schedules.update') ? (
                <button
                  type="button"
                  className="h0-ign-x"
                  aria-label={`Stop leaving out ${x}`}
                  onClick={() => void run(() => setIgnored(ignored.filter((y) => y !== x)))}
                >
                  <Icon name="x" size={12} />
                </button>
              ) : null}
            </code>
          ))}
          {auto?.stepUuid && can(s, 'schedules.update') ? (
            adding ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const more = parseIgnored(add);
                  setAdding(false);
                  setAdd('');
                  if (more.length) void run(() => setIgnored([...new Set([...ignored, ...more])]));
                }}
              >
                <input
                  className="h0-ign-in"
                  aria-label="Path to leave out"
                  placeholder="dynmap/"
                  value={add}
                  autoFocus
                  onChange={(e) => setAdd(e.target.value)}
                  onBlur={() => !add && setAdding(false)}
                />
              </form>
            ) : (
              <button
                type="button"
                className="pbtn gh"
                style={{ height: 24, padding: '0 8px', fontSize: 12.5 }}
                onClick={() => setAdding(true)}
              >
                <Icon name="plus" size={12} />
                Add
              </button>
            )
          ) : ignored.length ? null : (
            <span className="hint">Nothing</span>
          )}
        </div>
      </div>
      <Alert tone="info" icon="shield" title="Restores are safe">
        Before restoring we take one more backup of the current files, so you can undo it.
      </Alert>
    </div>
  );
}

/* ---------------- dialogs ---------------- */

function CreateDialog({
  s,
  open,
  onClose,
  ignored,
  onDone,
  groups,
  folder,
}: {
  s: ApiServer;
  open: boolean;
  onClose: () => void;
  ignored: string[];
  onDone: () => unknown;
  groups: BackupGroup[];
  folder: string | null;
}) {
  const [name, setName] = useState('');
  const [grp, setGrp] = useState<string | null | undefined>(undefined);
  const grpV = grp === undefined ? folder : grp;
  const [ign, setIgn] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const text = ign ?? ignored.join('\n');
  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title="Create backup"
      icon="shield"
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            busy={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await createBackup(s.uuid_short, name.trim() || null, parseIgnored(text), grpV);
                toast({
                  title: 'Backup started',
                  description: 'It keeps running if you leave this page.',
                  tone: 'working',
                });
                setName('');
                setIgn(null);
                setGrp(undefined);
                onClose();
                void onDone();
              } catch (e) {
                fail('Couldn’t start the backup')(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            Create backup
          </Button>
        </>
      }
    >
      <Field label="Name" hint="Leave empty for the date and time">
        {({ id, describedBy }) => (
          <Input
            id={id}
            aria-describedby={describedBy}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Before 1.21.4 update"
          />
        )}
      </Field>
      {groups.length ? <FolderSelect groups={groups} value={grpV} onChange={setGrp} /> : null}
      <Field label="Leave out" hint="One path per line, for example logs/ or *.tmp">
        {({ id, describedBy }) => (
          <textarea
            id={id}
            aria-describedby={describedBy}
            className="inp mono h0-ign-ta"
            value={text}
            onChange={(e) => setIgn(e.target.value)}
            rows={3}
          />
        )}
      </Field>
    </RichDialog>
  );
}

function RestoreDialog({
  s,
  b,
  onClose,
  free,
}: {
  s: ApiServer;
  b: Backup | null;
  onClose: () => void;
  free: boolean;
}) {
  const id = s.uuid_short;
  const qc = useQueryClient();
  const [safety, setSafety] = useState(true);
  const [phase, setPhase] = useState<null | 'safety' | 'restoring'>(null);
  const doSafety = safety && free && can(s, 'backups.create');
  const go = async () => {
    if (!b) return;
    try {
      if (doSafety) {
        setPhase('safety');
        const uuid = await createBackup(id, `Before restoring ${b.name}`, []);
        // wait for the safety copy (polls; Wings also sends `backup completed`)
        const t0 = Date.now();
        for (;;) {
          await new Promise((r) => setTimeout(r, 3000));
          const list = await unwrap(
            api.GET('/api/client/servers/{server}/backups', {
              params: { path: { server: id }, query: { page: 1, per_page: 100, kind: 'server' } as never },
            }),
          );
          const mine = (list.backups.data as Backup[]).find((x) => x.uuid === uuid);
          if (mine && backupState(mine) === 'ok') break;
          if (!mine || backupState(mine) === 'failed')
            throw new Error('The safety backup didn’t finish, so nothing was restored.');
          if (Date.now() - t0 > 30 * 60_000)
            throw new Error('The safety backup is taking too long; nothing was restored.');
        }
      }
      setPhase('restoring');
      // rule 7: never wipe the folder first (multi-instance servers keep every instance in it)
      await unwrap(
        api.POST('/api/client/servers/{server}/backups/{backup}/restore', {
          params: { path: { server: id, backup: b.uuid } },
          body: { truncate_directory: false, restore_startup: false, database_instance_uuid: null } as never,
        }),
      );
      toast({
        title: `Restoring ${b.name}`,
        description: 'The server is locked until it finishes.',
        tone: 'working',
      });
      void qc.invalidateQueries({ queryKey: ['server', id] });
      onClose();
    } catch (e) {
      fail('Couldn’t restore')(e);
    } finally {
      setPhase(null);
    }
  };
  return (
    <ConfirmDialog
      open={!!b}
      onOpenChange={(o) => !o && !phase && onClose()}
      title={b ? `Restore ${b.name}?` : ''}
      description={
        b ? (
          <>
            This puts back the files from {ago(b.created)} ({fmtWhen(b.created)}). The server stops while it’s
            restored, and files changed since then are overwritten.{' '}
            {isMultiInstance(s) ? 'Every instance’s folder stays in place.' : ''}
          </>
        ) : null
      }
      icon="refresh"
      tone="warn"
      confirmLabel={
        phase === 'safety' ? 'Backing up current files…' : phase === 'restoring' ? 'Restoring…' : 'Restore'
      }
      busy={!!phase}
      onConfirm={() => void go()}
    >
      {can(s, 'backups.create') ? (
        <CheckField
          checked={doSafety}
          disabled={!free || !!phase}
          onChange={setSafety}
          title="Back up the current files first"
          description={
            free
              ? 'So you can undo the restore.'
              : 'No free backup slot: delete or unlock one to keep a safety copy.'
          }
        />
      ) : null}
    </ConfirmDialog>
  );
}

function RenameDialog({
  b,
  onClose,
  onSave,
}: {
  b: Backup | null;
  onClose: () => void;
  onSave: (b: Backup, name: string) => Promise<void>;
}) {
  const [v, setV] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <RichDialog
      open={!!b}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={`Rename ${b?.name ?? ''}`}
      icon="edit"
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            busy={busy}
            disabled={!v.trim()}
            onClick={async () => {
              if (!b) return;
              setBusy(true);
              await onSave(b, v.trim());
              setBusy(false);
              setV('');
              onClose();
            }}
          >
            Rename
          </Button>
        </>
      }
    >
      <Field label="Name">
        {({ id }) => <Input id={id} value={v} placeholder={b?.name} onChange={(e) => setV(e.target.value)} />}
      </Field>
    </RichDialog>
  );
}
