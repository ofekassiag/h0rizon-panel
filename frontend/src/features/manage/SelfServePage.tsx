import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { confirmDialog, promptDialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { Select } from '@/components/ui/Select';
import { Loading, Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { ApiError, api, unwrap } from '@/lib/api/client';
import {
  getSelfServeConfig,
  listQuotas,
  putSelfServeConfig,
  type SelfServeConfig,
  selfServeAdminKey,
  selfServeKey,
  setQuota,
} from '@/lib/api/h0rizon';
import { useAccount } from '@/lib/api/queries';
import { mib } from '@/lib/format';
import { getCurseForgeStatus, putCurseForgeKey } from '@/lib/market';
import { toast, toastError } from '@/stores/toast';

/**
 * Admin settings for self-serve server creation (extension v0.2, ADR 0005): the master switch, where servers go
 * (node, egg), what each gets, and per-user quotas. Everyone without a quota has 0 (D-007). Route: /manage/selfserve.
 */
const errMsg = (e: unknown, f: string) => (e instanceof ApiError ? e.messages.join(' ') || f : f);
const RULES: [keyof SelfServeConfig, string, number, number][] = [
  ['memory_mb', 'Memory (MiB)', 256, 1_048_576],
  ['disk_mb', 'Disk (MiB)', 1024, 104_857_600],
  ['cpu_percent', 'CPU (%; 100 = one core, 0 = unlimited)', 0, 10_000],
  ['port_start', 'First port', 1024, 65_535],
  ['port_end', 'Last port', 1024, 65_535],
  ['backups', 'Backups per server', 0, 100],
  ['schedules', 'Schedules per server', 0, 100],
];

export function validateConfig(c: SelfServeConfig): string | null {
  for (const [k, label, min, max] of RULES) {
    const v = c[k] as number;
    if (!Number.isInteger(v) || v < min || v > max)
      return `${label} must be a whole number from ${min} to ${max}.`;
  }
  if (c.port_end < c.port_start) return 'The last port must not be below the first port.';
  if (c.enabled && (!c.node_uuid || !c.egg_uuid))
    return 'Pick a node and an egg before turning self-serve on.';
  return null;
}

export function SelfServePage() {
  const account = useAccount();
  const u = account.data;
  const isAdmin = !!u?.admin || (u?.role?.admin_permissions?.length ?? 0) > 0;
  const config = useQuery({
    queryKey: selfServeAdminKey,
    queryFn: getSelfServeConfig,
    enabled: isAdmin,
    retry: false,
  });
  if (account.isPending)
    return (
      <Loading label="Loading">
        <Skeleton h={200} r={14} />
      </Loading>
    );
  if (!isAdmin) return <EmptyState>Only administrators can change self-serve settings.</EmptyState>;
  if (config.isPending) return <Skeleton h={240} r={14} />;
  if (config.error) return <ErrorState error={config.error} onRetry={() => config.refetch()} />;
  return (
    <>
      <div className="hdr">
        <div>
          <h2>Self-serve servers</h2>
          <p className="mute">Let chosen users create their own servers, within a quota.</p>
        </div>
      </div>
      {config.data === null ? (
        <div className="card ck2 wn" role="status">
          <Icon name="bulb" />
          <span>
            This needs version 0.2 of the H0rizon extension, which isn't installed yet. The steps are in{' '}
            <code>docs/runbooks/extension-v0.2-selfserve.md</code>.
          </span>
        </div>
      ) : (
        <>
          <ConfigForm initial={config.data} />
          <Quotas />
          <CurseForgeKey />
        </>
      )}
    </>
  );
}

function useAdminChoices() {
  const nodes = useQuery({
    queryKey: ['admin', 'nodes', 'all'],
    queryFn: () =>
      unwrap(api.GET('/api/admin/nodes', { params: { query: { page: 1, per_page: 100 } } })).then(
        (d) => d.nodes.data,
      ),
  });
  const eggs = useQuery({
    queryKey: ['admin', 'eggs', 'all'],
    queryFn: async () => {
      const nests = (
        await unwrap(api.GET('/api/admin/nests', { params: { query: { page: 1, per_page: 100 } } }))
      ).nests.data;
      const lists = await Promise.all(
        nests.map((n) =>
          unwrap(
            api.GET('/api/admin/nests/{nest}/eggs', {
              params: { path: { nest: n.uuid }, query: { page: 1, per_page: 100 } },
            }),
          ).then((d) => d.eggs.data.map((e) => ({ uuid: e.uuid, name: e.name, nest: n.name }))),
        ),
      );
      return lists.flat();
    },
  });
  return { nodes, eggs };
}

function ConfigForm({ initial }: { initial: SelfServeConfig }) {
  const qc = useQueryClient();
  const [c, setC] = useState(initial);
  useEffect(() => setC(initial), [initial]);
  const { nodes, eggs } = useAdminChoices();
  const err = validateConfig(c);
  const dirty = JSON.stringify(c) !== JSON.stringify(initial);
  const save = useMutation({
    mutationFn: () => putSelfServeConfig(c),
    onSuccess: (saved) => {
      qc.setQueryData(selfServeAdminKey, saved);
      void qc.invalidateQueries({ queryKey: selfServeKey });
      toast(saved.enabled ? 'Saved. Self-serve is on.' : 'Saved. Self-serve is off.');
    },
    onError: (e) => toastError(errMsg(e, 'Saving failed')),
  });
  const set = <K extends keyof SelfServeConfig>(k: K, v: SelfServeConfig[K]) =>
    setC((cur) => ({ ...cur, [k]: v }));
  const h0egg = eggs.data?.find((e) => /h0rizon/i.test(e.name));

  return (
    <section className="card" aria-label="Self-serve settings">
      <h3 style={{ marginTop: 0 }}>Settings</h3>
      <div className="lst">
        <div className="lr">
          <div className="grow">
            <b>Self-serve creation</b>
            <small>Off: nobody can create servers themselves, whatever their quota.</small>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={c.enabled}
            aria-label="Self-serve creation"
            className="swb"
            onClick={() => set('enabled', !c.enabled)}
          >
            <span className={c.enabled ? 'sw on' : 'sw'}>
              <i />
            </span>
          </button>
        </div>
        <div className="lr">
          <div className="grow">
            <b>Node</b>
            <small>Where new servers run. It needs free ports in the range below.</small>
          </div>
          <Select
            aria-label="Node"
            value={c.node_uuid ?? ''}
            onChange={(v) => set('node_uuid', v || null)}
            options={[
              { value: '', label: 'Choose…' },
              ...(nodes.data ?? []).map((n) => ({ value: n.uuid, label: n.name })),
            ]}
          />
        </div>
        <div className="lr">
          <div className="grow">
            <b>Egg</b>
            <small>
              Use “H0rizon Minecraft (multi-instance)” so people add Minecraft under Instances.
              {!h0egg && eggs.data ? ' It isn’t imported yet (deploy/eggs/README.md).' : ''}
            </small>
          </div>
          <Select
            aria-label="Egg"
            value={c.egg_uuid ?? ''}
            onChange={(v) => set('egg_uuid', v || null)}
            options={[
              { value: '', label: 'Choose…' },
              ...(eggs.data ?? []).map((e) => ({ value: e.uuid, label: `${e.nest} / ${e.name}` })),
            ]}
          />
        </div>
        {RULES.map(([k, label, min, max]) => (
          <div className="lr" key={k}>
            <div className="grow">
              <b>{label}</b>
              {k === 'memory_mb' || k === 'disk_mb' ? <small>{mib(c[k] as number)}</small> : null}
            </div>
            <input
              className="inp prin mono"
              style={{ width: 140, textAlign: 'left' }}
              aria-label={label}
              inputMode="numeric"
              value={String(c[k])}
              min={min}
              max={max}
              onChange={(e) => set(k, (e.target.value === '' ? Number.NaN : Number(e.target.value)) as never)}
            />
          </div>
        ))}
      </div>
      {err ? (
        <p className="bad" role="alert">
          {err}
        </p>
      ) : null}
      <div className="hdr" style={{ justifyContent: 'flex-end', marginTop: 10 }}>
        <button
          type="button"
          className="pbtn ol"
          disabled={!dirty || save.isPending}
          onClick={() => setC(initial)}
        >
          Discard
        </button>
        <button
          type="button"
          className="pbtn wh"
          disabled={!dirty || !!err || save.isPending}
          onClick={() => save.mutate()}
        >
          Save
        </button>
      </div>
    </section>
  );
}

const askMax = (title: string, value: number) =>
  promptDialog({
    title,
    message: 'How many self-serve servers this user may own at once. 0 removes their access.',
    confirmLabel: 'Save',
    input: {
      label: 'Servers',
      value: String(value),
      validate: (v) =>
        /^\d{1,3}$/.test(v.trim()) && Number(v) <= 100 ? null : 'A whole number from 0 to 100.',
    },
  });

function Quotas() {
  const qc = useQueryClient();
  const quotas = useQuery({ queryKey: [...selfServeAdminKey, 'quotas'], queryFn: listQuotas });
  const [search, setSearch] = useState('');
  const users = useQuery({
    queryKey: ['admin', 'users', search],
    queryFn: () =>
      unwrap(
        api.GET('/api/admin/users', { params: { query: { page: 1, per_page: 10, search: search.trim() } } }),
      ).then((d) => d.users.data),
    enabled: search.trim().length >= 2,
  });
  const change = useMutation({
    mutationFn: ({ user, max }: { user: string; max: number; name: string }) => setQuota(user, max),
    onSuccess: (_r, v) =>
      toast(v.max === 0 ? `${v.name} can no longer create servers` : `${v.name} may own ${v.max}`),
    onError: (e) => toastError(errMsg(e, 'Saving the quota failed')),
    onSettled: () => qc.invalidateQueries({ queryKey: [...selfServeAdminKey, 'quotas'] }),
  });
  const edit = async (user: string, name: string, current: number) => {
    const v = await askMax(`Quota for ${name}`, current);
    if (v != null) change.mutate({ user, max: Number(v.trim()), name });
  };

  return (
    <section className="card" aria-label="Quotas">
      <h3 style={{ marginTop: 0 }}>Who may create servers</h3>
      <p className="mute" style={{ marginTop: 0 }}>
        Everyone else has 0. Only servers created here count; servers you create in the admin area don’t.
      </p>
      {quotas.isPending ? (
        <Skeleton h={80} r={10} />
      ) : quotas.error ? (
        <ErrorState error={quotas.error} onRetry={() => quotas.refetch()} />
      ) : quotas.data.length === 0 ? (
        <p className="mute">Nobody yet.</p>
      ) : (
        <div className="lst">
          {quotas.data.map((q) => (
            <div className="lr" key={q.user_uuid}>
              <div className="grow">
                <b>{q.username}</b>
                <small>
                  {q.used} of {q.max_servers} used
                </small>
              </div>
              <button
                type="button"
                className="pbtn ol"
                onClick={() => void edit(q.user_uuid, q.username, q.max_servers)}
              >
                Change
              </button>
              <button
                type="button"
                className="pbtn dng"
                onClick={async () => {
                  const ok = await confirmDialog({
                    title: `Remove ${q.username}?`,
                    message: 'They keep the servers they have, but can’t create more.',
                    confirmLabel: 'Remove',
                    danger: true,
                  });
                  if (ok) change.mutate({ user: q.user_uuid, max: 0, name: q.username });
                }}
              >
                Remove
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="lr" style={{ marginTop: 8 }}>
        <div className="grow">
          <b>Add a user</b>
          <small>Type at least 2 letters of a username or email.</small>
        </div>
        <input
          className="inp prin"
          style={{ width: 220, textAlign: 'left' }}
          aria-label="Find a user"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      {users.data?.length ? (
        <div className="lst" role="group" aria-label="Matching users">
          {users.data
            .filter((x) => !quotas.data?.some((q) => q.user_uuid === x.uuid))
            .map((x) => (
              <div className="lr" key={x.uuid}>
                <div className="grow">
                  <b>{x.username}</b>
                  <small>{x.email}</small>
                </div>
                <button type="button" className="pbtn ol" onClick={() => void edit(x.uuid, x.username, 1)}>
                  Allow…
                </button>
              </div>
            ))}
        </div>
      ) : search.trim().length >= 2 && users.data ? (
        <p className="mute">No users match.</p>
      ) : null}
    </section>
  );
}

/** Marketplace: the CurseForge API key (extension v0.5). Hidden when the extension is older (route 404). */
function CurseForgeKey() {
  const qc = useQueryClient();
  const key = ['h0rizon', 'market', 'curseforge'];
  const status = useQuery({ queryKey: key, queryFn: getCurseForgeStatus, retry: false });
  const save = useMutation({
    mutationFn: (k: string | null) => putCurseForgeKey(k),
    onSuccess: (r) => toast(r.configured ? 'CurseForge key saved' : 'CurseForge key removed'),
    onError: (e) => toastError((e as Error).message || 'Saving failed'),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: key });
      void qc.invalidateQueries({ queryKey: ['h0rizon', 'market', 'providers'] });
    },
  });
  if (status.isPending || status.data === null) return null;
  if (status.error) return <ErrorState error={status.error} onRetry={() => status.refetch()} />;
  const set = async () => {
    const v = await promptDialog({
      title: 'CurseForge API key',
      message: 'From console.curseforge.com. It is stored encrypted and never shown again.',
      confirmLabel: 'Save',
      input: {
        label: 'API key',
        validate: (v) =>
          /^[\x21-\x7e]{16,200}$/.test(v.trim()) ? null : "That doesn't look like a CurseForge API key.",
      },
    });
    if (v?.trim()) save.mutate(v.trim());
  };
  const remove = async () => {
    if (await confirmDialog({ title: 'Remove the CurseForge key?', confirmLabel: 'Remove', danger: true }))
      save.mutate(null);
  };
  return (
    <section className="card" aria-label="Marketplace">
      <h3 style={{ marginTop: 0 }}>Marketplace: CurseForge</h3>
      <p className="mute" style={{ marginTop: 0 }}>
        Modrinth and Hangar work without a key. CurseForge needs an API key from its developer console; files
        whose authors don&apos;t allow outside downloads are never offered.
      </p>
      <div className="lr">
        <span className="grow">
          {status.data.configured ? 'A key is stored.' : 'No key: CurseForge is off.'}
        </span>
        <button type="button" className="pbtn wh" disabled={save.isPending} onClick={() => void set()}>
          {status.data.configured ? 'Replace key' : 'Add key'}
        </button>
        {status.data.configured ? (
          <button type="button" className="pbtn dng" disabled={save.isPending} onClick={() => void remove()}>
            Remove
          </button>
        ) : null}
      </div>
    </section>
  );
}
