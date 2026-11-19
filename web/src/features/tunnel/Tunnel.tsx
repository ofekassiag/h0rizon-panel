// Settings › Resources › Private link: the Calagopus server tunnel. It links this server to your other servers over
// the panel's private network, so a lobby can reach a survival server without opening ports to the internet.
// Tunnels need a node tunnel set up by the host; none is set up on this panel yet, so `supported` is false (or the
// call answers 417) and the section shows a friendly "not available" row. No config is changed from here.
// Routes [Verified: openapi 1.2.9; permissions from backend …/tunnel/**.rs]:
//   GET    /tunnel → {supported, tunnel|null, ports, allocation_ports, outgoing, incoming}   connections.read
//   POST   /tunnel {name}  ·  PATCH /tunnel {name}  ·  DELETE /tunnel        connections.create / update / delete
//   PUT    /tunnel/ports {ports: [{port, protocols}]}                           connections.update
//   GET    /tunnel/connections/available?search                                connections.read
//   POST   /tunnel/connections {server}  ·  DELETE /tunnel/connections/{uuid}?incoming   connections.create / delete
import { api, unwrap } from '@h0/core/api/client';
import type { ApiServer, TunnelPeer, TunnelPort, TunnelProtocol } from '@h0/core/api/types';
import { can } from '@h0/core/permissions';
import { platform } from '@h0/core/platform';
import {
  Button,
  Chip,
  ConfirmDialog,
  EmptyState,
  Field,
  Icon,
  IconButton,
  Input,
  Menu,
  RichDialog,
  Skeleton,
  ToggleGroup,
  toast,
} from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { NameDialog } from '@/features/databases/Instances';
import { Row, Section } from '@/features/settings/kit';

const fail = (title: string) => (e: unknown) =>
  toast({ title, description: (e as Error)?.message ?? String(e), tone: 'error' });
export const tunKey = (id: string) => ['server', id, 'tunnel'] as const;

export function useTunnel(s: ApiServer) {
  const id = s.uuid_short;
  return useQuery({
    queryKey: tunKey(id),
    queryFn: async () => {
      try {
        return await unwrap(
          api.GET('/api/client/servers/{server}/tunnel', { params: { path: { server: id } } }),
        );
      } catch (e) {
        // 417: the node has no tunnel (not set up by the host)
        if ((e as { status?: number }).status === 417) return null;
        throw e;
      }
    },
    enabled: can(s, 'connections.read'),
    retry: false,
  });
}

const portText = (p: TunnelPort) => `${p.port} ${p.protocols.map((x) => x.toUpperCase()).join('+')}`;

