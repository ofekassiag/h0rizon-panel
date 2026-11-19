// Settings › Resources › Database servers: Calagopus database instances (a PostgreSQL, MariaDB, MongoDB or Redis
// server of your own, run by a database agent). Built against the core API before any agent exists on this panel:
// with no template on offer and no instance yet it shows a friendly "not available" row and makes no other call.
// Routes [Verified: openapi 1.2.9; permissions from backend …/databases/instances/**.rs]:
//   GET  /databases/instances, /databases/instances/templates            database-instances.read
//   POST /databases/instances {template_uuid, name}                        database-instances.create
//   PATCH /databases/instances/{i} {name, locked}                          database-instances.update
//   DELETE /databases/instances/{i}                                        database-instances.delete
//   POST /databases/instances/{i}/power {action}                           database-instances.power
//   GET|POST /databases/instances/{i}/databases, DELETE …/{db}             database-instances.databases
//   GET …/{i}/databases/{db}/explorer/* (Browse tables)                   database-instances.query
//   GET|POST /databases/instances/{i}/users {username, databases[]}, DELETE …/{u}, POST …/{u}/rotate-password
//                                                                          database-instances.users
// Left out for now (DESIGN_GAPS): import/export, logs, resources graph, image update, recreate, per-user grant edits.
import { api, unwrap } from '@h0/core/api/client';
import type {
  ApiServer,
  DbAgentType,
  DbInstance,
  DbInstanceDatabase,
  DbInstanceUser,
  DbPermission,
} from '@h0/core/api/types';
import { bytes } from '@h0/core/format';
import { can } from '@h0/core/permissions';
import { platform } from '@h0/core/platform';
import {
  Button,
  Chip,
  ConfirmDialog,
  Field,
  Icon,
  IconButton,
  Input,
  Menu,
  type MenuEntry,
  RichDialog,
  Select,
  toast,
} from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Row, Section } from '@/features/settings/kit';
import { DbExplorer, type DbTarget } from './Explorer';

export const ENGINE: Record<DbAgentType, string> = {
  postgres: 'PostgreSQL',
  mariadb: 'MariaDB',
  mongodb: 'MongoDB',
  redis: 'Redis',
};
const fail = (title: string) => (e: unknown) =>
  toast({ title, description: (e as Error)?.message ?? String(e), tone: 'error' });
const copy = (text: string, what: string) =>
  platform()
    .copy(text)
    .then(() => toast({ title: `${what} copied`, tone: 'ok' }));
const I = (server: string, i: string) => ({ path: { server, database_instance: i } });
export const dbiKey = (id: string) => ['server', id, 'db-instances'] as const;

export function useDbInstances(s: ApiServer) {
  const id = s.uuid_short;
  const on = can(s, 'database-instances.read');
  const list = useQuery({
    queryKey: [...dbiKey(id), 'list'],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/databases/instances', {
          params: { path: { server: id }, query: { page: 1, per_page: 100 } as never },
        }),
      ).then((d) => d.instances.data as DbInstance[]),
    enabled: on,
    retry: false,
  });
  const templates = useQuery({
    queryKey: [...dbiKey(id), 'templates'],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/databases/instances/templates', {
          params: { path: { server: id } },
        }),
      ).then((d) => d.templates),
    enabled: on,
    retry: false,
    staleTime: 5 * 60_000,
  });
  return { list, templates };
}

