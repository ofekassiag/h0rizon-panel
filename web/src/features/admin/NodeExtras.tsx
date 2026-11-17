// Admin › Node: the Backups, Logs and Databases tabs, and the private network metrics. Routes [Verified: openapi
// 1.2.9]:
//  - Backups: GET /api/admin/nodes/{node}/backups (?detached), GET/DELETE …/backups/{backup}, GET …/download → {url},
//    POST …/restore {server_uuid, truncate_directory, restore_startup}, …/export {server_uuid, path, archive_format},
//    …/detach, …/reattach {server_uuid}, …/backups/{delete-failed,retry-failed-deletions}. Restores never wipe the
//    server's folder unless asked (CLAUDE.md rule 7: a multi-instance server keeps every instance in it).
//  - Logs: GET …/system/logs → {log_files}, GET …/system/logs/{file}?lines (text).
//  - Databases: GET/POST …/database-hosts {database_host_uuid}, DELETE …/database-hosts/{database_host}.
//  - Private network: GET …/tunnel/metrics {node, peers}, POST …/tunnel/rotate. Bandwidth: GET …/bandwidth.
import { api, unwrap } from '@h0/core/api/client';
import { bytes } from '@h0/core/format';
import { canAdmin } from '@h0/core/permissions';
import { ago } from '@h0/core/time';
import {
  Alert,
  Button,
  ConfirmDialog,
  EmptyState,
  Field,
  Icon,
  IconButton,
  Input,
  Menu,
  RichDialog,
  Select,
  Skeleton,
  SwitchRow,
  ToggleGroup,
  toast,
} from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { all, useAdminServers } from './api';

type Node = { uuid: string; name: string };
const np = (n: string) => ({ params: { path: { node: n } } });
const bp = (n: string, b: string) => ({ params: { path: { node: n, backup: b } } });

interface NodeBackup {
  uuid: string;
  name: string;
  kind: 'server' | 'database_instance';
  server?: { uuid: string; name: string } | null;
  is_successful: boolean;
  is_locked: boolean;
  is_browsable: boolean;
  bytes: number;
  files: number;
  deletion_status?: 'deleting' | 'failed' | null;
  completed?: string | null;
  created: string;
}

