// Admin › Servers › Transfer: move one or more servers to another node (AdminServerList bulk action), as a Dialog with
// the Create-server node picker (`.pick-r` rows with free memory and disk), then the progress tray (D8: "Transferring 6
// servers to node1", a % per running server, the size when done). Routes [Verified: openapi 1.2.9]:
// POST /api/admin/nodes/{node}/servers/transfer on each source node {servers: {type: 'uuids'}, node_uuid,
// allocation_mode, transfer_backups, delete_source_backups, archive_format, compression_level, multiplex_channels},
// with the stock UI's defaults (tar_zstd, good_speed, 0 channels; calagopus-panel ServersTransferModal.tsx);
// progress from GET /api/admin/nodes/{node}/transfers (needs nodes.transfers; best effort) and the server itself
// (GET /api/admin/servers/{server}: is_transferring, node).
import { api, unwrap } from '@h0/core/api/client';
import type { AdminServer } from '@h0/core/api/types';
import { bytes } from '@h0/core/format';
import { Button, CheckField, Field, Input, RichDialog, Segmented, Select, toast } from '@h0/ds';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNodesLive } from './api';
import { NodeRow } from './CreateServer';
import { runInTray } from './Tray';

type Ports = 'preserve_ports' | 'random_all';

export interface TransferOptions {
  target: { uuid: string; name: string };
  ports: Ports;
  backups: boolean;
  deleteSource: boolean;
  /** how the files travel; defaults match the stock UI's */
  archive?: string;
  level?: string;
  channels?: number;
}

