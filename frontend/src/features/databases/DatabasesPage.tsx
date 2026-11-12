import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useParams } from 'react-router';
import { confirmDialog, promptDialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { Menu, type MenuEntry } from '@/components/ui/Menu';
import { Loading, Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { ApiError, api, unwrap } from '@/lib/api/client';
import { useServer } from '@/lib/api/queries';
import type { components } from '@/lib/api/schema';
import type { ApiServer } from '@/lib/api/types';
import { mib } from '@/lib/format';
import { can } from '@/lib/permissions';
import { toast, toastError } from '@/stores/toast';
import { DbExplorer } from './DbExplorer';

/**
 * Calagopus databases (docs /docs/panel/features/server/databases, 1.2.9): two kinds sharing one limit.
 * - Classic: one database on a shared host (mysql/postgres/mongodb).
 * - Managed: a whole instance run by DB Agent (postgres/mariadb/mongodb/redis) from an admin template.
 * Tabs only appear when relevant. Instance internals (users, databases, backups, logs, explorer) stay on
 * old.ofekassiag.com for now.
 */
type S = components['schemas'];
type Db = S['ApiServerDatabase'];
type Host = S['ApiDatabaseHost'];
type Instance = S['ApiServerDatabaseInstance'];
type Template = S['ApiDatabaseAgentTemplate'];

const p = (id: string) => ({ path: { server: id } });
const dbKey = (id: string) => ['server', id, 'databases'] as const;
const errMsg = (e: unknown, f: string) => (e instanceof ApiError ? e.messages.join(' ') || f : f);
const TYPE_LABEL: Record<string, string> = {
  mysql: 'MySQL',
  postgres: 'PostgreSQL',
  mongodb: 'MongoDB',
  mariadb: 'MariaDB',
  redis: 'Redis',
};
const OLD = 'https://old.ofekassiag.com';

export function jdbc(db: Pick<Db, 'type' | 'host' | 'port' | 'name' | 'username'>, password: string | null) {
  const scheme = db.type === 'postgres' ? 'postgresql' : db.type === 'mongodb' ? 'mongodb' : 'mysql';
  return `jdbc:${scheme}://${db.username}:${password ?? '<password>'}@${db.host}:${db.port}/${db.name}`;
}

/** "Type the name to confirm" (docs: Recreate/Delete). */
async function typeToConfirm(title: string, name: string, message: string, confirmLabel: string) {
  const v = await promptDialog({
    title,
    message,
    confirmLabel,
    danger: true,
    input: {
      label: `Type ${name} to confirm`,
      validate: (s) => (s === name ? null : 'The name does not match.'),
    },
  });
  return v === name;
}

export function DatabasesPage() {
  const { id = '' } = useParams();
  const server = useServer(id);
  if (server.isPending)
    return (
      <Loading label="Loading databases">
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
        <span>This server is suspended. Databases are locked until it is unsuspended.</span>
      </div>
    );
  const s = server.data;
  if (!can(s, 'databases.read') && !can(s, 'database-instances.read'))
    return <EmptyState>You don't have permission to view this server's databases.</EmptyState>;
  return <Databases server={s} />;
}

function Databases({ server }: { server: ApiServer }) {
  const id = server.uuid;
  const readClassic = can(server, 'databases.read');
  const readManaged = can(server, 'database-instances.read');
  const classic = useQuery({
    queryKey: [...dbKey(id), 'classic'],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/databases', {
          params: { ...p(id), query: { page: 1, per_page: 100, include_password: false } },
        }),
      ).then((d) => d.databases),
    enabled: readClassic,
  });
  const hosts = useQuery({
    queryKey: [...dbKey(id), 'hosts'],
    queryFn: () =>
      unwrap(api.GET('/api/client/servers/{server}/databases/hosts', { params: p(id) })).then(
        (d) => d.database_hosts,
      ),
    enabled: readClassic,
  });
  const instances = useQuery({
    queryKey: [...dbKey(id), 'instances'],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/databases/instances', {
          params: { ...p(id), query: { page: 1, per_page: 100 } },
        }),
      ).then((d) => d.instances),
    enabled: readManaged,
  });
  const templates = useQuery({
    queryKey: [...dbKey(id), 'templates'],
    queryFn: () =>
      unwrap(api.GET('/api/client/servers/{server}/databases/instances/templates', { params: p(id) })).then(
        (d) => d.templates,
      ),
    enabled: readManaged,
  });

  const pending =
    (readClassic && (classic.isPending || hosts.isPending)) ||
    (readManaged && (instances.isPending || templates.isPending));
  const [tab, setTab] = useState<'classic' | 'managed' | null>(null);
  if (pending) return <Skeleton h={160} r={14} />;
  const err = classic.error ?? hosts.error ?? instances.error ?? templates.error;
  if (err)
    return (
      <ErrorState
        error={err}
        onRetry={() =>
          void Promise.all([classic.refetch(), hosts.refetch(), instances.refetch(), templates.refetch()])
        }
      />
    );

  const used = (classic.data?.total ?? 0) + (instances.data?.total ?? 0);
  const limit = server.feature_limits.databases;
  const showClassic = readClassic && ((classic.data?.total ?? 0) > 0 || (hosts.data?.length ?? 0) > 0);
  const showManaged = readManaged && ((instances.data?.total ?? 0) > 0 || (templates.data?.length ?? 0) > 0);
  const active = tab ?? (showClassic ? 'classic' : showManaged ? 'managed' : null);

  return (
    <>
      <div className="hdr">
        <div>
          <h2>Databases</h2>
          <p className="mute">
            {used} of {limit} maximum databases
          </p>
        </div>
      </div>
      {!showClassic && !showManaged ? (
        <EmptyState>
          {limit === 0
            ? "This server's plan doesn't include databases. Ask an administrator to raise its database limit."
            : 'No database hosts or managed-database templates are available to this server yet. An administrator can add a database host or a DB Agent host in the admin area.'}
        </EmptyState>
      ) : null}
      {showClassic && showManaged ? (
        <div className="tabs" role="tablist" aria-label="Database kinds">
          <button
            type="button"
            role="tab"
            aria-selected={active === 'classic'}
            className={active === 'classic' ? 'tab on' : 'tab'}
            onClick={() => setTab('classic')}
          >
            Databases
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={active === 'managed'}
            className={active === 'managed' ? 'tab on' : 'tab'}
            onClick={() => setTab('managed')}
          >
            Managed databases
          </button>
        </div>
      ) : null}
      {active === 'classic' && showClassic ? (
        <Classic
          server={server}
          dbs={(classic.data?.data ?? []) as Db[]}
          hosts={(hosts.data ?? []) as Host[]}
          atLimit={used >= limit}
        />
      ) : null}
      {active === 'managed' && showManaged ? (
        <Managed
          server={server}
          items={(instances.data?.data ?? []) as Instance[]}
          templates={(templates.data ?? []) as Template[]}
          atLimit={used >= limit}
        />
      ) : null}
    </>
  );
}

