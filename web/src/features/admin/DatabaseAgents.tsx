// Admin › Infrastructure › Database agents (CLASSIC_PARITY item 12). Calagopus' database agent runs database
// containers (Postgres, MariaDB, MongoDB, Redis) for servers, from templates. Two tabs:
// - Hosts: one row per agent with its kinds, capacity meters and the two switches; a row opens in place (no page
//   hop) to show the agent's machine, its instances and whether an upgrade is out, with Test, Upgrade and the
//   token (reveal once, AdminDialogs D6). Add / Edit is a dialog.
// - Templates: what a new database container is made from (image, resources, socket); Duplicate, switch off,
//   Delete, and New / Edit in a dialog where images, environment and volumes are typed as `key = value` lines.
// Core routes [Verified: openapi 1.2.9]: GET/POST /api/admin/database-agent-hosts, GET …/capacities,
// PATCH/DELETE …/{h}, POST …/{h}/test, GET …/{h}/token, POST …/{h}/reset-token, GET …/{h}/capacity,
// GET …/{h}/system/overview, GET/POST …/{h}/upgrade, GET …/{h}/instances; GET/POST /api/admin/database-agent-templates,
// PATCH/DELETE …/{t}, POST …/{t}/duplicate {name}.
import { api, unwrap } from '@h0/core/api/client';
import { bytes } from '@h0/core/format';
import { canAdmin } from '@h0/core/permissions';
import { ago } from '@h0/core/time';
import {
  Alert,
  Button,
  CheckField,
  ConfirmDialog,
  EmptyState,
  Field,
  Icon,
  IconButton,
  Input,
  type InputProps,
  Menu,
  RichDialog,
  Segmented,
  Skeleton,
  Switch,
  TabPanel,
  Tabs,
  toast,
} from '@h0/ds';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { all } from './api';
import { ConfigCard } from './NodeConfig';
import type { Json } from './wingsConfig';

export type DbKind = 'postgres' | 'mariadb' | 'mongodb' | 'redis';
export const KINDS: { id: DbKind; label: string }[] = [
  { id: 'postgres', label: 'Postgres' },
  { id: 'mariadb', label: 'MariaDB' },
  { id: 'mongodb', label: 'MongoDB' },
  { id: 'redis', label: 'Redis' },
];
type TypeSet = Partial<
  Record<DbKind, { enabled?: boolean; public_host?: string | null; public_port?: number | null }>
>;
interface AgentHost {
  uuid: string;
  name: string;
  description?: string | null;
  deployment_enabled: boolean;
  maintenance_enabled: boolean;
  url: string;
  memory: number;
  disk: number;
  types: TypeSet;
}
interface Template {
  uuid: string;
  name: string;
  description?: string | null;
  type: DbKind;
  deployment_enabled: boolean;
  docker_images: Record<string, string>;
  env: Record<string, string>;
  image_uid: number;
  image_gid: number;
  cmd?: string[] | null;
  volumes: Record<string, string>;
  socket_path: string;
  memory: number;
  swap: number;
  disk: number;
  io_weight?: number | null;
  cpu: number;
  version: number;
}
type Alloc = { instances: number; cpu: number; memory: number; disk: number };

const HK = ['admin', 'db-agents'] as const;
const TK = ['admin', 'db-templates'] as const;
const kindName = (k: string) => KINDS.find((x) => x.id === k)?.label ?? k;
const MB = 1024 * 1024;
const pct = (a: number, b: number) => (b > 0 ? Math.min(100, Math.round((a / b) * 100)) : 0);
const mtr = (v: number) => (v >= 95 ? 'mtr full' : v >= 80 ? 'mtr hi' : 'mtr');
/** A labelled DS Input (Field gives the id). */
function LInput({ label, ...p }: InputProps & { label: string }) {
  return <Field label={label}>{({ id }) => <Input id={id} autoComplete="off" {...p} />}</Field>;
}
const fail = (title: string) => (e: unknown) =>
  toast({ title, description: (e as Error).message, tone: 'error' });

/** `key = value` lines ⇄ a map (images, environment, volumes). Blank lines and `#` comments are skipped. */
export function parseKv(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const i = t.indexOf('=');
    if (i <= 0) continue;
    out[t.slice(0, i).trim()] = t.slice(i + 1).trim();
  }
  return out;
}
export const kvText = (m: Record<string, string>) =>
  Object.entries(m)
    .map(([k, v]) => `${k} = ${v}`)
    .join('\n');

function Meter({ label, used, max }: { label: string; used: number; max: number }) {
  const v = pct(used, max);
  return (
    <span
      className={mtr(v)}
      style={{ ['--v' as string]: `${v}%` }}
      role="meter"
      aria-label={`${label} in use`}
      aria-valuenow={v}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      {label} {bytes(used * MB)} of {bytes(max * MB)}
      <i />
    </span>
  );
}

/* ---------------- hosts ---------------- */

