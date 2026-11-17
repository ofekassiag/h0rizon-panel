// Admin › Backups › New / Edit target (a Dialog: pick-and-do, D-031) and Test. Calagopus calls these "backup
// configurations". Routes [Verified: openapi 1.2.9; panel shared/src/models/backup_configuration.rs]:
//  - POST /api/admin/backup-configurations {name, maintenance_enabled, shared, backup_disk, backup_configs}
//  - PATCH …/{backup_configuration} (same fields, all optional). `backup_configs` is replaced whole, so the body
//    always starts from the saved object and only the fields the admin touched change.
//  - POST …/test {node_uuid, backup_disk, backup_configs} → {successful, duration_ms, error}
// The admin GET returns `backup_configs` decrypted. Secrets (S3 secret key, PBS token secret, Kopia password, Restic
// environment values) are never rendered: they show as Set / Not set and go back unchanged unless replaced, the
// same write-only pattern as Settings › Email.
import { api, unwrap } from '@h0/core/api/client';
import {
  Alert,
  Button,
  Checkbox,
  Field,
  IconButton,
  Input,
  RichDialog,
  Select,
  Skeleton,
  SwitchRow,
  toast,
} from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { all } from './api';

export const DISK: Record<string, string> = {
  local: 'On the node',
  s3: 'S3 storage',
  'ddup-bak': 'ddup-bak',
  btrfs: 'Btrfs snapshots',
  zfs: 'ZFS snapshots',
  restic: 'Restic',
  'proxmox-backup-server': 'Proxmox Backup Server',
  kopia: 'Kopia',
};
/** backup_disk → its key in backup_configs */
const CFG: Record<string, 's3' | 'restic' | 'pbs' | 'kopia' | undefined> = {
  s3: 's3',
  restic: 'restic',
  'proxmox-backup-server': 'pbs',
  kopia: 'kopia',
};
/** which fields of each config are secret */
const SECRET: Record<string, string[]> = { s3: ['secret_key'], pbs: ['token_secret'], kopia: ['password'] };
const BLANK: Record<string, Record<string, unknown>> = {
  s3: {
    access_key: '',
    secret_key: '',
    bucket: '',
    region: '',
    endpoint: '',
    path_style: false,
    part_size: 0,
  },
  restic: { repository: '', retry_lock_seconds: 0, environment: {}, prune_jobs: [] },
  pbs: { url: '', datastore: '', token_id: '', token_secret: '' },
  kopia: { url: '', username: '', password: '', tags: {} },
};

type Obj = Record<string, unknown>;
export interface TargetFull {
  uuid: string;
  name: string;
  maintenance_enabled: boolean;
  shared: boolean;
  backup_disk: string;
  backup_configs?: Obj | null;
}
export interface TargetForm {
  name: string;
  maintenance_enabled: boolean;
  shared: boolean;
  backup_disk: string;
  /** edits to the current kind's config, merged over the saved one */
  cfg: Obj;
}

export const targetForm = (t?: TargetFull | null): TargetForm => ({
  name: t?.name ?? '',
  maintenance_enabled: t?.maintenance_enabled ?? false,
  shared: t?.shared ?? false,
  backup_disk: t?.backup_disk ?? 'local',
  cfg: {},
});

/** The configs to send: the saved object with the current kind's edits on top (secrets kept unless replaced). */
export function targetConfigs(saved: Obj | null | undefined, f: TargetForm): Obj {
  const out: Obj = { ...(saved ?? {}) };
  const k = CFG[f.backup_disk];
  if (k) out[k] = { ...BLANK[k], ...((saved?.[k] as Obj | null) ?? {}), ...f.cfg };
  return out;
}

/** A target's config is complete when every required field (secrets included) has a value. */
export function targetMissing(saved: Obj | null | undefined, f: TargetForm): string[] {
  const k = CFG[f.backup_disk];
  if (!k) return [];
  const c = targetConfigs(saved, f)[k] as Obj;
  const req: Record<string, string[]> = {
    s3: ['access_key', 'secret_key', 'bucket', 'region', 'endpoint'],
    restic: ['repository'],
    pbs: ['url', 'datastore', 'token_id', 'token_secret'],
    kopia: ['url', 'username', 'password'],
  };
  return (req[k] ?? []).filter((x) => !String(c[x] ?? '').trim());
}

const kv = (o: unknown) =>
  Object.entries((o as Record<string, string> | null) ?? {})
    .map(([a, b]) => `${a}=${b}`)
    .join('\n');
