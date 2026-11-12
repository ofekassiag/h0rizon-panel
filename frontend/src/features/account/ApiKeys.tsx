import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { confirmDialog, promptDialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { Menu } from '@/components/ui/Menu';
import { Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { ApiError, api, unwrap } from '@/lib/api/client';
import { useAccount, usePublicSettings } from '@/lib/api/queries';
import { cidrError } from '@/lib/firewall';
import { ago } from '@/lib/time';
import { toast, toastError } from '@/stores/toast';

/**
 * Account API keys (Calagopus client API, 1.2.9). Keys authenticate as `Authorization: Bearer <key>` and are
 * scoped by user / server / admin permission lists plus an optional IP allowlist and expiry. The secret is
 * returned once (create, duplicate, recreate) and never stored by the SPA.
 */
type Key = {
  uuid: string;
  name: string;
  key_start: string;
  allowed_ips: string[];
  enabled: boolean;
  user_permissions: string[];
  admin_permissions: string[];
  server_permissions: string[];
  last_used?: string | null;
  expires?: string | null;
  created: string;
};
type Catalog = Record<string, { description: string; permissions: Record<string, string> }>;
type Scope = 'user' | 'server' | 'admin';
const keysKey = ['account', 'api-keys'] as const;
const errMsg = (e: unknown, f: string) => (e instanceof ApiError ? e.messages.join(' ') || f : f);
const EXPIRY: { label: string; days: number | null }[] = [
  { label: 'Never', days: null },
  { label: '7 days', days: 7 },
  { label: '30 days', days: 30 },
  { label: '90 days', days: 90 },
  { label: '1 year', days: 365 },
];

function ShowSecret({ secret, onDone }: { secret: string; onDone: () => void }) {
  return (
    <div className="card ck2 wn" role="alert" style={{ display: 'block', marginBottom: 12 }}>
      <b>Copy your API key now</b>
      <p style={{ margin: '4px 0 8px' }}>It is shown only once. Treat it like a password.</p>
      <pre className="term mono" style={{ padding: 10, wordBreak: 'break-all', whiteSpace: 'pre-wrap' }}>
        {secret}
      </pre>
      <div className="hdr" style={{ marginBottom: 0 }}>
        <button
          type="button"
          className="pbtn ol"
          onClick={() => navigator.clipboard?.writeText(secret).then(() => toast('API key copied'))}
        >
          <Icon name="copy" size={14} /> Copy
        </button>
        <span className="grow" />
        <button type="button" className="pbtn wh" onClick={onDone}>
          Done
        </button>
      </div>
    </div>
  );
}

function ScopePicker({
  title,
  catalog,
  value,
  onChange,
}: {
  title: string;
  catalog: Catalog;
  value: Set<string>;
  onChange: (v: Set<string>) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const all = Object.entries(catalog).flatMap(([g, d]) => Object.keys(d.permissions).map((k) => `${g}.${k}`));
  const set = (keys: string[], on: boolean) => {
    const n = new Set(value);
    for (const k of keys) {
      if (on) n.add(k);
      else n.delete(k);
    }
    onChange(n);
  };
  return (
    <fieldset style={{ border: 0, padding: 0, margin: '12px 0 0' }}>
      <div className="hdr" style={{ margin: '0 0 4px' }}>
        <legend className="sec2 grow" style={{ margin: 0 }}>
          {title} · {value.size} selected
        </legend>
        <button
          type="button"
          className="pbtn ol"
          style={{ padding: '0 8px' }}
          onClick={() => set(all, value.size !== all.length)}
        >
          {value.size === all.length ? 'None' : 'All'}
        </button>
      </div>
      <div className="lst">
        {Object.entries(catalog).map(([g, d]) => {
          const keys = Object.keys(d.permissions).map((k) => `${g}.${k}`);
          const on = keys.filter((k) => value.has(k)).length;
          return (
            <div key={g}>
              <div className="lr">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={on === 0 ? false : on === keys.length ? true : 'mixed'}
                  aria-label={`All ${title.toLowerCase()} ${g} permissions`}
                  className={on ? 'cb on' : 'cb'}
                  style={on && on < keys.length ? { opacity: 0.6 } : undefined}
                  onClick={() => set(keys, on !== keys.length)}
                />
                <button
                  type="button"
                  className="swb grow"
                  style={{ textAlign: 'left' }}
                  aria-expanded={open === g}
                  onClick={() => setOpen(open === g ? null : g)}
                >
                  <span className="grow">
                    <b style={{ textTransform: 'capitalize' }}>{g.replace(/-/g, ' ')}</b>
                    <small style={{ display: 'block' }}>{d.description}</small>
                  </span>
                  <span className="chip">
                    {on}/{keys.length}
                  </span>
                  <Icon name={open === g ? 'chev' : 'chevr'} size={14} />
                </button>
              </div>
              {open === g
                ? Object.entries(d.permissions).map(([k, desc]) => {
                    const id = `${g}.${k}`;
                    return (
                      <button
                        key={id}
                        type="button"
                        role="checkbox"
                        aria-checked={value.has(id)}
                        aria-label={id}
                        className="lr swb"
                        style={{ width: '100%', textAlign: 'left', paddingLeft: 40 }}
                        onClick={() => set([id], !value.has(id))}
                      >
                        <span className={value.has(id) ? 'cb on' : 'cb'} />
                        <span className="grow">
                          <b className="mono">{id}</b>
                          <small style={{ display: 'block' }}>{desc}</small>
                        </span>
                      </button>
                    );
                  })
                : null}
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}

function KeyForm({ onCreated, onCancel }: { onCreated: (secret: string) => void; onCancel: () => void }) {
  const qc = useQueryClient();
  const account = useAccount();
  const catalog = useQuery({
    queryKey: ['permissions', 'all'],
    queryFn: () =>
      unwrap(api.GET('/api/client/permissions')).then(
        (d) =>
          d as unknown as {
            user_permissions: Catalog;
            server_permissions: Catalog;
            admin_permissions: Catalog;
          },
      ),
    staleTime: 10 * 60_000,
  });
  const u = account.data;
  const isAdmin = !!u && (u.admin || (u.role?.admin_permissions?.length ?? 0) > 0);
  const [name, setName] = useState('');
  const [days, setDays] = useState<number | null>(90);
  const [ips, setIps] = useState('');
  const [perms, setPerms] = useState<Record<Scope, Set<string>>>({
    user: new Set(),
    server: new Set(),
    admin: new Set(),
  });
  const [busy, setBusy] = useState(false);
  const ipList = ips
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const ipErr = ipList.map(cidrError).find(Boolean) ?? null;
  const save = async () => {
    setBusy(true);
    try {
      const r = await unwrap(
        api.POST('/api/client/account/api-keys', {
          body: {
            name: name.trim(),
            allowed_ips: ipList,
            enabled: true,
            user_permissions: [...perms.user],
            server_permissions: [...perms.server],
            admin_permissions: [...perms.admin],
            expires: days ? new Date(Date.now() + days * 86400_000).toISOString() : null,
          },
        }),
      );
      void qc.invalidateQueries({ queryKey: keysKey });
      onCreated(r.key);
    } catch (e) {
      toastError(errMsg(e, 'Creating the API key failed'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="card" aria-label="Create API key" style={{ marginBottom: 12 }}>
      <h3 style={{ marginTop: 0 }}>Create API key</h3>
      <div className="f">
        <label htmlFor="ak-name">Name</label>
        <input
          id="ak-name"
          value={name}
          maxLength={31}
          placeholder="Backup script"
          onChange={(e) => setName(e.target.value)}
        />
        <label htmlFor="ak-exp">Expires</label>
        <select
          id="ak-exp"
          className="sel"
          value={days ?? ''}
          onChange={(e) => setDays(e.target.value ? Number(e.target.value) : null)}
        >
          {EXPIRY.map((x) => (
            <option key={x.label} value={x.days ?? ''}>
              {x.label}
            </option>
          ))}
        </select>
        <label htmlFor="ak-ips">Allowed IPs (optional, one per line; empty = any)</label>
        <textarea
          id="ak-ips"
          className="inp mono"
          rows={2}
          value={ips}
          placeholder="203.0.113.4&#10;10.0.0.0/8"
          spellCheck={false}
          onChange={(e) => setIps(e.target.value)}
        />
        {ipErr ? <span className="bad">{ipErr}</span> : null}
      </div>
      {catalog.isPending ? (
        <Skeleton h={120} r={14} />
      ) : catalog.error ? (
        <ErrorState error={catalog.error} onRetry={() => catalog.refetch()} />
      ) : (
        <>
          <ScopePicker
            title="Account"
            catalog={catalog.data.user_permissions}
            value={perms.user}
            onChange={(v) => setPerms({ ...perms, user: v })}
          />
          <ScopePicker
            title="Server"
            catalog={catalog.data.server_permissions}
            value={perms.server}
            onChange={(v) => setPerms({ ...perms, server: v })}
          />
          {isAdmin ? (
            <>
              <ScopePicker
                title="Admin"
                catalog={catalog.data.admin_permissions}
                value={perms.admin}
                onChange={(v) => setPerms({ ...perms, admin: v })}
              />
              {perms.admin.size ? (
                <p className="bad">
                  This key can perform admin actions. Keep it out of scripts that run on shared machines.
                </p>
              ) : null}
            </>
          ) : null}
        </>
      )}
      <p className="mute">
        A key never has more access than your account: server permissions apply to the servers you can open.
      </p>
      <div className="hdr" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="pbtn ol" disabled={busy} onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className="pbtn wh"
          disabled={busy || name.trim().length < 3 || !!ipErr}
          onClick={() => void save()}
        >
          Create key
        </button>
      </div>
    </section>
  );
}

export function ApiKeys() {
  const qc = useQueryClient();
  const settings = usePublicSettings();
  const [creating, setCreating] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const list = useQuery({
    queryKey: keysKey,
    queryFn: () =>
      unwrap(api.GET('/api/client/account/api-keys', { params: { query: { page: 1, per_page: 100 } } })).then(
        (d) => d.api_keys,
      ),
  });
  const max = settings.data?.user?.max_api_key_count ?? null;
  const total = list.data?.total ?? 0;
  const refresh = () => qc.invalidateQueries({ queryKey: keysKey });
  const kp = (k: Key) => ({ params: { path: { api_key: k.uuid } } });
  const act = async (fn: () => Promise<unknown>, ok: string, fail: string) => {
    try {
      await fn();
      toast(ok);
    } catch (e) {
      toastError(errMsg(e, fail));
    }
    void refresh();
  };
  const expired = (k: Key) => !!k.expires && Date.parse(k.expires) < Date.now();

  return (
    <section aria-label="API keys">
      <div className="hdr">
        <p className="mute grow" style={{ margin: 0 }}>
          For scripts and tools: send <code>Authorization: Bearer &lt;key&gt;</code>.{' '}
          {max !== null ? `${total} of ${max} used.` : ''}
        </p>
        <button
          type="button"
          className="pbtn wh"
          disabled={creating || (max !== null && total >= max)}
          onClick={() => setCreating(true)}
        >
          <Icon name="plus" size={14} /> Create key
        </button>
      </div>
      {secret ? <ShowSecret secret={secret} onDone={() => setSecret(null)} /> : null}
      {creating ? (
        <KeyForm
          onCancel={() => setCreating(false)}
          onCreated={(s) => {
            setCreating(false);
            setSecret(s);
          }}
        />
      ) : null}
      {list.isPending ? (
        <Skeleton h={100} r={14} />
      ) : list.error ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : !list.data.data.length ? (
        <EmptyState>No API keys.</EmptyState>
      ) : (
        <div className="lst">
          {(list.data.data as Key[]).map((k) => (
            <div key={k.uuid} className="lr">
              <Icon name="lock" />
              <div className="grow" style={{ minWidth: 0 }}>
                <b>
                  {k.name} <span className="mono mute">{k.key_start}…</span>
                </b>
                <small>
                  {k.server_permissions.length} server · {k.user_permissions.length} account
                  {k.admin_permissions.length ? ` · ${k.admin_permissions.length} admin` : ''} permissions
                  {k.allowed_ips.length
                    ? ` · ${k.allowed_ips.length} allowed IP${k.allowed_ips.length === 1 ? '' : 's'}`
                    : ' · any IP'}
                </small>
                <small className="mute">
                  {k.last_used ? `Last used ${ago(k.last_used)}` : 'Never used'} ·{' '}
                  {k.expires
                    ? `${expired(k) ? 'expired' : 'expires'} ${new Date(k.expires).toLocaleDateString()}`
                    : 'never expires'}
                </small>
              </div>
              {!k.enabled ? (
                <span className="chip">Disabled</span>
              ) : expired(k) ? (
                <span className="chip">Expired</span>
              ) : null}
              <Menu
                label={`Actions for ${k.name}`}
                placement="bottom-end"
                trigger={(pp) => (
                  <button type="button" className="ib" aria-label={`Actions for ${k.name}`} {...pp}>
                    <Icon name="dots" />
                  </button>
                )}
                entries={[
                  {
                    type: 'item',
                    label: k.enabled ? 'Disable' : 'Enable',
                    onSelect: () =>
                      void act(
                        () =>
                          unwrap(
                            api.PATCH('/api/client/account/api-keys/{api_key}', {
                              ...kp(k),
                              body: { enabled: !k.enabled, allowed_ips: k.allowed_ips },
                            }),
                          ),
                        k.enabled ? 'Key disabled' : 'Key enabled',
                        'Updating the key failed',
                      ),
                  },
                  {
                    type: 'item',
                    label: 'Recreate secret',
                    onSelect: async () => {
                      if (
                        !(await confirmDialog({
                          title: `Recreate ${k.name}?`,
                          message: 'The current secret stops working immediately.',
                          confirmLabel: 'Recreate',
                          danger: true,
                        }))
                      )
                        return;
                      try {
                        const r = await unwrap(
                          api.POST('/api/client/account/api-keys/{api_key}/recreate', kp(k)),
                        );
                        setSecret(r.key);
                      } catch (e) {
                        toastError(errMsg(e, 'Recreating failed'));
                      }
                      void refresh();
                    },
                  },
                  {
                    type: 'item',
                    label: 'Duplicate',
                    disabled: max !== null && total >= max,
                    onSelect: async () => {
                      const name = await promptDialog({
                        title: 'Duplicate key',
                        confirmLabel: 'Duplicate',
                        input: {
                          label: 'New name',
                          value: `${k.name} (copy)`.slice(0, 31),
                          validate: (v) =>
                            v.trim().length >= 3 && v.trim().length <= 31 ? null : '3–31 characters.',
                        },
                      });
                      if (!name) return;
                      try {
                        const r = await unwrap(
                          api.POST('/api/client/account/api-keys/{api_key}/duplicate', {
                            ...kp(k),
                            body: { name: name.trim() },
                          }),
                        );
                        setSecret(r.key);
                      } catch (e) {
                        toastError(errMsg(e, 'Duplicating failed'));
                      }
                      void refresh();
                    },
                  },
                  { type: 'sep' },
                  {
                    type: 'item',
                    label: 'Delete',
                    danger: true,
                    onSelect: async () => {
                      if (
                        !(await confirmDialog({
                          title: `Delete ${k.name}?`,
                          message: 'Anything using this key stops working.',
                          confirmLabel: 'Delete',
                          danger: true,
                        }))
                      )
                        return;
                      void act(
                        () => unwrap(api.DELETE('/api/client/account/api-keys/{api_key}', kp(k))),
                        'Key deleted',
                        'Deleting failed',
                      );
                    },
                  },
                ]}
              />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