function HostDialog({
  open,
  host,
  onOpenChange,
}: {
  open: boolean;
  host?: AgentHost | null;
  onOpenChange: (o: boolean) => void;
}) {
  const qc = useQueryClient();
  const [f, setF] = useState(() => ({
    name: host?.name ?? '',
    description: host?.description ?? '',
    url: host?.url ?? 'https://',
    memory: String(host?.memory ?? 4096),
    disk: String(host?.disk ?? 20480),
    kinds: Object.fromEntries(KINDS.map((k) => [k.id, host ? !!host.types[k.id]?.enabled : true])) as Record<
      DbKind,
      boolean
    >,
  }));
  const save = useMutation({
    mutationFn: async () => {
      const body = {
        name: f.name.trim(),
        description: f.description.trim() || null,
        url: f.url.trim(),
        memory: Number(f.memory),
        disk: Number(f.disk),
        types: Object.fromEntries(
          KINDS.map((k) => [k.id, { ...(host?.types[k.id] ?? {}), enabled: f.kinds[k.id] }]),
        ),
      };
      if (host)
        await unwrap(
          api.PATCH('/api/admin/database-agent-hosts/{database_agent_host}', {
            params: { path: { database_agent_host: host.uuid } },
            body: body as never,
          }),
        );
      else
        await unwrap(
          api.POST('/api/admin/database-agent-hosts', {
            body: { ...body, deployment_enabled: true, maintenance_enabled: false } as never,
          }),
        );
    },
    onSuccess: () => {
      toast({ title: host ? `${f.name} saved` : `${f.name} added`, tone: 'ok' });
      void qc.invalidateQueries({ queryKey: HK });
      onOpenChange(false);
    },
    onError: fail('Couldn’t save the agent'),
  });
  const ok =
    f.name.trim().length > 0 &&
    /^https?:\/\/.+/.test(f.url.trim()) &&
    Number(f.memory) > 0 &&
    Number(f.disk) > 0;
  return (
    <RichDialog
      open={open}
      onOpenChange={onOpenChange}
      size="md"
      icon="layers"
      iconTone="acc"
      title={host ? `Edit ${host.name}` : 'Add a database agent'}
      description="A machine running Calagopus’ database agent. Servers get database containers on it."
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="primary" busy={save.isPending} disabled={!ok} onClick={() => save.mutate()}>
            {host ? 'Save' : 'Add agent'}
          </Button>
        </>
      }
    >
      <LInput label="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      <LInput
        label="Description"
        value={f.description}
        onChange={(e) => setF({ ...f, description: e.target.value })}
      />
      <LInput
        label="Agent address"
        className="mono"
        value={f.url}
        onChange={(e) => setF({ ...f, url: e.target.value })}
      />
      <div className="h0-row2">
        <LInput
          label="Memory for databases (MB)"
          inputMode="numeric"
          value={f.memory}
          onChange={(e) => setF({ ...f, memory: e.target.value.replace(/\D/g, '') })}
        />
        <LInput
          label="Disk for databases (MB)"
          inputMode="numeric"
          value={f.disk}
          onChange={(e) => setF({ ...f, disk: e.target.value.replace(/\D/g, '') })}
        />
      </div>
      <fieldset className="h0-dba-kinds">
        <legend className="h0-lbl">Database kinds it runs</legend>
        {KINDS.map((k) => (
          <CheckField
            key={k.id}
            title={k.label}
            checked={f.kinds[k.id]}
            onChange={(v) => setF({ ...f, kinds: { ...f.kinds, [k.id]: v } })}
          />
        ))}
      </fieldset>
    </RichDialog>
  );
}

function TokenReveal({
  host,
  token,
  onClose,
}: {
  host: AgentHost;
  token: string | null;
  onClose: () => void;
}) {
  const [saved, setSaved] = useState(false);
  return (
    <RichDialog
      open={token !== null}
      onOpenChange={(o) => (!o && saved ? (setSaved(false), onClose()) : undefined)}
      size="sm"
      icon="lock"
      iconTone="warn"
      title={`Token for ${host.name}`}
      description="Put it in the agent’s config on that machine, then restart the agent."
      footer={
        <Button variant="primary" size="lg" disabled={!saved} onClick={() => (setSaved(false), onClose())}>
          Done
        </Button>
      }
    >
      <Alert tone="warn" icon="help" title="Keep it secret">
        Anyone with it can act as this agent.
      </Alert>
      <div className="cbk sm">
        <div className="cbk-h">
          <span className="t">token</span>
          <IconButton
            icon="copy"
            label="Copy token"
            onClick={() =>
              void navigator.clipboard
                ?.writeText(token ?? '')
                .then(() => toast({ title: 'Token copied', tone: 'ok' }))
                .catch(() => toast({ title: 'Couldn’t copy it', tone: 'error' }))
            }
          />
        </div>
        <pre style={{ overflow: 'visible' }}>
          <code style={{ minWidth: 0 }}>
            <span className="cl" style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
              {token}
            </span>
          </code>
        </pre>
      </div>
      <CheckField
        checked={saved}
        onChange={setSaved}
        title="I’ve saved it"
        description="Done stays off until this is ticked."
      />
    </RichDialog>
  );
}

