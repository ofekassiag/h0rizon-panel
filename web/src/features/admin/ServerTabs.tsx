// Admin › Server › Network, Databases and Backups tabs (AdminServerDetail `.tline` tabs; content as T1 `.acard.atb`
// tables). Routes [Verified: openapi 1.2.9]:
//  - Network: GET/POST /api/admin/servers/{server}/allocations {allocation_uuid}, PATCH …/{allocation} {primary, notes},
//    DELETE …/{allocation}; free addresses from GET /api/admin/nodes/{node}/allocations/available.
//  - Databases: GET /api/admin/servers/{server}/databases. Each row carries the database `password`: never rendered.
//  - Backups: GET /api/admin/servers/{server}/backups {backups, failed, failed_deletions}.
import { api, unwrap } from '@h0/core/api/client';
import { bytes } from '@h0/core/format';
import { canAdmin } from '@h0/core/permissions';
import { ago } from '@h0/core/time';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  Icon,
  IconButton,
  Menu,
  RichDialog,
  Select,
  Skeleton,
  toast,
} from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { all } from './api';

interface Alloc {
  uuid: string;
  ip: string;
  ip_alias?: string | null;
  port: number;
  notes?: string | null;
  is_primary: boolean;
}
const addr = (a: { ip: string; ip_alias?: string | null; port: number }) => `${a.ip_alias || a.ip}:${a.port}`;

