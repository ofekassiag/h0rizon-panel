import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { confirmDialog, promptDialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { ApiError, api, unwrap } from '@/lib/api/client';
import { toast, toastError } from '@/stores/toast';

/**
 * Backup groups (Calagopus docs /docs/panel/features/server/backups#backup-groups, 1.2.9): named
 * groups with six stacking retention rules evaluated by the panel; ungrouped backups have no rules.
 */
export type Retention = {
  count?: number;
  days?: number;
  daily?: number;
  weekly?: number;
  monthly?: number;
  yearly?: number;
};
export type RetentionRule = keyof Retention;
export type BackupGroup = {
  uuid: string;
  name: string;
  order: number;
  retention: Retention;
  total_backups: number;
  usable_backups: number;
  usable_unlocked_backups: number;
  created: string;
};
export type RetentionStatus = {
  state: 'retained' | 'locked' | 'indefinite' | 'expired' | 'failed';
  retention: Retention;
  rule?: RetentionRule | null;
  rules: RetentionRule[];
  expires?: string | null;
};

export const RULES: { key: RetentionRule; label: string; badge: string; help: string }[] = [
  { key: 'count', label: 'Keep latest', badge: 'Latest', help: 'The newest N backups.' },
  { key: 'days', label: 'Keep all within days', badge: 'Recent', help: 'Every backup from the last N days.' },
  {
    key: 'daily',
    label: 'Keep daily',
    badge: 'Daily',
    help: 'The newest backup of each of the last N days that has one.',
  },
  {
    key: 'weekly',
    label: 'Keep weekly',
    badge: 'Weekly',
    help: 'The newest backup of each of the last N weeks (UTC, Monday start).',
  },
  {
    key: 'monthly',
    label: 'Keep monthly',
    badge: 'Monthly',
    help: 'The newest backup of each of the last N months.',
  },
  {
    key: 'yearly',
    label: 'Keep yearly',
    badge: 'Yearly',
    help: 'The newest backup of each of the last N years.',
  },
];

export function retentionSummary(r: Retention): string | null {
  const on = RULES.filter((x) => (r[x.key] ?? 0) > 0).map((x) => `${x.label}: ${r[x.key]}`);
  return on.length ? on.join(', ') : null;
}

export const groupsKey = (id: string) => ['server', id, 'backups', 'groups'] as const;
export function useBackupGroups(id: string, enabled: boolean) {
  return useQuery({
    queryKey: groupsKey(id),
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/backups/groups', { params: { path: { server: id } } }),
      ).then((d) => [...(d.backup_groups as BackupGroup[])].sort((a, b) => a.order - b.order)),
    enabled,
  });
}

export function RetentionBadge({ status }: { status?: RetentionStatus | null }) {
  if (!status) return null;
  const rules = status.rules
    .map((k) => `${RULES.find((r) => r.key === k)?.badge}: ${status.retention[k]}`)
    .join(', ');
  const until = status.expires
    ? `expected deletion ${new Date(status.expires).toLocaleString()}`
    : 'no deletion forecast';
  switch (status.state) {
    case 'locked':
      return <span className="chip">Locked</span>;
    case 'indefinite':
      return (
        <span className="chip" title="The group has no retention rules">
          Kept indefinitely
        </span>
      );
    case 'expired':
      return (
        <span className="chip" title="No rule keeps this backup; the hourly check removes it">
          Pending removal
        </span>
      );
    case 'failed':
      return (
        <span
          className="chip"
          title={
            status.expires
              ? `Removed ${new Date(status.expires).toLocaleString()}`
              : 'Failed backups are removed after 24 hours'
          }
        >
          Cleanup
        </span>
      );
    default: {
      const r = RULES.find((x) => x.key === status.rule);
      return (
        <span className="chip" title={`${rules || 'retained'} · ${until}`}>
          {r ? `${r.badge}: ${status.retention[r.key]}` : 'Retained'}
        </span>
      );
    }
  }
}

const errMsg = (e: unknown, f: string) => (e instanceof ApiError ? e.messages.join(' ') || f : f);