export function DbInstances({ s }: { s: ApiServer }) {
  const id = s.uuid_short;
  const qc = useQueryClient();
  const { list, templates } = useDbInstances(s);
  const [create, setCreate] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [del, setDel] = useState<DbInstance | null>(null);
  const [rename, setRename] = useState<DbInstance | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: dbiKey(id) });
  const items = list.data ?? [];
  const offered = templates.data ?? [];
  const available = offered.length > 0 || items.length > 0;

  const act = async (p: Promise<unknown>, ok: string, bad: string) => {
    try {
      await p;
      toast({ title: ok, tone: 'ok' });
      await refresh();
    } catch (e) {
      fail(bad)(e);
    }
  };
  const power = (d: DbInstance, action: 'start' | 'stop' | 'restart') =>
    act(
      unwrap(
        api.POST('/api/client/servers/{server}/databases/instances/{database_instance}/power', {
          params: I(id, d.uuid),
          body: { action },
        }),
      ),
      action === 'stop' ? `Stopping ${d.name}` : `Starting ${d.name}`,
      'Couldn’t change its power',
    );
  const lock = (d: DbInstance) =>
    act(
      unwrap(
        api.PATCH('/api/client/servers/{server}/databases/instances/{database_instance}', {
          params: I(id, d.uuid),
          body: { locked: !d.is_locked },
        }),
      ),
      d.is_locked ? 'Unlocked' : 'Locked: it can’t be deleted',
      'That didn’t work',
    );
  const menu = (d: DbInstance): MenuEntry[] => [
    ...(d.host
      ? [
          {
            label: 'Copy address',
            icon: 'copy',
            onSelect: () => void copy(`${d.host}:${d.port ?? ''}`, 'Address'),
          } as MenuEntry,
        ]
      : []),
    ...(can(s, 'database-instances.power')
      ? [{ label: 'Restart', icon: 'refresh', onSelect: () => void power(d, 'restart') } as MenuEntry]
      : []),
    ...(can(s, 'database-instances.update')
      ? [
          { label: 'Rename', icon: 'edit', onSelect: () => setRename(d) } as MenuEntry,
          { label: d.is_locked ? 'Unlock' : 'Lock', icon: 'lock', onSelect: () => void lock(d) } as MenuEntry,
        ]
      : []),
    ...(can(s, 'database-instances.delete') && !d.is_locked
      ? [
          { kind: 'separator' } as MenuEntry,
          { label: 'Delete…', icon: 'trash', danger: true, onSelect: () => setDel(d) } as MenuEntry,
        ]
      : []),
  ];

  return (
    <Section
      id="dbinstances"
      title="Database servers"
      sub="A whole database server of your own (PostgreSQL, MariaDB, MongoDB or Redis), next to your game server."
      action={
        can(s, 'database-instances.create') && offered.length ? (
          <Button variant="outline" size="sm" icon="plus" onClick={() => setCreate(true)}>
            New database server
          </Button>
        ) : undefined
      }
    >
      {!can(s, 'database-instances.read') ? (
        <Row label="You can’t see database servers" hint="Ask the server owner for access.">
          <span />
        </Row>
      ) : list.isPending || templates.isPending ? null : !available ? (
        <Row
          label="Not available on this panel yet"
          hint="Your host hasn’t set up a place to run database servers. The Databases section above still works for plugins."
        >
          <span />
        </Row>
      ) : items.length === 0 ? (
        <Row
          label="No database servers yet"
          hint="Make one when a plugin or mod needs more than a single database."
        >
          <span />
        </Row>
      ) : (
        <div className="sst-db">
          {items.map((d) => (
            <InstanceRow
              key={d.uuid}
              s={s}
              d={d}
              open={open === d.uuid}
              onToggle={() => setOpen((o) => (o === d.uuid ? null : d.uuid))}
              onPower={(a) => void power(d, a)}
              menu={menu(d)}
            />
          ))}
        </div>
      )}
      <CreateInstance s={s} open={create} onClose={() => setCreate(false)} onDone={refresh} />
      <NameDialog
        open={!!rename}
        title="Rename database server"
        initial={rename?.name ?? ''}
        onClose={() => setRename(null)}
        onSave={(name) => {
          const d = rename;
          setRename(null);
          if (d)
            void act(
              unwrap(
                api.PATCH('/api/client/servers/{server}/databases/instances/{database_instance}', {
                  params: I(id, d.uuid),
                  body: { name },
                }),
              ),
              'Renamed',
              'Couldn’t rename it',
            );
        }}
      />
      <ConfirmDialog
        open={!!del}
        onOpenChange={(o) => !o && setDel(null)}
        title={`Delete ${del?.name ?? ''}?`}
        description="The database server, every database in it and its users are removed for good."
        icon="trash"
        tone="bad"
        confirmLabel="Delete database server"
        typeToConfirm={del?.name}
        onConfirm={async () => {
          const d = del;
          setDel(null);
          if (d)
            await act(
              unwrap(
                api.DELETE('/api/client/servers/{server}/databases/instances/{database_instance}', {
                  params: { ...I(id, d.uuid), query: { force: false } },
                }),
              ),
              'Database server deleted',
              'Couldn’t delete it',
            );
        }}
      />
    </Section>
  );
}