/** One request body per source node; servers already on the target are left out. */
export function transferBatches(servers: AdminServer[], o: TransferOptions) {
  const by = new Map<string, string[]>();
  for (const s of servers) {
    if (s.node.uuid === o.target.uuid) continue;
    by.set(s.node.uuid, [...(by.get(s.node.uuid) ?? []), s.uuid]);
  }
  return [...by].map(([source, uuids]) => ({
    source,
    body: {
      servers: { type: 'uuids', uuids },
      node_uuid: o.target.uuid,
      allocation_mode: o.ports,
      transfer_backups: o.backups,
      delete_source_backups: o.backups && o.deleteSource,
      archive_format: o.archive ?? 'tar_zstd',
      compression_level: o.level ?? 'good_speed',
      multiplex_channels: o.channels ?? 0,
    },
  }));
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Starts the transfers and follows each server in the tray until it lands on the target (or stops trying). */
export async function runTransfer(servers: AdminServer[], o: TransferOptions, pollMs = 3000) {
  const moving = servers.filter((s) => s.node.uuid !== o.target.uuid);
  const started = new Map<string, Promise<unknown>>();
  for (const b of transferBatches(moving, o))
    started.set(
      b.source,
      unwrap(
        api.POST('/api/admin/nodes/{node}/servers/transfer', {
          params: { path: { node: b.source } },
          body: b.body as never,
        } as never),
      ),
    );
  return runInTray(
    `Transferring ${moving.length} ${moving.length === 1 ? 'server' : 'servers'} to ${o.target.name}`,
    moving.map((s) => ({ id: s.uuid, name: s.name, s })),
    async ({ s }, report) => {
      await started.get(s.node.uuid);
      let total = 0;
      // a transfer of a big server takes a while; stop following after 6 hours
      for (let i = 0; i < (6 * 3600_000) / pollMs; i++) {
        await sleep(pollMs);
        const prog = await unwrap(
          api.GET('/api/admin/nodes/{node}/transfers', { params: { path: { node: s.node.uuid } } } as never),
        )
          .then(
            (r) =>
              (r as { transfers: Record<string, { network_bytes_processed: number; bytes_total: number }> })
                .transfers[s.uuid],
          )
          .catch(() => undefined);
        if (prog?.bytes_total) {
          total = prog.bytes_total;
          report(`${Math.min(99, Math.round((prog.network_bytes_processed / prog.bytes_total) * 100))} %`);
          continue;
        }
        const now = (await unwrap(
          api.GET('/api/admin/servers/{server}', { params: { path: { server: s.uuid } } } as never),
        )) as { server: AdminServer };
        if (now.server.is_transferring) continue;
        if (now.server.node.uuid === o.target.uuid) return total ? bytes(total, 1) : 'Moved';
        throw new Error('Stopped before it finished');
      }
      throw new Error('Still going; check the node');
    },
    4,
  );
}

export function TransferDialog({
  servers,
  open,
  onOpenChange,
  onStarted,
}: {
  servers: AdminServer[];
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onStarted?: () => void;
}) {
  const qc = useQueryClient();
  const live = useNodesLive().data ?? [];
  const sources = new Set(servers.map((s) => s.node.uuid));
  const targets = live.filter((n) => !(sources.size === 1 && sources.has(n.node.uuid)));
  const [target, setTarget] = useState<{ uuid: string; name: string } | null>(null);
  const [ports, setPorts] = useState<Ports>('preserve_ports');
  const [backups, setBackups] = useState(false);
  const [deleteSource, setDeleteSource] = useState(false);
  const [archive, setArchive] = useState('tar_zstd');
  const [level, setLevel] = useState('good_speed');
  const [channels, setChannels] = useState('0');
  const one = servers.length === 1 ? servers[0] : undefined;
  const stay = (node: string) => servers.filter((x) => x.node.uuid === node).map((x) => x.name);
  const start = () => {
    if (!target) return;
    const o = { target, ports, backups, deleteSource, archive, level, channels: Number(channels) || 0 };
    onOpenChange(false);
    setTarget(null);
    onStarted?.();
    void runTransfer(servers, o).then(async (failed) => {
      if (failed.length) toast({ title: `${failed.length} of ${servers.length} didn’t move`, tone: 'error' });
      await qc.invalidateQueries({ queryKey: ['admin'] });
    });
  };
  return (
    <RichDialog
      open={open}
      onOpenChange={onOpenChange}
      size="md"
      icon="out"
      title={one ? `Transfer ${one.name}` : `Transfer ${servers.length} servers`}
      description="The server’s files are copied to the new node. It can’t run while it moves."
      footer={
        <>
          <Button variant="outline" size="lg" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="primary" size="lg" disabled={!target} onClick={start}>
            {target ? `Transfer to ${target.name}` : 'Transfer'}
          </Button>
        </>
      }
    >
      <Field label="To node">
        {() => (
          <div className="lst" role="radiogroup" aria-label="To node">
            {targets.map((n, i) => (
              <NodeRow
                key={n.node.uuid}
                n={n}
                checked={target?.uuid === n.node.uuid}
                first={i === 0 && !target}
                onPick={() => setTarget({ uuid: n.node.uuid, name: n.node.name })}
              />
            ))}
          </div>
        )}
      </Field>
      {target && stay(target.uuid).length ? (
        <span className="hint">
          {stay(target.uuid).join(', ')} {stay(target.uuid).length === 1 ? 'is' : 'are'} already on{' '}
          {target.name} and
          {stay(target.uuid).length === 1 ? ' stays' : ' stay'} where{' '}
          {stay(target.uuid).length === 1 ? 'it is' : 'they are'}.
        </span>
      ) : null}
      <Field
        label="Ports"
        hint={
          ports === 'preserve_ports'
            ? 'Uses the same port numbers there when free, new ones otherwise.'
            : 'New random ports on the new node; players need the new address.'
        }
      >
        {() => (
          <Segmented
            label="Ports"
            value={ports}
            onChange={setPorts}
            options={[
              { value: 'preserve_ports', label: 'Keep port numbers' },
              { value: 'random_all', label: 'New ports' },
            ]}
          />
        )}
      </Field>
      <CheckField
        checked={backups}
        onChange={setBackups}
        title="Move backups too"
        description="Copies the servers’ backups to the new node as well. Slower."
      />
      {backups ? (
        <CheckField
          checked={deleteSource}
          onChange={setDeleteSource}
          title="Delete them from the old node"
          description="Once the transfer finishes."
        />
      ) : null}
      <div className="row2">
        <Field label="Packed as">
          {({ id }) => (
            <Select
              id={id}
              value={archive}
              onChange={setArchive}
              options={['tar_zstd', 'tar_gz', 'tar_lz4', 'tar_xz', 'tar', 'itaf_zstd', 'itaf'].map((x) => ({
                value: x,
                label: x.replace('_', '.'),
              }))}
            />
          )}
        </Field>
        <Field label="Compression">
          {({ id }) => (
            <Select
              id={id}
              value={level}
              onChange={setLevel}
              options={[
                { value: 'best_speed', label: 'Fastest' },
                { value: 'good_speed', label: 'Fast' },
                { value: 'good_compression', label: 'Smaller' },
                { value: 'best_compression', label: 'Smallest' },
              ]}
            />
          )}
        </Field>
      </div>
      <Field label="Parallel streams" hint="0 lets Wings choose; more can be faster between fast nodes.">
        {({ id }) => (
          <Input
            id={id}
            inputMode="numeric"
            value={channels}
            onChange={(e) => setChannels(e.target.value.replace(/\D/g, ''))}
          />
        )}
      </Field>
    </RichDialog>
  );
}