export const parseKv = (t: string) =>
  Object.fromEntries(
    t
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.includes('='))
      .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
  );

export function TargetDialog({
  target,
  open,
  onOpenChange,
}: {
  /** null: a new target */
  target: TargetFull | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const qc = useQueryClient();
  const [f, setF] = useState<TargetForm>(() => targetForm(target));
  const [busy, setBusy] = useState(false);
  const [testNode, setTestNode] = useState('');
  const [test, setTest] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const nodes = useQuery({
    queryKey: ['admin', 'nodes', 'plain'],
    enabled: open,
    queryFn: () => all<{ uuid: string; name: string }>('/api/admin/nodes', 'nodes'),
  });
  const saved = target?.backup_configs ?? null;
  const k = CFG[f.backup_disk];
  const cur = (k ? targetConfigs(saved, f)[k] : {}) as Obj;
  const setCfg = (patch: Obj) => setF({ ...f, cfg: { ...f.cfg, ...patch } });
  const missing = targetMissing(saved, f);
  const close = (o: boolean) => {
    if (!o) {
      setF(targetForm(target));
      setTest(null);
    }
    onOpenChange(o);
  };
  const body = () => ({
    name: f.name.trim(),
    maintenance_enabled: f.maintenance_enabled,
    shared: f.shared,
    backup_disk: f.backup_disk,
    backup_configs: targetConfigs(saved, f),
  });
  const save = async () => {
    setBusy(true);
    try {
      if (target)
        await unwrap(
          api.PATCH('/api/admin/backup-configurations/{backup_configuration}', {
            params: { path: { backup_configuration: target.uuid } },
            body: body(),
          } as never),
        );
      else await unwrap(api.POST('/api/admin/backup-configurations', { body: body() } as never));
      toast({ title: target ? `${f.name.trim()} saved` : `${f.name.trim()} added`, tone: 'ok' });
      await qc.invalidateQueries({ queryKey: ['admin', 'backup-configurations'] });
      close(false);
    } catch (e) {
      toast({ title: 'Couldn’t save the target', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const runTest = async () => {
    setTesting(true);
    setTest(null);
    try {
      const r = (await unwrap(
        api.POST('/api/admin/backup-configurations/test', {
          body: { node_uuid: testNode, backup_disk: f.backup_disk, backup_configs: targetConfigs(saved, f) },
        } as never),
      )) as { successful: boolean; duration_ms: number; error?: string | null };
      setTest(
        r.successful
          ? { ok: true, text: `It works (${r.duration_ms} ms).` }
          : { ok: false, text: r.error || 'The node couldn’t use it.' },
      );
    } catch (e) {
      setTest({ ok: false, text: (e as Error).message });
    } finally {
      setTesting(false);
    }
  };
  const text = (key: string, label: string, hint?: string, mono = true) => (
    <Field label={label} hint={hint}>
      {({ id }) => (
        <Input
          id={id}
          mono={mono}
          value={String(cur[key] ?? '')}
          onChange={(e) => setCfg({ [key]: e.target.value })}
        />
      )}
    </Field>
  );
  const secret = (key: string, label: string) => {
    const isSet = !!String((saved?.[k as string] as Obj | undefined)?.[key] ?? '');
    const typed = key in f.cfg;
    return (
      <Field
        label={label}
        hint={isSet && !typed ? 'Set · type to replace it' : 'Stored encrypted and never shown again.'}
      >
        {({ id }) => (
          <Input
            id={id}
            type="password"
            autoComplete="new-password"
            placeholder={isSet ? '••••••••' : ''}
            value={typed ? String(f.cfg[key] ?? '') : ''}
            onChange={(e) => {
              const n = { ...f.cfg };
              if (e.target.value === '') delete n[key];
              else n[key] = e.target.value;
              setF({ ...f, cfg: n });
            }}
          />
        )}
      </Field>
    );
  };
  return (
    <RichDialog
      open={open}
      onOpenChange={close}
      size="md"
      icon="archive"
      iconTone="neutral"
      title={target ? `Edit ${target.name}` : 'New backup target'}
      description="Where servers that use it keep their backups."
      footerStart={
        <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
          <Select
            inline
            label="Node to test from"
            value={testNode}
            placeholder="Test from…"
            onChange={setTestNode}
            options={(nodes.data ?? []).map((n) => ({ value: n.uuid, label: n.name }))}
          />
          <Button
            variant="ghost"
            busy={testing}
            disabled={!testNode || missing.length > 0}
            onClick={() => void runTest()}
          >
            Test
          </Button>
        </span>
      }
      footer={
        <>
          <Button variant="outline" size="lg" onClick={() => close(false)}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="lg"
            busy={busy}
            disabled={!f.name.trim() || missing.length > 0}
            onClick={() => void save()}
          >
            {target ? 'Save' : 'Add target'}
          </Button>
        </>
      }
    >
      {test ? (
        <Alert
          tone={test.ok ? 'ok' : 'error'}
          icon={test.ok ? 'check' : 'x'}
          title={test.ok ? 'Test passed' : 'Test failed'}
        >
          {test.text}
        </Alert>
      ) : null}
      <Field label="Name">
        {({ id }) => <Input id={id} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />}
      </Field>
      <Field label="Storage">
        {({ id }) => (
          <Select
            id={id}
            value={f.backup_disk}
            onChange={(v) => setF({ ...f, backup_disk: v, cfg: {} })}
            options={Object.entries(DISK).map(([value, label]) => ({ value, label }))}
          />
        )}
      </Field>
      {k === 's3' ? (
        <>
          {text('endpoint', 'Endpoint', 'https://s3.eu-central-1.amazonaws.com or your provider’s address.')}
          <div className="row2">
            {text('region', 'Region')}
            {text('bucket', 'Bucket')}
          </div>
          {text('access_key', 'Access key')}
          {secret('secret_key', 'Secret key')}
          <div className="row2">
            <Field label="Compression">
              {({ id }) => (
                <Select
                  id={id}
                  value={String(cur.compression_type ?? 'none')}
                  onChange={(v) => setCfg({ compression_type: v })}
                  options={['none', 'gz', 'xz', 'lzip', 'bz2', 'lz4', 'zstd'].map((x) => ({
                    value: x,
                    label: x === 'none' ? 'None' : x,
                  }))}
                />
              )}
            </Field>
            <Field label="Upload part size" hint="MB; 0 lets Wings choose.">
              {({ id }) => (
                <Input
                  id={id}
                  inputMode="numeric"
                  value={String(Math.round(Number(cur.part_size ?? 0) / 1048576))}
                  onChange={(e) =>
                    setCfg({ part_size: Number(e.target.value.replace(/\D/g, '') || 0) * 1048576 })
                  }
                />
              )}
            </Field>
          </div>
          <SwitchRow
            title="Path-style addresses"
            description="Bucket in the path, not the hostname (MinIO and some other providers)."
            checked={!!cur.path_style}
            onChange={(v) => setCfg({ path_style: v })}
          />
        </>
      ) : k === 'pbs' ? (
        <>
          {text('url', 'Server address', 'https://pbs.example.com:8007')}
          <div className="row2">
            {text('datastore', 'Datastore')}
            {text('namespace', 'Namespace', 'Optional.')}
          </div>
          {text('token_id', 'Token id', 'user@pbs!token')}
          {secret('token_secret', 'Token secret')}
          <div className="row2">
            {text('fingerprint', 'Certificate fingerprint', 'For a self-signed certificate.')}
            {text('backup_id_prefix', 'Backup id prefix', 'Optional.')}
          </div>
        </>
      ) : k === 'kopia' ? (
        <>
          {text('url', 'Server address')}
          {text('username', 'Username')}
          {secret('password', 'Password')}
          {text('fingerprint', 'Certificate fingerprint', 'For a self-signed certificate.')}
          <Field label="Tags" hint="One per line, as name=value.">
            {({ id }) => (
              <textarea
                id={id}
                className="inp mono"
                rows={3}
                style={{ width: '100%', height: 'auto', padding: 10, resize: 'vertical' }}
                defaultValue={kv(cur.tags)}
                onChange={(e) => setCfg({ tags: parseKv(e.target.value) })}
              />
            )}
          </Field>
        </>
      ) : k === 'restic' ? (
        <ResticFields
          cur={cur}
          savedEnv={Object.keys(((saved?.restic as Obj | undefined)?.environment as Obj | undefined) ?? {})}
          nodes={nodes.data}
          setCfg={setCfg}
          text={text}
        />
      ) : (
        <span className="hint">
          {f.backup_disk === 'local'
            ? 'Backups stay on each server’s own node.'
            : 'Uses the node’s own file system; nothing else to set here.'}
        </span>
      )}
      <SwitchRow
        title="Reachable from every node"
        description="Backups aren’t copied when a server moves to another node."
        checked={f.shared}
        onChange={(v) => setF({ ...f, shared: v })}
      />
      <SwitchRow
        title="Paused"
        description="Servers using it can’t make new backups or manage the ones there."
        checked={f.maintenance_enabled}
        onChange={(v) => setF({ ...f, maintenance_enabled: v })}
      />
      {missing.length ? (
        <span className="hint">Still needed: {missing.join(', ').replaceAll('_', ' ')}.</span>
      ) : null}
    </RichDialog>
  );
}

function ResticFields({
  cur,
  savedEnv,
  nodes,
  setCfg,
  text,
}: {
  cur: Obj;
  savedEnv: string[];
  nodes: { uuid: string; name: string }[] | undefined;
  setCfg: (p: Obj) => void;
  text: (key: string, label: string, hint?: string) => React.ReactNode;
}) {
  const [env, setEnv] = useState<string | null>(null);
  const jobs = (cur.prune_jobs as { cron: string; nodes: string[] }[] | undefined) ?? [];
  const setJobs = (j: typeof jobs) => setCfg({ prune_jobs: j });
  return (
    <>
      {text('repository', 'Repository', 's3:https://…/bucket, sftp:user@host:/path, rest:https://…')}
      <Field label="Wait for a lock" hint="Seconds to retry when the repository is locked.">
        {({ id }) => (
          <Input
            id={id}
            inputMode="numeric"
            value={String(cur.retry_lock_seconds ?? 0)}
            onChange={(e) => setCfg({ retry_lock_seconds: Number(e.target.value.replace(/\D/g, '') || 0) })}
          />
        )}
      </Field>
      <Field
        label="Environment"
        hint={
          env === null
            ? savedEnv.length
              ? `Set: ${savedEnv.join(', ')}. Values are never shown.`
              : 'None set (RESTIC_PASSWORD and your storage keys go here).'
            : 'One per line, NAME=value. Replaces every variable.'
        }
      >
        {({ id }) =>
          env === null ? (
            <Button id={id} variant="outline" size="sm" onClick={() => setEnv('')}>
              {savedEnv.length ? 'Replace environment…' : 'Set environment…'}
            </Button>
          ) : (
            <textarea
              id={id}
              className="inp mono"
              rows={4}
              autoComplete="off"
              spellCheck={false}
              style={{ width: '100%', height: 'auto', padding: 10, resize: 'vertical' }}
              value={env}
              onChange={(e) => {
                setEnv(e.target.value);
                setCfg({ environment: parseKv(e.target.value) });
              }}
            />
          )
        }
      </Field>
      <div>
        <b style={{ display: 'block', marginBottom: 6 }}>Prune jobs</b>
        {jobs.map((j, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: jobs have no id
          <div key={i} className="acard" style={{ padding: 10, marginBottom: 8, display: 'grid', gap: 8 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <Input
                aria-label={`Prune job ${i + 1} schedule`}
                mono
                value={j.cron}
                placeholder="0 4 * * 0"
                onChange={(e) => setJobs(jobs.map((x, n) => (n === i ? { ...x, cron: e.target.value } : x)))}
              />
              <IconButton
                icon="trash"
                label={`Remove prune job ${i + 1}`}
                onClick={() => setJobs(jobs.filter((_, n) => n !== i))}
              />
            </div>
            {nodes ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 14px' }}>
                {nodes.map((nd) => (
                  <span key={nd.uuid} style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                    <Checkbox
                      label={`Prune job ${i + 1} on ${nd.name}`}
                      checked={j.nodes.includes(nd.uuid)}
                      onChange={(on) =>
                        setJobs(
                          jobs.map((x, n) =>
                            n === i
                              ? {
                                  ...x,
                                  nodes: on ? [...x.nodes, nd.uuid] : x.nodes.filter((y) => y !== nd.uuid),
                                }
                              : x,
                          ),
                        )
                      }
                    />
                    <span aria-hidden="true">{nd.name}</span>
                  </span>
                ))}
              </div>
            ) : (
              <Skeleton w="100%" h={20} />
            )}
          </div>
        ))}
        <Button
          variant="ghost"
          size="sm"
          icon="plus"
          onClick={() => setJobs([...jobs, { cron: '0 4 * * 0', nodes: [] }])}
        >
          Add prune job
        </Button>
      </div>
    </>
  );
}

export { SECRET };
