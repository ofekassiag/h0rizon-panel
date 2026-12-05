// Admin › Infrastructure › Networking (extension 1.7, owner 2026-11-28; docs/design/port-allocator-oci.md): port
// pools new servers draw from, single-port exceptions, and the OCI network security group the panel keeps open for
// them. Built from the admin templates (T1 list + Dialog, settings card + `.savebar`), like Devices and Self-serve.
// Extension routes [Verified: extension src/routes/networking.rs]: GET /api/admin/h0rizon/networking,
// PUT …/settings, POST …/test, POST …/sync, POST …/pools, PATCH|DELETE …/pools/{pool}, POST …/exceptions,
// DELETE …/exceptions/{exception}, GET …/activity?before=. No secret ever reaches the browser: the panel signs in to
// OCI as its own VM (Instance Principals) or with a key in its environment.
import { api, unwrap } from '@h0/core/api/client';
import { canAdmin } from '@h0/core/permissions';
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
  Select,
  Skeleton,
  Switch,
  TabPanel,
  Tabs,
  toast,
} from '@h0/ds';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { h0json, useNodesLive } from './api';

export interface NetSettings {
  firewall: 'none' | 'oci';
  oci_auth: 'instance_principal' | 'api_key';
  oci_region: string | null;
  oci_nsg_id: string | null;
  source_cidr: string;
}
interface NetStatus {
  last_sync: string | null;
  last_error: string | null;
  external_rules: number | null;
}
export interface Pool {
  uuid: string;
  node_uuid: string;
  node_name: string;
  name: string;
  ip: string;
  ip_alias: string | null;
  start_port: number;
  end_port: number;
  enabled: boolean;
  ports: number;
  used: number;
}
interface Exception {
  uuid: string;
  allocation_uuid: string;
  node_uuid: string;
  node_name: string;
  ip: string;
  port: number;
  reason: string | null;
  server_uuid: string | null;
  server_name: string | null;
  created: string;
}
export interface Rule {
  uuid: string;
  protocol: 'tcp' | 'udp';
  port_start: number;
  port_end: number;
  source_cidr: string;
  status: 'pending' | 'active' | 'failed';
  last_error: string | null;
  external_id: string | null;
  updated: string;
}
interface Overview {
  settings: NetSettings;
  status: NetStatus;
  pools: Pool[];
  exceptions: Exception[];
  rules: Rule[];
  max_rules: number;
  denied_ports: number[];
  mail_ports: number[];
}
interface Step {
  name: string;
  ok: boolean;
  detail: string;
}
interface NetEvent {
  id: number;
  created: string;
  level: 'info' | 'warn' | 'error';
  message: string;
}

const BASE = '/api/admin/h0rizon/networking';
const KEY = ['admin', 'networking'] as const;
type Tab = 'overview' | 'pools' | 'exceptions' | 'rules' | 'activity';

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : 'never');
const range = (a: number, b: number) => (a === b ? String(a) : `${a}–${b}`);

/** Mirrors the extension's Settings::validate, so the admin sees the problem before saving. */
export function checkSettings(s: NetSettings): string | null {
  if (s.oci_region && !/^[a-z0-9]+-[a-z0-9]+(-[a-z0-9]+)*-[0-9]+$/.test(s.oci_region))
    return 'The region looks like il-jerusalem-1.';
  if (
    s.oci_nsg_id &&
    !/^ocid1\.networksecuritygroup\.[a-z0-9]+\.[a-z0-9-]*\.[a-z0-9._-]+$/.test(s.oci_nsg_id)
  )
    return 'The NSG OCID starts with ocid1.networksecuritygroup.';
  if (s.firewall === 'oci' && !s.oci_nsg_id)
    return 'Paste the NSG’s OCID before switching the OCI firewall on.';
  if (!/^[0-9a-f.:]+\/\d{1,3}$/i.test(s.source_cidr.trim()))
    return 'Who may connect is a CIDR block, e.g. 0.0.0.0/0.';
  return null;
}

/** Mirrors the extension's range_problem. */
export function checkRange(start: number, end: number, denied: number[]): string | null {
  if (start < 1024 || end > 65_535 || end < 1024 || start > 65_535)
    return 'Ports must be between 1024 and 65535.';
  if (end < start) return 'The range ends before it starts.';
  if (end - start + 1 > 20_000) return 'A pool holds at most 20000 ports.';
  const d = denied.find((p) => p >= start && p <= end);
  if (d !== undefined) return `The range includes port ${d}, which belongs to the panel or the host.`;
  return null;
}