function useDbOp<A>(id: string, fn: (a: A) => Promise<unknown>, ok: ((a: A) => string) | null, fail: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (_r, a) => ok && toast(ok(a)),
    onError: (e) => toastError(errMsg(e, fail)),
    onSettled: () => qc.invalidateQueries({ queryKey: dbKey(id) }),
  });
}

function CreateClassic({ server, hosts, onDone }: { server: ApiServer; hosts: Host[]; onDone: () => void }) {
  const id = server.uuid;
  const usable = hosts.filter((h) => !h.maintenance_enabled);
  const [name, setName] = useState('');
  const [host, setHost] = useState(usable[0]?.uuid ?? '');
  const create = useDbOp(
    id,
    () =>
      unwrap(
        api.POST('/api/client/servers/{server}/databases', {
          params: p(id),
          body: { name: name.trim(), database_host_uuid: host },
        }),
      ),
    () => 'Database created',
    'Creating the database failed',
  );
  const nameErr = !name.trim()
    ? 'A name is required.'
    : !/^[A-Za-z0-9_]{3,31}$/.test(name.trim())
      ? '3–31 letters, numbers or underscores.'
      : null;
  const types = [...new Set(hosts.map((h) => h.type))];
  return (
    <section className="card" aria-label="Create database">
      <h3 style={{ marginTop: 0 }}>Create database</h3>
      <div className="lst">
        <div className="lr">
          <div className="grow">
            <b>Database name</b>
            {name && nameErr ? <span className="bad">{nameErr}</span> : null}
          </div>
          <input
            className="inp prin mono"
            style={{ width: 240, textAlign: 'left' }}
            aria-label="Database name"
            value={name}
            maxLength={31}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="lr">
          <div className="grow">
            <b>Database host</b>
            <small>Hosts are set up by administrators. Hosts under maintenance can't be picked.</small>
          </div>
          <select
            className="sel"
            aria-label="Database host"
            value={host}
            onChange={(e) => setHost(e.target.value)}
          >
            {types.map((t) => (
              <optgroup key={t} label={TYPE_LABEL[t] ?? t}>
                {hosts
                  .filter((h) => h.type === t)
                  .map((h) => (
                    <option key={h.uuid} value={h.uuid} disabled={h.maintenance_enabled}>
                      {h.name}
                      {h.maintenance_enabled ? ' (under maintenance)' : ''}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </div>
      </div>
      <div className="hdr" style={{ justifyContent: 'flex-end', marginTop: 10 }}>
        <button type="button" className="pbtn ol" onClick={onDone}>
          Cancel
        </button>
        <button
          type="button"
          className="pbtn wh"
          disabled={!!nameErr || !host || create.isPending}
          onClick={() => create.mutate(undefined, { onSuccess: onDone })}
        >
          Create
        </button>
      </div>
    </section>
  );
}

function Details({ server, db }: { server: ApiServer; db: Db }) {
  const id = server.uuid;
  const qc = useQueryClient();
  const canPw = can(server, 'databases.read-password');
  const full = useQuery({
    queryKey: [...dbKey(id), 'classic', db.uuid, 'password'],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/databases/{database}', {
          params: { path: { server: id, database: db.uuid }, query: { include_password: true } },
        }),
      ).then((d) => d.database),
    enabled: canPw,
    staleTime: 0,
    gcTime: 0,
  });
  const [show, setShow] = useState(false);
  const [explore, setExplore] = useState(false);
  const rotate = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST('/api/client/servers/{server}/databases/{database}/rotate-password', {
          params: { path: { server: id, database: db.uuid } },
        }),
      ),
    onSuccess: () => {
      toast('Password rotated. Update your plugin configs.');
      void qc.invalidateQueries({ queryKey: [...dbKey(id), 'classic', db.uuid, 'password'] });
    },
    onError: (e) => toastError(errMsg(e, 'Rotating the password failed')),
  });
  const pw = full.data?.password ?? null;
  const copy = (v: string, what: string) =>
    navigator.clipboard?.writeText(v).then(() => toast(`${what} copied`));
  return (
    <section
      className="card"
      style={{ margin: '4px 0 8px' }}
      aria-label={`Connection details for ${db.name}`}
    >
      <div className="det" style={{ padding: 0 }}>
        <span>Database</span>
        <span className="mono">{db.name}</span>
        <span>Host</span>
        <span className="mono">
          {db.host}:{db.port}
        </span>
        <span>Username</span>
        <span className="mono">{db.username}</span>
        <span>Password</span>
        <span className="mono">
          {!canPw ? (
            <span className="mute">Hidden (needs databases.read-password)</span>
          ) : full.isPending ? (
            '…'
          ) : pw ? (
            <>
              {show ? pw : '••••••••••'}{' '}
              <button
                type="button"
                className="pbtn ol"
                style={{ padding: '0 8px' }}
                onClick={() => setShow(!show)}
              >
                {show ? 'Hide' : 'Show'}
              </button>{' '}
              <button
                type="button"
                className="pbtn ol"
                style={{ padding: '0 8px' }}
                onClick={() => void copy(pw, 'Password')}
              >
                Copy
              </button>
            </>
          ) : (
            '—'
          )}
        </span>
        <span>JDBC</span>
        <span className="mono" style={{ wordBreak: 'break-all' }}>
          {jdbc(db, show ? pw : null)}
        </span>
      </div>
      <div className="hdr" style={{ marginTop: 8 }}>
        <button
          type="button"
          className="pbtn ol"
          onClick={() => void copy(jdbc(db, pw), 'Connection string')}
          disabled={canPw && !pw}
        >
          <Icon name="copy" size={14} /> Copy JDBC string
        </button>
        {can(server, 'databases.update') && canPw ? (
          <button
            type="button"
            className="pbtn ol"
            disabled={db.is_locked || rotate.isPending}
            title={db.is_locked ? "A locked database's password can't be rotated" : undefined}
            onClick={async () => {
              const ok = await confirmDialog({
                title: 'Rotate password?',
                message: 'A new password is generated immediately and the old one stops working.',
                confirmLabel: 'Rotate',
                danger: true,
              });
              if (ok) rotate.mutate();
            }}
          >
            <Icon name="refresh" size={14} /> Rotate password
          </button>
        ) : null}
        {can(server, 'databases.query') ? (
          <button
            type="button"
            className="pbtn ol"
            aria-pressed={explore}
            onClick={() => setExplore(!explore)}
          >
            <Icon name="list" size={14} /> {explore ? 'Hide tables' : 'Browse tables'}
          </button>
        ) : null}
      </div>
      {explore ? <DbExplorer serverId={id} databaseId={db.uuid} /> : null}
    </section>
  );
}