export function NodeBackups({ node }: { node: Node }) {
  const qc = useQueryClient();
  const may = canAdmin('nodes.backups');
  const [detached, setDetached] = useState<'all' | 'detached'>('all');
  const key = ['admin', 'node', node.uuid, 'backups', detached];
  const q = useQuery({
    queryKey: key,
    queryFn: () =>
      unwrap(
        api.GET('/api/admin/nodes/{node}/backups', {
          params: {
            path: { node: node.uuid },
            query: { page: 1, per_page: 100, ...(detached === 'detached' ? { detached: true } : {}) },
          },
        } as never),
      ).then(
        (d) =>
          d as unknown as {
            backups: { total: number; data: NodeBackup[] };
            failed: number;
            failed_deletions: number;
          },
      ),
  });
  const servers = useAdminServers().data ?? [];
  const [act, setAct] = useState<{
    kind: 'restore' | 'export' | 'reattach' | 'detach' | 'delete';
    b: NodeBackup;
  } | null>(null);
  const [server, setServer] = useState('');
  const [truncate, setTruncate] = useState(false);
  const [startup, setStartup] = useState(false);
  const [path, setPath] = useState('/');
  const [fmt, setFmt] = useState('tar_gz');
  const [busy, setBusy] = useState(false);
  const run = async (f: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await f();
      toast({ title: ok, tone: 'ok' });
      setAct(null);
      await qc.invalidateQueries({ queryKey: ['admin', 'node', node.uuid, 'backups'] });
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const open = (kind: NonNullable<typeof act>['kind'], b: NodeBackup) => {
    setServer(b.server?.uuid ?? '');
    setTruncate(false);
    setStartup(false);
    setPath('/');
    setAct({ kind, b });
  };
  const download = async (b: NodeBackup) => {
    try {
      const r = (await unwrap(
        api.GET('/api/admin/nodes/{node}/backups/{backup}/download', bp(node.uuid, b.uuid) as never),
      )) as {
        url: string;
      };
      window.open(r.url, '_blank', 'noopener');
    } catch (e) {
      toast({ title: 'Couldn’t get a download link', description: (e as Error).message, tone: 'error' });
    }
  };
  const list = q.data?.backups.data ?? [];
  const srvOptions = servers
    .filter((s) => s.node.uuid === node.uuid)
    .map((s) => ({ value: s.uuid, label: s.name }));
  return (
    <>
      <div className="atool">
        <ToggleGroup
          label="Which backups"
          outline
          value={detached}
          onChange={(v) => setDetached(v as typeof detached)}
          options={[
            { value: 'all', label: 'All' },
            { value: 'detached', label: 'Without a server' },
          ]}
        />
      </div>
      <div
        className="acard atb"
        style={{ ['--cols' as string]: '28px minmax(0,1.4fr) minmax(0,1fr) 110px 100px 120px 44px' }}
      >
        <div className="r h">
          <span />
          <span>Backup</span>
          <span>Server</span>
          <span className="x">State</span>
          <span className="x">Size</span>
          <span className="x">Made</span>
          <span />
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
            const st = b.deletion_status
              ? { dot: 'error', label: b.deletion_status === 'failed' ? 'Delete failed' : 'Deleting' }
              : !b.completed
                ? { dot: 'starting', label: 'Running' }
                : b.is_successful
                  ? { dot: 'running', label: 'Done' }
                  : { dot: 'error', label: 'Failed' };
            const done = !!b.completed && b.is_successful;
            return (
              <div className="r" key={b.uuid}>
                <span className="tile h0-tile28" style={{ background: 'var(--w2)' }}>
                  <Icon name="archive" size={14} />
                </span>
                <span className="nm">
                  <b>{b.name}</b>
                  <small>
                    {b.kind === 'database_instance' ? 'Database' : 'Server files'}
                    {b.is_locked ? ' · locked' : ''}
                  </small>
                </span>
                <span>
                  {b.server ? (
                    <Link className="lnk" to="/manage/servers/$id" params={{ id: b.server.uuid }}>
                      {b.server.name}
                    </Link>
                  ) : (
                    <span className="mute">None</span>
                  )}
                </span>
                <span className="x">
                  <span className="chip">
                    <span className={`dot ${st.dot}`} />
                    {st.label}
                  </span>
                </span>
                <span className="x">{done ? bytes(b.bytes, 1) : '—'}</span>
                <span className="x">{ago(b.created)}</span>
                <span className="acts">
                  {may ? (
                    <Menu
                      trigger={<IconButton icon="dots" label={`Actions for ${b.name}`} />}
                      items={[
                        ...(done
                          ? [
                              {
                                label: 'Download',
                                icon: 'download' as const,
                                onSelect: () => void download(b),
                              },
                              ...(b.kind === 'server'
                                ? [
                                    {
                                      label: 'Restore to a server…',
                                      icon: 'refresh' as const,
                                      onSelect: () => open('restore', b),
                                    },
                                    {
                                      label: 'Unpack into a server…',
                                      icon: 'folder' as const,
                                      onSelect: () => open('export', b),
                                    },
                                  ]
                                : []),
                            ]
                          : []),
                        b.server
                          ? {
                              label: 'Detach from its server…',
                              icon: 'x' as const,
                              onSelect: () => open('detach', b),
                            }
                          : {
                              label: 'Attach to a server…',
                              icon: 'plug' as const,
                              onSelect: () => open('reattach', b),
                            },
                        { kind: 'separator' as const },
                        {
                          label: 'Delete…',
                          icon: 'trash' as const,
                          danger: true,
                          disabled: b.is_locked,
                          onSelect: () => open('delete', b),
                        },
                      ]}
                    />
                  ) : null}
                </span>
              </div>
            );
          })
        ) : (
          <EmptyState
            icon="archive"
            title={detached === 'detached' ? 'No backups without a server' : 'No backups on this node'}
          />
        )}
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 12, alignItems: 'center' }}>
        <span className="hint grow">
          {q.data?.failed ? `${q.data.failed} failed` : 'None failed'}
          {q.data?.failed_deletions ? ` · ${q.data.failed_deletions} couldn’t be deleted` : ''}
        </span>
        {may && q.data?.failed ? (
          <Button
            variant="outline"
            size="sm"
            busy={busy}
            onClick={() =>
              void run(
                () =>
                  unwrap(api.POST('/api/admin/nodes/{node}/backups/delete-failed', np(node.uuid) as never)),
                'Failed backups deleted',
              )
            }
          >
            Delete failed backups
          </Button>
        ) : null}
        {may && q.data?.failed_deletions ? (
          <Button
            variant="outline"
            size="sm"
            busy={busy}
            onClick={() =>
              void run(
                () =>
                  unwrap(
                    api.POST(
                      '/api/admin/nodes/{node}/backups/retry-failed-deletions',
                      np(node.uuid) as never,
                    ),
                  ),
                'Deleting them again',
              )
            }
          >
            Retry deletions
          </Button>
        ) : null}
      </div>
      <RichDialog
        open={act?.kind === 'restore' || act?.kind === 'export' || act?.kind === 'reattach'}
        onOpenChange={(o) => !o && setAct(null)}
        size="sm"
        icon={act?.kind === 'export' ? 'folder' : act?.kind === 'reattach' ? 'plug' : 'refresh'}
        iconTone={act?.kind === 'restore' ? 'warn' : 'neutral'}
        title={
          act?.kind === 'restore'
            ? `Restore ${act.b.name}`
            : act?.kind === 'export'
              ? `Unpack ${act?.b.name} into a server`
              : `Attach ${act?.b.name ?? ''} to a server`
        }
        description={
          act?.kind === 'restore'
            ? 'The server’s files are replaced by the backup’s. It stops while this runs.'
            : act?.kind === 'export'
              ? 'Writes the backup as one archive file into the server’s files, without touching the rest.'
              : 'The backup shows under that server again.'
        }
        footer={
          <>
            <Button variant="outline" size="lg" onClick={() => setAct(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="lg"
              busy={busy}
              disabled={!server || (act?.kind === 'export' && !path.trim())}
              onClick={() => {
                if (!act) return;
                const p = bp(node.uuid, act.b.uuid);
                if (act.kind === 'restore')
                  void run(
                    () =>
                      unwrap(
                        api.POST('/api/admin/nodes/{node}/backups/{backup}/restore', {
                          ...p,
                          body: {
                            server_uuid: server,
                            truncate_directory: truncate,
                            restore_startup: startup,
                          },
                        } as never),
                      ),
                    'Restore started',
                  );
                else if (act.kind === 'export')
                  void run(
                    () =>
                      unwrap(
                        api.POST('/api/admin/nodes/{node}/backups/{backup}/export', {
                          ...p,
                          body: { server_uuid: server, path: path.trim(), archive_format: fmt },
                        } as never),
                      ),
                    'Unpacking into the server',
                  );
                else
                  void run(
                    () =>
                      unwrap(
                        api.POST('/api/admin/nodes/{node}/backups/{backup}/reattach', {
                          ...p,
                          body: { server_uuid: server },
                        } as never),
                      ),
                    'Attached',
                  );
              }}
            >
              {act?.kind === 'restore' ? 'Restore' : act?.kind === 'export' ? 'Unpack' : 'Attach'}
            </Button>
          </>
        }
      >
        <Field label="Server" hint={srvOptions.length ? undefined : 'No server on this node.'}>
          {({ id }) => <Select id={id} value={server} onChange={setServer} options={srvOptions} />}
        </Field>
        {act?.kind === 'restore' ? (
          <>
            <SwitchRow
              title="Delete the server’s files first"
              description="Off keeps files the backup doesn’t have. Leave off for H0rizon servers: their folder holds every instance."
              checked={truncate}
              onChange={setTruncate}
            />
            <SwitchRow
              title="Restore the startup settings too"
              description="The startup command and variables saved with the backup."
              checked={startup}
              onChange={setStartup}
            />
            {truncate ? (
              <Alert tone="warn" icon="help" title="Everything else in the server’s folder is deleted">
                On a multi-instance server that includes every other instance.
              </Alert>
            ) : null}
          </>
        ) : act?.kind === 'export' ? (
          <div className="row2">
            <Field label="Folder in the server">
              {({ id }) => <Input id={id} mono value={path} onChange={(e) => setPath(e.target.value)} />}
            </Field>
            <Field label="Archive">
              {({ id }) => (
                <Select
                  id={id}
                  value={fmt}
                  onChange={setFmt}
                  options={['tar_gz', 'tar_zstd', 'tar_xz', 'tar', 'zip'].map((x) => ({
                    value: x,
                    label: x.replace('_', '.'),
                  }))}
                />
              )}
            </Field>
          </div>
        ) : null}
      </RichDialog>
      <ConfirmDialog
        open={act?.kind === 'detach' || act?.kind === 'delete'}
        onOpenChange={(o) => !o && setAct(null)}
        tone={act?.kind === 'delete' ? 'bad' : 'warn'}
        title={act?.kind === 'delete' ? `Delete ${act.b.name}?` : `Detach ${act?.b.name ?? ''}?`}
        description={
          act?.kind === 'delete'
            ? 'It is removed from storage for good.'
            : 'It stays in storage but no longer shows under its server, and doesn’t count toward its limit.'
        }
        confirmLabel={act?.kind === 'delete' ? 'Delete backup' : 'Detach'}
        busy={busy}
        onConfirm={() => {
          if (!act) return;
          const p = bp(node.uuid, act.b.uuid);
          if (act.kind === 'delete')
            void run(
              () => unwrap(api.DELETE('/api/admin/nodes/{node}/backups/{backup}', p as never)),
              'Backup deleted',
            );
          else
            void run(
              () => unwrap(api.POST('/api/admin/nodes/{node}/backups/{backup}/detach', p as never)),
              'Detached',
            );
        }}
      />
    </>
  );
}

