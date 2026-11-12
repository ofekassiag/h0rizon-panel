import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { confirmDialog, formDialog, promptDialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { Menu, type MenuEntry } from '@/components/ui/Menu';
import { Loading, Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { Dot } from '@/components/ui/Status';
import { extFor } from '@/features/files/ops';
import { excludedInstances, isMultiInstance } from '@/features/instances/model';
import { useConsole } from '@/features/servers/socket';
import { ApiError, api, unwrap } from '@/lib/api/client';
import { qk, usePublicSettings, useResources, useServer } from '@/lib/api/queries';
import type { ApiServer } from '@/lib/api/types';
import { bytes, percent } from '@/lib/format';
import { join, normalize } from '@/lib/paths';
import { can } from '@/lib/permissions';
import { ago } from '@/lib/time';
import { toast, toastError } from '@/stores/toast';
import {
  BackupGroupCard,
  BackupGroupForm,
  RetentionBadge,
  type RetentionStatus,
  useBackupGroups,
} from './groups';

export const backupsKey = (id: string) => ['server', id, 'backups'] as const;
const p = (id: string) => ({ path: { server: id } });

type Backup = {
  uuid: string;
  name: string;
  is_successful: boolean;
  is_locked: boolean;
  bytes: number;
  files: number;
  completed?: string | null;
  created: string;
  deletion_status?: unknown;
  kind?: 'server' | 'database_instance';
  is_browsable?: boolean;
  is_streaming?: boolean;
  checksum?: string | null;
  metadata?: unknown;
  backup_group_uuid?: string | null;
  ignored_files?: string[];
  retention_status?: RetentionStatus | null;
};

function useBackups(id: string) {
  return useQuery({
    queryKey: [...backupsKey(id), 'list'],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/backups', {
          params: { ...p(id), query: { page: 1, per_page: 100, ungrouped: false } },
        }),
      ).then((d) => d.backups),
    // refresh while something is still running, in case a WS event is missed
    refetchInterval: (q) => (q.state.data?.data.some((b) => !b.completed) ? 5000 : false),
  });
}

/** Backups made by an admin's system backup policy (`backups/system`, backups.read). Read-only for users. */
function useSystemBackups(id: string) {
  return useQuery({
    queryKey: [...backupsKey(id), 'system'],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/backups/system', {
          params: { ...p(id), query: { page: 1, per_page: 100 } },
        }),
      ).then((d) => d.backups),
    retry: false,
  });
}

/** Wings StreamableArchiveFormat values offered for "Export to files" (stock BackupExportModal; no itaf). */
export const EXPORT_FORMATS = [
  'tar_gz',
  'zip',
  'tar',
  'tar_xz',
  'tar_zstd',
  'tar_bz2',
  'tar_lz4',
  'tar_lzip',
] as const;
/** Backup name → a safe file stem. */
export const exportStem = (name: string) => name.replace(/[\\/\0]+/g, '-').trim() || 'backup';

function useUsage(id: string) {
  return useQuery({
    queryKey: [...backupsKey(id), 'usage'],
    queryFn: () =>
      unwrap(api.GET('/api/client/servers/{server}/backups/usage', { params: p(id) })).then((d) => d.usage),
  });
}

function useBackupOp<A>(id: string, fn: (a: A) => Promise<unknown>, ok: (a: A) => string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (_r, a) => {
      toast(ok(a));
      void qc.invalidateQueries({ queryKey: backupsKey(id) });
      void qc.invalidateQueries({ queryKey: qk.server(id) });
    },
    onError: (e) => toastError(errMsg(e, 'Backup action failed')),
  });
}

const errMsg = (e: unknown, f: string) => (e instanceof ApiError ? e.messages.join(' ') || f : f);
const nameRule = (v: string) => (v.trim().length > 191 ? 'Names are limited to 191 characters.' : null);

