// Admin › Mounts / Devices › "Nodes and eggs…": where a mount or device may be used, as a Dialog of two checkbox
// lists (AdminDialogs D3 picker rows with Checkbox). A server can only attach it when both its node and its egg allow
// it. Reads [Verified: openapi 1.2.9]: GET /api/admin/{mounts|devices}/{id}/nodes ({node_mounts|node_devices}: {node})
// and …/nest-eggs ({nest_egg_mounts|nest_egg_devices}: {nest, nest_egg}). Saves only the changes:
// POST /api/admin/nodes/{node}/{kind} {mount_uuid|device_uuid}, DELETE /api/admin/nodes/{node}/{kind}/{id}, and the
// same under /api/admin/nests/{nest}/eggs/{egg}/{kind}.
import { api, unwrap } from '@h0/core/api/client';
import { Button, Checkbox, RichDialog, Skeleton, toast } from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { all } from './api';

type Kind = 'mounts' | 'devices';
const ONE = { mounts: 'mount', devices: 'device' } as const;

/** Adds and removes between two sets of ids. */
export function diffSets(before: Set<string>, after: Set<string>) {
  return { add: [...after].filter((x) => !before.has(x)), remove: [...before].filter((x) => !after.has(x)) };
}

const call = (method: 'POST' | 'DELETE', url: string, body?: unknown) =>
  unwrap(
    method === 'POST' ? api.POST(url as never, { body } as never) : api.DELETE(url as never, {} as never),
  );

export function AllowDialog({
  kind,
  item,
  onOpenChange,
}: {
  kind: Kind;
  item: { uuid: string; name: string } | null;
  onOpenChange: (o: boolean) => void;
}) {
  const qc = useQueryClient();
  const one = ONE[kind];
  const open = !!item;
  const id = item?.uuid ?? '';
  const nodes = useQuery({
    queryKey: ['admin', 'nodes', 'plain'],
    enabled: open,
    queryFn: () => all<{ uuid: string; name: string }>('/api/admin/nodes', 'nodes'),
  });
  const eggs = useQuery({
    queryKey: ['admin', 'nests', 'eggs-flat'],
    enabled: open,
    queryFn: async () => {
      const nests = await all<{ uuid: string; name: string }>('/api/admin/nests', 'nests');
      const lists = await Promise.all(
        nests.map((n) =>
          all<{ uuid: string; name: string }>(`/api/admin/nests/${n.uuid}/eggs`, 'eggs').then((l) =>
            l.map((e) => ({ nest: n, egg: e })),
          ),
        ),
      );
      return lists.flat();
    },
  });
  const cur = useQuery({
    queryKey: ['admin', kind, id, 'allowed'],
    enabled: open,
    queryFn: async () => {
      const [n, e] = await Promise.all([
        all<{ node: { uuid: string } }>(`/api/admin/${kind}/${id}/nodes`, `node_${kind}`),
        all<{ nest_egg: { uuid: string } }>(`/api/admin/${kind}/${id}/nest-eggs`, `nest_egg_${kind}`),
      ]);
      return { nodes: new Set(n.map((x) => x.node.uuid)), eggs: new Set(e.map((x) => x.nest_egg.uuid)) };
    },
  });
  const [selN, setSelN] = useState<Set<string>>(new Set());
  const [selE, setSelE] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (cur.data) {
      setSelN(new Set(cur.data.nodes));
      setSelE(new Set(cur.data.eggs));
    }
  }, [cur.data]);
  const dn = cur.data ? diffSets(cur.data.nodes, selN) : { add: [], remove: [] };
  const de = cur.data ? diffSets(cur.data.eggs, selE) : { add: [], remove: [] };
  const changes = dn.add.length + dn.remove.length + de.add.length + de.remove.length;
  const nestOf = (egg: string) => eggs.data?.find((x) => x.egg.uuid === egg)?.nest.uuid ?? '';
  const toggle = (set: Set<string>, setter: (s: Set<string>) => void, v: string, on: boolean) => {
    const n = new Set(set);
    if (on) n.add(v);
    else n.delete(v);
    setter(n);
  };
  const save = async () => {
    setBusy(true);
    const body = { [`${one}_uuid`]: id };
    const jobs = [
      ...dn.add.map((n) => () => call('POST', `/api/admin/nodes/${n}/${kind}`, body)),
      ...dn.remove.map((n) => () => call('DELETE', `/api/admin/nodes/${n}/${kind}/${id}`)),
      ...de.add.map((e) => () => call('POST', `/api/admin/nests/${nestOf(e)}/eggs/${e}/${kind}`, body)),
      ...de.remove.map((e) => () => call('DELETE', `/api/admin/nests/${nestOf(e)}/eggs/${e}/${kind}/${id}`)),
    ];
    const res = await Promise.allSettled(jobs.map((j) => j()));
    const failed = res.filter((r) => r.status === 'rejected').length;
    setBusy(false);
    await qc.invalidateQueries({ queryKey: ['admin', kind, id, 'allowed'] });
    if (failed) toast({ title: `${failed} of ${jobs.length} changes didn’t save`, tone: 'error' });
    else {
      toast({ title: `${item?.name} updated`, tone: 'ok' });
      onOpenChange(false);
    }
  };
  const loading = cur.isPending || nodes.isPending || eggs.isPending;
  return (
    <RichDialog
      open={open}
      onOpenChange={onOpenChange}
      size="md"
      icon="panel"
      iconTone="neutral"
      title={`Where ${item?.name ?? ''} can be used`}
      description={`A server can attach this ${one} when both its node and its egg are ticked.`}
      footerStart={
        changes ? (
          <span className="hint">
            {changes} {changes === 1 ? 'change' : 'changes'}
          </span>
        ) : undefined
      }
      footer={
        <>
          <Button variant="outline" size="lg" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="primary" size="lg" busy={busy} disabled={!changes} onClick={() => void save()}>
            Save
          </Button>
        </>
      }
    >
      {loading ? (
        <Skeleton w="100%" h={160} />
      ) : (
        <div
          style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}
        >
          <div>
            <b style={{ display: 'block', marginBottom: 8 }}>Nodes</b>
            <div className="lst">
              {(nodes.data ?? []).map((n) => (
                // biome-ignore lint/a11y/noLabelWithoutControl: the control is the role=checkbox button inside
                <label className="pick-r" key={n.uuid}>
                  <Checkbox
                    label={`Allow on node ${n.name}`}
                    checked={selN.has(n.uuid)}
                    onChange={(on) => toggle(selN, setSelN, n.uuid, on)}
                  />
                  <div className="grow">
                    <b>{n.name}</b>
                  </div>
                </label>
              ))}
            </div>
          </div>
          <div>
            <b style={{ display: 'block', marginBottom: 8 }}>Eggs</b>
            <div className="lst" style={{ maxHeight: 320, overflow: 'auto' }}>
              {(eggs.data ?? []).map(({ nest, egg }) => (
                // biome-ignore lint/a11y/noLabelWithoutControl: the control is the role=checkbox button inside
                <label className="pick-r" key={egg.uuid}>
                  <Checkbox
                    label={`Allow for egg ${egg.name}`}
                    checked={selE.has(egg.uuid)}
                    onChange={(on) => toggle(selE, setSelE, egg.uuid, on)}
                  />
                  <div className="grow">
                    <b>{egg.name}</b>
                    <small>{nest.name}</small>
                  </div>
                </label>
              ))}
            </div>
          </div>
        </div>
      )}
    </RichDialog>
  );
}
