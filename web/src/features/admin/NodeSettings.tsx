// Admin › Node › Settings tab (T3 inside the T2 node page: `.acard` cards of `.frow` rows and the `.savebar`). Edits
// the node's own fields with one PATCH of what changed [Verified: openapi 1.2.9 PATCH /api/admin/nodes/{node}], and
// shows the Wings version with Upgrade [GET/POST /api/admin/nodes/{node}/upgrade, UpgradeStatus]. Wings' own
// config.yml is the Configuration tab (NodeConfig.tsx). The private network (tunnel) card is PrivateNetworkCard below.
import { api, unwrap } from '@h0/core/api/client';
import type { AdminNode } from '@h0/core/api/types';
import { canAdmin } from '@h0/core/permissions';
import { Alert, Button, ConfirmDialog, Input, Select, Skeleton, Switch, toast } from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { adminKey, all } from './api';
import { badNodeUrl } from './NodeConnect';
import { TunnelMetrics } from './NodeExtras';

type N = AdminNode & {
  description?: string | null;
  public_url?: string | null;
  sftp_host?: string | null;
  sftp_port?: number;
  deployment_enabled?: boolean;
  backup_configuration?: { uuid: string; name: string } | null;
};
interface Upgrade {
  current_version: string;
  latest_version?: string | null;
  update_available: boolean;
  upgradable: boolean;
}

const gib = (mib: number | undefined) => (mib ? String(Math.round((mib / 1024) * 10) / 10) : '');

/** The fields a form holds, as the PATCH body expects them (MiB for memory and disk). */
export function nodeForm(n: N) {
  return {
    name: n.name,
    description: n.description ?? '',
    location_uuid: n.location?.uuid ?? '',
    backup_configuration_uuid: n.backup_configuration?.uuid ?? '',
    url: n.url ?? '',
    public_url: n.public_url ?? '',
    sftp_host: n.sftp_host ?? '',
    sftp_port: String(n.sftp_port ?? 2022),
    memory: gib(n.memory),
    disk: gib(n.disk),
    deployment_enabled: n.deployment_enabled !== false,
  };
}
type Form = ReturnType<typeof nodeForm>;

/** Only what changed, typed for the PATCH; empty optional text becomes null. */
export function nodePatch(saved: Form, d: Form): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(d) as (keyof Form)[]) {
    const a = d[k];
    const b = saved[k];
    if (a === b || (typeof a === 'string' && typeof b === 'string' && a.trim() === b.trim())) continue;
    const v = d[k];
    if (k === 'memory' || k === 'disk') out[k] = Math.round(Number(v) * 1024);
    else if (k === 'sftp_port') out[k] = Number(v) || 2022;
    else if (
      typeof v === 'string' &&
      ['description', 'public_url', 'sftp_host', 'backup_configuration_uuid'].includes(k)
    )
      out[k] = v.trim() || null;
    else out[k] = typeof v === 'string' ? v.trim() : v;
  }
  return out;
}

function Row({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="frow">
      <div className="fl2">
        <b>{label}</b>
        {hint ? <small>{hint}</small> : null}
      </div>
      <div className="ctl">{children}</div>
    </div>
  );
}