export function BackupsPage() {
  const { id = '' } = useParams();
  const server = useServer(id);
  if (server.isPending)
    return (
      <Loading label="Loading backups">
        <Skeleton w={200} h={28} r={8} />
        <div style={{ height: 12 }} />
        <Skeleton h={200} r={14} />
      </Loading>
    );
  if (server.error) return <ErrorState error={server.error} onRetry={() => server.refetch()} />;
  if (!can(server.data, 'backups.read'))
    return <EmptyState>You don't have permission to view backups.</EmptyState>;
  return <Backups server={server.data} />;
}

/** " · without instances a, b" for an instance backup on an instance server. */
function instanceNote(b: Backup): string {
  const out = excludedInstances(b.ignored_files);
  if (!out) return '';
  return out.length
    ? ` · without instance${out.length === 1 ? '' : 's'} ${out.join(', ')}`
    : ' · instance backup';
}

function Backups({ server }: { server: ApiServer }) {
  const id = server.uuid;
  const list = useBackups(id);
  const usage = useUsage(id);
  const res = useResources(id);
  const progress = useConsole((s) => s.backupProgress);
  const restore = useConsole((s) => s.restore);
  const wsPower = useConsole((s) => s.power);
  const state = wsPower ?? res.data?.state;
  const limit = server.feature_limits.backups;
  const items = (list.data?.data ?? []) as Backup[];
  const used = list.data?.total ?? items.length;
  const restoring = restore !== null || server.status === 'restoring_backup';

  const nav = useNavigate();
  const system = useSystemBackups(id);
  const systemItems = (system.data?.data ?? []) as Backup[];
  const perms = {
    browse: can(server, 'files.read'),
    exportFiles: can(server, 'backups.download') && can(server, 'files.create'),
    create: can(server, 'backups.create'),
    restore: can(server, 'backups.restore'),
    del: can(server, 'backups.delete'),
    download: can(server, 'backups.download'),
    update: can(server, 'backups.update'),
  };

  const create = useBackupOp(
    id,
    (a: { name: string; group?: string | null }) =>
      unwrap(
        api.POST('/api/client/servers/{server}/backups', {
          params: p(id),
          body: {
            name: a.name || null,
            ignored_files: [],
            ...(a.group ? { backup_group_uuid: a.group } : {}),
          },
        }),
      ),
    () => 'Backup started',
  );
  const patch = useBackupOp(
    id,
    (a: { uuid: string; locked?: boolean; name?: string }) =>
      unwrap(
        api.PATCH('/api/client/servers/{server}/backups/{backup}', {
          params: { path: { server: id, backup: a.uuid } },
          body: { locked: a.locked ?? null, name: a.name ?? null },
        }),
      ),
    (a) => (a.name ? 'Backup renamed' : a.locked ? 'Backup locked' : 'Backup unlocked'),
  );
  const remove = useBackupOp(
    id,
    (uuid: string) =>
      unwrap(
        api.DELETE('/api/client/servers/{server}/backups/{backup}', {
          params: { path: { server: id, backup: uuid } },
        }),
      ),
    () => 'Deleting backup…',
  );
  const doRestore = useBackupOp(
    id,
    (a: { uuid: string; truncate: boolean }) =>
      unwrap(
        api.POST('/api/client/servers/{server}/backups/{backup}/restore', {
          params: { path: { server: id, backup: a.uuid } },
          body: { truncate_directory: a.truncate, restore_startup: false, database_instance_uuid: null },
        }),
      ),
    () => 'Restore started',
  );

  const atLimit = limit > 0 && used >= limit;
  const qc = useQueryClient();
  const groupPerms = {
    read: can(server, 'backup-groups.read'),
    create: can(server, 'backup-groups.create'),
    update: can(server, 'backup-groups.update'),
    del: can(server, 'backup-groups.delete'),
  };
  const groups = useBackupGroups(id, groupPerms.read);
  const settings = usePublicSettings();
  const maxGroups = settings.data?.server?.max_backup_group_count ?? null;
  const [groupForm, setGroupForm] = useState(false);
  const newBackup = async (group?: string) => {
    const name = await promptDialog({
      title: group
        ? `Create backup in ${groups.data?.find((g) => g.uuid === group)?.name ?? 'group'}`
        : 'Create backup',
      message: 'A snapshot of all server files. The server can keep running.',
      confirmLabel: 'Create',
      input: {
        label: 'Name (optional)',
        placeholder: `Backup ${new Date().toLocaleDateString()}`,
        validate: nameRule,
      },
    });
    if (name !== null) create.mutate({ name, group });
  };

  const askRestore = async (b: Backup) => {
    if (state && state !== 'offline') {
      await confirmDialog({
        title: 'Stop the server first',
        message:
          'Restoring overwrites files the running server is using. Stop it from the console, then restore.',
        confirmLabel: 'OK',
      });
      return;
    }
    // On instance servers a clean restore would wipe every instance the backup doesn't contain (an instance backup
    // holds only one), so it isn't offered there (CLAUDE.md rule 7).
    const multi = isMultiInstance(server);
    const when = new Date(b.created).toLocaleString();
    const r = await confirmDialog({
      title: `Restore “${b.name}”?`,
      message: multi
        ? `Files from ${when} replace the current ones; files not in the backup, such as other instances, are kept. This can't be undone — consider creating a backup first.`
        : `Files from ${when} replace the current ones. This can't be undone — consider creating a backup first.`,
      confirmLabel: 'Restore',
      danger: true,
      checkbox: multi ? undefined : { label: 'Delete all current files before restoring (clean restore)' },
    });
    if (r) doRestore.mutate({ uuid: b.uuid, truncate: !multi && r.checked });
  };

  const askDelete = async (b: Backup) => {
    const r = await confirmDialog({
      title: `Delete “${b.name}”?`,
      message: 'The backup is removed permanently.',
      confirmLabel: 'Delete',
      danger: true,
    });
    if (r) remove.mutate(b.uuid);
  };

  const askRename = async (b: Backup) => {
    const name = await promptDialog({
      title: 'Rename backup',
      confirmLabel: 'Rename',
      input: { label: 'Name', value: b.name, validate: (v) => (v.trim() ? nameRule(v) : 'Enter a name.') },
    });
    if (name && name !== b.name) patch.mutate({ uuid: b.uuid, name });
  };

  const download = async (b: Backup, format: (typeof EXPORT_FORMATS)[number] = 'tar_gz') => {
    try {
      const { url } = await unwrap(
        api.GET('/api/client/servers/{server}/backups/{backup}/download', {
          params: { path: { server: id, backup: b.uuid }, query: { archive_format: format } },
        }),
      );
      const a = document.createElement('a');
      a.href = url;
      a.rel = 'noopener';
      a.click();
      toast('Download starting…');
    } catch (e) {
      toastError(errMsg(e, 'Download failed'));
    }
  };

  const askExport = async (b: Backup) => {
    const res = await formDialog({
      title: `Export ${b.name} to files`,
      message: 'Writes this backup as one archive into the server files. It counts towards your disk space.',
      confirmLabel: 'Export',
      input: {
        label: 'Folder',
        value: '/',
        validate: (v) => (!v.trim() ? 'Enter a folder.' : v.includes('\0') ? 'Invalid path.' : null),
      },
      choice: {
        label: 'Format',
        value: 'tar_gz',
        options: EXPORT_FORMATS.map((f) => ({ value: f, label: extFor(f) })),
      },
      hint: (v, f) => `Creates ${join(normalize(v || '/'), exportStem(b.name) + extFor(f))}`,
    });
    if (!res) return;
    const dir = normalize(res.value || '/');
    try {
      const r = await api.POST('/api/client/servers/{server}/backups/{backup}/export', {
        params: { path: { server: id, backup: b.uuid } },
        body: {
          path: join(dir, exportStem(b.name) + extFor(res.choice)),
          archive_format: res.choice as (typeof EXPORT_FORMATS)[number],
          foreground: false,
        },
      });
      if (!r.response.ok)
        throw new ApiError(r.response.status, (r.error as { errors?: string[] })?.errors ?? []);
      toast(r.response.status === 202 ? 'Export started; the archive appears when it finishes' : 'Exported');
      nav(`/servers/${id}/files${dir === '/' ? '' : dir}`);
    } catch (e) {
      toastError(errMsg(e, 'Export failed'));
    }
  };

  const status = (b: Backup) => {
    const pr = progress[b.uuid];
    if (!b.completed)
      return (
        <span style={{ display: 'grid', gap: 2, minWidth: 120 }}>
          <span className="cap">
            <Dot tone="starting" /> {pr?.total ? `${percent(pr.done, pr.total).toFixed(0)}%` : 'In progress'}
          </span>
          <span className="bar">
            <i style={{ width: `${pr?.total ? percent(pr.done, pr.total) : 5}%` }} />
          </span>
        </span>
      );
    if (b.deletion_status)
      return (
        <span className="chip">
          <Dot tone="stopping" /> Deleting
        </span>
      );
    if (!b.is_successful)
      return (
        <span className="chip">
          <Dot tone="error" /> Failed
        </span>
      );
    return b.is_locked ? (
      <span className="chip">
        <Icon name="lock" size={14} /> Locked
      </span>
    ) : (
      <span className="chip">
        <Dot tone="running" /> Ready
      </span>
    );
  };

  const groupOf = (b: Backup) => groups.data?.find((g) => g.uuid === b.backup_group_uuid) ?? null;
  const move = async (b: Backup, target: string | null) => {
    try {
      await unwrap(
        api.PATCH('/api/client/servers/{server}/backups/{backup}', {
          params: { path: { server: id, backup: b.uuid } },
          body: { backup_group_uuid: target },
        }),
      );
      toast(
        target
          ? `Moved to ${groups.data?.find((g) => g.uuid === target)?.name ?? 'group'}`
          : 'Removed from group',
      );
    } catch (e) {
      toastError(errMsg(e, 'Moving the backup failed'));
    } finally {
      void qc.invalidateQueries({ queryKey: backupsKey(id) });
    }
  };
  const row = (b: Backup, readOnly = false) => (
    <div key={b.uuid} className="lr">
      <span className="tile" style={{ width: 32, height: 32, background: 'var(--w2)' }} aria-hidden>
        <Icon name={b.is_locked ? 'lock' : 'shield'} />
      </span>
      <div className="grow" style={{ minWidth: 0 }}>
        <b style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{b.name}</b>
        <small title={new Date(b.created).toLocaleString()}>
          {ago(b.created)}
          {b.completed ? ` · ${bytes(b.bytes)} · ${b.files.toLocaleString()} files` : ''}
          {instanceNote(b)}
        </small>
      </div>
      {groups.data?.length ? <RetentionBadge status={b.retention_status} /> : null}
      {status(b)}
      <Menu
        label={`Actions for ${b.name}`}
        placement="bottom-end"
        trigger={(pp) => (
          <button type="button" className="ib" aria-label={`Actions for ${b.name}`} {...pp}>
            <Icon name="dots" />
          </button>
        )}
        entries={[
          {
            type: 'item',
            label: 'Download',
            icon: 'download',
            disabled: !perms.download || !b.completed || !b.is_successful,
            onSelect: () => void download(b),
          },
          ...(b.kind !== 'database_instance' && b.is_streaming
            ? [
                {
                  type: 'item' as const,
                  label: 'Download as…',
                  icon: 'download' as const,
                  disabled: !perms.download || !b.completed || !b.is_successful,
                  onSelect: async () => {
                    const r = await formDialog({
                      title: `Download ${b.name}`,
                      message: 'This backup can be packed in any of these formats on the fly.',
                      confirmLabel: 'Download',
                      choice: {
                        label: 'Format',
                        value: 'tar_gz',
                        options: EXPORT_FORMATS.map((f) => ({ value: f, label: extFor(f) })),
                      },
                    });
                    if (r) void download(b, r.choice as (typeof EXPORT_FORMATS)[number]);
                  },
                },
              ]
            : []),
          ...(b.checksum || (b.metadata && typeof b.metadata === 'object' && Object.keys(b.metadata).length)
            ? [
                {
                  type: 'item' as const,
                  label: 'Details',
                  icon: 'help' as const,
                  onSelect: () =>
                    void confirmDialog({
                      title: b.name,
                      message: (
                        <span style={{ display: 'block', textAlign: 'left' }}>
                          {b.checksum ? (
                            <>
                              Checksum: <code style={{ wordBreak: 'break-all' }}>{b.checksum}</code>
                              <br />
                            </>
                          ) : null}
                          {b.metadata && Object.keys(b.metadata as object).length ? (
                            <pre
                              className="term mono"
                              style={{ maxHeight: 300, overflow: 'auto', fontSize: 12 }}
                            >
                              {JSON.stringify(b.metadata, null, 2)}
                            </pre>
                          ) : null}
                        </span>
                      ),
                      confirmLabel: 'Close',
                    }),
                },
              ]
            : []),
          // Database-instance backups need a target instance (restore.rs); this panel has none, so
          // only server-file backups offer Restore here.
          ...(b.kind !== 'database_instance'
            ? [
                {
                  type: 'item' as const,
                  label: 'Restore',
                  icon: 'refresh' as const,
                  disabled: !perms.restore || !b.is_successful || restoring,
                  onSelect: () => void askRestore(b),
                },
              ]
            : []),
          ...(b.kind !== 'database_instance' && b.is_browsable
            ? [
                {
                  type: 'item' as const,
                  label: 'Browse files',
                  icon: 'folder' as const,
                  disabled: !perms.browse || !b.completed || !b.is_successful,
                  onSelect: () => nav(`/servers/${id}/files/.backups/${b.uuid}`),
                },
              ]
            : []),
          ...(b.kind !== 'database_instance'
            ? [
                {
                  type: 'item' as const,
                  label: 'Export to files…',
                  icon: 'box' as const,
                  disabled: !perms.exportFiles || !b.completed || !b.is_successful,
                  onSelect: () => void askExport(b),
                },
              ]
            : []),
          ...(readOnly ? [] : manageEntries(b)),
        ]}
      />
    </div>
  );
  const manageEntries = (b: Backup): MenuEntry[] => [
    { type: 'sep' },
    {
      type: 'item',
      label: 'Rename',
      icon: 'edit',
      disabled: !perms.update,
      onSelect: () => void askRename(b),
    },
    {
      type: 'item',
      label: b.is_locked ? 'Unlock' : 'Lock',
      icon: 'lock',
      disabled: !perms.update,
      onSelect: () => patch.mutate({ uuid: b.uuid, locked: !b.is_locked }),
    },
    ...(perms.update && groups.data?.length
      ? [
          { type: 'sep' as const },
          ...groups.data
            .filter((g) => g.uuid !== b.backup_group_uuid)
            .map((g) => ({
              type: 'item' as const,
              label: `Move to ${g.name}`,
              icon: 'folder' as const,
              onSelect: () => void move(b, g.uuid),
            })),
          ...(b.backup_group_uuid
            ? [
                {
                  type: 'item' as const,
                  label: 'Remove from group',
                  icon: 'x' as const,
                  onSelect: () => void move(b, null),
                },
              ]
            : []),
        ]
      : []),
    { type: 'sep' },
    {
      type: 'item',
      label: b.is_locked ? 'Delete (unlock first)' : 'Delete',
      icon: 'trash',
      danger: true,
      disabled: !perms.del || b.is_locked || !b.completed,
      onSelect: () => void askDelete(b),
    },
  ];
  const sections = () => {
    const gs = groups.data ?? [];
    if (!gs.length) return <div className="lst">{items.map((b) => row(b))}</div>;
    const ungrouped = items.filter((b) => !groupOf(b));
    return (
      <>
        {gs.map((g, i) => (
          <BackupGroupCard
            key={g.uuid}
            serverId={id}
            group={g}
            backups={items.filter((b) => b.backup_group_uuid === g.uuid)}
            row={(b) => row(b)}
            first={i === 0}
            last={i === gs.length - 1}
            order={gs.map((x) => x.uuid)}
            canCreateBackup={perms.create && !atLimit && !restoring}
            onCreateBackup={() => void newBackup(g.uuid)}
            perms={groupPerms}
          />
        ))}
        <section className="card" aria-label="Ungrouped backups" style={{ marginBottom: 12 }}>
          <div className="hdr" style={{ margin: 0 }}>
            <b className="grow">
              Ungrouped <span className="chip">{ungrouped.length}</span>
            </b>
            <small className="mute">No retention rules apply; removed only to make room at the limit.</small>
          </div>
          {ungrouped.length ? (
            <div className="lst">{ungrouped.map((b) => row(b))}</div>
          ) : (
            <p className="mute">Nothing here.</p>
          )}
        </section>
      </>
    );
  };

  return (
    <>
      <div className="hdr">
        <div>
          <h2>Backups</h2>
          <p className="mute">
            {limit === 0 ? 'Backups are not enabled for this server.' : `${used} of ${limit} backups used`}
            {usage.data ? ` · ${bytes(usage.data.server)} stored` : ''}
          </p>
        </div>
        {perms.create && limit > 0 ? (
          <button
            type="button"
            className="pbtn wh"
            disabled={atLimit || create.isPending || restoring}
            title={atLimit ? 'Delete or unlock an old backup first' : undefined}
            onClick={() => void newBackup()}
          >
            <Icon name="plus" size={14} /> Create backup
          </button>
        ) : null}
        {groupPerms.create && limit > 0 && (maxGroups === null || (groups.data?.length ?? 0) < maxGroups) ? (
          <button type="button" className="pbtn ol" disabled={groupForm} onClick={() => setGroupForm(true)}>
            <Icon name="folderplus" size={14} /> Create group
          </button>
        ) : null}
      </div>
      {groupForm ? <BackupGroupForm serverId={id} onDone={() => setGroupForm(false)} /> : null}

      {restoring ? (
        <div className="card" role="status">
          <div className="hdr">
            <Icon name="refresh" />
            <b className="grow">Restoring a backup… the server is locked until it finishes.</b>
            <span className="cap">
              {restore?.total ? `${percent(restore.done, restore.total).toFixed(0)}%` : ''}
            </span>
          </div>
          <div className="bar">
            <i style={{ width: `${restore?.total ? percent(restore.done, restore.total) : 5}%` }} />
          </div>
        </div>
      ) : null}
      {server.status === 'backup_restore_failed' ? (
        <div className="card ck2 no" role="alert">
          <Icon name="x" />
          <span>
            The last restore failed. Check the console for details, then try again or contact support.
          </span>
        </div>
      ) : null}
      {atLimit ? (
        <div className="card ck2 wn">
          <Icon name="bulb" />
          <span>You've reached the backup limit. Delete an unlocked backup to make room.</span>
        </div>
      ) : null}

      {list.isPending ? (
        <Loading>
          <Skeleton h={160} r={14} />
        </Loading>
      ) : list.error ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState>
          {limit > 0 ? 'No backups yet. Create one before big changes.' : 'No backups.'}
        </EmptyState>
      ) : (
        sections()
      )}
      {systemItems.length ? (
        <section className="card" aria-label="System backups" style={{ marginBottom: 12 }}>
          <div className="hdr" style={{ margin: 0 }}>
            <b className="grow">
              System backups <span className="chip">{system.data?.total ?? systemItems.length}</span>
            </b>
            <small className="mute">
              Made by your host's backup policy. They don't count towards your limit.
            </small>
          </div>
          <div className="lst">{systemItems.map((b) => row(b, true))}</div>
        </section>
      ) : null}
      <p className="cap">
        Locked backups can't be deleted (by you or by automatic retention). Restores keep your startup
        settings.
      </p>
    </>
  );
}