function InstanceRow({
  s,
  d,
  open,
  onToggle,
  onPower,
  menu,
}: {
  s: ApiServer;
  d: DbInstance;
  open: boolean;
  onToggle: () => void;
  onPower: (a: 'start' | 'stop') => void;
  menu: MenuEntry[];
}) {
  const id = s.uuid_short;
  const live = useQuery({
    queryKey: [...dbiKey(id), d.uuid, 'live'],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/databases/instances/{database_instance}', {
          params: I(id, d.uuid),
        }),
      ).then((r) => r.live ?? null),
    retry: false,
    refetchInterval: 15_000,
  });
  const state = live.data?.utilization.state ?? null;
  const running = state === 'running' || state === 'starting';
  return (
    <>
      <div>
        <span className="ic3">
          <Icon name="layers" size={16} />
        </span>
        <span style={{ minWidth: 0 }}>
          <button type="button" className="h0-rowbtn" aria-expanded={open} onClick={onToggle}>
            <b>{d.name}</b>
          </button>
          <small>
            {d.host ? `${d.host}:${d.port ?? ''}` : 'No address yet'} · {bytes(d.memory * 1024 * 1024)} memory
          </small>
        </span>
        <span>
          <Chip
            tone={
              state === 'running'
                ? 'running'
                : state === 'starting'
                  ? 'starting'
                  : state === 'stopping'
                    ? 'stopping'
                    : 'idle'
            }
          >
            {ENGINE[d.type] ?? d.type}
          </Chip>
        </span>
        <span className="mute">
          {d.status === 'restoring_backup' ? 'Restoring' : state ? STATE[state] : ''}
        </span>
        <span className="acts3">
          {d.is_locked ? (
            <Chip>
              <Icon name="lock" size={12} />
              Locked
            </Chip>
          ) : null}
          {can(s, 'database-instances.power') && state ? (
            <Button variant="outline" size="sm" onClick={() => onPower(running ? 'stop' : 'start')}>
              {running ? 'Stop' : 'Start'}
            </Button>
          ) : null}
          <Button variant="ghost" size="sm" onClick={onToggle}>
            {open ? 'Hide' : 'Open'}
          </Button>
          {menu.length ? (
            <Menu trigger={<IconButton icon="dots" label={`Actions for ${d.name}`} />} items={menu} />
          ) : null}
        </span>
      </div>
      {open ? <InstanceDetail s={s} d={d} /> : null}
    </>
  );
}

const STATE = { offline: 'Stopped', starting: 'Starting', stopping: 'Stopping', running: 'Running' } as const;