export function BackupGroupForm({
  serverId,
  group,
  onDone,
}: {
  serverId: string;
  group?: BackupGroup;
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const [name, setName] = useState(group?.name ?? '');
  const [vals, setVals] = useState<Record<RetentionRule, string>>(
    () =>
      Object.fromEntries(
        RULES.map((r) => [r.key, group?.retention[r.key] ? String(group.retention[r.key]) : '']),
      ) as Record<RetentionRule, string>,
  );
  const [busy, setBusy] = useState(false);
  const bad = RULES.find((r) => vals[r.key] !== '' && !/^\d{1,5}$/.test(vals[r.key]));
  const retention = Object.fromEntries(
    RULES.map((r) => [r.key, Number(vals[r.key] || 0)]),
  ) as Required<Retention>;
  const none = !retentionSummary(retention);
  const save = async () => {
    setBusy(true);
    try {
      if (group)
        await unwrap(
          api.PATCH('/api/client/servers/{server}/backups/groups/{backup_group}', {
            params: { path: { server: serverId, backup_group: group.uuid } },
            body: { name: name.trim(), retention },
          }),
        );
      else
        await unwrap(
          api.POST('/api/client/servers/{server}/backups/groups', {
            params: { path: { server: serverId } },
            body: { name: name.trim(), retention },
          }),
        );
      toast(group ? 'Group saved' : 'Group created');
      void qc.invalidateQueries({ queryKey: ['server', serverId, 'backups'] });
      onDone();
    } catch (e) {
      toastError(errMsg(e, 'Saving the group failed'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section
      className="card"
      aria-label={group ? `Edit ${group.name}` : 'Create backup group'}
      style={{ marginBottom: 12 }}
    >
      <h3 style={{ marginTop: 0 }}>{group ? `Edit ${group.name}` : 'Create backup group'}</h3>
      <div className="lst">
        <div className="lr">
          <div className="grow">
            <b>Name</b>
          </div>
          <input
            className="inp prin"
            style={{ width: 240, textAlign: 'left' }}
            aria-label="Group name"
            value={name}
            maxLength={255}
            placeholder="Nightly"
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        {RULES.map((r) => (
          <div key={r.key} className="lr">
            <div className="grow">
              <b>{r.label}</b>
              <small>{r.help}</small>
            </div>
            <input
              className="inp prin mono"
              style={{ width: 80 }}
              aria-label={r.label}
              inputMode="numeric"
              placeholder="off"
              value={vals[r.key]}
              onChange={(e) => setVals({ ...vals, [r.key]: e.target.value.trim() })}
            />
          </div>
        ))}
      </div>
      <p className="mute">
        {none
          ? 'With no retention set, this group is just a label and never deletes successful backups automatically.'
          : 'A backup is kept when any rule selects it. Everything else in the group is deleted automatically (locked backups never are).'}
      </p>
      {bad ? <span className="bad">{bad.label}: whole number or empty.</span> : null}
      <div className="hdr" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="pbtn ol" disabled={busy} onClick={onDone}>
          Cancel
        </button>
        <button
          type="button"
          className="pbtn wh"
          disabled={busy || !name.trim() || !!bad}
          onClick={() => void save()}
        >
          {group ? 'Save' : 'Create'}
        </button>
      </div>
    </section>
  );
}

export function BackupGroupCard<B extends { uuid: string; is_locked: boolean }>({
  serverId,
  group,
  backups,
  row,
  first,
  last,
  order,
  canCreateBackup,
  onCreateBackup,
  perms,
}: {
  serverId: string;
  group: BackupGroup;
  backups: B[];
  row: (b: B) => ReactNode;
  first: boolean;
  last: boolean;
  order: string[];
  canCreateBackup: boolean;
  onCreateBackup: () => void;
  perms: { update: boolean; del: boolean };
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(true);
  const [editing, setEditing] = useState(false);
  const [filter, setFilter] = useState('');
  const summary = retentionSummary(group.retention);
  const allLocked = backups.length > 0 && backups.every((b) => b.is_locked);
  const refresh = () => qc.invalidateQueries({ queryKey: ['server', serverId, 'backups'] });
  const f = filter.trim().toLowerCase();
  const shown = f
    ? backups.filter((b) => (b as unknown as { name: string }).name.toLowerCase().includes(f))
    : backups;

  const reorder = async (d: -1 | 1) => {
    const ids = [...order];
    const i = ids.indexOf(group.uuid);
    const j = i + d;
    [ids[i], ids[j]] = [ids[j] as string, ids[i] as string];
    try {
      await unwrap(
        api.PUT('/api/client/servers/{server}/backups/groups/order', {
          params: { path: { server: serverId } },
          body: { backup_group_order: ids },
        }),
      );
    } catch (e) {
      toastError(errMsg(e, 'Reordering failed'));
    }
    void refresh();
  };
  const del = async () => {
    const typed = await promptDialog({
      title: `Delete group “${group.name}”?`,
      message:
        'The backups inside are not deleted; they become ungrouped and no retention rule applies to them.',
      confirmLabel: 'Next',
      danger: true,
      input: {
        label: `Type ${group.name} to confirm`,
        validate: (v) => (v === group.name ? null : 'The name does not match.'),
      },
    });
    if (typed !== group.name) return;
    const lock = await confirmDialog({
      title: 'Lock the backups first?',
      message: 'Locking keeps them from being deleted automatically later (e.g. at the backup limit).',
      confirmLabel: 'Delete group',
      danger: true,
      checkbox: { label: 'Lock all backups in this group' },
    });
    if (!lock) return;
    try {
      await unwrap(
        api.DELETE('/api/client/servers/{server}/backups/groups/{backup_group}', {
          params: { path: { server: serverId, backup_group: group.uuid } },
          body: { lock_backups: lock.checked },
        }),
      );
      toast('Group deleted');
    } catch (e) {
      toastError(errMsg(e, 'Deleting the group failed'));
    }
    void refresh();
  };

  return (
    <section className="card" aria-label={`Backup group ${group.name}`} style={{ marginBottom: 12 }}>
      <div className="hdr" style={{ margin: 0 }}>
        <button
          type="button"
          className="ib"
          aria-expanded={open}
          aria-label={open ? `Collapse ${group.name}` : `Expand ${group.name}`}
          onClick={() => setOpen(!open)}
        >
          <Icon name={open ? 'chev' : 'chevr'} size={14} />
        </button>
        <b className="grow">
          {group.name} <span className="chip">{backups.length} backups</span>{' '}
          {summary ? (
            <span className="chip" title={summary}>
              Retention
            </span>
          ) : (
            <span className="chip">No retention rules</span>
          )}{' '}
          {allLocked ? <span className="chip">All locked</span> : null}
        </b>
        {open && backups.length > 3 ? (
          <label className="spill">
            <Icon name="search" size={14} />
            <input
              aria-label={`Search ${group.name}`}
              placeholder="Filter"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          </label>
        ) : null}
        {canCreateBackup ? (
          <button
            type="button"
            className="ib"
            aria-label={`Create backup in ${group.name}`}
            onClick={onCreateBackup}
          >
            <Icon name="plus" size={14} />
          </button>
        ) : null}
        {perms.update ? (
          <>
            <button
              type="button"
              className="ib"
              aria-label={`Move ${group.name} up`}
              disabled={first}
              onClick={() => void reorder(-1)}
            >
              <Icon name="up" size={14} />
            </button>
            <button
              type="button"
              className="ib"
              aria-label={`Move ${group.name} down`}
              disabled={last}
              onClick={() => void reorder(1)}
            >
              <Icon name="up" size={14} />
            </button>
            <button
              type="button"
              className="ib"
              aria-label={`Edit ${group.name}`}
              onClick={() => setEditing(!editing)}
            >
              <Icon name="edit" size={14} />
            </button>
          </>
        ) : null}
        {perms.del ? (
          <button type="button" className="ib" aria-label={`Delete ${group.name}`} onClick={() => void del()}>
            <Icon name="trash" size={14} />
          </button>
        ) : null}
      </div>
      {summary ? <small className="mute">{summary}</small> : null}
      {editing ? (
        <BackupGroupForm serverId={serverId} group={group} onDone={() => setEditing(false)} />
      ) : null}
      {open ? (
        shown.length ? (
          <div className="lst" style={{ marginTop: 8 }}>
            {shown.map(row)}
          </div>
        ) : (
          <p className="mute">{f ? 'No backups match.' : 'This group has no backups yet.'}</p>
        )
      ) : null}
    </section>
  );
}
