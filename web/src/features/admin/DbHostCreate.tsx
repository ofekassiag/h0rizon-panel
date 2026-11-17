// Admin › Databases › Add database host, as a Dialog: name, kind, how the panel connects (host, port, user, password:
// the password is typed once and never shown again; the list carries `credentials` and never renders them), and an
// optional public address for owners. After creating it the panel tests the connection. Editing changes the name and
// public address, and replaces the connection details only when asked (PATCH …/{database_host}).
// [Verified: openapi 1.2.9 POST /api/admin/database-hosts {name, type mysql|postgres|mongodb, deployment_enabled,
// maintenance_enabled, public_host, public_port, credentials: {type: 'details', host, port, username, password}},
// POST /api/admin/database-hosts/{database_host}/test, DELETE …/{database_host} {force}.]
import { api, unwrap } from '@h0/core/api/client';
import { Button, Field, Input, RichDialog, Segmented, Switch, toast } from '@h0/ds';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

type Kind = 'mysql' | 'postgres' | 'mongodb';
const PORT: Record<Kind, string> = { mysql: '3306', postgres: '5432', mongodb: '27017' };
const BLANK = {
  name: '',
  type: 'mysql' as Kind,
  host: '',
  port: '3306',
  username: '',
  password: '',
  public_host: '',
  public_port: '',
};

export async function testDbHost(uuid: string, name: string) {
  try {
    await unwrap(
      api.POST('/api/admin/database-hosts/{database_host}/test', {
        params: { path: { database_host: uuid } },
      } as never),
    );
    toast({ title: `${name} answers`, description: 'The panel can connect and make databases.', tone: 'ok' });
    return true;
  } catch (e) {
    toast({ title: `Can’t connect to ${name}`, description: (e as Error).message, tone: 'error' });
    return false;
  }
}

/** The create body; port text becomes a number, an empty public address becomes null. */
export function dbHostBody(d: typeof BLANK) {
  return {
    name: d.name.trim(),
    type: d.type,
    deployment_enabled: true,
    maintenance_enabled: false,
    public_host: d.public_host.trim() || null,
    public_port: d.public_port ? Number(d.public_port) : null,
    credentials: {
      type: 'details',
      host: d.host.trim(),
      port: Number(d.port) || Number(PORT[d.type]),
      username: d.username.trim(),
      password: d.password,
    },
  };
}

export interface EditHost {
  uuid: string;
  name: string;
  type: string;
  public_host?: string | null;
  public_port?: number | null;
}

/** PATCH body for an edit: name and public address; credentials only when they are being replaced. */
export function dbHostPatch(d: typeof BLANK, h: EditHost, replace: boolean) {
  const out: Record<string, unknown> = {};
  if (d.name.trim() !== h.name) out.name = d.name.trim();
  if ((d.public_host.trim() || null) !== (h.public_host ?? null))
    out.public_host = d.public_host.trim() || null;
  const pp = d.public_port ? Number(d.public_port) : null;
  if (pp !== (h.public_port ?? null)) out.public_port = pp;
  if (replace) out.credentials = dbHostBody(d).credentials;
  return out;
}