/** The opened row: the agent's machine, capacity per instance and its upgrade, loaded only when opened. */
function HostOverview({ h }: { h: AgentHost }) {
  const qc = useQueryClient();
  const P = { params: { path: { database_agent_host: h.uuid } } } as never;
  const ov = useQuery({
    queryKey: [...HK, h.uuid, 'overview'],
    queryFn: () =>
      unwrap(api.GET('/api/admin/database-agent-hosts/{database_agent_host}/system/overview', P)).then(
        (d) =>
          d as unknown as {
            version: string;
            cpu: { brand: string; cpu_count: number };
            memory: { total_bytes: number; used_bytes: number };
            instances: { total: number; online: number; offline: number };
            architecture: string;
          },
      ),
    retry: false,
  });
  const cap = useQuery({
    queryKey: [...HK, h.uuid, 'capacity'],
    queryFn: () =>
      unwrap(api.GET('/api/admin/database-agent-hosts/{database_agent_host}/capacity', P)).then(
        (d) =>
          d as unknown as {
            instances: {
              uuid: string;
              name: string;
              server_uuid: string;
              server_name: string;
              memory: number;
              disk: number;
            }[];
          },
      ),
    retry: false,
  });
  const up = useQuery({
    queryKey: [...HK, h.uuid, 'upgrade'],
    queryFn: () =>
      unwrap(api.GET('/api/admin/database-agent-hosts/{database_agent_host}/upgrade', P)).then(
        (d) =>
          d as unknown as {
            current_version: string;
            latest_version?: string | null;
            update_available: boolean;
            upgradable: boolean;
          },
      ),
    retry: false,
  });
  const upgrade = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST('/api/admin/database-agent-hosts/{database_agent_host}/upgrade', {
          params: { path: { database_agent_host: h.uuid } },
          body: {},
        } as never),
      ),
    onSuccess: () => {
      toast({ title: `${h.name} is upgrading`, tone: 'working' });
      void qc.invalidateQueries({ queryKey: [...HK, h.uuid] });
    },
    onError: fail('Couldn’t upgrade the agent'),
  });
  return (
    <div className="h0-dba-ovw">
      {ov.isPending ? (
        <Skeleton w="100%" h={40} />
      ) : ov.isError ? (
        <Alert tone="error" icon="x" title="The agent doesn’t answer">
          {(ov.error as Error).message}
        </Alert>
      ) : (
        <dl className="h0-dba-ov">
          <div>
            <dt>Agent</dt>
            <dd className="mono">{ov.data.version}</dd>
          </div>
          <div>
            <dt>Machine</dt>
            <dd>
              {ov.data.cpu.cpu_count} cores · {ov.data.architecture}
            </dd>
          </div>
          <div>
            <dt>Memory in use</dt>
            <dd>
              {bytes(ov.data.memory.used_bytes)} of {bytes(ov.data.memory.total_bytes)}
            </dd>
          </div>
          <div>
            <dt>Databases</dt>
            <dd>
              {ov.data.instances.online} running · {ov.data.instances.offline} stopped
            </dd>
          </div>
        </dl>
      )}
      {up.data?.update_available ? (
        <div className="h0-dba-up">
          <Icon name="download" size={14} />
          <span className="grow">
            {up.data.current_version} → {up.data.latest_version} is out
          </span>
          {up.data.upgradable && canAdmin('database-agent-hosts.update') ? (
            <Button size="sm" variant="primary" busy={upgrade.isPending} onClick={() => upgrade.mutate()}>
              Upgrade
            </Button>
          ) : (
            <span className="hint">Upgrade it on the machine</span>
          )}
        </div>
      ) : null}
      {cap.data?.instances.length ? (
        <div className="lst">
          {cap.data.instances.map((i) => (
            <div key={i.uuid} className="h0-dba-i">
              <Icon name="layers" size={13} />
              <b className="grow">{i.name}</b>
              <Link className="lnk" to="/manage/servers/$id" params={{ id: i.server_uuid }}>
                {i.server_name}
              </Link>
              <span className="mute">
                {bytes(i.memory * MB)} · {bytes(i.disk * MB)}
              </span>
            </div>
          ))}
        </div>
      ) : cap.isSuccess ? (
        <span className="hint">No databases on it yet.</span>
      ) : null}
    </div>
  );
}

const AGENT_SECRETS = [
  'api.token',
  'database.url',
  'docker.registries.*.password',
  'docker.log_config.config.*',
];

type AgentBackup = {
  uuid: string;
  name: string;
  is_successful: boolean;
  bytes: number;
  created: string;
  completed?: string | null;
};