export function TunnelSection({ s }: { s: ApiServer }) {
  const id = s.uuid_short;
  const qc = useQueryClient();
  const t = useTunnel(s);
  const [create, setCreate] = useState(false);
  const [rename, setRename] = useState(false);
  const [del, setDel] = useState(false);
  const [ports, setPorts] = useState(false);
  const [connect, setConnect] = useState(false);
  const [cut, setCut] = useState<{ peer: TunnelPeer; incoming: boolean } | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: tunKey(id) });
  const d = t.data;
  const tun = d?.tunnel ?? null;
  const run = async (p: Promise<unknown>, ok: string, bad: string) => {
    try {
      await p;
      toast({ title: ok, tone: 'ok' });
      await refresh();
    } catch (e) {
      fail(bad)(e);
    }
  };

  return (
    <Section
      id="tunnel"
      title="Private link"
      sub="Link this server to your other servers privately, without opening ports to the internet."
      action={
        d?.supported && !tun && can(s, 'connections.create') ? (
          <Button variant="outline" size="sm" icon="plus" onClick={() => setCreate(true)}>
            Turn on
          </Button>
        ) : tun ? (
          <Menu
            trigger={<IconButton icon="dots" label="Private link actions" />}
            items={[
              ...(can(s, 'connections.update')
                ? [{ label: 'Rename', icon: 'edit' as const, onSelect: () => setRename(true) }]
                : []),
              ...(can(s, 'connections.delete')
                ? [
                    { kind: 'separator' as const },
                    {
                      label: 'Turn off…',
                      icon: 'trash' as const,
                      danger: true,
                      onSelect: () => setDel(true),
                    },
                  ]
                : []),
            ]}
          />
        ) : undefined
      }
    >
      {!can(s, 'connections.read') ? (
        <Row label="You can’t see the private link" hint="Ask the server owner for access.">
          <span />
        </Row>
      ) : t.isPending ? (
        <Skeleton w="100%" h={48} />
      ) : t.isError ? (
        <Row label="Couldn’t load the private link" hint={(t.error as Error).message}>
          <Button variant="outline" size="sm" onClick={() => void t.refetch()}>
            Try again
          </Button>
        </Row>
      ) : !d?.supported ? (
        <Row
          label="Not available on this panel yet"
          hint="Your host hasn’t set up private links for this server’s node. Players still join as usual."
        >
          <span />
        </Row>
      ) : !tun ? (
        <Row
          label="Off"
          hint="Turn it on to give this server a private address your other servers can reach."
        >
          <span />
        </Row>
      ) : (
        <>
          <Row label="Address" hint={`Name ${tun.name}`}>
            <code className="mono">{tun.address ?? tun.alias}</code>
            <IconButton
              icon="copy"
              label="Copy address"
              onClick={() =>
                void platform()
                  .copy(tun.address ?? tun.alias)
                  .then(() => toast({ title: 'Address copied', tone: 'ok' }))
              }
            />
          </Row>
          <Row label="Shared ports" hint="Ports your linked servers can reach on this one.">
            <span className="h0-tun-ports">
              {d.ports.length ? d.ports.map((p) => <Chip key={p.port}>{portText(p)}</Chip>) : 'None yet'}
            </span>
            {can(s, 'connections.update') ? (
              <Button variant="outline" size="sm" onClick={() => setPorts(true)}>
                Change
              </Button>
            ) : null}
          </Row>
          <div className="sst-db">
            {d.outgoing.map((p) => (
              <PeerRow
                key={`o${p.server_uuid}`}
                p={p}
                dir="out"
                s={s}
                onCut={() => setCut({ peer: p, incoming: false })}
              />
            ))}
            {d.incoming.map((p) => (
              <PeerRow
                key={`i${p.server_uuid}`}
                p={p}
                dir="in"
                s={s}
                onCut={() => setCut({ peer: p, incoming: true })}
              />
            ))}
          </div>
          {d.outgoing.length + d.incoming.length === 0 ? (
            <EmptyState icon="plug" title="Not linked to anything yet" small>
              Link a server to reach its shared ports from this one.
            </EmptyState>
          ) : null}
          {can(s, 'connections.create') ? (
            <div style={{ padding: '0 16px 16px' }}>
              <Button variant="outline" size="sm" icon="plus" onClick={() => setConnect(true)}>
                Link a server
              </Button>
            </div>
          ) : null}
        </>
      )}

      <NameDialog
        open={create || rename}
        title={rename ? 'Rename private link' : 'Turn on private link'}
        hint="A short name your other servers see."
        initial={
          rename
            ? (tun?.name ?? '')
            : s.name
                .toLowerCase()
                .replace(/[^a-z0-9-]+/g, '-')
                .slice(0, 40)
        }
        onClose={() => {
          setCreate(false);
          setRename(false);
        }}
        onSave={(name) => {
          const isRename = rename;
          setCreate(false);
          setRename(false);
          void run(
            isRename
              ? unwrap(
                  api.PATCH('/api/client/servers/{server}/tunnel', {
                    params: { path: { server: id } },
                    body: { name },
                  }),
                )
              : unwrap(
                  api.POST('/api/client/servers/{server}/tunnel', {
                    params: { path: { server: id } },
                    body: { name },
                  }),
                ),
            isRename ? 'Renamed' : 'Private link on',
            'That didn’t work',
          );
        }}
      />
      <PortsDialog
        open={ports}
        current={d?.ports ?? []}
        suggested={d?.allocation_ports ?? []}
        onClose={() => setPorts(false)}
        onSave={(list) => {
          setPorts(false);
          void run(
            unwrap(
              api.PUT('/api/client/servers/{server}/tunnel/ports', {
                params: { path: { server: id } },
                body: { ports: list },
              }),
            ),
            'Shared ports saved',
            'Couldn’t save the ports',
          );
        }}
      />
      <ConnectDialog
        s={s}
        open={connect}
        linked={new Set((d?.outgoing ?? []).map((p) => p.server_uuid))}
        onClose={() => setConnect(false)}
        onPick={(uuid) => {
          setConnect(false);
          void run(
            unwrap(
              api.POST('/api/client/servers/{server}/tunnel/connections', {
                params: { path: { server: id } },
                body: { server: uuid },
              }),
            ),
            'Linked',
            'Couldn’t link that server',
          );
        }}
      />
      <ConfirmDialog
        open={del}
        onOpenChange={(o) => !o && setDel(false)}
        title="Turn off private link?"
        description="Every link to and from this server is removed. You can turn it on again later."
        icon="plug"
        tone="bad"
        confirmLabel="Turn off"
        onConfirm={async () => {
          setDel(false);
          await run(
            unwrap(api.DELETE('/api/client/servers/{server}/tunnel', { params: { path: { server: id } } })),
            'Private link off',
            'Couldn’t turn it off',
          );
        }}
      />
      <ConfirmDialog
        open={!!cut}
        onOpenChange={(o) => !o && setCut(null)}
        title={`Unlink ${cut?.peer.server_name ?? ''}?`}
        description="The two servers can’t reach each other privately any more."
        icon="plug"
        tone="bad"
        confirmLabel="Unlink"
        onConfirm={async () => {
          const c = cut;
          setCut(null);
          if (!c) return;
          await run(
            unwrap(
              api.DELETE('/api/client/servers/{server}/tunnel/connections/{connection}', {
                params: {
                  path: { server: id, connection: c.peer.server_uuid },
                  query: { incoming: c.incoming } as never,
                },
              }),
            ),
            'Unlinked',
            'Couldn’t unlink it',
          );
        }}
      />
    </Section>
  );
}

