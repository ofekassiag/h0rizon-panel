// Admin › Infrastructure › Mounts and Databases, from the admin templates (D-031: T1 lists + a Dialog).
// Mounts: a folder on the node made visible inside servers; New / Edit / Delete [Verified: openapi 1.2.9
// GET/POST /api/admin/mounts, PATCH/DELETE /api/admin/mounts/{mount}]. Which nodes and eggs allow a mount: the
// "Nodes and eggs…" dialog (AllowList.tsx); servers attach in Admin › server › Mounts & devices. Databases: database hosts with their on/off switches [GET /api/admin/database-hosts, PATCH
// /api/admin/database-hosts/{database_host}]; the list carries each host's `credentials`, which are never rendered
// (PITFALLS). Adding and editing a host (password typed once; saved connection details are never loaded) and
// Test / Delete are in DbHostCreate.tsx.
import { api, unwrap } from '@h0/core/api/client';
import { canAdmin } from '@h0/core/permissions';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  Field,
  Icon,
  IconButton,
  Input,
  Menu,
  RichDialog,
  Skeleton,
  Switch,
  toast,
} from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { AllowDialog } from './AllowList';
import { all } from './api';
import { NewDbHostDialog, testDbHost } from './DbHostCreate';
import { DuplicateDialog, type DupTarget, dupWithPaths } from './Duplicate';

interface Mount {
  uuid: string;
  name: string;
  description?: string | null;
  source: string;
  target: string;
  read_only: boolean;
  user_mountable: boolean;
}
const MKEY = ['admin', 'mounts'] as const;
type Draft = Omit<Mount, 'uuid'>;
const BLANK: Draft = {
  name: '',
  description: '',
  source: '',
  target: '',
  read_only: true,
  user_mountable: false,
};

/** Absolute, no `..`: the panel would reject anything else; say so before saving. */
export const badPath = (p: string) =>
  !p.startsWith('/')
    ? 'Use an absolute path, starting with /.'
    : /(^|\/)\.\.(\/|$)/.test(p)
      ? 'No “..” in the path.'
      : null;