function HostBackups({ h }: { h: AgentHost }) {
  const qc = useQueryClient();
  const key = [...HK, h.uuid, 'backups'];
  const q = useQuery({
    queryKey: key,
    queryFn: () =>
      unwrap(
        api.GET('/api/admin/database-agent-hosts/{database_agent_host}/backups', {
          params: { path: { database_agent_host: h.uuid }, query: { page: 1, per_page: 20 } },
        } as never),
      ).then(
        (d) =>
          d as unknown as {
            backups: { total: number; data: AgentBackup[] };
            failed: number;
            failed_deletions: number;
          },
      ),
    retry: false,
  });
  const fix = useMutation({
    mutationFn: (op: 'delete-failed' | 'retry-failed-deletions') =>
      unwrap(
        api.POST(
          `/api/admin/database-agent-hosts/{database_agent_host}/backups/${op}` as never,
          {
            params: { path: { database_agent_host: h.uuid } },
          } as never,
        ),
      ),
    onSuccess: (_d, op) => {
      toast({
        title: op === 'delete-failed' ? 'Failed backups cleared' : 'Trying the deletions again',
        tone: 'ok',
      });
      void qc.invalidateQueries({ queryKey: key });
    },
    onError: fail('That didn’t work'),
  });
  const can = canAdmin('database-agent-hosts.update');
  if (q.isPending) return <Skeleton w="100%" h={60} />;
  if (q.isError)
    return (
      <Alert tone="error" icon="x" title="Couldn’t list the backups">
        {(q.error as Error).message}
      </Alert>
    );
  const { backups, failed, failed_deletions } = q.data;
  return (
    <div className="h0-dba-bk">
      {failed || failed_deletions ? (
        <div className="h0-dba-up">
          <Icon name="help" size={14} />
          <span className="grow">
            {[
              failed ? `${failed} backup${failed === 1 ? '' : 's'} failed` : '',
              failed_deletions ? `${failed_deletions} couldn’t be deleted` : '',
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
          {can && failed ? (
            <Button
              size="sm"
              variant="outline"
              busy={fix.isPending}
              onClick={() => fix.mutate('delete-failed')}
            >
              Clear failed
            </Button>
          ) : null}
          {can && failed_deletions ? (
            <Button
              size="sm"
              variant="outline"
              busy={fix.isPending}
              onClick={() => fix.mutate('retry-failed-deletions')}
            >
              Try deleting again
            </Button>
          ) : null}
        </div>
      ) : null}
      {backups.data.length ? (
        <div className="lst">
          {backups.data.map((b) => (
            <div key={b.uuid} className="h0-dba-i">
              <span className={`dot ${b.is_successful ? 'running' : b.completed ? 'error' : 'starting'}`} />
              <b className="grow">{b.name}</b>
              <span className="mute">
                {b.is_successful ? bytes(b.bytes) : b.completed ? 'Failed' : 'Running'} · {ago(b.created)}
              </span>
            </div>
          ))}
          {backups.total > backups.data.length ? (
            <span className="hint">and {backups.total - backups.data.length} older</span>
          ) : null}
        </div>
      ) : (
        <span className="hint">
          No backups yet. A database backup policy (Backups › Policies) makes them on a schedule.
        </span>
      )}
    </div>
  );
}

function HostDetail({ h }: { h: AgentHost }) {
  const [tab, setTab] = useState<'overview' | 'backups' | 'config'>('overview');
  return (
    <div className="h0-dba-x">
      <Segmented
        label={`${h.name} details`}
        value={tab}
        onChange={setTab}
        options={[
          { value: 'overview', label: 'Overview' },
          { value: 'backups', label: 'Backups' },
          ...(canAdmin('database-agent-hosts.read')
            ? [{ value: 'config' as const, label: 'Configuration' }]
            : []),
        ]}
      />
      {tab === 'overview' ? <HostOverview h={h} /> : null}
      {tab === 'backups' ? <HostBackups h={h} /> : null}
      {tab === 'config' ? (
        <ConfigCard
          title="Agent configuration"
          sub={`The database agent’s own config on ${h.name}, read live from it.`}
          file="config.yml"
          label="Database agent config"
          queryKey={[...HK, h.uuid, 'config']}
          enabled
          offline=""
          ro={!canAdmin('database-agent-hosts.update')}
          secretPaths={AGENT_SECRETS}
          secretsNote="Its token, the database address and registry passwords are blank here: leave them blank to keep them."
          what="The agent"
          load={async () =>
            (await unwrap(
              api.GET('/api/admin/database-agent-hosts/{database_agent_host}/config', {
                params: { path: { database_agent_host: h.uuid } },
              } as never),
            )) as unknown as { config: Json; locked_paths: string[] }
          }
          save={async (patch) =>
            (await unwrap(
              api.PATCH('/api/admin/database-agent-hosts/{database_agent_host}/config', {
                params: { path: { database_agent_host: h.uuid } },
                body: patch,
              } as never),
            )) as { applied: boolean }
          }
        />
      ) : null}
    </div>
  );
}

function Hosts() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: HK,
    queryFn: () => all<AgentHost>('/api/admin/database-agent-hosts', 'database_agent_hosts'),
  });
  const caps = useQuery({
    queryKey: [...HK, 'capacities'],
    queryFn: () =>
      unwrap(api.GET('/api/admin/database-agent-hosts/capacities')).then(
        (d) => (d as unknown as { allocated: Record<string, Alloc> }).allocated,
      ),
    retry: false,
  });
  const ro = !canAdmin('database-agent-hosts.update');
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<AgentHost | null>(null);
  const [del, setDel] = useState<AgentHost | null>(null);
  const [reset, setReset] = useState<AgentHost | null>(null);
  const [shown, setShown] = useState<{ h: AgentHost; token: string } | null>(null);
  const patch = useMutation({
    mutationFn: ({ h, body }: { h: AgentHost; body: Partial<AgentHost>; done: string }) =>
      unwrap(
        api.PATCH('/api/admin/database-agent-hosts/{database_agent_host}', {
          params: { path: { database_agent_host: h.uuid } },
          body: body as never,
        }),
      ),
    onSuccess: (_d, v) => {
      toast({ title: v.done, tone: 'ok' });
      void qc.invalidateQueries({ queryKey: HK });
    },
    onError: fail('That didn’t work'),
  });
  const test = (h: AgentHost) =>
    unwrap(
      api.POST('/api/admin/database-agent-hosts/{database_agent_host}/test', {
        params: { path: { database_agent_host: h.uuid } },
      } as never),
    ).then(() => toast({ title: `${h.name} answers`, tone: 'ok' }), fail(`${h.name} didn’t answer`));
  const showToken = (h: AgentHost) =>
    unwrap(
      api.GET('/api/admin/database-agent-hosts/{database_agent_host}/token', {
        params: { path: { database_agent_host: h.uuid } },
      } as never),
    ).then((d) => setShown({ h, token: (d as { token: string }).token }), fail('Couldn’t read the token'));
  const doReset = useMutation({
    mutationFn: (h: AgentHost) =>
      unwrap(
        api.POST('/api/admin/database-agent-hosts/{database_agent_host}/reset-token', {
          params: { path: { database_agent_host: h.uuid } },
        } as never),
      ),
    onSuccess: (d, h) => {
      setReset(null);
      setShown({ h, token: (d as { token: string }).token });
    },
    onError: fail('Couldn’t make a new token'),
  });
  const remove = useMutation({
    mutationFn: (h: AgentHost) =>
      unwrap(
        api.DELETE('/api/admin/database-agent-hosts/{database_agent_host}', {
          params: { path: { database_agent_host: h.uuid } },
          body: { force: false },
        } as never),
      ),
    onSuccess: (_d, h) => {
      setDel(null);
      toast({ title: `${h.name} removed`, tone: 'ok' });
      void qc.invalidateQueries({ queryKey: HK });
    },
    onError: fail('Couldn’t remove the agent'),
  });

  return (
    <>
      <div className="h0-tabbar">
        <span className="hint grow">Machines that run database containers for servers.</span>
        {canAdmin('database-agent-hosts.create') ? (
          <Button variant="primary" icon="plus" onClick={() => setAdding(true)}>
            Add agent
          </Button>
        ) : null}
      </div>
      <div
        className="acard atb"
        style={{ ['--cols' as string]: '28px minmax(0,1.3fr) minmax(0,1.2fr) 120px 120px 32px' }}
      >
        <div className="r h">
          <span />
          <span>Agent</span>
          <span className="x">In use</span>
          <span className="x">New databases</span>
          <span className="x">Maintenance</span>
          <span />
        </div>
        {q.isPending ? (
          <Skeleton w="100%" h={90} />
        ) : q.isError ? (
          <div className="erow">
            <b>Database agents aren’t available</b>
            {(q.error as Error).message}
          </div>
        ) : q.data.length ? (
          q.data.map((h) => {
            const a = caps.data?.[h.uuid] ?? { instances: 0, cpu: 0, memory: 0, disk: 0 };
            const kinds = KINDS.filter((k) => h.types[k.id]?.enabled).map((k) => k.label);
            const isOpen = open === h.uuid;
            return (
              <div key={h.uuid} className={isOpen ? 'h0-dba-row open' : 'h0-dba-row'}>
                <div className="r">
                  <button
                    type="button"
                    className="ib h0-dba-tg"
                    aria-expanded={isOpen}
                    aria-label={`${isOpen ? 'Close' : 'Open'} ${h.name}`}
                    onClick={() => setOpen(isOpen ? null : h.uuid)}
                  >
                    <Icon name="chevr" size={14} />
                  </button>
                  <span className="nm">
                    <b>{h.name}</b>
                    <small>
                      {kinds.length ? kinds.join(' · ') : 'No kinds on'} · {a.instances}{' '}
                      {a.instances === 1 ? 'database' : 'databases'}
                    </small>
                  </span>
                  <span className="x h0-dba-ms">
                    <Meter label="Memory" used={a.memory} max={h.memory} />
                    <Meter label="Disk" used={a.disk} max={h.disk} />
                  </span>
                  <span className="x">
                    <Switch
                      label={`${h.name} takes new databases`}
                      checked={h.deployment_enabled}
                      disabled={ro || patch.isPending}
                      onChange={(v) =>
                        patch.mutate({
                          h,
                          body: { deployment_enabled: v },
                          done: v ? `${h.name} takes new databases` : `${h.name} takes no new databases`,
                        })
                      }
                    />
                  </span>
                  <span className="x">
                    <Switch
                      label={`${h.name} in maintenance`}
                      checked={h.maintenance_enabled}
                      disabled={ro || patch.isPending}
                      onChange={(v) =>
                        patch.mutate({
                          h,
                          body: { maintenance_enabled: v },
                          done: v ? `${h.name} is in maintenance` : `${h.name} is back`,
                        })
                      }
                    />
                  </span>
                  <span className="acts">
                    <Menu
                      trigger={<IconButton icon="dots" label={`Actions for ${h.name}`} />}
                      items={[
                        ...(ro
                          ? []
                          : [{ label: 'Edit…', icon: 'edit' as const, onSelect: () => setEditing(h) }]),
                        { label: 'Test connection', icon: 'refresh', onSelect: () => void test(h) },
                        ...(canAdmin('database-agent-hosts.read')
                          ? [{ label: 'Show token', icon: 'key' as const, onSelect: () => void showToken(h) }]
                          : []),
                        ...(ro
                          ? []
                          : [
                              {
                                label: 'Make a new token…',
                                icon: 'lock' as const,
                                onSelect: () => setReset(h),
                              },
                            ]),
                        ...(canAdmin('database-agent-hosts.delete')
                          ? [
                              { kind: 'separator' as const },
                              {
                                label: 'Remove…',
                                icon: 'trash' as const,
                                danger: true,
                                onSelect: () => setDel(h),
                              },
                            ]
                          : []),
                      ]}
                    />
                  </span>
                </div>
                {isOpen ? <HostDetail h={h} /> : null}
              </div>
            );
          })
        ) : (
          <EmptyState icon="layers" title="No database agents">
            Add one to give servers their own Postgres, MariaDB, MongoDB or Redis.
          </EmptyState>
        )}
      </div>
      {adding ? <HostDialog open onOpenChange={setAdding} /> : null}
      {editing ? <HostDialog open host={editing} onOpenChange={(o) => !o && setEditing(null)} /> : null}
      {shown ? <TokenReveal host={shown.h} token={shown.token} onClose={() => setShown(null)} /> : null}
      <ConfirmDialog
        open={!!reset}
        onOpenChange={(o) => !o && setReset(null)}
        tone="bad"
        icon="lock"
        title={`Make a new token for ${reset?.name}?`}
        description="The old one stops working at once; the agent can’t be reached until its config has the new one."
        typeToConfirm={reset?.name}
        confirmLabel="Make a new token"
        busy={doReset.isPending}
        onConfirm={() => reset && doReset.mutate(reset)}
      />
      <ConfirmDialog
        open={!!del}
        onOpenChange={(o) => !o && setDel(null)}
        tone="bad"
        title={`Remove ${del?.name}?`}
        description="Only an agent with no databases left can be removed. Nothing on the machine is deleted."
        confirmLabel="Remove agent"
        busy={remove.isPending}
        onConfirm={() => del && remove.mutate(del)}
      />
    </>
  );
}