function Classic({
  server,
  dbs,
  hosts,
  atLimit,
}: {
  server: ApiServer;
  dbs: Db[];
  hosts: Host[];
  atLimit: boolean;
}) {
  const id = server.uuid;
  const qc = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const dbPath = (db: Db) => ({ params: { path: { server: id, database: db.uuid } } });
  const lock = useDbOp(
    id,
    (db: Db) =>
      unwrap(
        api.PATCH('/api/client/servers/{server}/databases/{database}', {
          ...dbPath(db),
          body: { locked: !db.is_locked },
        }),
      ),
    (db) => `${db.name} ${db.is_locked ? 'unlocked' : 'locked'}`,
    'Updating the lock failed',
  );
  const recreate = useDbOp(
    id,
    (db: Db) => unwrap(api.POST('/api/client/servers/{server}/databases/{database}/recreate', dbPath(db))),
    (db) => `${db.name} recreated (empty)`,
    'Recreating failed',
  );
  const remove = useDbOp(
    id,
    (db: Db) => unwrap(api.DELETE('/api/client/servers/{server}/databases/{database}', dbPath(db))),
    (db) => `${db.name} deleted`,
    'Deleting failed',
  );
  const canDel = can(server, 'databases.delete');
  const noHosts = !hosts.some((h) => !h.maintenance_enabled);

  const bulkDelete = async () => {
    const targets = dbs.filter((d) => selected.has(d.uuid));
    const deletable = targets.filter((d) => !d.is_locked);
    const ok = await confirmDialog({
      title: `Delete ${deletable.length} database${deletable.length === 1 ? '' : 's'}?`,
      message: `All their data is permanently deleted.${targets.length > deletable.length ? ` ${targets.length - deletable.length} locked database(s) will be skipped.` : ''}`,
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    let done = 0;
    let failed = 0;
    for (const d of deletable) {
      try {
        await unwrap(api.DELETE('/api/client/servers/{server}/databases/{database}', dbPath(d)));
        done++;
      } catch {
        failed++;
      }
    }
    toast(
      `Deleted ${done}${failed ? `, ${failed} failed` : ''}${targets.length > deletable.length ? `, ${targets.length - deletable.length} skipped (locked)` : ''}`,
    );
    setSelected(new Set());
    void qc.invalidateQueries({ queryKey: dbKey(id) });
  };

  return (
    <>
      <div className="hdr">
        <span className="grow" />
        {canDel && selected.size ? (
          <button type="button" className="pbtn dng" onClick={() => void bulkDelete()}>
            <Icon name="trash" size={14} /> Delete {selected.size}
          </button>
        ) : null}
        {can(server, 'databases.create') ? (
          <button
            type="button"
            className="pbtn wh"
            disabled={atLimit || noHosts || creating}
            title={
              atLimit ? 'This server has reached its database limit.' : noHosts ? 'No hosts found' : undefined
            }
            onClick={() => setCreating(true)}
          >
            <Icon name="plus" size={14} /> Create
          </button>
        ) : null}
      </div>
      {creating ? <CreateClassic server={server} hosts={hosts} onDone={() => setCreating(false)} /> : null}
      {!dbs.length ? (
        <EmptyState>
          No databases yet. Plugins like LuckPerms, CoreProtect or Plan can store their data in one.
        </EmptyState>
      ) : (
        <div className="lst">
          {dbs.map((db) => {
            const entries: MenuEntry[] = [
              {
                type: 'item',
                label: open === db.uuid ? 'Hide details' : 'Details',
                onSelect: () => setOpen(open === db.uuid ? null : db.uuid),
              },
              {
                type: 'item',
                label: 'Explore data (old panel)',
                onSelect: () =>
                  window.open(`${OLD}/server/${server.uuid_short}/databases`, '_blank', 'noopener'),
              },
              ...(can(server, 'databases.update')
                ? [
                    {
                      type: 'item' as const,
                      label: db.is_locked ? 'Unlock' : 'Lock',
                      onSelect: () => lock.mutate(db),
                    },
                  ]
                : []),
              ...(can(server, 'databases.recreate')
                ? [
                    {
                      type: 'item' as const,
                      label: db.is_locked ? 'Recreate (unlock first)' : 'Recreate',
                      danger: true,
                      disabled: db.is_locked,
                      onSelect: async () => {
                        if (
                          await typeToConfirm(
                            `Recreate ${db.name}?`,
                            db.name,
                            'All data is wiped and an empty database with the same connection details is created.',
                            'Recreate',
                          )
                        )
                          recreate.mutate(db);
                      },
                    },
                  ]
                : []),
              ...(canDel
                ? [
                    { type: 'sep' as const },
                    {
                      type: 'item' as const,
                      label: db.is_locked ? 'Delete (unlock first)' : 'Delete',
                      danger: true,
                      disabled: db.is_locked,
                      onSelect: async () => {
                        if (
                          await typeToConfirm(
                            `Delete ${db.name}?`,
                            db.name,
                            'The database and all its data are permanently deleted.',
                            'Delete',
                          )
                        )
                          remove.mutate(db);
                      },
                    },
                  ]
                : []),
            ];
            return (
              <div key={db.uuid}>
                <div className={selected.has(db.uuid) ? 'lr on' : 'lr'}>
                  {canDel ? (
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={selected.has(db.uuid)}
                      aria-label={`Select ${db.name}`}
                      className={selected.has(db.uuid) ? 'cb on' : 'cb'}
                      onClick={() =>
                        setSelected((cur) => {
                          const n = new Set(cur);
                          if (n.has(db.uuid)) n.delete(db.uuid);
                          else n.add(db.uuid);
                          return n;
                        })
                      }
                    />
                  ) : null}
                  <div className="grow" style={{ minWidth: 0 }}>
                    <b className="mono">{db.name}</b>
                    <small>
                      {TYPE_LABEL[db.type] ?? db.type} · <span className="mono">{db.username}</span>
                    </small>
                  </div>
                  <button
                    type="button"
                    className="pbtn ol mono"
                    onClick={() =>
                      navigator.clipboard
                        ?.writeText(`${db.host}:${db.port}`)
                        .then(() => toast('Address copied'))
                    }
                  >
                    {db.host}:{db.port}
                  </button>
                  {db.is_locked ? (
                    <span className="chip">
                      <Icon name="lock" size={14} /> Locked
                    </span>
                  ) : null}
                  <Menu
                    label={`Actions for ${db.name}`}
                    placement="bottom-end"
                    trigger={(pp) => (
                      <button type="button" className="ib" aria-label={`Actions for ${db.name}`} {...pp}>
                        <Icon name="dots" />
                      </button>
                    )}
                    entries={entries}
                  />
                </div>
                {open === db.uuid ? <Details server={server} db={db} /> : null}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}

const POWER = ['start', 'restart', 'stop', 'kill'] as const;

function CreateManaged({
  server,
  templates,
  onDone,
}: {
  server: ApiServer;
  templates: Template[];
  onDone: () => void;
}) {
  const id = server.uuid;
  const [name, setName] = useState('');
  const [tpl, setTpl] = useState(templates[0]?.uuid ?? '');
  const t = templates.find((x) => x.uuid === tpl);
  const images = Object.entries((t?.docker_images ?? {}) as Record<string, string>);
  const [image, setImage] = useState<string | null>(null);
  const create = useDbOp(
    id,
    () =>
      unwrap(
        api.POST('/api/client/servers/{server}/databases/instances', {
          params: p(id),
          body: {
            name: name.trim(),
            template_uuid: tpl,
            image: images.length > 1 ? (image ?? images[0]?.[1] ?? null) : null,
          },
        }),
      ),
    () => 'Managed database is being created',
    'Creating the managed database failed',
  );
  const types = [...new Set(templates.map((x) => x.type))];
  return (
    <section className="card" aria-label="Create managed database">
      <h3 style={{ marginTop: 0 }}>Create managed database</h3>
      <div className="lst">
        <div className="lr">
          <div className="grow">
            <b>Database name</b>
          </div>
          <input
            className="inp prin"
            style={{ width: 240, textAlign: 'left' }}
            aria-label="Managed database name"
            value={name}
            maxLength={64}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="lr">
          <div className="grow">
            <b>Template</b>
            {t ? (
              <small>
                {mib(t.memory)} RAM · {mib(t.disk)} disk · {t.cpu ? `${t.cpu}% CPU` : 'unlimited CPU'}
                {t.description ? ` · ${t.description}` : ''}
              </small>
            ) : null}
          </div>
          <select
            className="sel"
            aria-label="Template"
            value={tpl}
            onChange={(e) => {
              setTpl(e.target.value);
              setImage(null);
            }}
          >
            {types.map((ty) => (
              <optgroup key={ty} label={TYPE_LABEL[ty] ?? ty}>
                {templates
                  .filter((x) => x.type === ty)
                  .map((x) => (
                    <option key={x.uuid} value={x.uuid}>
                      {x.name}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </div>
        {images.length > 1 ? (
          <div className="lr">
            <div className="grow">
              <b>Docker image</b>
            </div>
            <select
              className="sel"
              aria-label="Docker image"
              value={image ?? images[0]?.[1]}
              onChange={(e) => setImage(e.target.value)}
            >
              {images.map(([label, img]) => (
                <option key={img} value={img}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </div>
      <div className="hdr" style={{ justifyContent: 'flex-end', marginTop: 10 }}>
        <button type="button" className="pbtn ol" onClick={onDone}>
          Cancel
        </button>
        <button
          type="button"
          className="pbtn wh"
          disabled={!name.trim() || !tpl || create.isPending}
          onClick={() => create.mutate(undefined, { onSuccess: onDone })}
        >
          Create
        </button>
      </div>
    </section>
  );
}

function Managed({
  server,
  items,
  templates,
  atLimit,
}: {
  server: ApiServer;
  items: Instance[];
  templates: Template[];
  atLimit: boolean;
}) {
  const id = server.uuid;
  const [creating, setCreating] = useState(false);
  const ip = (i: Instance) => ({ params: { path: { server: id, database_instance: i.uuid } } });
  const power = useDbOp(
    id,
    (v: { i: Instance; action: (typeof POWER)[number] }) =>
      unwrap(
        api.POST('/api/client/servers/{server}/databases/instances/{database_instance}/power', {
          ...ip(v.i),
          body: { action: v.action },
        }),
      ),
    (v) => `${v.action} sent to ${v.i.name}`,
    'Power action failed',
  );
  const remove = useDbOp(
    id,
    (i: Instance) =>
      unwrap(
        api.DELETE('/api/client/servers/{server}/databases/instances/{database_instance}', {
          params: { ...ip(i).params, query: { force: false } },
        }),
      ),
    (i) => `${i.name} deleted`,
    'Deleting failed',
  );
  const canPower = can(server, 'database-instances.power');
  return (
    <>
      <div className="hdr">
        <p className="mute grow" style={{ margin: 0 }}>
          Dedicated database instances run by DB Agent. Users, databases, backups, logs and the data explorer
          open in the old panel for now.
        </p>
        {can(server, 'database-instances.create') ? (
          <button
            type="button"
            className="pbtn wh"
            disabled={atLimit || !templates.length || creating}
            title={atLimit ? 'This server has reached its database limit.' : undefined}
            onClick={() => setCreating(true)}
          >
            <Icon name="plus" size={14} /> Create
          </button>
        ) : null}
      </div>
      {creating ? (
        <CreateManaged server={server} templates={templates} onDone={() => setCreating(false)} />
      ) : null}
      {!items.length ? (
        <EmptyState>No managed databases yet.</EmptyState>
      ) : (
        <div className="lst">
          {items.map((i) => (
            <div key={i.uuid} className="lr">
              <div className="grow" style={{ minWidth: 0 }}>
                <b>{i.name}</b>
                <small>
                  {TYPE_LABEL[i.type] ?? i.type} ·{' '}
                  {i.host ? (
                    <span className="mono">
                      {i.host}:{i.port}
                    </span>
                  ) : (
                    'no address yet'
                  )}{' '}
                  · {mib(i.memory)} RAM · {i.disk ? mib(i.disk) : 'unlimited'} disk
                </small>
              </div>
              {i.update_available ? <span className="chip">Update available</span> : null}
              {i.status === 'restoring_backup' ? <span className="chip">Restoring backup</span> : null}
              {i.is_locked ? (
                <span className="chip">
                  <Icon name="lock" size={14} /> Locked
                </span>
              ) : null}
              <Menu
                label={`Actions for ${i.name}`}
                placement="bottom-end"
                trigger={(pp) => (
                  <button type="button" className="ib" aria-label={`Actions for ${i.name}`} {...pp}>
                    <Icon name="dots" />
                  </button>
                )}
                entries={[
                  {
                    type: 'item',
                    label: 'Open in old panel',
                    onSelect: () =>
                      window.open(
                        `${OLD}/server/${server.uuid_short}/databases/instances/${i.uuid}`,
                        '_blank',
                        'noopener',
                      ),
                  },
                  ...(canPower
                    ? [
                        { type: 'sep' as const },
                        ...POWER.map((a) => ({
                          type: 'item' as const,
                          label: a.charAt(0).toUpperCase() + a.slice(1),
                          danger: a === 'kill',
                          onSelect: async () => {
                            if (
                              a === 'kill' &&
                              !(await confirmDialog({
                                title: `Kill ${i.name}?`,
                                message: 'Forcibly killing a database can corrupt data.',
                                confirmLabel: 'Kill',
                                danger: true,
                              }))
                            )
                              return;
                            power.mutate({ i, action: a });
                          },
                        })),
                      ]
                    : []),
                  ...(can(server, 'database-instances.delete')
                    ? [
                        { type: 'sep' as const },
                        {
                          type: 'item' as const,
                          label: i.is_locked ? 'Delete (unlock first)' : 'Delete',
                          danger: true,
                          disabled: i.is_locked,
                          onSelect: async () => {
                            if (
                              await typeToConfirm(
                                `Delete ${i.name}?`,
                                i.name,
                                'The instance and all its data are permanently deleted.',
                                'Delete',
                              )
                            )
                              remove.mutate(i);
                          },
                        },
                      ]
                    : []),
                ]}
              />
            </div>
          ))}
        </div>
      )}
    </>
  );
}