export function MountList() {
  const [dup, setDup] = useState<DupTarget | null>(null);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: MKEY, queryFn: () => all<Mount>('/api/admin/mounts', 'mounts') });
  const [edit, setEdit] = useState<Mount | 'new' | null>(null);
  const [del, setDel] = useState<Mount | null>(null);
  const [allow, setAllow] = useState<Mount | null>(null);
  const [d, setD] = useState<Draft>(BLANK);
  const [busy, setBusy] = useState(false);
  const open = (m: Mount | 'new') => {
    setD(m === 'new' ? BLANK : { ...m, description: m.description ?? '' });
    setEdit(m);
  };
  const srcErr = d.source ? badPath(d.source) : null;
  const tgtErr = d.target ? badPath(d.target) : null;
  const save = async () => {
    setBusy(true);
    const body = { ...d, name: d.name.trim(), description: d.description?.trim() || null };
    try {
      if (edit === 'new') await unwrap(api.POST('/api/admin/mounts', { body: body as never }));
      else if (edit)
        await unwrap(
          api.PATCH('/api/admin/mounts/{mount}', {
            params: { path: { mount: edit.uuid } },
            body: body as never,
          }),
        );
      toast({ title: `${body.name} saved`, tone: 'ok' });
      setEdit(null);
      await qc.invalidateQueries({ queryKey: MKEY });
    } catch (e) {
      toast({ title: 'Couldn’t save the mount', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!del) return;
    setBusy(true);
    try {
      await unwrap(
        api.DELETE('/api/admin/mounts/{mount}', { params: { path: { mount: del.uuid } } } as never),
      );
      toast({ title: `${del.name} deleted`, tone: 'ok' });
      setDel(null);
      await qc.invalidateQueries({ queryKey: MKEY });
    } catch (e) {
      toast({ title: 'Couldn’t delete it', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="adm2">
      <DuplicateDialog key={dup?.url ?? 'none'} target={dup} onOpenChange={(o) => !o && setDup(null)} />
      <nav className="crumb" aria-label="Breadcrumb">
        <Link className="cr" to="/manage/nodes">
          Infrastructure
        </Link>
        <Icon name="chevr" size={14} />
        <span>Mounts</span>
      </nav>
      <div className="scr-h">
        <div className="grow">
          <h2>
            Mounts <small>{q.data?.length ?? ''}</small>
          </h2>
          <p>Folders on a node that servers can see, like a shared maps or mods folder.</p>
        </div>
        {canAdmin('mounts.create') ? (
          <Button variant="primary" icon="plus" onClick={() => open('new')}>
            New mount
          </Button>
        ) : null}
      </div>
      <div
        className="acard atb"
        style={{ ['--cols' as string]: '28px minmax(0,1.2fr) minmax(0,1.4fr) 120px 32px' }}
      >
        <div className="r h">
          <span />
          <span>Name</span>
          <span className="x">Node folder → in the server</span>
          <span className="x">Access</span>
          <span />
        </div>
        {q.isPending ? (
          <Skeleton w="100%" h={100} />
        ) : q.isError ? (
          <div className="erow">
            <b>Mounts aren’t available</b>
            {(q.error as Error).message}
          </div>
        ) : q.data.length ? (
          q.data.map((m) => (
            <div className="r" key={m.uuid}>
              <span className="tile h0-tile28" style={{ background: 'var(--w2)' }}>
                <Icon name="folder" size={14} />
              </span>
              <span className="nm">
                <b>{m.name}</b>
                <small>{m.description || (m.user_mountable ? 'Owners can add it' : 'Admins add it')}</small>
              </span>
              <span className="x mono" style={{ fontSize: 12 }}>
                {m.source} → {m.target}
              </span>
              <span className="x">{m.read_only ? 'Read only' : 'Read and write'}</span>
              <span className="acts">
                {canAdmin('mounts.update') || canAdmin('mounts.delete') ? (
                  <Menu
                    trigger={<IconButton icon="dots" label={`Actions for ${m.name}`} />}
                    items={[
                      ...(canAdmin('mounts.update')
                        ? [{ label: 'Edit…', icon: 'edit' as const, onSelect: () => open(m) }]
                        : []),
                      { label: 'Nodes and eggs…', icon: 'panel', onSelect: () => setAllow(m) },
                      ...(canAdmin('mounts.create')
                        ? [
                            {
                              label: 'Duplicate…',
                              icon: 'copy' as const,
                              onSelect: () => setDup(dupWithPaths('mounts', m, [...MKEY])),
                            },
                          ]
                        : []),
                      ...(canAdmin('mounts.delete')
                        ? [
                            { kind: 'separator' as const },
                            {
                              label: 'Delete…',
                              icon: 'trash' as const,
                              danger: true,
                              onSelect: () => setDel(m),
                            },
                          ]
                        : []),
                    ]}
                  />
                ) : null}
              </span>
            </div>
          ))
        ) : (
          <EmptyState icon="folder" title="No mounts">
            Make one to share a folder on a node with servers.
          </EmptyState>
        )}
      </div>
      <span className="hint">
        A server can attach a mount when its node and egg both allow it (“Nodes and eggs…”).
      </span>
      <RichDialog
        open={!!edit}
        onOpenChange={(o) => !o && setEdit(null)}
        size="sm"
        icon={edit === 'new' ? 'plus' : 'edit'}
        title={edit === 'new' ? 'New mount' : `Edit ${edit ? (edit as Mount).name : ''}`}
        footer={
          <>
            <Button variant="outline" size="lg" onClick={() => setEdit(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="lg"
              busy={busy}
              disabled={!d.name.trim() || !d.source || !d.target || !!srcErr || !!tgtErr}
              onClick={() => void save()}
            >
              {edit === 'new' ? 'Create' : 'Save'}
            </Button>
          </>
        }
      >
        <Field label="Name">
          {({ id }) => (
            <Input
              id={id}
              value={d.name}
              onChange={(e) => setD({ ...d, name: e.target.value })}
              placeholder="Shared maps"
            />
          )}
        </Field>
        <Field label="Description" hint="Optional.">
          {({ id }) => (
            <Input
              id={id}
              value={d.description ?? ''}
              onChange={(e) => setD({ ...d, description: e.target.value })}
            />
          )}
        </Field>
        <Field label="Folder on the node" error={srcErr ?? undefined}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              mono
              aria-describedby={describedBy}
              aria-invalid={invalid}
              value={d.source}
              onChange={(e) => setD({ ...d, source: e.target.value })}
              placeholder="/srv/shared/maps"
            />
          )}
        </Field>
        <Field label="Where servers see it" error={tgtErr ?? undefined}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              mono
              aria-describedby={describedBy}
              aria-invalid={invalid}
              value={d.target}
              onChange={(e) => setD({ ...d, target: e.target.value })}
              placeholder="/home/container/maps"
            />
          )}
        </Field>
        <div className="frow" style={{ padding: 0, gridTemplateColumns: 'minmax(0,1fr) auto' }}>
          <div className="fl2">
            <b>Read only</b>
            <small>Servers can’t change or delete what’s there.</small>
          </div>
          <div className="ctl">
            <Switch
              label="Read only"
              checked={d.read_only}
              onChange={(read_only) => setD({ ...d, read_only })}
            />
          </div>
        </div>
        <div className="frow" style={{ padding: 0, gridTemplateColumns: 'minmax(0,1fr) auto' }}>
          <div className="fl2">
            <b>Owners can add it</b>
            <small>Otherwise only admins attach it to a server.</small>
          </div>
          <div className="ctl">
            <Switch
              label="Owners can add it"
              checked={d.user_mountable}
              onChange={(user_mountable) => setD({ ...d, user_mountable })}
            />
          </div>
        </div>
      </RichDialog>
      <ConfirmDialog
        open={!!del}
        onOpenChange={(o) => !o && setDel(null)}
        tone="bad"
        icon="trash"
        title={`Delete ${del?.name}?`}
        description="Servers stop seeing the folder. The files on the node stay."
        confirmLabel="Delete"
        busy={busy}
        onConfirm={() => void remove()}
      />
      <AllowDialog kind="mounts" item={allow} onOpenChange={(o) => !o && setAllow(null)} />
    </div>
  );
}

interface DbHost {
  uuid: string;
  name: string;
  type: string;
  deployment_enabled: boolean;
  maintenance_enabled: boolean;
  public_host?: string | null;
  public_port?: number | null;
}
const DKEY = ['admin', 'database-hosts'] as const;

export function DatabaseHosts() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: DKEY,
    queryFn: () => all<DbHost>('/api/admin/database-hosts', 'database_hosts'),
  });
  const ro = !canAdmin('database-hosts.update');
  const [busy, setBusy] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<DbHost | null>(null);
  const [del, setDel] = useState<DbHost | null>(null);
  const remove = async () => {
    if (!del) return;
    setBusy(del.uuid);
    try {
      await unwrap(
        api.DELETE('/api/admin/database-hosts/{database_host}', {
          params: { path: { database_host: del.uuid } },
          body: { force: false },
        } as never),
      );
      toast({ title: `${del.name} deleted`, tone: 'ok' });
      setDel(null);
      await qc.invalidateQueries({ queryKey: DKEY });
    } catch (e) {
      toast({ title: 'Couldn’t delete it', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(null);
    }
  };
  const patch = async (h: DbHost, body: Partial<DbHost>, done: string) => {
    setBusy(h.uuid);
    try {
      await unwrap(
        api.PATCH('/api/admin/database-hosts/{database_host}', {
          params: { path: { database_host: h.uuid } },
          body: body as never,
        }),
      );
      toast({ title: done, tone: 'ok' });
      await qc.invalidateQueries({ queryKey: DKEY });
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="adm2">
      <nav className="crumb" aria-label="Breadcrumb">
        <Link className="cr" to="/manage/nodes">
          Infrastructure
        </Link>
        <Icon name="chevr" size={14} />
        <span>Databases</span>
      </nav>
      <div className="scr-h">
        <div className="grow">
          <h2>
            Databases <small>{q.data?.length ?? ''}</small>
          </h2>
          <p>Database servers that server owners can create MySQL or Postgres databases on.</p>
        </div>
        {canAdmin('database-hosts.create') ? (
          <Button variant="primary" icon="plus" onClick={() => setAdding(true)}>
            Add database host
          </Button>
        ) : null}
      </div>
      <div
        className="acard atb"
        style={{ ['--cols' as string]: '28px minmax(0,1.4fr) 100px minmax(0,1fr) 130px 130px 32px' }}
      >
        <div className="r h">
          <span />
          <span>Host</span>
          <span className="x">Kind</span>
          <span className="x">People connect to</span>
          <span className="x">New databases</span>
          <span className="x">Maintenance</span>
          <span />
        </div>
        {q.isPending ? (
          <Skeleton w="100%" h={100} />
        ) : q.isError ? (
          <div className="erow">
            <b>Database hosts aren’t available</b>
            {(q.error as Error).message}
          </div>
        ) : q.data.length ? (
          q.data.map((h) => (
            <div className="r" key={h.uuid}>
              <span className="tile h0-tile28" style={{ background: 'var(--w2)' }}>
                <Icon name="layers" size={14} />
              </span>
              <span className="nm">
                <Link className="lnk" to="/manage/databases/$id" params={{ id: h.uuid }}>
                  <b>{h.name}</b>
                </Link>
                <small>
                  {h.maintenance_enabled
                    ? 'In maintenance'
                    : h.deployment_enabled
                      ? 'Taking new databases'
                      : 'Not taking new databases'}
                </small>
              </span>
              <span className="x">
                {h.type === 'mysql'
                  ? 'MySQL'
                  : h.type === 'postgres'
                    ? 'Postgres'
                    : h.type === 'mongodb'
                      ? 'MongoDB'
                      : h.type}
              </span>
              <span className="x mono mute" style={{ fontSize: 12 }}>
                {h.public_host
                  ? `${h.public_host}${h.public_port ? `:${h.public_port}` : ''}`
                  : 'Its own address'}
              </span>
              <span className="x">
                <Switch
                  label={`${h.name} takes new databases`}
                  checked={h.deployment_enabled}
                  disabled={ro || busy === h.uuid}
                  onChange={(deployment_enabled) =>
                    void patch(
                      h,
                      { deployment_enabled },
                      deployment_enabled
                        ? `${h.name} takes new databases`
                        : `${h.name} takes no new databases`,
                    )
                  }
                />
              </span>
              <span className="x">
                <Switch
                  label={`${h.name} in maintenance`}
                  checked={h.maintenance_enabled}
                  disabled={ro || busy === h.uuid}
                  onChange={(maintenance_enabled) =>
                    void patch(
                      h,
                      { maintenance_enabled },
                      maintenance_enabled ? `${h.name} is in maintenance` : `${h.name} is back`,
                    )
                  }
                />
              </span>
              <span className="acts">
                <Menu
                  trigger={<IconButton icon="dots" label={`Actions for ${h.name}`} />}
                  items={[
                    ...(ro ? [] : [{ label: 'Edit…', icon: 'edit' as const, onSelect: () => setEditing(h) }]),
                    {
                      label: 'Test connection',
                      icon: 'refresh',
                      onSelect: () => void testDbHost(h.uuid, h.name),
                    },
                    ...(canAdmin('database-hosts.delete')
                      ? [
                          { kind: 'separator' as const },
                          {
                            label: 'Delete…',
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
          ))
        ) : (
          <EmptyState icon="layers" title="No database hosts">
            Add one to let owners make databases for their servers.
          </EmptyState>
        )}
      </div>
      <NewDbHostDialog open={adding} onOpenChange={setAdding} />
      <NewDbHostDialog open={!!editing} host={editing} onOpenChange={(o) => !o && setEditing(null)} />
      <ConfirmDialog
        open={!!del}
        onOpenChange={(o) => !o && setDel(null)}
        tone="bad"
        icon="trash"
        title={`Delete ${del?.name}?`}
        description="Only a host with no databases left can be deleted; databases on it are never removed from here."
        confirmLabel="Delete"
        busy={!!del && busy === del.uuid}
        onConfirm={() => void remove()}
      />
    </div>
  );
}