/* ---------------- templates ---------------- */

function TemplateDialog({
  open,
  t,
  onOpenChange,
}: {
  open: boolean;
  t?: Template | null;
  onOpenChange: (o: boolean) => void;
}) {
  const qc = useQueryClient();
  const [f, setF] = useState(() => ({
    name: t?.name ?? '',
    description: t?.description ?? '',
    type: (t?.type ?? 'postgres') as DbKind,
    images: kvText(t?.docker_images ?? { Default: '' }),
    env: kvText(t?.env ?? {}),
    volumes: kvText(t?.volumes ?? {}),
    socket: t?.socket_path ?? '',
    uid: String(t?.image_uid ?? 999),
    gid: String(t?.image_gid ?? 999),
    memory: String(t?.memory ?? 512),
    swap: String(t?.swap ?? 0),
    disk: String(t?.disk ?? 2048),
    cpu: String(t?.cpu ?? 100),
  }));
  const num = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF({ ...f, [k]: e.target.value.replace(/[^\d-]/g, '') });
  const images = parseKv(f.images);
  const save = useMutation({
    mutationFn: async () => {
      const body = {
        name: f.name.trim(),
        description: f.description.trim() || null,
        docker_images: images,
        env: parseKv(f.env),
        volumes: parseKv(f.volumes),
        socket_path: f.socket.trim(),
        image_uid: Number(f.uid),
        image_gid: Number(f.gid),
        memory: Number(f.memory),
        swap: Number(f.swap),
        disk: Number(f.disk),
        cpu: Number(f.cpu),
      };
      if (t)
        await unwrap(
          api.PATCH('/api/admin/database-agent-templates/{database_agent_template}', {
            params: { path: { database_agent_template: t.uuid } },
            body: body as never,
          }),
        );
      else
        await unwrap(
          api.POST('/api/admin/database-agent-templates', {
            body: { ...body, type: f.type, deployment_enabled: true } as never,
          }),
        );
    },
    onSuccess: () => {
      toast({ title: t ? `${f.name} saved` : `${f.name} made`, tone: 'ok' });
      void qc.invalidateQueries({ queryKey: TK });
      onOpenChange(false);
    },
    onError: fail('Couldn’t save the template'),
  });
  const ok =
    f.name.trim() &&
    Object.values(images).some(Boolean) &&
    f.socket.trim() &&
    Number(f.memory) > 0 &&
    Number(f.disk) > 0;
  return (
    <RichDialog
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      icon="box"
      iconTone="acc"
      title={t ? `Edit ${t.name}` : 'New database template'}
      description="What a new database container is made from. Changing it offers an update to databases made from it."
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="primary" busy={save.isPending} disabled={!ok} onClick={() => save.mutate()}>
            {t ? 'Save' : 'Make template'}
          </Button>
        </>
      }
    >
      <div className="h0-row2">
        <LInput label="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <label className="fl">
          <span>Kind</span>
          <select
            className="inp"
            value={f.type}
            disabled={!!t}
            onChange={(e) => setF({ ...f, type: e.target.value as DbKind })}
          >
            {KINDS.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <LInput
        label="Description"
        value={f.description}
        onChange={(e) => setF({ ...f, description: e.target.value })}
      />
      <div className="fl">
        <label htmlFor="dbt-img">Images</label>
        <textarea
          id="dbt-img"
          className="inp mono h0-kv"
          rows={2}
          value={f.images}
          onChange={(e) => setF({ ...f, images: e.target.value })}
          placeholder="Postgres 17 = postgres:17-alpine"
        />
        <small className="hint">One per line: label = image.</small>
      </div>
      <div className="h0-row2">
        <LInput
          label="Socket path"
          className="mono"
          value={f.socket}
          onChange={(e) => setF({ ...f, socket: e.target.value })}
        />
        <div className="h0-row2">
          <LInput label="User id" inputMode="numeric" value={f.uid} onChange={num('uid')} />
          <LInput label="Group id" inputMode="numeric" value={f.gid} onChange={num('gid')} />
        </div>
      </div>
      <div className="h0-row4">
        <LInput label="Memory (MB)" inputMode="numeric" value={f.memory} onChange={num('memory')} />
        <LInput label="Swap (MB)" inputMode="numeric" value={f.swap} onChange={num('swap')} />
        <LInput label="Disk (MB)" inputMode="numeric" value={f.disk} onChange={num('disk')} />
        <LInput label="CPU (%)" inputMode="numeric" value={f.cpu} onChange={num('cpu')} />
      </div>
      <details className="h0-adv">
        <summary>Environment and volumes</summary>
        <label className="fl">
          <span>Environment</span>
          <textarea
            className="inp mono h0-kv"
            rows={4}
            value={f.env}
            onChange={(e) => setF({ ...f, env: e.target.value })}
            placeholder="POSTGRES_INITDB_ARGS = --auth=scram-sha-256"
          />
        </label>
        <label className="fl">
          <span>Volumes</span>
          <textarea
            className="inp mono h0-kv"
            rows={3}
            value={f.volumes}
            onChange={(e) => setF({ ...f, volumes: e.target.value })}
            placeholder="data = /var/lib/postgresql/data"
          />
        </label>
      </details>
    </RichDialog>
  );
}

