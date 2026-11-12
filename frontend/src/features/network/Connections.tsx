import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { confirmDialog, promptDialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { ApiError, api, unwrap } from '@/lib/api/client';
import { usePublicSettings } from '@/lib/api/queries';
import type { ApiServer } from '@/lib/api/types';
import { can } from '@/lib/permissions';
import { redactLine, useRedact } from '@/lib/redact';
import { toast, toastError } from '@/stores/toast';

/**
 * Private network (docs /docs/panel/features/server/network/connections; source tunnel/* @550027d).
 * A connection is one-directional: POST {this}/tunnel/connections {server: peer} lets THIS server reach the
 * peer's offered ports; the reverse grant is the same call on the peer. Needs connections.create on both.
 * DELETE {this}/tunnel/connections/{peer}?incoming=… removes either direction.
 */
type Proto = 'tcp' | 'udp';
type Port = { port: number; protocols: Proto[] };
type Peer = {
  server_uuid: string;
  server_name: string;
  name: string;
  alias: string;
  address?: string | null;
  ports: Port[];
};
type Tunnel = { name: string; alias: string; address?: string | null };
type State = {
  supported: boolean;
  tunnel?: Tunnel | null;
  ports: Port[];
  allocation_ports: number[];
  outgoing: Peer[];
  incoming: Peer[];
};

const key = (id: string) => ['server', id, 'tunnel'] as const;
const errMsg = (e: unknown, f: string) => (e instanceof ApiError ? e.messages.join(' ') || f : f);

/** Calagopus hostname rules: 1–63 of [a-z0-9-], no leading/trailing dash, not 8 hex chars (alias shape). */
export function hostnameError(v: string): string | null {
  if (!v) return null; // empty → derived from the server name
  if (!/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(v))
    return '1–63 lowercase letters, digits or dashes; no dash at either end.';
  if (/^[0-9a-f]{8}$/.test(v)) return 'Eight hex characters are reserved for the server alias.';
  return null;
}
export const portsText = (ps: Port[]) =>
  ps.map((p) => `${p.port}/${p.protocols.join('+')}`).join(', ') || 'no ports';

function PortsEditor({ server, state, onDone }: { server: ApiServer; state: State; onDone: () => void }) {
  const qc = useQueryClient();
  const settings = usePublicSettings();
  const max = settings.data?.server?.max_tunnel_port_count ?? 10;
  const [rows, setRows] = useState<Port[]>(
    state.ports.map((p) => ({ port: p.port, protocols: [...p.protocols] })),
  );
  const [busy, setBusy] = useState(false);
  const dup = rows.find((r, i) => rows.findIndex((x) => x.port === r.port) !== i);
  const bad = rows.find(
    (r) => !Number.isInteger(r.port) || r.port < 1 || r.port > 65535 || !r.protocols.length,
  );
  const quick = state.allocation_ports.filter((p) => !rows.some((r) => r.port === p));
  const save = async () => {
    setBusy(true);
    try {
      await unwrap(
        api.PUT('/api/client/servers/{server}/tunnel/ports', {
          params: { path: { server: server.uuid } },
          body: { ports: rows },
        }),
      );
      toast('Offered ports saved');
      void qc.invalidateQueries({ queryKey: key(server.uuid) });
      onDone();
    } catch (e) {
      toastError(errMsg(e, 'Saving ports failed'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="card" aria-label="Offered ports" style={{ marginBottom: 12 }}>
      <div className="hdr" style={{ margin: 0 }}>
        <h3 className="grow" style={{ margin: 0 }}>
          Offered ports
        </h3>
        <small className="mute">
          {rows.length} of {max} used
        </small>
      </div>
      <p className="mute">
        Only these ports are reachable by servers you let connect. They don't need to be public allocations.
      </p>
      <div className="lst">
        {rows.map((r, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: positional editor rows
          <div key={i} className="lr">
            <input
              className="inp prin mono"
              style={{ width: 90 }}
              aria-label={`Port ${i + 1}`}
              inputMode="numeric"
              value={Number.isNaN(r.port) ? '' : r.port}
              onChange={(e) =>
                setRows(rows.map((x, j) => (j === i ? { ...x, port: Number(e.target.value) } : x)))
              }
            />
            {(['tcp', 'udp'] as const).map((p) => (
              <button
                key={p}
                type="button"
                role="checkbox"
                aria-checked={r.protocols.includes(p)}
                aria-label={`Port ${i + 1} ${p.toUpperCase()}`}
                className="swb"
                onClick={() =>
                  setRows(
                    rows.map((x, j) =>
                      j === i
                        ? {
                            ...x,
                            protocols: x.protocols.includes(p)
                              ? x.protocols.filter((y) => y !== p)
                              : [...x.protocols, p],
                          }
                        : x,
                    ),
                  )
                }
              >
                <span className={r.protocols.includes(p) ? 'cb on' : 'cb'} /> {p.toUpperCase()}
              </button>
            ))}
            <span className="grow" />
            <button
              type="button"
              className="ib"
              aria-label={`Remove port ${i + 1}`}
              onClick={() => setRows(rows.filter((_, j) => j !== i))}
            >
              <Icon name="x" size={14} />
            </button>
          </div>
        ))}
      </div>
      <div className="hdr" style={{ marginTop: 8, flexWrap: 'wrap' }}>
        <button
          type="button"
          className="pbtn ol"
          disabled={rows.length >= max}
          onClick={() => setRows([...rows, { port: Number.NaN, protocols: ['tcp'] }])}
        >
          <Icon name="plus" size={14} /> Add port
        </button>
        {quick.map((p) => (
          <button
            key={p}
            type="button"
            className="chip"
            disabled={rows.length >= max}
            onClick={() => setRows([...rows, { port: p, protocols: ['tcp'] }])}
          >
            + {p}
          </button>
        ))}
        <span className="grow" />
        {dup ? (
          <span className="bad">Port {dup.port} is listed twice.</span>
        ) : bad ? (
          <span className="bad">Each port needs 1–65535 and a protocol.</span>
        ) : null}
        <button type="button" className="pbtn ol" disabled={busy} onClick={onDone}>
          Cancel
        </button>
        <button
          type="button"
          className="pbtn wh"
          disabled={busy || !!dup || !!bad}
          onClick={() => void save()}
        >
          Save
        </button>
      </div>
    </section>
  );
}

export function Connections({ server }: { server: ApiServer }) {
  const redact = useRedact((x) => x.on);
  const id = server.uuid;
  const qc = useQueryClient();
  const [editPorts, setEditPorts] = useState(false);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const q = useQuery({
    queryKey: key(id),
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/tunnel', { params: { path: { server: id } } }),
      ) as Promise<State>,
    retry: false,
  });
  const available = useQuery({
    queryKey: [...key(id), 'available'],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/tunnel/connections/available', {
          params: { path: { server: id }, query: { page: 1, per_page: 100, other: false } },
        }),
      ).then((d) => d.servers.data as ApiServer[]),
    enabled: picking,
  });
  const refresh = () => qc.invalidateQueries({ queryKey: key(id) });
  const run = async (fn: () => Promise<unknown>, ok: string, fail: string) => {
    setBusy(true);
    try {
      await fn();
      toast(ok);
    } catch (e) {
      toastError(errMsg(e, fail));
    } finally {
      setBusy(false);
      void refresh();
    }
  };
  const grant = (from: string, to: string) =>
    unwrap(
      api.POST('/api/client/servers/{server}/tunnel/connections', {
        params: { path: { server: from } },
        body: { server: to },
      }),
    );
  const revoke = (peer: string, incoming: boolean) =>
    unwrap(
      api.DELETE('/api/client/servers/{server}/tunnel/connections/{connection}', {
        params: { path: { server: id, connection: peer }, query: { incoming } },
      }),
    );

  if (q.isPending) return <Skeleton h={160} r={14} />;
  if (q.error)
    return q.error instanceof ApiError && q.error.status === 417 ? (
      <EmptyState>The private network is switched off for this server by an administrator.</EmptyState>
    ) : (
      <ErrorState error={q.error} onRetry={() => q.refetch()} />
    );
  const st = q.data;
  if (!st.supported)
    return (
      <EmptyState>
        The node this server runs on is not on the private network, so it can't join. Ask an administrator to
        enable it for the node.
      </EmptyState>
    );
  const canCreate = can(server, 'connections.create');
  const canUpdate = can(server, 'connections.update');
  const canDelete = can(server, 'connections.delete');

  if (!st.tunnel)
    return (
      <section aria-label="Private network">
        <EmptyState
          action={
            canCreate ? (
              <button
                type="button"
                className="pbtn wh"
                disabled={busy}
                onClick={async () => {
                  const name = await promptDialog({
                    title: 'Join the private network',
                    message: 'Leave empty to derive the hostname from the server name.',
                    confirmLabel: 'Join',
                    input: {
                      label: 'Hostname (optional)',
                      placeholder: 'lobby',
                      validate: (v) => hostnameError(v.trim()),
                    },
                  });
                  if (name === null) return;
                  void run(
                    () =>
                      unwrap(
                        api.POST('/api/client/servers/{server}/tunnel', {
                          params: { path: { server: id } },
                          body: { name: name.trim() || null },
                        }),
                      ),
                    'Joined the private network',
                    'Joining failed',
                  );
                }}
              >
                Join private network
              </button>
            ) : undefined
          }
        >
          {canCreate
            ? 'Not on the private network. Join to give this server a private address that servers you connect it to can reach.'
            : 'This server has no private address, so no other server can reach it privately.'}
        </EmptyState>
      </section>
    );

  const t = st.tunnel;
  const peers = new Map<string, { peer: Peer; out: boolean; inc: boolean }>();
  for (const p of st.outgoing) peers.set(p.server_uuid, { peer: p, out: true, inc: false });
  for (const p of st.incoming) {
    const cur = peers.get(p.server_uuid);
    peers.set(p.server_uuid, cur ? { ...cur, inc: true } : { peer: p, out: false, inc: true });
  }
  const copy = (v: string) =>
    navigator.clipboard?.writeText(v).then(() => toast(`${redact ? redactLine(v) : v} copied`));
  const addrs = [`${t.name}.tunnel`, `${t.alias}.tunnel`, ...(t.address ? [t.address] : [])];

  return (
    <section aria-label="Private network">
      <div className="card ck2" style={{ marginBottom: 12 }}>
        <Icon name="bulb" />
        <span>
          Private connections bypass this server's firewall: the connection itself is the access grant. Each
          one works in one direction only.
        </span>
      </div>
      <section className="card" aria-label="This server" style={{ marginBottom: 12 }}>
        <div className="hdr" style={{ margin: 0 }}>
          <b className="grow">This server</b>
          {canUpdate ? (
            <button
              type="button"
              className="pbtn ol"
              onClick={async () => {
                const name = await promptDialog({
                  title: 'Change hostname',
                  confirmLabel: 'Save',
                  input: {
                    label: 'Hostname',
                    value: t.name,
                    validate: (v) => (v.trim() ? hostnameError(v.trim()) : 'Required.'),
                  },
                });
                if (name && name.trim() !== t.name)
                  void run(
                    () =>
                      unwrap(
                        api.PATCH('/api/client/servers/{server}/tunnel', {
                          params: { path: { server: id } },
                          body: { name: name.trim() },
                        }),
                      ),
                    'Hostname changed',
                    'Renaming failed',
                  );
              }}
            >
              Change hostname
            </button>
          ) : null}
          {canDelete ? (
            <button
              type="button"
              className="pbtn dng"
              onClick={async () => {
                const ok = await confirmDialog({
                  title: 'Leave the private network?',
                  message:
                    'The server loses its private address, its offered ports and every connection in both directions. Rejoining assigns a new address.',
                  confirmLabel: 'Leave',
                  danger: true,
                });
                if (ok)
                  void run(
                    () =>
                      unwrap(
                        api.DELETE('/api/client/servers/{server}/tunnel', {
                          params: { path: { server: id } },
                        }),
                      ),
                    'Left the private network',
                    'Leaving failed',
                  );
              }}
            >
              Leave
            </button>
          ) : null}
        </div>
        <div className="hdr" style={{ flexWrap: 'wrap', marginTop: 8 }}>
          {addrs.map((a) => (
            <button key={a} type="button" className="pbtn ol mono" title="Copy" onClick={() => void copy(a)}>
              {redact ? redactLine(a) : a}
            </button>
          ))}
        </div>
        <small className="mute">
          {`${t.alias}.tunnel`} never changes, so it's the safe one to put in configs. These names only
          resolve from servers you let connect.
        </small>
        <div className="hdr" style={{ marginTop: 8 }}>
          <span className="grow">
            Offered ports: <span className="mono">{portsText(st.ports)}</span>
            {!st.ports.length ? <span className="mute"> (nothing on this server can be reached)</span> : null}
          </span>
          {canUpdate ? (
            <button type="button" className="pbtn ol" onClick={() => setEditPorts(true)} disabled={editPorts}>
              Edit ports
            </button>
          ) : null}
        </div>
      </section>
      {editPorts ? <PortsEditor server={server} state={st} onDone={() => setEditPorts(false)} /> : null}

      <div className="hdr">
        <h3 className="sec2 grow" style={{ margin: 0 }}>
          Connected servers
        </h3>
        {canCreate ? (
          <button type="button" className="pbtn wh" onClick={() => setPicking(!picking)}>
            <Icon name="plus" size={14} /> Connect a server
          </button>
        ) : null}
      </div>
      {picking ? (
        <section className="card" aria-label="Connect a server" style={{ marginBottom: 12 }}>
          {available.isPending ? (
            <Skeleton h={60} r={10} />
          ) : available.error ? (
            <ErrorState error={available.error} onRetry={() => available.refetch()} />
          ) : !available.data.filter((s) => !peers.has(s.uuid)).length ? (
            <p className="mute">
              No other server of yours is on the private network yet. A server has to join before it can be
              connected.
            </p>
          ) : (
            <div className="lst">
              {available.data
                .filter((s) => !peers.has(s.uuid))
                .map((s) => (
                  <div key={s.uuid} className="lr">
                    <b className="grow">{s.name}</b>
                    <button
                      type="button"
                      className="pbtn ol"
                      disabled={busy}
                      onClick={() =>
                        void run(
                          () => grant(id, s.uuid),
                          `This server can now reach ${s.name}`,
                          'Connecting failed',
                        )
                      }
                    >
                      This → {s.name}
                    </button>
                    <button
                      type="button"
                      className="pbtn ol"
                      disabled={busy}
                      onClick={() =>
                        void run(
                          () => grant(s.uuid, id),
                          `${s.name} can now reach this server`,
                          'Connecting failed',
                        )
                      }
                    >
                      {s.name} → This
                    </button>
                  </div>
                ))}
            </div>
          )}
        </section>
      ) : null}
      {!peers.size ? (
        <EmptyState>Not connected to any server yet.</EmptyState>
      ) : (
        <div className="lst">
          {[...peers.values()].map(({ peer, out, inc }) => (
            <div key={peer.server_uuid} className="lr" style={{ alignItems: 'flex-start' }}>
              <div className="grow" style={{ minWidth: 0 }}>
                <Link to={`/servers/${peer.server_uuid}/network`}>
                  <b>{peer.server_name}</b>
                </Link>
                {out ? (
                  <small className="mono" style={{ display: 'block' }}>
                    Reach it at {peer.name}.tunnel / {peer.alias}.tunnel
                    {peer.address ? ` / ${redact ? redactLine(peer.address) : peer.address}` : ''} ·{' '}
                    {portsText(peer.ports)}
                  </small>
                ) : (
                  <small className="mute" style={{ display: 'block' }}>
                    Reaches this server. Nothing on it can be reached from here.
                  </small>
                )}
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={out}
                aria-label={`This server can reach ${peer.server_name}`}
                className="swb"
                disabled={busy || (out ? !canDelete : !canCreate)}
                onClick={async () => {
                  if (
                    out &&
                    !(await confirmDialog({
                      title: `Stop reaching ${peer.server_name}?`,
                      confirmLabel: 'Remove',
                      danger: true,
                    }))
                  )
                    return;
                  void run(
                    () => (out ? revoke(peer.server_uuid, false) : grant(id, peer.server_uuid)),
                    out ? 'Outbound connection removed' : 'Outbound connection granted',
                    'Updating failed',
                  );
                }}
              >
                <span className={out ? 'sw on' : 'sw'}>
                  <i />
                </span>
                <small>Outbound</small>
              </button>
              <button
                type="button"
                role="switch"
                aria-checked={inc}
                aria-label={`${peer.server_name} can reach this server`}
                className="swb"
                disabled={busy || (inc ? !canDelete : !canCreate)}
                onClick={async () => {
                  if (
                    inc &&
                    !(await confirmDialog({
                      title: `Stop ${peer.server_name} reaching this server?`,
                      confirmLabel: 'Remove',
                      danger: true,
                    }))
                  )
                    return;
                  void run(
                    () => (inc ? revoke(peer.server_uuid, true) : grant(peer.server_uuid, id)),
                    inc ? 'Inbound connection removed' : 'Inbound connection granted',
                    'Updating failed',
                  );
                }}
              >
                <span className={inc ? 'sw on' : 'sw'}>
                  <i />
                </span>
                <small>Inbound</small>
              </button>
            </div>
          ))}
        </div>
      )}
      <p className="cap">
        A server listening on a port can't also reach a peer on that same port; give servers you connect
        distinct ports.
      </p>
    </section>
  );
}
