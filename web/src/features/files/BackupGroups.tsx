// Backup folders (Calagopus backup groups, plan §5): a segmented row above the backup table filters it by folder;
// "New folder", rename, keep rules and delete live next to it; a backup moves through its ⋯ menu.
// Routes [Verified: openapi 1.2.9; permissions from backend backups/groups/*.rs]:
//   GET  /backups/groups                         backup-groups.read
//   POST /backups/groups {name, retention}       backup-groups.create
//   PATCH /backups/groups/{g} {name, retention}  backup-groups.update
//   DELETE /backups/groups/{g} {lock_backups}    backup-groups.delete (its backups stay, ungrouped: FK ON DELETE SET NULL)
//   PATCH /backups/{b} {backup_group_uuid}       backups.update (move)
// Retention here offers the two plain rules (keep the newest N, remove after N days); the daily/weekly/monthly/yearly
// buckets are left out (DESIGN_GAPS).
import { api, unwrap } from '@h0/core/api/client';
import type { ApiServer, BackupGroup } from '@h0/core/api/types';
import type { Backup } from '@h0/core/backups';
import { can } from '@h0/core/permissions';
import {
  Button,
  CheckField,
  ConfirmDialog,
  Field,
  IconButton,
  Input,
  Menu,
  RichDialog,
  Segmented,
  Select,
  toast,
} from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

const fail = (title: string) => (e: unknown) =>
  toast({ title, description: (e as Error)?.message ?? String(e), tone: 'error' });
export const groupsKey = (id: string) => ['server', id, 'backups', 'groups'] as const;
export const ALL = '__all';

export function useBackupGroups(s: ApiServer) {
  const id = s.uuid_short;
  return useQuery({
    queryKey: groupsKey(id),
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/backups/groups', { params: { path: { server: id } } }),
      ).then((d) => [...d.backup_groups].sort((a, b) => a.order - b.order)),
    enabled: can(s, 'backup-groups.read'),
    retry: false,
    staleTime: 15_000,
  });
}

/** Backups in a folder; ALL shows every one. */
export const inFolder = (list: Backup[], folder: string) =>
  folder === ALL ? list : list.filter((b) => b.backup_group_uuid === folder);

export function FolderBar({
  s,
  groups,
  backups,
  value,
  onChange,
}: {
  s: ApiServer;
  groups: BackupGroup[];
  backups: Backup[];
  value: string;
  onChange: (v: string) => void;
}) {
  const id = s.uuid_short;
  const qc = useQueryClient();
  const [edit, setEdit] = useState<BackupGroup | 'new' | null>(null);
  const [del, setDel] = useState<BackupGroup | null>(null);
  const [lock, setLock] = useState(true);
  const cur = groups.find((g) => g.uuid === value) ?? null;
  const refresh = () => qc.invalidateQueries({ queryKey: ['server', id, 'backups'] });
  const count = (g: string) => inFolder(backups, g).length;
  if (!groups.length && !can(s, 'backup-groups.create')) return null;
  return (
    <div className="h0-bkf">
      {groups.length ? (
        <div className="h0-bkf-s">
          <Segmented
            label="Backup folder"
            value={cur ? value : ALL}
            onChange={onChange}
            options={[
              { value: ALL, label: `All · ${backups.length}` },
              ...groups.map((g) => ({ value: g.uuid, label: `${g.name} · ${count(g.uuid)}` })),
            ]}
          />
        </div>
      ) : (
        <span className="hint grow">Folders keep backups apart, each with its own keep rules.</span>
      )}
      {cur && (can(s, 'backup-groups.update') || can(s, 'backup-groups.delete')) ? (
        <Menu
          trigger={<IconButton icon="dots" label={`Actions for folder ${cur.name}`} />}
          items={[
            ...(can(s, 'backup-groups.update')
              ? [{ label: 'Rename and keep rules', icon: 'edit' as const, onSelect: () => setEdit(cur) }]
              : []),
            ...(can(s, 'backup-groups.delete')
              ? [
                  { kind: 'separator' as const },
                  {
                    label: 'Delete folder…',
                    icon: 'trash' as const,
                    danger: true,
                    onSelect: () => setDel(cur),
                  },
                ]
              : []),
          ]}
        />
      ) : null}
      {can(s, 'backup-groups.create') ? (
        <Button variant="ghost" size="sm" icon="folderplus" onClick={() => setEdit('new')}>
          New folder
        </Button>
      ) : null}
      <FolderDialog
        g={edit}
        onClose={() => setEdit(null)}
        onSave={async (name, count, days) => {
          const g = edit;
          setEdit(null);
          const retention = { count, days, daily: 0, weekly: 0, monthly: 0, yearly: 0 };
          try {
            if (g === 'new') {
              const r = await unwrap(
                api.POST('/api/client/servers/{server}/backups/groups', {
                  params: { path: { server: id } },
                  body: { name, retention },
                }),
              );
              toast({ title: `Folder ${name} made`, tone: 'ok' });
              onChange(r.backup_group.uuid);
            } else if (g) {
              await unwrap(
                api.PATCH('/api/client/servers/{server}/backups/groups/{backup_group}', {
                  params: { path: { server: id, backup_group: g.uuid } },
                  body: { name, retention: { ...g.retention, count, days } },
                }),
              );
              toast({ title: 'Folder saved', tone: 'ok' });
            }
            await refresh();
          } catch (e) {
            fail('Couldn’t save the folder')(e);
          }
        }}
      />
      <ConfirmDialog
        open={!!del}
        onOpenChange={(o) => !o && setDel(null)}
        title={`Delete folder ${del?.name ?? ''}?`}
        description="Only the folder goes. Its backups stay, under All, and follow the normal keep rules from then on."
        icon="folder"
        tone="bad"
        confirmLabel="Delete folder"
        onConfirm={async () => {
          const g = del;
          setDel(null);
          if (!g) return;
          try {
            await unwrap(
              api.DELETE('/api/client/servers/{server}/backups/groups/{backup_group}', {
                params: { path: { server: id, backup_group: g.uuid } },
                body: { lock_backups: lock },
              }),
            );
            toast({ title: 'Folder deleted', tone: 'ok' });
            onChange(ALL);
            await refresh();
          } catch (e) {
            fail('Couldn’t delete the folder')(e);
          }
        }}
      >
        <CheckField
          checked={lock}
          onChange={setLock}
          title="Lock its backups"
          description="Locked backups are never removed to make room."
        />
      </ConfirmDialog>
    </div>
  );
}

