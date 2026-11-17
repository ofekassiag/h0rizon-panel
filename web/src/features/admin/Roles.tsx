// Admin › Users › Roles, built from the admin templates (D-031): the list (T1) and a role (T2/T3 hybrid: `.acard` of
// `.frow` fields, then the design system's PermissionMatrix for admin and server permissions, a `.savebar`, and the
// danger zone). Core routes [Verified: openapi 1.2.9]: GET/POST /api/admin/roles, GET/PATCH/DELETE
// /api/admin/roles/{role}, POST /roles/{role}/duplicate {name}; the catalog from GET /api/client/permissions.
import { api, unwrap } from '@h0/core/api/client';
import type { AdminRole } from '@h0/core/api/types';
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
  PermissionMatrix,
  RichDialog,
  Skeleton,
  Switch,
  toast,
} from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { useState } from 'react';
import { toGroups, usePermissionCatalog } from '@/api/permissions';
import { CLASSIC } from '@/app/handoff';
import { all, useAdminUsers } from './api';

const KEY = ['admin', 'roles'] as const;
const useRoles = () =>
  useQuery({ queryKey: KEY, queryFn: () => all<AdminRole>('/api/admin/roles', 'roles') });

export function RoleList() {
  const roles = useRoles();
  const users = useAdminUsers().data;
  const nav = useNavigate();
  const qc = useQueryClient();
  const [creating, setCreating] = useState<'new' | AdminRole | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const members = (r: AdminRole) =>
    users
      ? users.filter((u) => (u as { role?: { uuid: string } | null }).role?.uuid === r.uuid).length
      : undefined;
  const create = async () => {
    setBusy(true);
    try {
      const res =
        creating === 'new'
          ? await unwrap(
              api.POST('/api/admin/roles', {
                body: {
                  name: name.trim(),
                  require_two_factor: false,
                  admin_permissions: [],
                  server_permissions: [],
                } as never,
              }),
            )
          : await unwrap(
              api.POST('/api/admin/roles/{role}/duplicate', {
                params: { path: { role: (creating as AdminRole).uuid } },
                body: { name: name.trim() } as never,
              }),
            );
      await qc.invalidateQueries({ queryKey: KEY });
      setCreating(null);
      const id = (res as { role?: { uuid: string } }).role?.uuid;
      if (id) void nav({ to: '/manage/roles/$id', params: { id } });
    } catch (e) {
      toast({ title: 'Couldn’t create the role', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="adm2">
      <nav className="crumb" aria-label="Breadcrumb">
        <Link className="cr" to="/manage/users">
          Users
        </Link>
        <Icon name="chevr" size={14} />
        <span>Roles</span>
      </nav>
      <div className="scr-h">
        <div className="grow">
          <h2>
            Roles <small>{roles.data?.length ?? ''}</small>
          </h2>
          <p>Bundles of admin and server permissions you give to people.</p>
        </div>
        {canAdmin('roles.create') ? (
          <Button
            variant="primary"
            icon="plus"
            onClick={() => {
              setName('');
              setCreating('new');
            }}
          >
            New role
          </Button>
        ) : null}
      </div>
      <div
        className="acard atb"
        style={{ ['--cols' as string]: '28px minmax(160px,1.4fr) 90px 110px 110px 110px 32px' }}
      >
        <div className="r h">
          <span />
          <span>Name</span>
          <span className="x">People</span>
          <span className="x">Admin</span>
          <span className="x">Server</span>
          <span className="x">Two-step</span>
          <span />
        </div>
        {roles.isPending ? (
          <Skeleton w="100%" h={120} />
        ) : roles.isError ? (
          <div className="erow">
            <b>Roles aren’t available</b>
            {(roles.error as Error).message}
          </div>
        ) : roles.data.length ? (
          roles.data.map((r) => (
            // biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/noStaticElementInteractions: the name link is the keyboard path; the row click is a shortcut
            <div
              className="r"
              key={r.uuid}
              onClick={(e) => {
                if ((e.target as HTMLElement).closest('button,a,[role=menu]')) return;
                void nav({ to: '/manage/roles/$id', params: { id: r.uuid } });
              }}
            >
              <span className="tile h0-tile28" style={{ background: 'var(--w2)' }}>
                <Icon name="shield" size={14} />
              </span>
              <span className="nm">
                <Link to="/manage/roles/$id" params={{ id: r.uuid }} className="h0-plain">
                  <b>{r.name}</b>
                </Link>
                <small>{r.description || 'No description'}</small>
              </span>
              <span className="x">{members(r) ?? '—'}</span>
              <span className="x">{r.admin_permissions.length || '—'}</span>
              <span className="x">{r.server_permissions.length || '—'}</span>
              <span className="x">{r.require_two_factor ? 'Required' : '—'}</span>
              <span className="acts">
                <Menu
                  trigger={<IconButton icon="dots" label={`Actions for ${r.name}`} />}
                  items={[
                    {
                      label: 'Open',
                      icon: 'gauge',
                      onSelect: () => void nav({ to: '/manage/roles/$id', params: { id: r.uuid } }),
                    },
                    ...(canAdmin('roles.create')
                      ? [
                          {
                            label: 'Duplicate…',
                            icon: 'copy' as const,
                            onSelect: () => {
                              setName(`${r.name} copy`);
                              setCreating(r);
                            },
                          },
                        ]
                      : []),
                  ]}
                />
              </span>
            </div>
          ))
        ) : (
          <EmptyState icon="shield" title="No roles yet">
            Make one to give people admin areas or the same server permissions everywhere.
          </EmptyState>
        )}
      </div>
      <RichDialog
        open={!!creating}
        onOpenChange={(o) => !o && setCreating(null)}
        size="sm"
        icon={creating === 'new' ? 'plus' : 'copy'}
        title={creating === 'new' ? 'New role' : `Duplicate ${(creating as AdminRole | null)?.name ?? ''}`}
        description={
          creating === 'new'
            ? 'You choose its permissions next.'
            : 'The copy starts with the same permissions.'
        }
        footer={
          <>
            <Button variant="outline" size="lg" onClick={() => setCreating(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="lg"
              busy={busy}
              disabled={!name.trim()}
              onClick={() => void create()}
            >
              {creating === 'new' ? 'Create' : 'Duplicate'}
            </Button>
          </>
        }
      >
        <Field label="Name">
          {({ id }) => (
            <Input id={id} value={name} onChange={(e) => setName(e.target.value)} placeholder="Support" />
          )}
        </Field>
      </RichDialog>
    </div>
  );
}

export function RoleDetail() {
  const { id } = useParams({ strict: false }) as { id: string };
  const q = useQuery({
    queryKey: [...KEY, id],
    queryFn: () =>
      unwrap(api.GET('/api/admin/roles/{role}', { params: { path: { role: id } } } as never)).then(
        (d) => (d as { role: AdminRole }).role,
      ),
  });
  if (q.isPending) return <Skeleton w="100%" h={320} />;
  if (q.isError || !q.data)
    return (
      <div className="adm2">
        <EmptyState icon="shield" title="This role doesn’t exist">
          <Link to="/manage/roles">Back to roles</Link>
        </EmptyState>
      </div>
    );
  return <RoleEditor key={q.data.uuid} role={q.data} />;
}

const same = (a: Set<string>, b: string[]) => a.size === b.length && b.every((x) => a.has(x));

function RoleEditor({ role }: { role: AdminRole }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const catalog = usePermissionCatalog();
  const users = useAdminUsers().data;
  const ro = !canAdmin('roles.update');
  const [name, setName] = useState(role.name);
  const [desc, setDesc] = useState(role.description ?? '');
  const [tfa, setTfa] = useState(role.require_two_factor);
  const [adm, setAdm] = useState(() => new Set(role.admin_permissions));
  const [srv, setSrv] = useState(() => new Set(role.server_permissions));
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState(false);
  const changes = [
    name !== role.name,
    desc !== (role.description ?? ''),
    tfa !== role.require_two_factor,
    !same(adm, role.admin_permissions),
    !same(srv, role.server_permissions),
  ].filter(Boolean).length;
  const people =
    users?.filter((u) => (u as { role?: { uuid: string } | null }).role?.uuid === role.uuid) ?? [];
  const discard = () => {
    setName(role.name);
    setDesc(role.description ?? '');
    setTfa(role.require_two_factor);
    setAdm(new Set(role.admin_permissions));
    setSrv(new Set(role.server_permissions));
  };
  const save = async () => {
    setBusy(true);
    try {
      await unwrap(
        api.PATCH('/api/admin/roles/{role}', {
          params: { path: { role: role.uuid } },
          body: {
            name: name.trim(),
            description: desc.trim() || null,
            require_two_factor: tfa,
            admin_permissions: [...adm],
            server_permissions: [...srv],
          } as never,
        }),
      );
      toast({ title: 'Role saved', tone: 'ok' });
      await qc.invalidateQueries({ queryKey: KEY });
    } catch (e) {
      toast({ title: 'Couldn’t save the role', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    setBusy(true);
    try {
      await unwrap(api.DELETE('/api/admin/roles/{role}', { params: { path: { role: role.uuid } } } as never));
      toast({ title: `${role.name} deleted`, tone: 'ok' });
      await qc.invalidateQueries({ queryKey: KEY });
      void nav({ to: '/manage/roles' });
    } catch (e) {
      toast({ title: 'Couldn’t delete the role', description: (e as Error).message, tone: 'error' });
      setBusy(false);
    }
  };
  return (
    <div className="adm2 h0-narrow">
      <nav className="crumb" aria-label="Breadcrumb">
        <Link className="cr" to="/manage/roles">
          Roles
        </Link>
        <Icon name="chevr" size={14} />
        <span>{role.name}</span>
      </nav>
      <div className="ahd">
        <span className="tile" style={{ background: 'var(--w2)' }}>
          <Icon name="shield" size={18} />
        </span>
        <div className="grow">
          <h2>{role.name}</h2>
          <div className="meta">
            <span>
              {people.length} {people.length === 1 ? 'person' : 'people'}
            </span>
            <span>{role.admin_permissions.length} admin permissions</span>
            <span>{role.server_permissions.length} server permissions</span>
          </div>
        </div>
        <div className="acts">
          <a className="pbtn ol" href={`${CLASSIC}/admin/roles/${role.uuid}`}>
            <Icon name="out" size={14} />
            Open in classic admin
          </a>
        </div>
      </div>
      <div className="aset solo">
        <div className="acol">
          <div className="acard">
            <div className="acard-h">
              <div className="grow">
                <h3>About</h3>
                <small>What people with this role see on their account.</small>
              </div>
            </div>
            <div className="frow">
              <div className="fl2">
                <b>Name</b>
              </div>
              <div className="ctl">
                <Input
                  aria-label="Name"
                  disabled={ro}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
            </div>
            <div className="frow">
              <div className="fl2">
                <b>Description</b>
              </div>
              <div className="ctl">
                <Input
                  aria-label="Description"
                  disabled={ro}
                  value={desc}
                  onChange={(e) => setDesc(e.target.value)}
                  placeholder="Helps with tickets"
                />
              </div>
            </div>
            <div className="frow">
              <div className="fl2">
                <b>Require two-step sign-in</b>
                <small>People with this role must set it up before they can use the panel.</small>
              </div>
              <div className="ctl">
                <Switch label="Require two-step sign-in" checked={tfa} disabled={ro} onChange={setTfa} />
              </div>
            </div>
          </div>
          {catalog.data ? (
            <>
              <PermissionMatrix
                title="Admin permissions"
                sub="in the admin area"
                groups={toGroups(catalog.data.admin_permissions, () => ro)}
                value={adm}
                onChange={setAdm}
              />
              <PermissionMatrix
                title="Server permissions"
                sub="on every server these people can open"
                groups={toGroups(catalog.data.server_permissions, () => ro)}
                value={srv}
                onChange={setSrv}
              />
            </>
          ) : catalog.isError ? (
            <EmptyState icon="lock" title="The permission list isn’t available" />
          ) : (
            <Skeleton w="100%" h={240} />
          )}
          {canAdmin('roles.delete') ? (
            <div className="danger">
              <div className="dh">
                <Icon name="shield" size={16} />
                Danger zone
              </div>
              <div className="arow">
                <div className="grow">
                  <b>Delete role</b>
                  <small>
                    {people.length
                      ? `${people.length} ${people.length === 1 ? 'person loses' : 'people lose'} these permissions.`
                      : 'Nobody has it.'}
                  </small>
                </div>
                <Button variant="danger-outline" size="sm" onClick={() => setDel(true)}>
                  Delete…
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
      {changes ? (
        <div className="savebar" role="region" aria-label="Unsaved changes">
          <span className="grow">
            <span className="dot" />
            Unsaved changes · {changes} {changes === 1 ? 'part' : 'parts'}
          </span>
          <Button variant="ghost" onClick={discard} disabled={busy}>
            Discard
          </Button>
          <Button variant="primary" busy={busy} disabled={!name.trim()} onClick={() => void save()}>
            Save
          </Button>
        </div>
      ) : null}
      <ConfirmDialog
        open={del}
        onOpenChange={setDel}
        tone="bad"
        icon="trash"
        title={`Delete ${role.name}?`}
        description="People with it keep their accounts but lose its permissions. This can’t be undone."
        typeToConfirm={role.name}
        confirmLabel="Delete"
        busy={busy}
        onConfirm={() => void remove()}
      />
    </div>
  );
}