function InstanceDetail({ s, d }: { s: ApiServer; d: DbInstance }) {
  const id = s.uuid_short;
  const qc = useQueryClient();
  const canDb = can(s, 'database-instances.databases');
  const canUsers = can(s, 'database-instances.users');
  const dbs = useQuery({
    queryKey: [...dbiKey(id), d.uuid, 'dbs'],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/databases/instances/{database_instance}/databases', {
          params: I(id, d.uuid),
        }),
      ).then((r) => r.databases),
    enabled: canDb,
    retry: false,
  });
  const users = useQuery({
    queryKey: [...dbiKey(id), d.uuid, 'users'],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/databases/instances/{database_instance}/users', {
          params: I(id, d.uuid),
        }),
      ).then((r) => r.users),
    enabled: canUsers,
    retry: false,
  });
  const [newDb, setNewDb] = useState(false);
  const [newUser, setNewUser] = useState(false);
  const [browse, setBrowse] = useState<DbTarget | null>(null);
  const [shown, setShown] = useState<string | null>(null);
  const [delDb, setDelDb] = useState<DbInstanceDatabase | null>(null);
  const [delUser, setDelUser] = useState<DbInstanceUser | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: [...dbiKey(id), d.uuid] });
  const dbName = (uuid: string) => dbs.data?.find((x) => x.uuid === uuid)?.name ?? 'a database';

  return (
    <div className="det">
      <div className="kv">
        <span>Databases</span>
        <span className="h0-dbi-l">
          {!canDb
            ? 'You can’t see these.'
            : dbs.data?.length
              ? dbs.data.map((x) => (
                  <span key={x.uuid} className="h0-dbi-i">
                    <code className="mono">{x.name}</code>
                    {can(s, 'database-instances.query') ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setBrowse({
                            kind: 'instance',
                            server: id,
                            instance: d.uuid,
                            database: x.uuid,
                            name: x.name,
                          })
                        }
                      >
                        Browse tables
                      </Button>
                    ) : null}
                    <IconButton icon="trash" label={`Delete ${x.name}`} onClick={() => setDelDb(x)} />
                  </span>
                ))
              : dbs.isPending
                ? '…'
                : 'None yet'}
        </span>
        <span className="acts3">
          {canDb ? (
            <Button variant="outline" size="sm" icon="plus" onClick={() => setNewDb(true)}>
              Database
            </Button>
          ) : null}
        </span>
      </div>
      <div className="kv">
        <span>Users</span>
        <span className="h0-dbi-l">
          {!canUsers
            ? 'You can’t see these.'
            : users.data?.length
              ? users.data.map((u) => (
                  <span key={u.uuid} className="h0-dbi-i">
                    <code className="mono">
                      {u.username} · {shown === u.uuid ? u.password : '••••••••'}
                    </code>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setShown((x) => (x === u.uuid ? null : u.uuid))}
                    >
                      {shown === u.uuid ? 'Hide' : 'Show'}
                    </Button>
                    <IconButton
                      icon="copy"
                      label={`Copy password of ${u.username}`}
                      onClick={() => void copy(u.password, 'Password')}
                    />
                    <Menu
                      trigger={<IconButton icon="dots" label={`Actions for ${u.username}`} />}
                      items={[
                        {
                          label: 'Rotate password',
                          icon: 'refresh',
                          onSelect: async () => {
                            try {
                              await unwrap(
                                api.POST(
                                  '/api/client/servers/{server}/databases/instances/{database_instance}/users/{user}/rotate-password',
                                  {
                                    params: { path: { server: id, database_instance: d.uuid, user: u.uuid } },
                                  },
                                ),
                              );
                              toast({ title: 'New password made', tone: 'ok' });
                              await refresh();
                            } catch (e) {
                              fail('Couldn’t rotate the password')(e);
                            }
                          },
                        },
                        { kind: 'separator' },
                        { label: 'Delete…', icon: 'trash', danger: true, onSelect: () => setDelUser(u) },
                      ]}
                    />
                    <small>
                      {u.databases.length
                        ? u.databases
                            .map((g) => `${dbName(g.database_uuid)} (${PERM[g.permission]})`)
                            .join(', ')
                        : 'No access yet'}
                    </small>
                  </span>
                ))
              : users.isPending
                ? '…'
                : 'None yet'}
        </span>
        <span className="acts3">
          {canUsers ? (
            <Button variant="outline" size="sm" icon="plus" onClick={() => setNewUser(true)}>
              User
            </Button>
          ) : null}
        </span>
      </div>

      <NameDialog
        open={newDb}
        title="New database"
        hint="Letters, numbers and _ only."
        initial=""
        valid={(n) => /^[A-Za-z0-9_]{1,48}$/.test(n)}
        onClose={() => setNewDb(false)}
        onSave={async (name) => {
          setNewDb(false);
          try {
            await unwrap(
              api.POST('/api/client/servers/{server}/databases/instances/{database_instance}/databases', {
                params: I(id, d.uuid),
                body: { name },
              }),
            );
            toast({ title: 'Database created', tone: 'ok' });
            await refresh();
          } catch (e) {
            fail('Couldn’t create the database')(e);
          }
        }}
      />
      <NewUser
        open={newUser}
        dbs={dbs.data ?? []}
        onClose={() => setNewUser(false)}
        onSave={async (username, grants) => {
          setNewUser(false);
          try {
            await unwrap(
              api.POST('/api/client/servers/{server}/databases/instances/{database_instance}/users', {
                params: I(id, d.uuid),
                body: { username, databases: grants },
              }),
            );
            toast({ title: 'User created', tone: 'ok' });
            await refresh();
          } catch (e) {
            fail('Couldn’t create the user')(e);
          }
        }}
      />
      <ConfirmDialog
        open={!!delDb}
        onOpenChange={(o) => !o && setDelDb(null)}
        title={`Delete ${delDb?.name ?? ''}?`}
        description="The database and everything in it is removed for good."
        icon="trash"
        tone="bad"
        confirmLabel="Delete database"
        typeToConfirm={delDb?.name}
        onConfirm={async () => {
          const x = delDb;
          setDelDb(null);
          if (!x) return;
          try {
            await unwrap(
              api.DELETE(
                '/api/client/servers/{server}/databases/instances/{database_instance}/databases/{database}',
                { params: { path: { server: id, database_instance: d.uuid, database: x.uuid } } },
              ),
            );
            toast({ title: 'Database deleted', tone: 'ok' });
            await refresh();
          } catch (e) {
            fail('Couldn’t delete the database')(e);
          }
        }}
      />
      <ConfirmDialog
        open={!!delUser}
        onOpenChange={(o) => !o && setDelUser(null)}
        title={`Delete user ${delUser?.username ?? ''}?`}
        description="Anything signing in with this user stops working."
        icon="trash"
        tone="bad"
        confirmLabel="Delete user"
        onConfirm={async () => {
          const u = delUser;
          setDelUser(null);
          if (!u) return;
          try {
            await unwrap(
              api.DELETE(
                '/api/client/servers/{server}/databases/instances/{database_instance}/users/{user}',
                {
                  params: { path: { server: id, database_instance: d.uuid, user: u.uuid } },
                },
              ),
            );
            toast({ title: 'User deleted', tone: 'ok' });
            await refresh();
          } catch (e) {
            fail('Couldn’t delete the user')(e);
          }
        }}
      />
      <DbExplorer
        target={browse}
        canQuery={can(s, 'database-instances.query-raw')}
        onClose={() => setBrowse(null)}
      />
    </div>
  );
}