export function ServerNetwork({ server, node, limit }: { server: string; node: string; limit: number }) {
  const qc = useQueryClient();
  const key = ['admin', 'server', server, 'allocations'];
  const q = useQuery({
    queryKey: key,
    queryFn: () => all<Alloc>(`/api/admin/servers/${server}/allocations`, 'allocations'),
  });
  const write = canAdmin('servers.update');
  const [adding, setAdding] = useState(false);
  const [pick, setPick] = useState('');
  const [del, setDel] = useState<Alloc | null>(null);
  const [busy, setBusy] = useState(false);
  const free = useQuery({
    queryKey: ['admin', 'node', node, 'allocations', 'available'],
    enabled: adding,
    queryFn: () => all<Alloc>(`/api/admin/nodes/${node}/allocations/available`, 'allocations'),
  });
  const run = async (f: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await f();
      toast({ title: ok, tone: 'ok' });
      await qc.invalidateQueries({ queryKey: key });
      await qc.invalidateQueries({ queryKey: ['admin', 'node', node] });
      return true;
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'error' });
      return false;
    } finally {
      setBusy(false);
    }
  };
  const p = (a: Alloc) => ({ params: { path: { server, allocation: a.uuid } } });
  const list = [...(q.data ?? [])].sort(
    (a, b) => Number(b.is_primary) - Number(a.is_primary) || a.port - b.port,
  );
  const full = list.length >= limit;
  return (
    <>
      <div
        className="acard atb"
        style={{ ['--cols' as string]: '28px minmax(0,1.4fr) minmax(0,1fr) 110px 32px' }}
      >
        <div className="r h">
          <span />
          <span>Address</span>
          <span className="x">Notes</span>
          <span className="x" />
          <span />
        </div>
        {q.isPending ? (
          <Skeleton w="100%" h={80} />
        ) : q.isError ? (
          <div className="erow">
            <b>Addresses aren’t available</b>
            {(q.error as Error).message}
          </div>
        ) : list.length ? (
          list.map((a) => (
            <div className="r" key={a.uuid}>
              <span className="tile h0-tile28" style={{ background: 'var(--w2)' }}>
                <Icon name="globe" size={14} />
              </span>
              <span className="nm">
                <b className="mono">{addr(a)}</b>
                <small>{a.ip_alias ? a.ip : a.is_primary ? 'Players join here' : 'Extra port'}</small>
              </span>
              <span className="x mute">{a.notes || '—'}</span>
              <span className="x">{a.is_primary ? <span className="atag">Primary</span> : null}</span>
              <span className="acts">
                {write && !a.is_primary ? (
                  <Menu
                    trigger={<IconButton icon="dots" label={`Actions for ${addr(a)}`} />}
                    items={[
                      {
                        label: 'Make primary',
                        icon: 'star',
                        onSelect: () =>
                          void run(
                            () =>
                              unwrap(
                                api.PATCH('/api/admin/servers/{server}/allocations/{allocation}', {
                                  ...p(a),
                                  body: { primary: true },
                                } as never),
                              ),
                            `${addr(a)} is the primary address`,
                          ),
                      },
                      { kind: 'separator' },
                      { label: 'Remove…', icon: 'trash', danger: true, onSelect: () => setDel(a) },
                    ]}
                  />
                ) : null}
              </span>
            </div>
          ))
        ) : (
          <EmptyState icon="globe" title="No addresses">
            Players can’t reach this server until it has one.
          </EmptyState>
        )}
      </div>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginTop: 12 }}>
        <span className="hint grow">
          {list.length} of {limit} {limit === 1 ? 'address' : 'addresses'} (Build & limits sets the limit).
        </span>
        {write ? (
          <Button variant="outline" size="sm" icon="plus" disabled={full} onClick={() => setAdding(true)}>
            Add address
          </Button>
        ) : null}
      </div>
      <RichDialog
        open={adding}
        onOpenChange={(o) => {
          setAdding(o);
          if (!o) setPick('');
        }}
        size="sm"
        icon="globe"
        iconTone="neutral"
        title="Add an address"
        description="A free port on this server’s node."
        footer={
          <>
            <Button variant="outline" size="lg" onClick={() => setAdding(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="lg"
              busy={busy}
              disabled={!pick}
              onClick={() =>
                void run(
                  () =>
                    unwrap(
                      api.POST('/api/admin/servers/{server}/allocations', {
                        params: { path: { server } },
                        body: { allocation_uuid: pick },
                      } as never),
                    ),
                  'Address added',
                ).then((ok) => {
                  if (!ok) return;
                  setAdding(false);
                  setPick('');
                })
              }
            >
              Add
            </Button>
          </>
        }
      >
        {free.isPending ? (
          <Skeleton w="100%" h={36} />
        ) : free.data?.length ? (
          <Select
            label="Address"
            value={pick}
            onChange={setPick}
            placeholder="Choose a free port…"
            options={free.data.map((a) => ({ value: a.uuid, label: addr(a) }))}
          />
        ) : (
          <span className="hint">No free ports on this node. Add some on the node’s Allocations tab.</span>
        )}
      </RichDialog>
      <ConfirmDialog
        open={!!del}
        onOpenChange={(o) => !o && setDel(null)}
        tone="bad"
        icon="trash"
        title={`Remove ${del ? addr(del) : ''}?`}
        description="The port goes back to the node for other servers."
        confirmLabel="Remove"
        busy={busy}
        onConfirm={() =>
          del &&
          void run(
            () => unwrap(api.DELETE('/api/admin/servers/{server}/allocations/{allocation}', p(del) as never)),
            `${addr(del)} removed`,
          ).then((ok) => ok && setDel(null))
        }
      />
    </>
  );
}

interface Db {
  uuid: string;
  name: string;
  type: string;
  host: string;
  port: number;
  username: string;
  is_locked: boolean;
  created: string;
  database_host?: { name?: string } | null;
}