/** Moves databases made from a template onto its current version (POST …/instances/update {type: outdated}). */
function UpdateDatabases({ t, onClose }: { t: Template; onClose: () => void }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: [...TK, t.uuid, 'instances'],
    queryFn: () =>
      unwrap(
        api.GET('/api/admin/database-agent-templates/{database_agent_template}/instances', {
          params: { path: { database_agent_template: t.uuid }, query: { page: 1, per_page: 100 } },
        } as never),
      ).then(
        (d) =>
          (
            d as unknown as {
              instances: {
                total: number;
                data: { uuid: string; name: string; update_available: boolean; server: { name: string } }[];
              };
            }
          ).instances,
      ),
    retry: false,
  });
  const out = (q.data?.data ?? []).filter((i) => i.update_available);
  const go = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST('/api/admin/database-agent-templates/{database_agent_template}/instances/update', {
          params: { path: { database_agent_template: t.uuid } },
          body: { instances: { type: 'outdated' } },
        } as never),
      ).then((d) => (d as unknown as { updated: number }).updated),
    onSuccess: (n) => {
      toast({
        title: n ? `Updating ${n} database${n === 1 ? '' : 's'}` : 'Nothing needed updating',
        tone: n ? 'working' : 'ok',
      });
      void qc.invalidateQueries({ queryKey: [...TK, t.uuid] });
      onClose();
    },
    onError: fail('Couldn’t update the databases'),
  });
  return (
    <ConfirmDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`Update databases made from ${t.name}?`}
      description={`Each one moves to version ${t.version} of the template: its container restarts with the new image and limits. The data stays.`}
      confirmLabel={out.length ? `Update ${out.length}` : 'Close'}
      busy={go.isPending || q.isPending}
      onConfirm={() => (out.length ? go.mutate() : onClose())}
    >
      {q.isPending ? (
        <Skeleton w="100%" h={60} />
      ) : out.length ? (
        <ul className="h0-dba-upl">
          {out.slice(0, 8).map((i) => (
            <li key={i.uuid}>
              <b>{i.name}</b>
              <span className="mute">{i.server.name}</span>
            </li>
          ))}
          {out.length > 8 ? <li className="mute">and {out.length - 8} more</li> : null}
        </ul>
      ) : (
        <p className="hint">
          {q.data?.total
            ? `All ${q.data.total} databases made from it are up to date.`
            : 'No databases are made from it yet.'}
        </p>
      )}
    </ConfirmDialog>
  );
}