export function NewDbHostDialog({
  open,
  onOpenChange,
  host,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** set to edit an existing host (its saved connection details are never loaded into the form) */
  host?: EditHost | null;
}) {
  const qc = useQueryClient();
  const [d, setD] = useState(BLANK);
  const [busy, setBusy] = useState(false);
  const [replace, setReplace] = useState(false);
  useEffect(() => {
    if (!open) return;
    setReplace(false);
    const kind = (host?.type ?? 'mysql') as Kind;
    setD(
      host
        ? {
            ...BLANK,
            name: host.name,
            type: kind,
            port: PORT[kind] ?? '3306',
            public_host: host.public_host ?? '',
            public_port: host.public_port ? String(host.public_port) : '',
          }
        : BLANK,
    );
  }, [open, host]);
  const creds = !host || replace;
  const ok = d.name.trim() && (!creds || (d.host.trim() && d.username.trim() && d.password));
  const close = (o: boolean) => {
    if (!o) setD(BLANK);
    onOpenChange(o);
  };
  const create = async () => {
    setBusy(true);
    try {
      if (host) {
        await unwrap(
          api.PATCH('/api/admin/database-hosts/{database_host}', {
            params: { path: { database_host: host.uuid } },
            body: dbHostPatch(d, host, replace) as never,
          }),
        );
        toast({ title: `${d.name.trim()} saved`, tone: 'ok' });
        close(false);
        await qc.invalidateQueries({ queryKey: ['admin', 'database-hosts'] });
        if (replace) await testDbHost(host.uuid, d.name.trim());
        return;
      }
      const r = (await unwrap(api.POST('/api/admin/database-hosts', { body: dbHostBody(d) as never }))) as {
        database_host?: { uuid: string; name: string };
      };
      toast({ title: `${d.name.trim()} added`, tone: 'ok' });
      close(false);
      await qc.invalidateQueries({ queryKey: ['admin', 'database-hosts'] });
      if (r.database_host) await testDbHost(r.database_host.uuid, r.database_host.name);
    } catch (e) {
      toast({ title: 'Couldn’t save the host', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const text = (k: keyof typeof BLANK, label: string, extra: Record<string, unknown> = {}) => (
    <Field label={label}>
      {({ id }) => (
        <Input
          id={id}
          autoComplete="off"
          value={String(d[k])}
          onChange={(e) =>
            setD({ ...d, [k]: k.endsWith('port') ? e.target.value.replace(/\D/g, '') : e.target.value })
          }
          {...extra}
        />
      )}
    </Field>
  );
  return (
    <RichDialog
      open={open}
      onOpenChange={close}
      size="sm"
      icon={host ? 'edit' : 'layers'}
      iconTone="neutral"
      title={host ? `Edit ${host.name}` : 'Add database host'}
      description="A database server owners can make databases on. The panel needs an account that can create them."
      footer={
        <>
          <Button variant="outline" size="lg" onClick={() => close(false)}>
            Cancel
          </Button>
          <Button variant="primary" size="lg" busy={busy} disabled={!ok} onClick={() => void create()}>
            {host ? (replace ? 'Save and test' : 'Save') : 'Add and test'}
          </Button>
        </>
      }
    >
      {text('name', 'Name', { placeholder: 'db-fsn-1' })}
      {host ? (
        <div className="frow" style={{ padding: 0, gridTemplateColumns: 'minmax(0,1fr) auto' }}>
          <div className="fl2">
            <b>Replace connection details</b>
            <small>The saved ones are never shown. Leave this off to keep them.</small>
          </div>
          <div className="ctl">
            <Switch label="Replace connection details" checked={replace} onChange={setReplace} />
          </div>
        </div>
      ) : (
        <Field label="Kind">
          {() => (
            <Segmented
              label="Kind"
              value={d.type}
              onChange={(type) => setD({ ...d, type, port: d.port === PORT[d.type] ? PORT[type] : d.port })}
              options={[
                { value: 'mysql', label: 'MySQL' },
                { value: 'postgres', label: 'Postgres' },
                { value: 'mongodb', label: 'MongoDB' },
              ]}
            />
          )}
        </Field>
      )}
      {creds ? (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 110px', gap: 12 }}>
            {text('host', 'Host', { mono: true, placeholder: '10.0.0.5' })}
            {text('port', 'Port', { mono: true, inputMode: 'numeric' })}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 12 }}>
            {text('username', 'Username', { mono: true })}
            <Field label="Password" hint="Stored encrypted. Never shown again.">
              {({ id, describedBy }) => (
                <Input
                  id={id}
                  type="password"
                  autoComplete="new-password"
                  aria-describedby={describedBy}
                  value={d.password}
                  onChange={(e) => setD({ ...d, password: e.target.value })}
                />
              )}
            </Field>
          </div>
        </>
      ) : null}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 110px', gap: 12 }}>
        {text('public_host', 'Public host', { mono: true, placeholder: 'Optional: what owners connect to' })}
        {text('public_port', 'Public port', { mono: true, inputMode: 'numeric' })}
      </div>
    </RichDialog>
  );
}