export function ServerDatabases({ server, limit }: { server: string; limit: number }) {
  const q = useQuery({
    queryKey: ['admin', 'server', server, 'databases'],
    queryFn: () => all<Db>(`/api/admin/servers/${server}/databases`, 'databases'),
  });
  return (
    <>
      <div
        className="acard atb"
        style={{ ['--cols' as string]: '28px minmax(0,1.3fr) minmax(0,1.3fr) 110px 110px' }}
      >
        <div className="r h">
          <span />
          <span>Database</span>
          <span className="x">Connect to</span>
          <span className="x">Kind</span>
          <span className="x">Made</span>
        </div>
        {q.isPending ? (
          <Skeleton w="100%" h={80} />
        ) : q.isError ? (
          <div className="erow">
            <b>Databases aren’t available</b>
            {(q.error as Error).message}
          </div>
        ) : q.data.length ? (
          q.data.map((d) => (
            <div className="r" key={d.uuid}>
              <span className="tile h0-tile28" style={{ background: 'var(--w2)' }}>
                <Icon name="layers" size={14} />
              </span>
              <span className="nm">
                <b className="mono">{d.name}</b>
                <small>
                  User <span className="mono">{d.username}</span>
                  {d.is_locked ? ' · Locked' : ''}
                </small>
              </span>
              <span className="x mono" style={{ fontSize: 12 }}>
                {d.host}:{d.port}
              </span>
              <span className="x">
                {d.type === 'mysql' ? 'MySQL' : d.type === 'postgres' ? 'Postgres' : d.type}
              </span>
              <span className="x">{ago(d.created)}</span>
            </div>
          ))
        ) : (
          <EmptyState icon="layers" title="No databases">
            The owner makes databases from the server’s Databases page.
          </EmptyState>
        )}
      </div>
      <span className="hint" style={{ display: 'block', marginTop: 12 }}>
        {q.data?.length ?? 0} of {limit} allowed. Passwords are only shown to the owner, on the server’s own
        page.
      </span>
    </>
  );
}

interface Backup {
  uuid: string;
  name: string;
  bytes: number;
  is_successful: boolean;
  is_locked: boolean;
  completed?: string | null;
  created: string;
}

export function ServerBackups({ server, limit }: { server: string; limit: number }) {
  const q = useQuery({
    queryKey: ['admin', 'server', server, 'backups'],
    queryFn: () =>
      unwrap(
        api.GET('/api/admin/servers/{server}/backups', {
          params: { path: { server }, query: { page: 1, per_page: 100 } },
        } as never),
      ).then(
        (d) =>
          d as unknown as {
            backups: { total: number; data: Backup[] };
            failed: number;
            failed_deletions: number;
          },
      ),
  });
  const list = q.data?.backups.data ?? [];
  const used = list.reduce((n, b) => n + (b.is_successful ? b.bytes : 0), 0);
  const qc = useQueryClient();
  const [busy, setBusy] = useState<'failed' | 'retry' | null>(null);
  // [Verified: openapi 1.2.9] POST /api/admin/servers/{server}/backups/{delete-failed,retry-failed-deletions}
  const tidy = async (what: 'delete-failed' | 'retry-failed-deletions') => {
    setBusy(what === 'delete-failed' ? 'failed' : 'retry');
    try {
      await unwrap(
        api.POST(
          `/api/admin/servers/{server}/backups/${what}` as never,
          { params: { path: { server } } } as never,
        ),
      );
      toast({
        title: what === 'delete-failed' ? 'Failed backups deleted' : 'Deleting them again',
        tone: 'ok',
      });
      await qc.invalidateQueries({ queryKey: ['admin', 'server', server, 'backups'] });
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(null);
    }
  };
  return (
    <>
      <div className="acard atb" style={{ ['--cols' as string]: '28px minmax(0,1.6fr) 120px 110px 130px' }}>
        <div className="r h">
          <span />
          <span>Backup</span>
          <span className="x">State</span>
          <span className="x">Size</span>
          <span className="x">Made</span>
        </div>
        {q.isPending ? (
          <Skeleton w="100%" h={80} />
        ) : q.isError ? (
          <div className="erow">
            <b>Backups aren’t available</b>
            {(q.error as Error).message}
          </div>
        ) : list.length ? (
          list.map((b) => {
            const st = !b.completed
              ? { dot: 'starting', label: 'Running' }
              : b.is_successful
                ? { dot: 'running', label: 'Done' }
                : { dot: 'error', label: 'Failed' };
            return (
              <div className="r" key={b.uuid}>
                <span className="tile h0-tile28" style={{ background: 'var(--w2)' }}>
                  <Icon name="archive" size={14} />
                </span>
                <span className="nm">
                  <b>{b.name}</b>
                  <small>{b.is_locked ? 'Locked: can’t be deleted' : 'Can be deleted by the owner'}</small>
                </span>
                <span className="x">
                  <span className="chip">
                    <span className={`dot ${st.dot}`} />
                    {st.label}
                  </span>
                </span>
                <span className="x">{b.is_successful ? bytes(b.bytes, 1) : '—'}</span>
                <span className="x">{ago(b.created)}</span>
              </div>
            );
          })
        ) : (
          <EmptyState icon="archive" title="No backups">
            The owner makes backups from the server’s Backups page, or a schedule does.
          </EmptyState>
        )}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
        <span className="hint grow">
          {q.data?.backups.total ?? 0} of {limit} allowed · {bytes(used, 1)} stored
          {q.data?.failed ? ` · ${q.data.failed} failed` : ''}
          {q.data?.failed_deletions ? ` · ${q.data.failed_deletions} couldn’t be deleted` : ''}
        </span>
        {q.data?.failed && canAdmin('servers.update') ? (
          <Button
            variant="outline"
            size="sm"
            busy={busy === 'failed'}
            onClick={() => void tidy('delete-failed')}
          >
            Delete failed backups
          </Button>
        ) : null}
        {q.data?.failed_deletions && canAdmin('servers.update') ? (
          <Button
            variant="outline"
            size="sm"
            busy={busy === 'retry'}
            onClick={() => void tidy('retry-failed-deletions')}
          >
            Retry deletions
          </Button>
        ) : null}
      </div>
    </>
  );
}