function PeerRow({
  p,
  dir,
  s,
  onCut,
}: {
  p: TunnelPeer;
  dir: 'in' | 'out';
  s: ApiServer;
  onCut: () => void;
}) {
  return (
    <div>
      <span className="ic3">
        <Icon name={dir === 'out' ? 'arrr' : 'arrl'} size={16} />
      </span>
      <span style={{ minWidth: 0 }}>
        <b>{p.server_name}</b>
        <small>{p.address ?? p.alias}</small>
      </span>
      <span>
        <Chip>{dir === 'out' ? 'This server reaches it' : 'It reaches this server'}</Chip>
      </span>
      <span className="mute">{p.ports.map(portText).join(', ') || 'no ports'}</span>
      <span className="acts3">
        {can(s, 'connections.delete') ? (
          <Button variant="ghost" size="sm" onClick={onCut}>
            Unlink
          </Button>
        ) : null}
      </span>
    </div>
  );
}

function PortsDialog({
  open,
  current,
  suggested,
  onClose,
  onSave,
}: {
  open: boolean;
  current: TunnelPort[];
  suggested: number[];
  onClose: () => void;
  onSave: (ports: { port: number; protocols: TunnelProtocol[] }[]) => void;
}) {
  const [list, setList] = useState<{ port: number; protocols: TunnelProtocol[] }[]>([]);
  const [add, setAdd] = useState('');
  const [was, setWas] = useState(false);
  if (open !== was) {
    setWas(open);
    if (open) setList(current.map((p) => ({ port: p.port, protocols: [...p.protocols] })));
  }
  const n = Number(add);
  const ok = Number.isInteger(n) && n >= 1 && n <= 65535 && !list.some((p) => p.port === n);
  const push = (port: number) => setList((l) => [...l, { port, protocols: ['tcp'] }]);
  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title="Shared ports"
      description="Linked servers can reach these ports on this server."
      icon="plug"
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => onSave(list.filter((p) => p.protocols.length))}>
            Save
          </Button>
        </>
      }
    >
      {list.map((p) => (
        <div key={p.port} className="h0-tun-p">
          <code className="mono">{p.port}</code>
          <ToggleGroup
            small
            label={`Protocols for port ${p.port}`}
            value={p.protocols.length === 2 ? 'both' : (p.protocols[0] ?? 'tcp')}
            onChange={(v) =>
              setList((l) =>
                l.map((x) =>
                  x.port === p.port
                    ? { ...x, protocols: v === 'both' ? ['tcp', 'udp'] : [v as TunnelProtocol] }
                    : x,
                ),
              )
            }
            options={[
              { value: 'tcp', label: 'TCP' },
              { value: 'udp', label: 'UDP' },
              { value: 'both', label: 'Both' },
            ]}
          />
          <IconButton
            icon="x"
            label={`Remove port ${p.port}`}
            onClick={() => setList((l) => l.filter((x) => x.port !== p.port))}
          />
        </div>
      ))}
      <Field label="Add a port">
        {(ids) => (
          <>
            <span className="h0-tun-p">
              <Input
                id={ids.id}
                aria-describedby={ids.describedBy}
                inputMode="numeric"
                value={add}
                placeholder="25565"
                onChange={(e) => setAdd(e.target.value.replace(/\D/g, ''))}
              />
              <Button
                variant="outline"
                disabled={!ok}
                onClick={() => {
                  push(n);
                  setAdd('');
                }}
              >
                Add
              </Button>
            </span>
          </>
        )}
      </Field>
      {suggested.filter((x) => !list.some((p) => p.port === x)).length ? (
        <div className="h0-tun-ports">
          <span className="hint">This server’s ports:</span>
          {suggested
            .filter((x) => !list.some((p) => p.port === x))
            .map((x) => (
              <Button key={x} variant="ghost" size="sm" icon="plus" onClick={() => push(x)}>
                {x}
              </Button>
            ))}
        </div>
      ) : null}
    </RichDialog>
  );
}