export function NodeSettings({ node, online }: { node: N; online: boolean }) {
  const qc = useQueryClient();
  const ro = !canAdmin('nodes.update');
  const saved = nodeForm(node);
  const [d, setD] = useState<Form>(saved);
  const [busy, setBusy] = useState(false);
  const [up, setUp] = useState(false);
  const locs = useQuery({
    queryKey: ['admin', 'locations'],
    queryFn: () => all<{ uuid: string; name: string }>('/api/admin/locations', 'locations'),
  });
  const targets = useQuery({
    queryKey: ['admin', 'backup-configurations'],
    queryFn: () =>
      all<{ uuid: string; name: string }>('/api/admin/backup-configurations', 'backup_configurations'),
    retry: false,
  });
  const upgrade = useQuery({
    queryKey: ['admin', 'node', node.uuid, 'upgrade'],
    enabled: online,
    queryFn: () =>
      unwrap(
        api.GET('/api/admin/nodes/{node}/upgrade', { params: { path: { node: node.uuid } } } as never),
      ).then((r) => r as unknown as Upgrade),
    retry: false,
    staleTime: 5 * 60_000,
  });
  const patch = nodePatch(saved, d);
  const changed = Object.keys(patch).length;
  const urlErr = d.url && badNodeUrl(d.url.trim());
  const pubErr = d.public_url && badNodeUrl(d.public_url.trim());
  const set = (p: Partial<Form>) => setD({ ...d, ...p });
  const save = async () => {
    setBusy(true);
    try {
      await unwrap(
        api.PATCH('/api/admin/nodes/{node}', { params: { path: { node: node.uuid } }, body: patch as never }),
      );
      toast({ title: `${d.name.trim() || node.name} saved`, tone: 'ok' });
      await qc.invalidateQueries({ queryKey: adminKey.nodes });
    } catch (e) {
      toast({ title: 'Couldn’t save the node', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const runUpgrade = async () => {
    setBusy(true);
    try {
      const r = (await unwrap(
        api.POST('/api/admin/nodes/{node}/upgrade', {
          params: { path: { node: node.uuid } },
          body: upgrade.data?.latest_version ? { version: upgrade.data.latest_version } : {},
        } as never),
      )) as { applied: boolean; version?: string | null };
      toast({
        title: r.applied
          ? `Wings is upgrading to ${r.version ?? 'the latest version'}`
          : 'Wings is already up to date',
        description: r.applied ? 'It restarts on its own in a moment.' : undefined,
        tone: 'ok',
      });
      setUp(false);
      await qc.invalidateQueries({ queryKey: ['admin', 'node', node.uuid] });
    } catch (e) {
      toast({ title: 'The upgrade didn’t start', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const text = (k: keyof Form, label: string, hint?: string, mono?: boolean, err?: string | null | false) => (
    <Row label={label} hint={err || hint}>
      <Input
        aria-label={label}
        mono={mono}
        disabled={ro}
        aria-invalid={!!err || undefined}
        value={String(d[k])}
        onChange={(e) => set({ [k]: e.target.value } as Partial<Form>)}
      />
    </Row>
  );
  const u = upgrade.data;
  return (
    <>
      <div className="aset solo">
        <div className="acol">
          <div className="acard">
            <div className="acard-h">
              <div className="grow">
                <h3>Node</h3>
                <small>Its name and where it is.</small>
              </div>
            </div>
            {text('name', 'Name')}
            {text('description', 'Description', 'Optional.')}
            <Row label="Location">
              <Select
                label="Location"
                disabled={ro}
                value={d.location_uuid}
                onChange={(location_uuid) => set({ location_uuid })}
                options={(locs.data ?? [{ uuid: d.location_uuid, name: node.location?.name ?? '' }]).map(
                  (l) => ({
                    value: l.uuid,
                    label: l.name,
                  }),
                )}
              />
            </Row>
            <Row label="Backups go to" hint="Empty: the location’s or the panel’s target.">
              <Select
                label="Backups go to"
                disabled={ro}
                value={d.backup_configuration_uuid || 'none'}
                onChange={(v) => set({ backup_configuration_uuid: v === 'none' ? '' : v })}
                options={[
                  { value: 'none', label: 'Inherit' },
                  ...(targets.data ?? []).map((t) => ({ value: t.uuid, label: t.name })),
                  // the saved target, even if the list didn't load (or doesn't include it)
                  ...(node.backup_configuration &&
                  !targets.data?.some((t) => t.uuid === node.backup_configuration?.uuid)
                    ? [{ value: node.backup_configuration.uuid, label: node.backup_configuration.name }]
                    : []),
                ]}
              />
            </Row>
            <Row label="Takes new servers" hint="Off: existing servers keep running, new ones go elsewhere.">
              <Switch
                label="Takes new servers"
                checked={d.deployment_enabled}
                disabled={ro}
                onChange={(deployment_enabled) => set({ deployment_enabled })}
              />
            </Row>
          </div>
          <div className="acard">
            <div className="acard-h">
              <div className="grow">
                <h3>Connection</h3>
                <small>How the panel and people reach Wings.</small>
              </div>
            </div>
            {text('url', 'Wings address', 'How the panel reaches Wings, with the port.', true, urlErr)}
            {text('public_url', 'Public address', 'Optional: what browsers use, if different.', true, pubErr)}
            {text('sftp_host', 'SFTP host', 'Optional: shown to owners; the Wings host if empty.', true)}
            <Row label="SFTP port">
              <Input
                aria-label="SFTP port"
                mono
                inputMode="numeric"
                disabled={ro}
                value={d.sftp_port}
                onChange={(e) => set({ sftp_port: e.target.value.replace(/\D/g, '') })}
              />
            </Row>
          </div>
          <div className="acard">
            <div className="acard-h">
              <div className="grow">
                <h3>Capacity</h3>
                <small>What the panel may hand out on this node, in GiB.</small>
              </div>
            </div>
            <Row label="Memory">
              <Input
                aria-label="Memory in GiB"
                inputMode="decimal"
                disabled={ro}
                value={d.memory}
                onChange={(e) => set({ memory: e.target.value.replace(/[^\d.]/g, '') })}
              />
            </Row>
            <Row label="Disk">
              <Input
                aria-label="Disk in GiB"
                inputMode="decimal"
                disabled={ro}
                value={d.disk}
                onChange={(e) => set({ disk: e.target.value.replace(/[^\d.]/g, '') })}
              />
            </Row>
          </div>
          <PrivateNetworkCard node={node} online={online} />
          <div className="acard">
            <div className="acard-h">
              <div className="grow">
                <h3>Wings</h3>
                <small>The program that runs servers on this machine.</small>
              </div>
            </div>
            <Row
              label="Version"
              hint={
                !online
                  ? 'Wings isn’t answering, so its version is unknown.'
                  : u?.update_available
                    ? `${u.latest_version ?? 'A newer version'} is out.`
                    : u
                      ? 'Up to date.'
                      : undefined
              }
            >
              {online && upgrade.isPending ? (
                <Skeleton w={120} h={20} />
              ) : (
                <>
                  <span className="mono">{u?.current_version ?? '—'}</span>
                  {u?.update_available && u.upgradable && canAdmin('nodes.update') ? (
                    <Button variant="outline" size="sm" icon="up" onClick={() => setUp(true)}>
                      Upgrade
                    </Button>
                  ) : null}
                </>
              )}
            </Row>
          </div>
        </div>
      </div>
      {changed ? (
        <div className="savebar" role="region" aria-label="Unsaved changes">
          <span className="grow">
            <span className="dot" />
            Unsaved changes · {changed} {changed === 1 ? 'field' : 'fields'}
          </span>
          <Button variant="ghost" onClick={() => setD(saved)} disabled={busy}>
            Discard
          </Button>
          <Button
            variant="primary"
            busy={busy}
            disabled={
              !d.name.trim() ||
              !!urlErr ||
              !!pubErr ||
              ('memory' in patch && !Number(d.memory)) ||
              ('disk' in patch && !Number(d.disk))
            }
            onClick={() => void save()}
          >
            Save
          </Button>
        </div>
      ) : null}
      <ConfirmDialog
        open={up}
        onOpenChange={setUp}
        icon="up"
        title={`Upgrade Wings on ${node.name}?`}
        description={`From ${u?.current_version ?? '?'} to ${u?.latest_version ?? 'the latest version'}. Wings restarts, so consoles and file access pause for a moment.`}
        confirmLabel="Upgrade"
        busy={busy}
        onConfirm={() => void runUpgrade()}
      />
    </>
  );
}

interface TunnelRes {
  tunnel?: { host: string; port: number; cert_sha256?: string | null } | null;
  status?: { supported: boolean; connected: boolean; epoch?: number | null } | null;
}

/** The node's private network (Calagopus' encrypted node-to-node tunnel): its state, and the host and UDP port other
 *  nodes reach it on. [Verified: openapi 1.2.9 GET/POST/PATCH/DELETE /api/admin/nodes/{node}/tunnel
 *  (AdminNodeTunnel {host, port, cert_sha256}, TundraStatus {supported, connected, epoch}); wording from the stock
 *  UI's "Node Private Network" page.] */
export function PrivateNetworkCard({
  node,
  online,
}: {
  node: { uuid: string; name: string };
  online: boolean;
}) {
  const qc = useQueryClient();
  const ro = !canAdmin('nodes.update');
  const key = ['admin', 'node', node.uuid, 'tunnel'];
  const q = useQuery({
    queryKey: key,
    queryFn: () =>
      unwrap(
        api.GET('/api/admin/nodes/{node}/tunnel', { params: { path: { node: node.uuid } } } as never),
      ).then((d) => d as unknown as TunnelRes),
    retry: false,
  });
  const t = q.data?.tunnel ?? null;
  const st = q.data?.status ?? null;
  const [host, setHost] = useState<string | null>(null);
  const [port, setPort] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [drop, setDrop] = useState(false);
  const h = host ?? t?.host ?? '';
  const p = port ?? String(t?.port ?? '');
  const dirty =
    (host !== null && host !== (t?.host ?? '')) || (port !== null && port !== String(t?.port ?? ''));
  const run = async (f: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await f();
      toast({ title: ok, tone: 'ok' });
      setHost(null);
      setPort(null);
      setDrop(false);
      await qc.invalidateQueries({ queryKey: key });
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const path = { params: { path: { node: node.uuid } } };
  const save = () =>
    run(
      () =>
        unwrap(
          (t
            ? api.PATCH('/api/admin/nodes/{node}/tunnel', {
                ...path,
                body: { host: h.trim(), port: Number(p) },
              } as never)
            : api.POST('/api/admin/nodes/{node}/tunnel', {
                ...path,
                body: { host: h.trim(), port: Number(p) },
              } as never)) as never,
        ),
      t ? 'Private network updated' : `${node.name} joined the private network`,
    );
  const state = !online
    ? { dot: '', label: 'Node not answering' }
    : !st
      ? { dot: '', label: 'Unknown' }
      : !st.supported
        ? { dot: 'error', label: 'Not supported' }
        : st.connected
          ? { dot: 'running', label: 'Connected' }
          : { dot: 'starting', label: 'Disconnected' };
  return (
    <div className="acard">
      <div className="acard-h">
        <div className="grow">
          <h3>Private network</h3>
          <small>
            Servers here can connect privately to servers on other nodes on the network, node to node over an
            encrypted tunnel.
          </small>
        </div>
        {t ? (
          <span className="chip">
            <span className={`dot ${state.dot}`} />
            {state.label}
          </span>
        ) : null}
      </div>
      {q.isPending ? (
        <Skeleton w="100%" h={60} />
      ) : (
        <>
          {online && st && !st.supported ? (
            <div style={{ padding: '0 16px 12px' }}>
              <Alert tone="warn" icon="help" title="This node can’t run the private network">
                It is turned off in the node’s configuration, or the node uses rootless Docker.
              </Alert>
            </div>
          ) : null}
          <Row label="Host" hint="The hostname or IP other nodes reach this one on.">
            <Input
              aria-label="Tunnel host"
              mono
              disabled={ro}
              value={h}
              onChange={(e) => setHost(e.target.value)}
            />
          </Row>
          <Row label="Port" hint="The UDP port it listens on; other nodes must be able to reach it.">
            <Input
              aria-label="Tunnel port"
              mono
              inputMode="numeric"
              disabled={ro}
              value={p}
              onChange={(e) => setPort(e.target.value.replace(/\D/g, ''))}
            />
          </Row>
          {t ? (
            <Row
              label="Certificate fingerprint"
              hint={t.cert_sha256 ? undefined : 'Not reported yet: restart the node’s tunnel daemon.'}
            >
              <span className="mono mute" style={{ fontSize: 12, wordBreak: 'break-all' }}>
                {t.cert_sha256 ?? '—'}
              </span>
            </Row>
          ) : null}
          {t && online ? <TunnelMetrics node={node} /> : null}
          {ro ? null : (
            <div className="frow" style={{ justifyContent: 'end', display: 'flex', gap: 8 }}>
              {t ? (
                <Button variant="ghost" size="sm" onClick={() => setDrop(true)}>
                  Leave network
                </Button>
              ) : null}
              <Button
                variant={t ? 'outline' : 'primary'}
                size="sm"
                busy={busy}
                disabled={!h.trim() || !Number(p) || (t ? !dirty : false)}
                onClick={() => void save()}
              >
                {t ? 'Save' : 'Join the network'}
              </Button>
            </div>
          )}
        </>
      )}
      <ConfirmDialog
        open={drop}
        onOpenChange={setDrop}
        tone="bad"
        icon="x"
        title={`Take ${node.name} off the private network?`}
        description="Its servers lose their private connections to servers on other nodes."
        confirmLabel="Leave network"
        busy={busy}
        onConfirm={() =>
          void run(
            () => unwrap(api.DELETE('/api/admin/nodes/{node}/tunnel', path as never)),
            `${node.name} left the private network`,
          )
        }
      />
    </div>
  );
}