interface Attachable {
  uuid: string;
  name: string;
  description?: string | null;
  source: string;
  target: string;
  read_only?: boolean;
  permissions?: string;
}
type Kind = 'mounts' | 'devices';
const ONE: Record<Kind, 'mount' | 'device'> = { mounts: 'mount', devices: 'device' };

/** Mounts or devices attached to a server: attach from what its node and egg allow, detach.
 *  [Verified: openapi 1.2.9 GET/POST /api/admin/servers/{server}/{mounts|devices} {mount_uuid|device_uuid},
 *  GET …/available, DELETE …/{mount|device}; rows are {mount|device, created}.] */
function Attached({ server, kind }: { server: string; kind: Kind }) {
  const qc = useQueryClient();
  const one = ONE[kind];
  const key = ['admin', 'server', server, kind];
  const write = canAdmin('servers.update');
  const q = useQuery({
    queryKey: key,
    queryFn: () =>
      all<Record<string, Attachable>>(`/api/admin/servers/${server}/${kind}`, kind).then((l) =>
        l.map((r) => r[one] as Attachable),
      ),
  });
  const [adding, setAdding] = useState(false);
  const [pick, setPick] = useState('');
  const [busy, setBusy] = useState(false);
  const free = useQuery({
    queryKey: [...key, 'available'],
    enabled: adding,
    queryFn: () =>
      all<Record<string, Attachable>>(`/api/admin/servers/${server}/${kind}/available`, kind).then((l) =>
        l.map((r) => r[one] as Attachable),
      ),
  });
  const run = async (f: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await f();
      toast({ title: ok, tone: 'ok' });
      await qc.invalidateQueries({ queryKey: key });
      return true;
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'error' });
      return false;
    } finally {
      setBusy(false);
    }
  };
  const title = kind === 'mounts' ? 'Mounts' : 'Devices';
  return (
    <div className="acard">
      <div className="acard-h">
        <div className="grow">
          <h3>{title}</h3>
          <small>
            {kind === 'mounts'
              ? 'Folders from the node this server can see.'
              : 'Hardware from the node this server can use.'}
          </small>
        </div>
        {write ? (
          <Button variant="outline" size="sm" icon="plus" onClick={() => setAdding(true)}>
            Attach {one}
          </Button>
        ) : null}
      </div>
      {q.isPending ? (
        <Skeleton w="100%" h={48} />
      ) : q.data?.length ? (
        q.data.map((m) => (
          <div className="frow" key={m.uuid}>
            <div className="fl2">
              <b>{m.name}</b>
              <small className="mono">
                {m.source} → {m.target}
                {m.read_only ? ' · read only' : ''}
              </small>
            </div>
            <div className="ctl">
              {write ? (
                <Button
                  variant="ghost"
                  size="sm"
                  busy={busy}
                  onClick={() =>
                    void run(
                      () =>
                        unwrap(
                          api.DELETE(
                            `/api/admin/servers/{server}/${kind}/{${one}}` as never,
                            {
                              params: { path: { server, [one]: m.uuid } },
                            } as never,
                          ),
                        ),
                      `${m.name} detached`,
                    )
                  }
                >
                  Detach
                </Button>
              ) : null}
            </div>
          </div>
        ))
      ) : (
        <div className="frow">
          <div className="fl2">
            <small>None attached.</small>
          </div>
        </div>
      )}
      <RichDialog
        open={adding}
        onOpenChange={(o) => {
          setAdding(o);
          if (!o) setPick('');
        }}
        size="sm"
        icon="plus"
        iconTone="neutral"
        title={`Attach a ${one}`}
        description={`Only ${kind} allowed on this server’s node and egg are listed.`}
        footer={
          <>
            <Button variant="outline" size="lg" onClick={() => setAdding(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="lg"
              busy={busy}
              disabled={!pick}
              onClick={() =>
                void run(
                  () =>
                    unwrap(
                      api.POST(
                        `/api/admin/servers/{server}/${kind}` as never,
                        {
                          params: { path: { server } },
                          body: { [`${one}_uuid`]: pick },
                        } as never,
                      ),
                    ),
                  'Attached',
                ).then((ok) => {
                  if (!ok) return;
                  setAdding(false);
                  setPick('');
                })
              }
            >
              Attach
            </Button>
          </>
        }
      >
        {free.isPending ? (
          <Skeleton w="100%" h={36} />
        ) : free.data?.length ? (
          <Select
            label={title}
            value={pick}
            onChange={setPick}
            placeholder={`Choose a ${one}…`}
            options={free.data.map((m) => ({ value: m.uuid, label: `${m.name} (${m.target})` }))}
          />
        ) : (
          <span className="hint">
            None available. Allow a {one} on this node or egg first ({title} page, “Nodes and eggs…”).
          </span>
        )}
      </RichDialog>
    </div>
  );
}

export function ServerMountsDevices({ server }: { server: string }) {
  return (
    <div className="aset solo">
      <div className="acol">
        <Attached server={server} kind="mounts" />
        <Attached server={server} kind="devices" />
      </div>
    </div>
  );
}

/** The last lines of the install script's output [Verified: openapi 1.2.9 GET /api/admin/servers/{server}/logs/install
 *  ?lines → text/plain]. */
export function ServerInstallLog({ server }: { server: string }) {
  const q = useQuery({
    queryKey: ['admin', 'server', server, 'install-log'],
    queryFn: async () => {
      const r = await api.GET('/api/admin/servers/{server}/logs/install', {
        params: { path: { server }, query: { lines: 300 } },
        parseAs: 'text',
      } as never);
      if (!r.response.ok) throw new Error(`HTTP ${r.response.status}`);
      return String(r.data ?? '');
    },
    retry: false,
  });
  return (
    <div className="cbk">
      <div className="cbk-h">
        <span className="t">Install log · last 300 lines</span>
        <IconButton icon="refresh" label="Reload the log" onClick={() => void q.refetch()} />
      </div>
      {q.isPending ? (
        <Skeleton w="100%" h={120} />
      ) : q.isError ? (
        <div className="erow" style={{ padding: 14 }}>
          <b>The log isn’t available</b>
          {(q.error as Error).message}
        </div>
      ) : (
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling log must be reachable by keyboard (axe)
        <pre tabIndex={0} style={{ maxHeight: 480 }}>
          <code>
            {(q.data || 'Nothing logged yet.').split('\n').map((l, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: log lines have no identity
              <span className="cl" key={i}>
                {l || ' '}
              </span>
            ))}
          </code>
        </pre>
      )}
    </div>
  );
}