function FolderDialog({
  g,
  onClose,
  onSave,
}: {
  g: BackupGroup | 'new' | null;
  onClose: () => void;
  onSave: (name: string, count: number, days: number) => void;
}) {
  const [name, setName] = useState('');
  const [count, setCount] = useState('0');
  const [days, setDays] = useState('0');
  const [was, setWas] = useState<typeof g>(null);
  if (g !== was) {
    setWas(g);
    if (g) {
      setName(g === 'new' ? '' : g.name);
      setCount(String(g === 'new' ? 0 : (g.retention.count ?? 0)));
      setDays(String(g === 'new' ? 0 : (g.retention.days ?? 0)));
    }
  }
  const ok = name.trim().length > 0 && name.trim().length <= 60;
  const save = () => ok && onSave(name.trim(), Number(count) || 0, Number(days) || 0);
  return (
    <RichDialog
      open={!!g}
      onOpenChange={(o) => !o && onClose()}
      title={g === 'new' ? 'New folder' : 'Folder'}
      icon="folder"
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!ok} onClick={save}>
            Save
          </Button>
        </>
      }
    >
      <Field label="Name">
        {({ id, describedBy }) => (
          <Input
            id={id}
            aria-describedby={describedBy}
            value={name}
            maxLength={60}
            placeholder="Before updates"
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && save()}
          />
        )}
      </Field>
      <Field label="Keep the newest" hint="0 keeps them all. Locked backups always stay.">
        {({ id, describedBy }) => (
          <Input
            id={id}
            aria-describedby={describedBy}
            inputMode="numeric"
            value={count}
            onChange={(e) => setCount(e.target.value.replace(/\D/g, '').slice(0, 4))}
          />
        )}
      </Field>
      <Field label="Remove after (days)" hint="0 never removes them by age.">
        {({ id, describedBy }) => (
          <Input
            id={id}
            aria-describedby={describedBy}
            inputMode="numeric"
            value={days}
            onChange={(e) => setDays(e.target.value.replace(/\D/g, '').slice(0, 4))}
          />
        )}
      </Field>
    </RichDialog>
  );
}

const NONE = '__none';

/** Folder picker for Create backup and Move to folder. */
export function FolderSelect({
  groups,
  value,
  onChange,
}: {
  groups: BackupGroup[];
  value: string | null;
  onChange: (v: string | null) => void;
}) {
  return (
    <Field label="Folder">
      {() => (
        <Select
          label="Folder"
          value={value ?? NONE}
          onChange={(v) => onChange(v === NONE ? null : v)}
          options={[
            { value: NONE, label: 'No folder' },
            ...groups.map((g) => ({ value: g.uuid, label: g.name })),
          ]}
        />
      )}
    </Field>
  );
}

export function MoveDialog({
  s,
  b,
  groups,
  onClose,
}: {
  s: ApiServer;
  b: Backup | null;
  groups: BackupGroup[];
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [to, setTo] = useState<string | null>(null);
  const [was, setWas] = useState<Backup | null>(null);
  if (b !== was) {
    setWas(b);
    if (b) setTo(b.backup_group_uuid ?? null);
  }
  return (
    <RichDialog
      open={!!b}
      onOpenChange={(o) => !o && onClose()}
      title={`Move ${b?.name ?? ''}`}
      icon="folder"
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={!b || to === (b.backup_group_uuid ?? null)}
            onClick={async () => {
              const x = b;
              onClose();
              if (!x) return;
              try {
                await unwrap(
                  api.PATCH('/api/client/servers/{server}/backups/{backup}', {
                    params: { path: { server: s.uuid_short, backup: x.uuid } },
                    body: { backup_group_uuid: to } as never,
                  }),
                );
                toast({ title: 'Moved', tone: 'ok' });
                await qc.invalidateQueries({ queryKey: ['server', s.uuid_short, 'backups'] });
              } catch (e) {
                fail('Couldn’t move the backup')(e);
              }
            }}
          >
            Move
          </Button>
        </>
      }
    >
      <FolderSelect groups={groups} value={to} onChange={setTo} />
    </RichDialog>
  );
}