function Templates() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: TK,
    queryFn: () => all<Template>('/api/admin/database-agent-templates', 'database_agent_templates'),
  });
  const ro = !canAdmin('database-agent-templates.update');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Template | null>(null);
  const [del, setDel] = useState<Template | null>(null);
  const [upd, setUpd] = useState<Template | null>(null);
  const run = useMutation({
    mutationFn: async ({ t, op }: { t: Template; op: 'dup' | 'del' | 'on' | 'off' }) => {
      const P = { params: { path: { database_agent_template: t.uuid } } };
      if (op === 'dup')
        return unwrap(
          api.POST('/api/admin/database-agent-templates/{database_agent_template}/duplicate', {
            ...P,
            body: { name: `${t.name} copy` },
          } as never),
        );
      if (op === 'del')
        return unwrap(
          api.DELETE('/api/admin/database-agent-templates/{database_agent_template}', P as never),
        );
      return unwrap(
        api.PATCH('/api/admin/database-agent-templates/{database_agent_template}', {
          ...P,
          body: { deployment_enabled: op === 'on' },
        } as never),
      );
    },
    onSuccess: (_d, { t, op }) => {
      if (op === 'del') setDel(null);
      toast({
        title:
          op === 'dup'
            ? `Made ${t.name} copy`
            : op === 'del'
              ? `${t.name} deleted`
              : op === 'on'
                ? `${t.name} is offered`
                : `${t.name} isn’t offered`,
        tone: 'ok',
      });
      void qc.invalidateQueries({ queryKey: TK });
    },
    onError: fail('That didn’t work'),
  });
  return (
    <>
      <div className="h0-tabbar">
        <span className="hint grow">What a new database container is made from.</span>
        {canAdmin('database-agent-templates.create') ? (
          <Button variant="primary" icon="plus" onClick={() => setAdding(true)}>
            New template
          </Button>
        ) : null}
      </div>
      <div
        className="acard atb"
        style={{ ['--cols' as string]: '28px minmax(0,1.4fr) 100px minmax(0,1fr) 70px 110px 32px' }}
      >
        <div className="r h">
          <span />
          <span>Template</span>
          <span className="x">Kind</span>
          <span className="x">Gets</span>
          <span className="x">Version</span>
          <span className="x">Offered</span>
          <span />
        </div>
        {q.isPending ? (
          <Skeleton w="100%" h={90} />
        ) : q.isError ? (
          <div className="erow">
            <b>Templates aren’t available</b>
            {(q.error as Error).message}
          </div>
        ) : q.data.length ? (
          q.data.map((t) => (
            <div className="r" key={t.uuid}>
              <span className="tile h0-tile28" style={{ background: 'var(--w2)' }}>
                <Icon name="box" size={14} />
              </span>
              <span className="nm">
                <b>{t.name}</b>
                <small className="mono">{Object.values(t.docker_images)[0] ?? '—'}</small>
              </span>
              <span className="x">{kindName(t.type)}</span>
              <span className="x mute" style={{ fontSize: 12.5 }}>
                {bytes(t.memory * MB)} · {bytes(t.disk * MB)} · {t.cpu} % CPU
              </span>
              <span className="x mono">v{t.version}</span>
              <span className="x">
                <Switch
                  label={`${t.name} offered for new databases`}
                  checked={t.deployment_enabled}
                  disabled={ro || run.isPending}
                  onChange={(v) => run.mutate({ t, op: v ? 'on' : 'off' })}
                />
              </span>
              <span className="acts">
                <Menu
                  trigger={<IconButton icon="dots" label={`Actions for ${t.name}`} />}
                  items={[
                    ...(ro
                      ? []
                      : [
                          { label: 'Edit…', icon: 'edit' as const, onSelect: () => setEditing(t) },
                          {
                            label: 'Update its databases…',
                            icon: 'refresh' as const,
                            onSelect: () => setUpd(t),
                          },
                        ]),
                    ...(canAdmin('database-agent-templates.create')
                      ? [
                          {
                            label: 'Duplicate',
                            icon: 'copy' as const,
                            onSelect: () => run.mutate({ t, op: 'dup' }),
                          },
                        ]
                      : []),
                    ...(canAdmin('database-agent-templates.delete')
                      ? [
                          { kind: 'separator' as const },
                          {
                            label: 'Delete…',
                            icon: 'trash' as const,
                            danger: true,
                            onSelect: () => setDel(t),
                          },
                        ]
                      : []),
                  ]}
                />
              </span>
            </div>
          ))
        ) : (
          <EmptyState icon="box" title="No templates">
            Make one per database kind you want to offer.
          </EmptyState>
        )}
      </div>
      {adding ? <TemplateDialog open onOpenChange={setAdding} /> : null}
      {upd ? <UpdateDatabases t={upd} onClose={() => setUpd(null)} /> : null}
      {editing ? <TemplateDialog open t={editing} onOpenChange={(o) => !o && setEditing(null)} /> : null}
      <ConfirmDialog
        open={!!del}
        onOpenChange={(o) => !o && setDel(null)}
        tone="bad"
        title={`Delete ${del?.name}?`}
        description="Databases already made from it keep running; it can’t be used for new ones."
        confirmLabel="Delete template"
        busy={run.isPending}
        onConfirm={() => del && run.mutate({ t: del, op: 'del' })}
      />
    </>
  );
}

export function DatabaseAgents() {
  const [tab, setTab] = useState<'hosts' | 'templates'>('hosts');
  return (
    <div className="adm2">
      <nav className="crumb" aria-label="Breadcrumb">
        <Link className="cr" to="/manage/nodes">
          Infrastructure
        </Link>
        <Icon name="chevr" size={14} />
        <span>Database agents</span>
      </nav>
      <div className="scr-h">
        <div className="grow">
          <h2>Database agents</h2>
          <p>Calagopus’ own database containers for servers: where they run and what they are made from.</p>
        </div>
      </div>
      <Tabs
        value={tab}
        onChange={setTab}
        label="Database agents"
        items={[
          { value: 'hosts', label: 'Hosts' },
          { value: 'templates', label: 'Templates' },
        ]}
      >
        <TabPanel value="hosts">
          <Hosts />
        </TabPanel>
        <TabPanel value="templates">
          <Templates />
        </TabPanel>
      </Tabs>
    </div>
  );
}