function ConnectDialog({
  s,
  open,
  linked,
  onClose,
  onPick,
}: {
  s: ApiServer;
  open: boolean;
  linked: Set<string>;
  onClose: () => void;
  onPick: (uuid: string) => void;
}) {
  const id = s.uuid_short;
  const [q, setQ] = useState('');
  const list = useQuery({
    queryKey: [...tunKey(id), 'available', q],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/tunnel/connections/available', {
          params: { path: { server: id }, query: { page: 1, per_page: 50, search: q || undefined } as never },
        }),
      ).then((r) => r.servers.data.filter((x) => x.uuid !== s.uuid)),
    enabled: open,
    retry: false,
  });
  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title="Link a server"
      description="Only your servers whose node has private links show here."
      icon="plug"
      size="sm"
      footer={
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
      }
    >
      <Input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search your servers"
        aria-label="Search"
      />
      {list.isPending ? (
        <Skeleton w="100%" h={60} />
      ) : list.data?.length ? (
        <div className="h0-tun-pick">
          {list.data.map((x) => (
            <button key={x.uuid} type="button" disabled={linked.has(x.uuid)} onClick={() => onPick(x.uuid)}>
              <b>{x.name}</b>
              <small>{linked.has(x.uuid) ? 'Already linked' : x.node_name}</small>
            </button>
          ))}
        </div>
      ) : (
        <EmptyState icon="plug" title="No servers to link" small>
          Your other servers need private links on their node too.
        </EmptyState>
      )}
    </RichDialog>
  );
}