export function NodeLogs({ node, online }: { node: Node; online: boolean }) {
  const files = useQuery({
    queryKey: ['admin', 'node', node.uuid, 'logs'],
    enabled: online,
    retry: false,
    queryFn: () =>
      unwrap(api.GET('/api/admin/nodes/{node}/system/logs', np(node.uuid) as never)).then(
        (d) =>
          (
            d as {
              log_files: { name: string; size: number; last_modified: string; compression_type: string }[];
            }
          ).log_files,
      ),
  });
  const [file, setFile] = useState<string | null>(null);
  const [lines, setLines] = useState('500');
  const cur = file ?? files.data?.[0]?.name ?? null;
  const text = useQuery({
    queryKey: ['admin', 'node', node.uuid, 'log', cur, lines],
    enabled: !!cur,
    retry: false,
    queryFn: () =>
      unwrap(
        api.GET('/api/admin/nodes/{node}/system/logs/{file}', {
          params: { path: { node: node.uuid, file: cur ?? '' }, query: { lines: Number(lines) || 500 } },
          parseAs: 'text',
        } as never),
      ) as Promise<string>,
  });
  if (!online)
    return (
      <div className="acard">
        <div className="erow" style={{ padding: 16 }}>
          <b>The node isn’t answering</b>
          Its logs are read from Wings itself.
        </div>
      </div>
    );
  return (
    <div className="acard">
      <div className="acard-h">
        <div className="grow">
          <h3>Wings logs</h3>
          <small>The daemon’s own log files on {node.name}.</small>
        </div>
        {files.data?.length ? (
          <>
            <Select
              inline
              label="Log file"
              value={cur ?? ''}
              onChange={setFile}
              options={files.data.map((f) => ({ value: f.name, label: `${f.name} · ${bytes(f.size, 0)}` }))}
            />
            <Select
              inline
              label="Lines"
              value={lines}
              onChange={setLines}
              options={['200', '500', '2000', '10000'].map((x) => ({ value: x, label: `Last ${x}` }))}
            />
            <IconButton icon="refresh" label="Reload" onClick={() => void text.refetch()} />
          </>
        ) : null}
      </div>
      {files.isPending ? (
        <Skeleton w="100%" h={200} />
      ) : files.isError ? (
        <div className="erow" style={{ padding: 16 }}>
          <b>Logs aren’t available</b>
          {(files.error as Error).message}
        </div>
      ) : !files.data.length ? (
        <EmptyState icon="list" title="No log files" />
      ) : (
        <div style={{ padding: '0 16px 16px' }}>
          <div className="cbk">
            <div className="cbk-h">
              <span className="t">{cur}</span>
              <IconButton
                icon="copy"
                label="Copy the log"
                onClick={() =>
                  void navigator.clipboard
                    ?.writeText(text.data ?? '')
                    .then(() => toast({ title: 'Copied', tone: 'ok' }))
                    .catch(() => toast({ title: 'Couldn’t copy it', tone: 'error' }))
                }
              />
            </div>
            {text.isPending ? (
              <Skeleton w="100%" h={200} />
            ) : text.isError ? (
              <div className="erow" style={{ padding: 16 }}>
                <b>Couldn’t read it</b>
                {(text.error as Error).message}
              </div>
            ) : (
              <pre style={{ maxHeight: 520 }}>
                <code>
                  {(text.data ?? '').split('\n').map((l, i) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: log lines have no id
                    <span className="cl" key={i}>
                      {l || ' '}
                    </span>
                  ))}
                </code>
              </pre>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function NodeDatabases({ node }: { node: Node }) {
  const qc = useQueryClient();
  const may = canAdmin('nodes.update');
  const key = ['admin', 'node', node.uuid, 'database-hosts'];
  const q = useQuery({
    queryKey: key,
    queryFn: () =>
      all<{ database_host: { uuid: string; name: string; host?: string; type?: string } }>(
        `/api/admin/nodes/${node.uuid}/database-hosts`,
        'database_hosts',
      ),
  });
  const allHosts = useQuery({
    queryKey: ['admin', 'database-hosts', 'plain'],
    queryFn: () => all<{ uuid: string; name: string }>('/api/admin/database-hosts', 'database_hosts'),
  });
  const [add, setAdd] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (f: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await f();
      toast({ title: ok, tone: 'ok' });
      setAdd('');
      await qc.invalidateQueries({ queryKey: key });
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const linked = new Set((q.data ?? []).map((x) => x.database_host.uuid));
  const free = (allHosts.data ?? []).filter((h) => !linked.has(h.uuid));
  return (
    <div className="acard">
      <div className="acard-h">
        <div className="grow">
          <h3>Database hosts</h3>
          <small>
            Servers on {node.name} make their databases on these. None: they use their location’s hosts.
          </small>
        </div>
      </div>
      {q.isPending ? (
        <Skeleton w="100%" h={60} />
      ) : q.isError ? (
        <div className="erow" style={{ padding: 16 }}>
          <b>Database hosts aren’t available</b>
          {(q.error as Error).message}
        </div>
      ) : (
        <>
          {q.data.map(({ database_host: h }) => (
            <div className="frow" key={h.uuid}>
              <div className="fl2">
                <b>{h.name}</b>
                {h.type ? <small>{h.type}</small> : null}
              </div>
              {may ? (
                <div className="ctl">
                  <IconButton
                    icon="trash"
                    label={`Remove ${h.name} from ${node.name}`}
                    onClick={() =>
                      void run(
                        () =>
                          unwrap(
                            api.DELETE('/api/admin/nodes/{node}/database-hosts/{database_host}', {
                              params: { path: { node: node.uuid, database_host: h.uuid } },
                            } as never),
                          ),
                        `${h.name} removed`,
                      )
                    }
                  />
                </div>
              ) : null}
            </div>
          ))}
          {!q.data.length ? <EmptyState icon="list" title="None for this node" /> : null}
          {may && free.length ? (
            <div className="frow">
              <div className="fl2">
                <b>Add a host</b>
              </div>
              <div className="ctl">
                <Select
                  label="Database host to add"
                  value={add}
                  placeholder="Choose…"
                  onChange={setAdd}
                  width={220}
                  options={free.map((h) => ({ value: h.uuid, label: h.name }))}
                />
                <Button
                  variant="outline"
                  size="sm"
                  busy={busy}
                  disabled={!add}
                  onClick={() =>
                    void run(
                      () =>
                        unwrap(
                          api.POST('/api/admin/nodes/{node}/database-hosts', {
                            ...np(node.uuid),
                            body: { database_host_uuid: add },
                          } as never),
                        ),
                      'Host added',
                    )
                  }
                >
                  Add
                </Button>
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

interface Peer {
  uuid: string;
  name: string;
  role: string;
  remote_addr: string;
  established_secs: number;
  path: { rtt_ms: number; lost_packets: number };
  flows?: number | { open?: number };
}
const dur = (s: number) =>
  s >= 86400
    ? `${Math.floor(s / 86400)} d`
    : s >= 3600
      ? `${Math.floor(s / 3600)} h`
      : `${Math.floor(s / 60)} min`;

/** Live peer metrics and certificate rotation for the private network card. */
export function TunnelMetrics({ node }: { node: Node }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['admin', 'node', node.uuid, 'tunnel-metrics'],
    retry: false,
    refetchInterval: 30_000,
    queryFn: () =>
      unwrap(api.GET('/api/admin/nodes/{node}/tunnel/metrics', np(node.uuid) as never)).then(
        (d) =>
          d as { node: { uptime_secs: number; peers_connected: number; local_drops: number }; peers: Peer[] },
      ),
  });
  const [rot, setRot] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <>
      {q.data ? (
        <>
          <div className="frow">
            <div className="fl2">
              <b>Connected peers</b>
              <small>
                Up {dur(q.data.node.uptime_secs)} · {q.data.node.local_drops} dropped packets
              </small>
            </div>
            <div className="ctl">{q.data.node.peers_connected}</div>
          </div>
          {q.data.peers.map((p) => (
            <div className="frow" key={p.uuid}>
              <div className="fl2">
                <b>{p.name}</b>
                <small className="mono">
                  {p.remote_addr} · {p.role}
                </small>
              </div>
              <div className="ctl mute" style={{ fontSize: 12.5 }}>
                {p.path.rtt_ms.toFixed(1)} ms · {p.path.lost_packets} lost · {dur(p.established_secs)}
              </div>
            </div>
          ))}
        </>
      ) : null}
      {canAdmin('nodes.tunnel') ? (
        <div className="frow">
          <div className="fl2">
            <b>Certificate</b>
            <small>Make a new one if the old one may have leaked; the other nodes are told at once.</small>
          </div>
          <div className="ctl">
            <Button variant="outline" size="sm" onClick={() => setRot(true)}>
              Rotate…
            </Button>
          </div>
        </div>
      ) : null}
      <ConfirmDialog
        open={rot}
        onOpenChange={setRot}
        tone="warn"
        icon="key"
        title={`Rotate ${node.name}’s certificate?`}
        description="Its private connections drop for a moment while peers reconnect."
        confirmLabel="Rotate"
        busy={busy}
        onConfirm={async () => {
          setBusy(true);
          try {
            await unwrap(api.POST('/api/admin/nodes/{node}/tunnel/rotate', np(node.uuid) as never));
            toast({ title: 'Certificate rotated', tone: 'ok' });
            setRot(false);
            await qc.invalidateQueries({ queryKey: ['admin', 'node', node.uuid] });
          } catch (e) {
            toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'error' });
          } finally {
            setBusy(false);
          }
        }}
      />
    </>
  );
}

/** "Bandwidth accounting: on / not ready (why)" for the node overview. */
export function useBandwidth(node: string, enabled: boolean) {
  return useQuery({
    queryKey: ['admin', 'node', node, 'bandwidth'],
    enabled,
    retry: false,
    queryFn: () =>
      unwrap(api.GET('/api/admin/nodes/{node}/bandwidth', np(node) as never)).then(
        (d) => d as { enabled: boolean; ready: boolean; reason?: string | null },
      ),
  });
}

/** What servers were given on each node (GET /api/admin/nodes/capacities → {allocated: {node: {servers, cpu,
 *  memory, memory_overhead, disk}}}, memory and disk in MiB) [Verified: openapi 1.2.9]. */
export function useCapacities() {
  return useQuery({
    queryKey: ['admin', 'nodes', 'capacities'],
    staleTime: 60_000,
    retry: false,
    queryFn: () =>
      unwrap(api.GET('/api/admin/nodes/capacities' as never, {} as never)).then(
        (d) =>
          (
            d as {
              allocated: Record<
                string,
                { servers: number; cpu: number; memory: number; memory_overhead: number; disk: number }
              >;
            }
          ).allocated,
      ),
  });
}
