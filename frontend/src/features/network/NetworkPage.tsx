import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useParams } from 'react-router';
import { confirmDialog, promptDialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { Menu } from '@/components/ui/Menu';
import { Loading, Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { ApiError, api, unwrap } from '@/lib/api/client';
import { qk, useServer } from '@/lib/api/queries';
import type { ApiServer, ApiServerAllocation } from '@/lib/api/types';
import { can } from '@/lib/permissions';
import { maskAddress, useRedact } from '@/lib/redact';
import { toast, toastError } from '@/stores/toast';
import { Connections } from './Connections';
import { Firewall } from './Firewall';

const p = (id: string) => ({ path: { server: id } });
const allocKey = (id: string) => ['server', id, 'allocations'] as const;
const errMsg = (e: unknown, f: string) => (e instanceof ApiError ? e.messages.join(' ') || f : f);
export const allocAddress = (a: Pick<ApiServerAllocation, 'ip' | 'ip_alias' | 'port'>) =>
  `${a.ip_alias || a.ip}:${a.port}`;

export function NetworkPage() {
  const { id = '' } = useParams();
  const server = useServer(id);
  if (server.isPending)
    return (
      <Loading label="Loading network">
        <Skeleton w={200} h={28} r={8} />
        <div style={{ height: 12 }} />
        <Skeleton h={160} r={14} />
      </Loading>
    );
  if (server.error) return <ErrorState error={server.error} onRetry={() => server.refetch()} />;
  if (!can(server.data, 'allocations.read'))
    return <EmptyState>You don't have permission to view this server's network.</EmptyState>;
  return <NetworkTabs server={server.data} />;
}

function NetworkTabs({ server }: { server: ApiServer }) {
  const [tab, setTab] = useState<'ports' | 'firewall' | 'connections'>('ports');
  const fw = can(server, 'firewall.read');
  const cx = can(server, 'connections.read');
  return (
    <>
      {fw || cx ? (
        <div className="tabs" role="tablist" aria-label="Network sections">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'ports'}
            className={tab === 'ports' ? 'tab on' : 'tab'}
            onClick={() => setTab('ports')}
          >
            Ports
          </button>
          {fw ? (
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'firewall'}
              className={tab === 'firewall' ? 'tab on' : 'tab'}
              onClick={() => setTab('firewall')}
            >
              Firewall
            </button>
          ) : null}
          {cx ? (
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'connections'}
              className={tab === 'connections' ? 'tab on' : 'tab'}
              onClick={() => setTab('connections')}
            >
              Connections
            </button>
          ) : null}
        </div>
      ) : null}
      {tab === 'firewall' && fw ? (
        <Firewall server={server} />
      ) : tab === 'connections' && cx ? (
        <Connections server={server} />
      ) : (
        <Network server={server} />
      )}
    </>
  );
}

