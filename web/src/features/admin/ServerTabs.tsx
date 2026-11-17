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
                ).then((ok) => ok && (setAdding(false), setPick('')))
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
      <span className="hint" style={{ display: 'block', marginTop: 12 }}>
        {q.data?.backups.total ?? 0} of {limit} allowed · {bytes(used, 1)} stored
        {q.data?.failed ? ` · ${q.data.failed} failed` : ''}
      </span>
    </>
  );
}