const PERM: Record<DbPermission, string> = {
  none: 'no access',
  read_only: 'read only',
  read_write: 'read and write',
};

function CreateInstance({
  s,
  open,
  onClose,
  onDone,
}: {
  s: ApiServer;
  open: boolean;
  onClose: () => void;
  onDone: () => unknown;
}) {
  const id = s.uuid_short;
  const { templates } = useDbInstances(s);
  const list = templates.data ?? [];
  const [tpl, setTpl] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const tplV = tpl ?? list[0]?.uuid ?? '';
  const chosen = list.find((t) => t.uuid === tplV);
  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title="New database server"
      icon="layers"
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            busy={busy}
            disabled={!tplV || !name.trim()}
            onClick={async () => {
              setBusy(true);
              try {
                await unwrap(
                  api.POST('/api/client/servers/{server}/databases/instances', {
                    params: { path: { server: id } },
                    body: { template_uuid: tplV, name: name.trim(), image: null },
                  }),
                );
                toast({ title: 'Database server on its way', tone: 'working' });
                setName('');
                onClose();
                void onDone();
              } catch (e) {
                fail('Couldn’t make the database server')(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            Create
          </Button>
        </>
      }
    >
      <Field label="Kind" hint={chosen?.description ?? undefined}>
        {() => (
          <>
            <Select
              label="Kind"
              value={tplV}
              onChange={setTpl}
              options={list.map((t) => ({
                value: t.uuid,
                label: `${t.name} · ${ENGINE[t.type] ?? t.type}`,
                aside: bytes(t.memory * 1024 * 1024),
              }))}
            />
          </>
        )}
      </Field>
      <Field label="Name">
        {(ids) => (
          <>
            <Input
              id={ids.id}
              aria-describedby={ids.describedBy}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="stats-db"
              maxLength={60}
            />
          </>
        )}
      </Field>
    </RichDialog>
  );
}

function NewUser({
  open,
  dbs,
  onClose,
  onSave,
}: {
  open: boolean;
  dbs: DbInstanceDatabase[];
  onClose: () => void;
  onSave: (username: string, grants: { database_uuid: string; permission: DbPermission }[]) => void;
}) {
  const [name, setName] = useState('');
  const [perm, setPerm] = useState<Record<string, DbPermission>>({});
  const valid = /^[A-Za-z0-9_]{1,32}$/.test(name);
  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title="New user"
      icon="users"
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={!valid}
            onClick={() => {
              onSave(
                name,
                dbs.map((x) => ({ database_uuid: x.uuid, permission: perm[x.uuid] ?? 'read_write' })),
              );
              setName('');
              setPerm({});
            }}
          >
            Create user
          </Button>
        </>
      }
    >
      <Field label="Username" hint="Letters, numbers and _ only. A password is made for you.">
        {(ids) => (
          <>
            <Input
              id={ids.id}
              aria-describedby={ids.describedBy}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="plugin_user"
            />
          </>
        )}
      </Field>
      {dbs.map((x) => (
        <Field key={x.uuid} label={`Access to ${x.name}`}>
          {() => (
            <>
              <Select
                label={`Access to ${x.name}`}
                value={perm[x.uuid] ?? 'read_write'}
                onChange={(v) => setPerm((p) => ({ ...p, [x.uuid]: v as DbPermission }))}
                options={[
                  { value: 'read_write', label: 'Read and write' },
                  { value: 'read_only', label: 'Read only' },
                  { value: 'none', label: 'No access' },
                ]}
              />
            </>
          )}
        </Field>
      ))}
    </RichDialog>
  );
}

/** A one-field name dialog (rename, new database). */
export function NameDialog({
  open,
  title,
  hint,
  initial,
  valid = (n) => n.trim().length > 0,
  onClose,
  onSave,
}: {
  open: boolean;
  title: string;
  hint?: string;
  initial: string;
  valid?: (n: string) => boolean;
  onClose: () => void;
  onSave: (name: string) => void;
}) {
  const [name, setName] = useState(initial);
  const [was, setWas] = useState(open);
  if (open !== was) {
    setWas(open);
    if (open) setName(initial);
  }
  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={title}
      icon="edit"
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!valid(name)} onClick={() => onSave(name.trim())}>
            Save
          </Button>
        </>
      }
    >
      <Field label="Name" hint={hint}>
        {(ids) => (
          <>
            <Input
              id={ids.id}
              aria-describedby={ids.describedBy}
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={60}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && valid(name)) onSave(name.trim());
              }}
            />
          </>
        )}
      </Field>
    </RichDialog>
  );
}