/** The TCP and UDP rules standing for a port range, as one state. */
export function rangeState(
  rules: Rule[],
  a: number,
  b: number,
  needed = 2,
): 'active' | 'pending' | 'failed' | 'none' {
  const mine = rules.filter((r) => r.port_start === a && r.port_end === b);
  if (!mine.length) return 'none';
  if (mine.some((r) => r.status === 'failed')) return 'failed';
  if (mine.length >= needed && mine.every((r) => r.status === 'active')) return 'active';
  return 'pending';
}

function FirewallChip({ state, off }: { state: ReturnType<typeof rangeState>; off: boolean }) {
  if (off) return <Chip>Not managed</Chip>;
  if (state === 'active') return <Chip tone="running">Open</Chip>;
  if (state === 'failed') return <Chip tone="error">Failed</Chip>;
  return <Chip tone="starting">Waiting for OCI</Chip>;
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

export function Networking() {
  const [tab, setTab] = useState<Tab>('overview');
  const qc = useQueryClient();
  const q = useQuery({ queryKey: KEY, queryFn: () => h0json<Overview>('GET', BASE), retry: false });
  const [syncing, setSyncing] = useState(false);
  const sync = async () => {
    setSyncing(true);
    try {
      const r = await h0json<{ ok: boolean; message: string; added: number; removed: number }>(
        'POST',
        `${BASE}/sync`,
      );
      toast({
        title: r.ok ? 'Firewall in sync' : 'Sync didn’t finish',
        description: r.ok ? `${r.added} opened, ${r.removed} closed.` : r.message,
        tone: r.ok ? 'ok' : 'error',
      });
    } catch (e) {
      toast({ title: 'Couldn’t sync', description: (e as Error).message, tone: 'error' });
    } finally {
      setSyncing(false);
      await qc.invalidateQueries({ queryKey: KEY });
    }
  };
  const d = q.data;
  return (
    <div className="adm2">
      <nav className="crumb" aria-label="Breadcrumb">
        <Link className="cr" to="/manage/nodes">
          Infrastructure
        </Link>
        <Icon name="chevr" size={14} />
        <span>Networking</span>
      </nav>
      <div className="scr-h">
        <div className="grow">
          <h2>Networking</h2>
          <p>Port ranges new servers draw from, and the cloud firewall the panel keeps open for them.</p>
        </div>
        {d && d.settings.firewall !== 'none' && canAdmin('nodes.allocations') ? (
          <Button variant="outline" icon="refresh" busy={syncing} onClick={() => void sync()}>
            Sync now
          </Button>
        ) : null}
      </div>
      {q.isPending ? (
        <Skeleton w="100%" h={320} />
      ) : q.isError ? (
        <EmptyState icon="lock" title="Networking isn’t available">
          It needs the H0rizon extension 1.7. {(q.error as Error).message}
        </EmptyState>
      ) : (
        <Tabs
          label="Networking sections"
          value={tab}
          onChange={setTab}
          items={[
            { value: 'overview', label: 'Overview' },
            { value: 'pools', label: 'Pools', count: q.data.pools.length },
            { value: 'exceptions', label: 'Exceptions', count: q.data.exceptions.length },
            { value: 'rules', label: 'Firewall rules', count: q.data.rules.length },
            { value: 'activity', label: 'Activity' },
          ]}
        >
          <TabPanel value="overview">
            <OverviewTab d={q.data} />
          </TabPanel>
          <TabPanel value="pools">
            <Pools d={q.data} />
          </TabPanel>
          <TabPanel value="exceptions">
            <Exceptions d={q.data} />
          </TabPanel>
          <TabPanel value="rules">
            <Rules d={q.data} />
          </TabPanel>
          <TabPanel value="activity">
            <Activity />
          </TabPanel>
        </Tabs>
      )}
    </div>
  );
}

function OverviewTab({ d }: { d: Overview }) {
  const wanted = 2 * (d.pools.filter((p) => p.enabled).length + d.exceptions.length);
  const off = d.settings.firewall === 'none';
  const free = d.pools.filter((p) => p.enabled).reduce((n, p) => n + (p.ports - p.used), 0);
  return (
    <div className="aset solo">
      <div className="acol">
        <div className="acard">
          <div className="acard-h">
            <div className="grow">
              <h3>Status</h3>
              <small>
                Normal server creation never waits for the cloud: pool ranges are opened once, up front.
              </small>
            </div>
          </div>
          <Row label="Cloud firewall">
            {off ? (
              <Chip>Off: the panel doesn’t change any firewall</Chip>
            ) : d.status.last_error ? (
              <Chip tone="error">OCI · last sync failed</Chip>
            ) : d.status.last_sync ? (
              <Chip tone="running">OCI · in sync</Chip>
            ) : (
              <Chip tone="starting">OCI · not synced yet</Chip>
            )}
          </Row>
          {off ? null : (
            <>
              <Row label="Last sync" hint="Every 10 minutes, and soon after any change here.">
                <span>{when(d.status.last_sync)}</span>
              </Row>
              {d.status.last_error ? (
                <Row label="Last error">
                  <span className="mute" style={{ whiteSpace: 'normal' }}>
                    {d.status.last_error}
                  </span>
                </Row>
              ) : null}
              <Row
                label="Other rules on the NSG"
                hint="Rules the panel didn’t make. It never changes or removes them."
              >
                <span>{d.status.external_rules ?? '—'}</span>
              </Row>
            </>
          )}
          <Row
            label="Rules the panel needs"
            hint={`Two per pool and per exception (TCP and UDP); at most ${d.max_rules}.`}
          >
            <span>
              {wanted} of {d.max_rules}
            </span>
          </Row>
          <Row label="Free pool ports">
            <span>{d.pools.length ? free : 'No pools yet'}</span>
          </Row>
        </div>
        <SettingsCard saved={d.settings} key={JSON.stringify(d.settings)} />
      </div>
    </div>
  );
}

function SettingsCard({ saved }: { saved: NetSettings }) {
  const qc = useQueryClient();
  const ro = !canAdmin('settings.update');
  const [s, setS] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [steps, setSteps] = useState<Step[] | null>(null);
  const set = (p: Partial<NetSettings>) => setS({ ...s, ...p });
  const changed = (Object.keys(s) as (keyof NetSettings)[]).filter(
    (k) => (s[k] ?? '') !== (saved[k] ?? ''),
  ).length;
  const problem = checkSettings(s);
  const body = () => ({
    ...s,
    oci_region: s.oci_region?.trim() || null,
    oci_nsg_id: s.oci_nsg_id?.trim() || null,
    source_cidr: s.source_cidr.trim(),
  });
  const save = async () => {
    setBusy(true);
    try {
      await h0json('PUT', `${BASE}/settings`, body());
      toast({ title: 'Networking saved', tone: 'ok' });
      await qc.invalidateQueries({ queryKey: KEY });
    } catch (e) {
      toast({ title: 'Couldn’t save it', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const test = async () => {
    setTesting(true);
    setSteps(null);
    try {
      const r = await h0json<{ ok: boolean; steps: Step[] }>('POST', `${BASE}/test`, body());
      setSteps(r.steps);
    } catch (e) {
      toast({ title: 'Couldn’t run the test', description: (e as Error).message, tone: 'error' });
    } finally {
      setTesting(false);
    }
  };
  const oci = s.firewall === 'oci';
  return (
    <>
      <div className="acard">
        <div className="acard-h">
          <div className="grow">
            <h3>Cloud firewall</h3>
            <small>
              The panel adds one ingress rule per protocol for each pool, and one per exception, to a network
              security group in Oracle Cloud. Set it up first: docs/runbooks/oci-networking.md.
            </small>
          </div>
        </div>
        <Row
          label="Manage the OCI firewall"
          hint="Off: nothing calls OCI. Switching off leaves existing rules in place."
        >
          <Switch
            label="Manage the OCI firewall"
            checked={oci}
            disabled={ro}
            onChange={(on) => set({ firewall: on ? 'oci' : 'none' })}
          />
        </Row>
        <Row label="Network security group" hint="Its OCID, from the OCI console (Networking › VCN › NSGs).">
          <div style={{ flex: 1, minWidth: 0 }}>
            <Input
              aria-label="Network security group OCID"
              mono
              disabled={ro}
              placeholder="ocid1.networksecuritygroup.oc1…"
              value={s.oci_nsg_id ?? ''}
              onChange={(e) => set({ oci_nsg_id: e.target.value })}
            />
          </div>
        </Row>
        <Row
          label="Sign in as"
          hint="Instance Principals needs no key: OCI trusts this VM through a dynamic group."
        >
          <Select
            label="Sign in as"
            disabled={ro}
            value={s.oci_auth}
            onChange={(v) => set({ oci_auth: v as NetSettings['oci_auth'] })}
            options={[
              { value: 'instance_principal', label: 'This VM (Instance Principals)' },
              { value: 'api_key', label: 'API key in the panel’s environment' },
            ]}
          />
        </Row>
        <Row label="Region" hint="Empty: the region this VM runs in.">
          <div style={{ flex: '0 0 220px' }}>
            <Input
              aria-label="Region"
              mono
              disabled={ro}
              placeholder="il-jerusalem-1"
              value={s.oci_region ?? ''}
              onChange={(e) => set({ oci_region: e.target.value })}
            />
          </div>
        </Row>
        <Row
          label="Who may connect"
          hint="A CIDR block. 0.0.0.0/0 is everyone, which game servers usually want."
        >
          <div style={{ flex: '0 0 220px' }}>
            <Input
              aria-label="Who may connect"
              mono
              disabled={ro}
              value={s.source_cidr}
              onChange={(e) => set({ source_cidr: e.target.value })}
            />
          </div>
        </Row>
        {canAdmin('nodes.allocations') ? (
          <Row
            label="Test the connection"
            hint="Signs in, reads the NSG and lists its rules. Changes nothing."
          >
            <Button
              variant="outline"
              icon="bolt"
              busy={testing}
              disabled={!s.oci_nsg_id?.trim() || !!checkSettings({ ...s, firewall: 'oci' })}
              onClick={() => void test()}
            >
              Test
            </Button>
          </Row>
        ) : null}
        {steps ? (
          <div className="frow" style={{ display: 'grid', gap: 6 }}>
            {steps.map((x) => (
              <div key={x.name} style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
                <Chip tone={x.ok ? 'running' : 'error'}>{x.name}</Chip>
                <span className="mute" style={{ whiteSpace: 'normal' }}>
                  {x.detail}
                </span>
              </div>
            ))}
          </div>
        ) : null}
      </div>
      {changed ? (
        <div className="savebar" role="region" aria-label="Unsaved changes">
          <span className="grow">
            <span className="dot" />
            {problem ?? `Unsaved changes · ${changed} ${changed === 1 ? 'field' : 'fields'}`}
          </span>
          <Button variant="ghost" onClick={() => setS(saved)} disabled={busy}>
            Discard
          </Button>
          <Button variant="primary" busy={busy} disabled={!!problem} onClick={() => void save()}>
            Save
          </Button>
        </div>
      ) : null}
    </>
  );
}

interface PoolDraft {
  node_uuid: string;
  name: string;
  ip: string;
  ip_alias: string;
  start_port: number;
  end_port: number;
}
const BLANK: PoolDraft = {
  node_uuid: '',
  name: 'Game ports',
  ip: '',
  ip_alias: '',
  start_port: 20_000,
  end_port: 30_000,
};

function Pools({ d }: { d: Overview }) {
  const qc = useQueryClient();
  const write = canAdmin('nodes.allocations');
  const nodes = useNodesLive().data ?? [];
  const [draft, setDraft] = useState<PoolDraft | null>(null);
  const [edit, setEdit] = useState<Pool | null>(null);
  const [editName, setEditName] = useState('');
  const [editAlias, setEditAlias] = useState('');
  const [del, setDel] = useState<Pool | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const off = d.settings.firewall === 'none';
  // the node's address as its existing allocations use it, to prefill the pool's IP
  // the node list may still be loading when the dialog opens: the first node is the default until one is picked
  const nodeId = draft?.node_uuid || nodes[0]?.node.uuid || '';
  const ipOf = useQuery({
    queryKey: ['admin', 'node', nodeId, 'allocations', 'first'],
    enabled: !!draft && !!nodeId,
    queryFn: () =>
      unwrap(
        api.GET('/api/admin/nodes/{node}/allocations', {
          params: { path: { node: nodeId }, query: { page: 1, per_page: 1 } },
        } as never),
      ).then(
        (r) => ((r as { allocations: { data: { ip: string }[] } }).allocations.data[0]?.ip ?? '') as string,
      ),
  });
  const ip = draft?.ip || ipOf.data || '';
  const rangeErr = draft ? checkRange(draft.start_port, draft.end_port, d.denied_ports) : null;
  const run = async (id: string, f: () => Promise<unknown>, ok: string) => {
    setBusy(id);
    try {
      await f();
      toast({ title: ok, tone: 'ok' });
      await qc.invalidateQueries({ queryKey: KEY });
      return true;
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'error' });
      return false;
    } finally {
      setBusy(null);
    }
  };
  const create = async () => {
    if (!draft) return;
    const ok = await run(
      'new',
      () =>
        h0json<{ created: number }>('POST', `${BASE}/pools`, {
          ...draft,
          node_uuid: nodeId,
          name: draft.name.trim(),
          ip: ip.trim(),
          ip_alias: draft.ip_alias.trim() || null,
        }),
      `Pool “${draft.name.trim()}” made`,
    );
    if (ok) setDraft(null);
  };
  return (
    <>
      <div className="atool">
        <span className="hint" style={{ flex: 1 }}>
          New servers get a random free port from their node’s pools. Each pool opens its whole range for TCP
          and UDP.
        </span>
        {write ? (
          <Button
            variant="primary"
            icon="plus"
            onClick={() => setDraft({ ...BLANK, node_uuid: nodes[0]?.node.uuid ?? '' })}
          >
            New pool
          </Button>
        ) : null}
      </div>
      <div
        className="acard atb"
        style={{ ['--cols' as string]: 'minmax(0,1.3fr) 130px minmax(0,1fr) 110px 150px 60px 32px' }}
      >
        <div className="r h">
          <span>Pool</span>
          <span>Ports</span>
          <span className="x">Address</span>
          <span className="x">In use</span>
          <span className="x">Firewall</span>
          <span>On</span>
          <span />
        </div>
        {d.pools.length ? (
          d.pools.map((p) => (
            <div className="r" key={p.uuid}>
              <span className="nm">
                <b>{p.name}</b>
                <small>{p.node_name}</small>
              </span>
              <span className="mono">{range(p.start_port, p.end_port)}</span>
              <span className="x mono" style={{ fontSize: 12 }}>
                {p.ip_alias || p.ip}
              </span>
              <span className="x">
                {p.used} of {p.ports}
              </span>
              <span className="x">
                {p.enabled ? (
                  <FirewallChip off={off} state={rangeState(d.rules, p.start_port, p.end_port)} />
                ) : (
                  <Chip>Closed</Chip>
                )}
              </span>
              <span>
                <Switch
                  label={`${p.name} on`}
                  checked={p.enabled}
                  disabled={!write || busy === p.uuid}
                  onChange={(enabled) =>
                    void run(
                      p.uuid,
                      () => h0json('PATCH', `${BASE}/pools/${p.uuid}`, { enabled }),
                      enabled ? `${p.name} switched on` : `${p.name} switched off`,
                    )
                  }
                />
              </span>
              <span className="acts">
                {write ? (
                  <Menu
                    trigger={<IconButton icon="dots" label={`Actions for ${p.name}`} />}
                    items={[
                      {
                        label: 'Edit…',
                        icon: 'edit',
                        onSelect: () => {
                          setEditName(p.name);
                          setEditAlias(p.ip_alias ?? '');
                          setEdit(p);
                        },
                      },
                      { kind: 'separator' as const },
                      { label: 'Delete…', icon: 'trash', danger: true, onSelect: () => setDel(p) },
                    ]}
                  />
                ) : null}
              </span>
            </div>
          ))
        ) : (
          <EmptyState icon="panel" title="No pools">
            Make one (20000–30000 is a good start) so new servers get a port that is already open.
          </EmptyState>
        )}
      </div>
      <span className="hint">
        Switching a pool off closes its firewall rules; servers keep their ports, and new servers skip the
        pool.
      </span>
      <RichDialog
        open={!!draft}
        onOpenChange={(o) => !o && setDraft(null)}
        size="sm"
        icon="plus"
        title="New pool"
        footer={
          <>
            <Button variant="outline" size="lg" onClick={() => setDraft(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="lg"
              busy={busy === 'new'}
              disabled={!nodeId || !draft?.name.trim() || !ip.trim() || !!rangeErr}
              onClick={() => void create()}
            >
              Create
            </Button>
          </>
        }
      >
        {draft ? (
          <>
            <Field label="Node">
              {({ id }) => (
                <Select
                  id={id}
                  label="Node"
                  value={nodeId}
                  onChange={(v) => setDraft({ ...draft, node_uuid: v, ip: '' })}
                  options={nodes.map((n) => ({ value: n.node.uuid, label: n.node.name }))}
                />
              )}
            </Field>
            <Field label="Name">
              {({ id }) => (
                <Input
                  id={id}
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                />
              )}
            </Field>
            <Field label="IP" hint="The address Wings binds, as the node’s other allocations use it.">
              {({ id }) => (
                <Input id={id} mono value={ip} onChange={(e) => setDraft({ ...draft, ip: e.target.value })} />
              )}
            </Field>
            <Field label="Address shown to players" hint="Optional, e.g. play.example.com.">
              {({ id }) => (
                <Input
                  id={id}
                  value={draft.ip_alias}
                  onChange={(e) => setDraft({ ...draft, ip_alias: e.target.value })}
                />
              )}
            </Field>
            <Field label="Ports" error={rangeErr ?? undefined}>
              {() => (
                <div style={{ display: 'flex', gap: 8 }}>
                  <Input
                    aria-label="First port"
                    inputMode="numeric"
                    value={String(draft.start_port)}
                    onChange={(e) =>
                      setDraft({ ...draft, start_port: Number(e.target.value.replace(/\D/g, '') || 0) })
                    }
                  />
                  <Input
                    aria-label="Last port"
                    inputMode="numeric"
                    value={String(draft.end_port)}
                    onChange={(e) =>
                      setDraft({ ...draft, end_port: Number(e.target.value.replace(/\D/g, '') || 0) })
                    }
                  />
                </div>
              )}
            </Field>
            <span className="hint">
              Every port in the range becomes a free allocation on the node (ports that already exist stay as
              they are), and the range opens for TCP and UDP.
            </span>
          </>
        ) : null}
      </RichDialog>
      <RichDialog
        open={!!edit}
        onOpenChange={(o) => !o && setEdit(null)}
        size="sm"
        icon="edit"
        title={`Edit ${edit?.name ?? ''}`}
        footer={
          <>
            <Button variant="outline" size="lg" onClick={() => setEdit(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="lg"
              busy={busy === edit?.uuid}
              disabled={!editName.trim()}
              onClick={async () => {
                if (!edit) return;
                const ok = await run(
                  edit.uuid,
                  () =>
                    h0json('PATCH', `${BASE}/pools/${edit.uuid}`, {
                      name: editName.trim(),
                      ip_alias: editAlias.trim(),
                    }),
                  `${editName.trim()} saved`,
                );
                if (ok) setEdit(null);
              }}
            >
              Save
            </Button>
          </>
        }
      >
        <Field label="Name">
          {({ id }) => <Input id={id} value={editName} onChange={(e) => setEditName(e.target.value)} />}
        </Field>
        <Field
          label="Address shown to players"
          hint="For the pool’s next servers; existing allocations keep theirs."
        >
          {({ id }) => <Input id={id} value={editAlias} onChange={(e) => setEditAlias(e.target.value)} />}
        </Field>
      </RichDialog>
      <ConfirmDialog
        open={!!del}
        onOpenChange={(o) => !o && setDel(null)}
        tone="bad"
        icon="trash"
        title={`Delete ${del?.name}?`}
        description={
          del
            ? `Its ${del.ports - del.used} unused ports ${range(del.start_port, del.end_port)} are removed from ${del.node_name} (including any made by hand), and its firewall rules close. The ${del.used} ports servers use stay.`
            : ''
        }
        confirmLabel="Delete"
        busy={!!del && busy === del.uuid}
        onConfirm={async () => {
          if (!del) return;
          const ok = await run(
            del.uuid,
            () => h0json('DELETE', `${BASE}/pools/${del.uuid}`),
            `${del.name} deleted`,
          );
          if (ok) setDel(null);
        }}
      />
    </>
  );
}

interface ExceptionDraft {
  node_uuid: string;
  ip: string;
  port: number;
  reason: string;
}

function Exceptions({ d }: { d: Overview }) {
  const qc = useQueryClient();
  const write = canAdmin('nodes.allocations');
  const nodes = useNodesLive().data ?? [];
  const [draft, setDraft] = useState<ExceptionDraft | null>(null);
  const [del, setDel] = useState<Exception | null>(null);
  const [busy, setBusy] = useState(false);
  const off = d.settings.firewall === 'none';
  // the node list may still be loading when the dialog opens: the first node is the default until one is picked
  const nodeId = draft?.node_uuid || nodes[0]?.node.uuid || '';
  const ipOf = useQuery({
    queryKey: ['admin', 'node', nodeId, 'allocations', 'first'],
    enabled: !!draft && !!nodeId,
    queryFn: () =>
      unwrap(
        api.GET('/api/admin/nodes/{node}/allocations', {
          params: { path: { node: nodeId }, query: { page: 1, per_page: 1 } },
        } as never),
      ).then(
        (r) => ((r as { allocations: { data: { ip: string }[] } }).allocations.data[0]?.ip ?? '') as string,
      ),
  });
  const ip = draft?.ip || ipOf.data || '';
  const portErr = !draft
    ? null
    : (draft.port < 1024 && !d.mail_ports.includes(draft.port)) || draft.port > 65_535
      ? `Ports below 1024 are never opened, except ${d.mail_ports.join(', ')} (mail).`
      : d.denied_ports.includes(draft.port)
        ? `Port ${draft.port} belongs to the panel or the host.`
        : (() => {
            const p = d.pools.find((x) => draft.port >= x.start_port && draft.port <= x.end_port);
            return p ? `Port ${draft.port} is in the pool “${p.name}”, which is already open.` : null;
          })();
  const save = async () => {
    if (!draft) return;
    setBusy(true);
    try {
      await h0json('POST', `${BASE}/exceptions`, {
        node_uuid: nodeId,
        ip: ip.trim(),
        port: draft.port,
        reason: draft.reason.trim() || null,
      });
      toast({
        title: `Port ${draft.port} asked for`,
        description: 'It counts as open once OCI lists it.',
        tone: 'ok',
      });
      setDraft(null);
      await qc.invalidateQueries({ queryKey: KEY });
    } catch (e) {
      toast({ title: 'Couldn’t add it', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!del) return;
    setBusy(true);
    try {
      await h0json('DELETE', `${BASE}/exceptions/${del.uuid}`);
      toast({ title: `Port ${del.port} removed`, tone: 'ok' });
      setDel(null);
      await qc.invalidateQueries({ queryKey: KEY });
    } catch (e) {
      toast({ title: 'Couldn’t remove it', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="atool">
        <span className="hint" style={{ flex: 1 }}>
          A single port outside every pool, opened for TCP and UDP on request (the mail ports{' '}
          {d.mail_ports.join(', ')}: TCP only). Other ports below 1024 and the panel’s own ports (
          {d.denied_ports.join(', ')}) are refused.
        </span>
        {write ? (
          <Button
            variant="primary"
            icon="plus"
            onClick={() =>
              setDraft({ node_uuid: nodes[0]?.node.uuid ?? '', ip: '', port: 25_565, reason: '' })
            }
          >
            Open a port
          </Button>
        ) : null}
      </div>
      <div
        className="acard atb"
        style={{ ['--cols' as string]: '90px minmax(0,1fr) minmax(0,1.2fr) 150px 32px' }}
      >
        <div className="r h">
          <span>Port</span>
          <span>Node</span>
          <span className="x">Used by</span>
          <span className="x">Firewall</span>
          <span />
        </div>
        {d.exceptions.length ? (
          d.exceptions.map((x) => (
            <div className="r" key={x.uuid}>
              <span className="mono">{x.port}</span>
              <span className="nm">
                <b>{x.node_name}</b>
                <small>{x.reason || x.ip}</small>
              </span>
              <span className="x">
                {x.server_uuid ? (
                  <Link to="/manage/servers/$id" params={{ id: x.server_uuid }}>
                    {x.server_name}
                  </Link>
                ) : (
                  <span className="mute">No server</span>
                )}
              </span>
              <span className="x">
                <FirewallChip
                  off={off}
                  state={rangeState(d.rules, x.port, x.port, d.mail_ports.includes(x.port) ? 1 : 2)}
                />
              </span>
              <span className="acts">
                {write ? (
                  <IconButton
                    icon="trash"
                    label={`Remove port ${x.port}`}
                    disabled={!!x.server_uuid}
                    onClick={() => setDel(x)}
                  />
                ) : null}
              </span>
            </div>
          ))
        ) : (
          <EmptyState icon="lock" title="No exceptions">
            Only needed for a port outside the pools, like a server that must keep 25565.
          </EmptyState>
        )}
      </div>
      <RichDialog
        open={!!draft}
        onOpenChange={(o) => !o && setDraft(null)}
        size="sm"
        icon="plus"
        title="Open a port"
        footer={
          <>
            <Button variant="outline" size="lg" onClick={() => setDraft(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="lg"
              busy={busy}
              disabled={!nodeId || !ip.trim() || !!portErr}
              onClick={() => void save()}
            >
              Open
            </Button>
          </>
        }
      >
        {draft ? (
          <>
            <Field label="Node">
              {({ id }) => (
                <Select
                  id={id}
                  label="Node"
                  value={nodeId}
                  onChange={(v) => setDraft({ ...draft, node_uuid: v, ip: '' })}
                  options={nodes.map((n) => ({ value: n.node.uuid, label: n.node.name }))}
                />
              )}
            </Field>
            <Field label="IP">
              {({ id }) => (
                <Input id={id} mono value={ip} onChange={(e) => setDraft({ ...draft, ip: e.target.value })} />
              )}
            </Field>
            <Field label="Port" error={portErr ?? undefined}>
              {({ id }) => (
                <Input
                  id={id}
                  mono
                  inputMode="numeric"
                  value={String(draft.port)}
                  onChange={(e) =>
                    setDraft({ ...draft, port: Number(e.target.value.replace(/\D/g, '') || 0) })
                  }
                />
              )}
            </Field>
            <Field label="Why" hint="Optional note for other admins.">
              {({ id }) => (
                <Input
                  id={id}
                  value={draft.reason}
                  onChange={(e) => setDraft({ ...draft, reason: e.target.value })}
                />
              )}
            </Field>
            <span className="hint">
              If the node already has this port as an allocation it is reused (and kept when you remove the
              exception); otherwise one is made.
            </span>
          </>
        ) : null}
      </RichDialog>
      <ConfirmDialog
        open={!!del}
        onOpenChange={(o) => !o && setDel(null)}
        tone="bad"
        icon="trash"
        title={`Close port ${del?.port}?`}
        description="Its firewall rules are removed on the next sync."
        confirmLabel="Close it"
        busy={busy}
        onConfirm={() => void remove()}
      />
    </>
  );
}

function Rules({ d }: { d: Overview }) {
  const off = d.settings.firewall === 'none';
  return (
    <>
      <div
        className="acard atb"
        style={{ ['--cols' as string]: '70px 130px minmax(0,1fr) 150px minmax(0,1.4fr)' }}
      >
        <div className="r h">
          <span>Protocol</span>
          <span>Ports</span>
          <span className="x">From</span>
          <span>State</span>
          <span className="x">Note</span>
        </div>
        {d.rules.length ? (
          d.rules.map((r) => (
            <div className="r" key={r.uuid}>
              <span>{r.protocol.toUpperCase()}</span>
              <span className="mono">{range(r.port_start, r.port_end)}</span>
              <span className="x mono" style={{ fontSize: 12 }}>
                {r.source_cidr}
              </span>
              <span>
                {r.status === 'active' ? (
                  <Chip tone="running">Open</Chip>
                ) : r.status === 'failed' ? (
                  <Chip tone="error">Failed</Chip>
                ) : (
                  <Chip tone="starting">Waiting for OCI</Chip>
                )}
              </span>
              <span className="x mute" style={{ fontSize: 12, whiteSpace: 'normal' }}>
                {r.last_error ?? `Checked ${when(r.updated)}`}
              </span>
            </div>
          ))
        ) : (
          <EmptyState icon="lock" title={off ? 'The cloud firewall is off' : 'No rules yet'}>
            {off
              ? 'Switch it on in Overview to have the panel open pool ports in OCI.'
              : 'Rules appear here after the next sync.'}
          </EmptyState>
        )}
      </div>
      <span className="hint">
        Only rules the panel made, tagged “h0rizon:…” in their description. Other rules on the NSG are never
        touched.
      </span>
    </>
  );
}

function Activity() {
  const q = useInfiniteQuery({
    queryKey: [...KEY, 'activity'],
    initialPageParam: null as number | null,
    queryFn: ({ pageParam }) =>
      h0json<{ events: NetEvent[] }>(
        'GET',
        `${BASE}/activity${pageParam ? `?before=${pageParam}` : ''}`,
      ).then((r) => r.events),
    getNextPageParam: (last) => (last.length === 50 ? (last[last.length - 1]?.id ?? null) : null),
  });
  const events = q.data?.pages.flat() ?? [];
  return (
    <>
      <div className="acard atb" style={{ ['--cols' as string]: '180px 80px minmax(0,1fr)' }}>
        <div className="r h">
          <span>When</span>
          <span>Level</span>
          <span>What happened</span>
        </div>
        {q.isPending ? (
          <Skeleton w="100%" h={100} />
        ) : events.length ? (
          events.map((e) => (
            <div className="r" key={e.id}>
              <span className="mute">{when(e.created)}</span>
              <span>
                <Chip tone={e.level === 'error' ? 'error' : e.level === 'warn' ? 'starting' : undefined}>
                  {e.level}
                </Chip>
              </span>
              <span style={{ whiteSpace: 'normal' }}>{e.message}</span>
            </div>
          ))
        ) : (
          <EmptyState icon="clock" title="Nothing yet">
            Pools, exceptions, syncs and tests show up here.
          </EmptyState>
        )}
      </div>
      {q.hasNextPage ? (
        <Button variant="ghost" busy={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>
          Show older
        </Button>
      ) : null}
    </>
  );
}