function Network({ server }: { server: ApiServer }) {
  const redact = useRedact((x) => x.on);
  const id = server.uuid;
  const qc = useQueryClient();
  const list = useQuery({
    queryKey: allocKey(id),
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/allocations', {
          params: { ...p(id), query: { page: 1, per_page: 100 } },
        }),
      ).then((d) => d.allocations),
  });
  const done = (msg: string) => {
    toast(msg);
    void qc.invalidateQueries({ queryKey: allocKey(id) });
    void qc.invalidateQueries({ queryKey: qk.server(id) });
  };
  const add = useMutation({
    mutationFn: () => unwrap(api.POST('/api/client/servers/{server}/allocations', { params: p(id) })),
    onSuccess: (d) => done(`Added ${allocAddress(d.allocation)}`),
    onError: (e) => toastError(errMsg(e, 'Adding a port failed')),
  });
  const patch = useMutation({
    mutationFn: (v: { uuid: string; notes?: string | null; primary?: boolean; msg: string }) =>
      unwrap(
        api.PATCH('/api/client/servers/{server}/allocations/{allocation}', {
          params: { path: { server: id, allocation: v.uuid } },
          body: { notes: v.notes, primary: v.primary },
        }),
      ),
    onSuccess: (_d, v) => done(v.msg),
    onError: (e) => toastError(errMsg(e, 'Updating the port failed')),
  });
  const remove = useMutation({
    mutationFn: (uuid: string) =>
      unwrap(
        api.DELETE('/api/client/servers/{server}/allocations/{allocation}', {
          params: { path: { server: id, allocation: uuid } },
        }),
      ),
    onSuccess: () => done('Port removed'),
    onError: (e) => toastError(errMsg(e, 'Removing the port failed')),
  });

  const items = [...(list.data?.data ?? [])].sort(
    (a, b) => Number(b.is_primary) - Number(a.is_primary) || a.port - b.port,
  );
  const limit = server.feature_limits.allocations;
  const used = list.data?.total ?? items.length;
  const atLimit = used >= limit;
  const busy = add.isPending || patch.isPending || remove.isPending;
  const canUpdate = can(server, 'allocations.update');

  const editNotes = async (a: ApiServerAllocation) => {
    const v = await promptDialog({
      title: 'Port notes',
      message: `A label for ${allocAddress(a)}, e.g. "Voice chat" or "Dynmap".`,
      confirmLabel: 'Save',
      input: {
        label: 'Notes',
        value: a.notes ?? '',
        validate: (s) => (s.length > 255 ? 'At most 255 characters.' : null),
      },
    });
    if (v === null) return;
    patch.mutate({ uuid: a.uuid, notes: v.trim() || null, msg: 'Notes saved' });
  };
  const makePrimary = async (a: ApiServerAllocation) => {
    const ok = await confirmDialog({
      title: `Make ${allocAddress(a)} primary?`,
      message:
        'The primary port is the one players connect to (SERVER_PORT). Restart the server afterwards so it listens on the new port.',
      confirmLabel: 'Make primary',
    });
    if (ok) patch.mutate({ uuid: a.uuid, primary: true, msg: `${allocAddress(a)} is now primary` });
  };
  const del = async (a: ApiServerAllocation) => {
    const ok = await confirmDialog({
      title: `Remove ${allocAddress(a)}?`,
      message: 'Anything using this port (plugins, voice chat, maps) will stop being reachable.',
      confirmLabel: 'Remove',
      danger: true,
    });
    if (ok) remove.mutate(a.uuid);
  };
  const copy = (v: string) => navigator.clipboard?.writeText(v).then(() => toast('Address copied'));

  return (
    <>
      <div className="hdr">
        <div>
          <h2>Network</h2>
          <p className="mute">
            {used} of {limit} port{limit === 1 ? '' : 's'} used
          </p>
        </div>
        {can(server, 'allocations.create') ? (
          <button
            type="button"
            className="pbtn wh"
            disabled={atLimit || busy}
            title={atLimit ? 'This server has reached its port limit' : undefined}
            onClick={() => add.mutate()}
          >
            <Icon name="plus" size={14} /> {add.isPending ? 'Adding…' : 'Add port'}
          </button>
        ) : null}
      </div>
      {atLimit && can(server, 'allocations.create') ? (
        <p className="cap">You've reached the port limit for this server. Ask an administrator for more.</p>
      ) : null}

      {list.isPending ? (
        <Skeleton h={120} r={14} />
      ) : list.error ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : !items.length ? (
        <EmptyState>This server has no ports assigned.</EmptyState>
      ) : (
        <div className="lst">
          {items.map((a) => (
            <div key={a.uuid} className="lr">
              <div className="grow" style={{ minWidth: 0 }}>
                <b className="mono">{redact ? maskAddress(allocAddress(a)) : allocAddress(a)}</b>
                <small>
                  {a.ip_alias ? `${redact ? maskAddress(a.ip) : a.ip} · ` : ''}
                  {a.notes || <span className="mute">No notes</span>}
                </small>
              </div>
              {a.is_primary ? <span className="chip">Primary</span> : null}
              <button
                type="button"
                className="ib"
                aria-label={`Copy ${allocAddress(a)}`}
                onClick={() => copy(allocAddress(a))}
              >
                <Icon name="copy" size={14} />
              </button>
              {canUpdate || can(server, 'allocations.delete') ? (
                <Menu
                  label={`Actions for ${allocAddress(a)}`}
                  placement="bottom-end"
                  trigger={(pp) => (
                    <button
                      type="button"
                      className="ib"
                      aria-label={`Actions for ${allocAddress(a)}`}
                      {...pp}
                    >
                      <Icon name="dots" />
                    </button>
                  )}
                  entries={[
                    ...(canUpdate
                      ? [
                          {
                            type: 'item' as const,
                            label: 'Edit notes',
                            onSelect: () => void editNotes(a),
                            disabled: busy,
                          },
                          ...(!a.is_primary
                            ? [
                                {
                                  type: 'item' as const,
                                  label: 'Make primary',
                                  onSelect: () => void makePrimary(a),
                                  disabled: busy,
                                },
                              ]
                            : []),
                        ]
                      : []),
                    ...(can(server, 'allocations.delete')
                      ? [
                          {
                            type: 'item' as const,
                            label: a.is_primary ? 'Remove (primary port)' : 'Remove',
                            danger: true,
                            disabled: busy || a.is_primary,
                            onSelect: () => void del(a),
                          },
                        ]
                      : []),
                  ]}
                />
              ) : null}
            </div>
          ))}
        </div>
      )}
      <p className="cap">
        Players connect to the primary port. Extra ports are for plugins like voice chat, maps or query.
      </p>
    </>
  );
}
