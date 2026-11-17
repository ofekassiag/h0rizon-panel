// Admin › Users: the T1 list template (AdminServerList parts) and a T2 detail page (AdminServerDetail parts) for
// one user. The design system has no user screens of its own (DESIGN_GAPS "Pages without a preview").
// Core routes only [Verified: openapi 1.2.9 /api/admin/users*].
import { api, unwrap } from '@h0/core/api/client';
import type { AdminServer, AdminUser } from '@h0/core/api/types';
import { canAdmin } from '@h0/core/permissions';
import { ago } from '@h0/core/time';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  Icon,
  IconButton,
  Menu,
  type MenuEntry,
  Select,
  Skeleton,
  TabPanel,
  Tabs,
  toast,
} from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { useState } from 'react';
import { CLASSIC } from '@/app/handoff';
import { ActivityLog, type ActivityPage as Page } from '@/features/activity/ActivityLog';
import { useAdminServers, useAdminUsers } from './api';
import { NewUserDialog } from './UserCreate';
import { UserLinks } from './UserLinks';

const ini = (n: string) =>
  n
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(0, 2)
    .toUpperCase() || '?';
const day = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

type Role = { name: string } | null | undefined;
const roleOf = (u: AdminUser) => (u.admin ? 'Admin' : ((u.role as Role)?.name ?? 'User'));
function userState(u: AdminUser): { label: string; dot: string } {
  if (u.suspended) return { label: 'Suspended', dot: 'susp' };
  if (u.frozen) return { label: 'Frozen', dot: 'susp' };
  if (u.require_email_verification && !u.email_verified) return { label: 'Unverified', dot: 'starting' };
  return { label: 'Active', dot: 'running' };
}
const patchUser = (u: AdminUser, body: Record<string, unknown>) =>
  unwrap(api.PATCH('/api/admin/users/{user}', { params: { path: { user: u.uuid } }, body: body as never }));

export function UserList() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const q = useAdminUsers();
  const servers = useAdminServers().data ?? [];
  const [find, setFind] = useState('');
  const [adding, setAdding] = useState(false);
  const [fRole, setFRole] = useState<string[]>([]);
  const [per, setPer] = useState(25);
  const [page, setPage] = useState(0);
  const [confirm, setConfirm] = useState<AdminUser | null>(null);
  const [busy, setBusy] = useState(false);
  const all = q.data ?? [];
  const n = find.trim().toLowerCase();
  const rows = all
    .filter(
      (u) =>
        (!fRole.length || fRole.includes(roleOf(u))) &&
        (!n ||
          `${u.username} ${u.email} ${u.name_first ?? ''} ${u.name_last ?? ''} ${u.external_id ?? ''}`
            .toLowerCase()
            .includes(n)),
    )
    .sort((a, b) => a.username.localeCompare(b.username));
  const pages = Math.max(1, Math.ceil(rows.length / per));
  const pg = Math.min(page, pages - 1);
  const slice = rows.slice(pg * per, pg * per + per);
  const roles = [...new Set(all.map(roleOf))].sort();
  const owned = (u: AdminUser) => servers.filter((s) => s.owner.uuid === u.uuid).length;
  const menu = (u: AdminUser): MenuEntry[] => [
    {
      label: 'Open',
      icon: 'users',
      onSelect: () => void nav({ to: '/manage/users/$id', params: { id: u.uuid } }),
    },
    {
      label: 'Open in classic admin',
      icon: 'out',
      onSelect: () => location.assign(`${CLASSIC}/admin/users/${u.uuid}`),
    },
    ...(canAdmin('users.update')
      ? ([
          { kind: 'separator' },
          u.suspended
            ? {
                label: 'Unsuspend',
                icon: 'lock',
                onSelect: () =>
                  void patchUser(u, { suspended: false })
                    .then(() => qc.invalidateQueries({ queryKey: ['admin'] }))
                    .catch((e) =>
                      toast({
                        title: 'Couldn’t change it',
                        description: (e as Error).message,
                        tone: 'error',
                      }),
                    ),
              }
            : { label: 'Suspend…', icon: 'lock', danger: true, onSelect: () => setConfirm(u) },
        ] as MenuEntry[])
      : []),
  ];
  return (
    <div className="adm2">
      <nav className="crumb" aria-label="Breadcrumb">
        <Link className="cr" to="/manage/users">
          Users
        </Link>
        <Icon name="chevr" size={14} />
        <span>All users</span>
      </nav>
      <div className="scr-h">
        <div className="grow">
          <h2>
            Users <small>{all.length}</small>
          </h2>
          <p>Everyone with an account, their role and the servers they own.</p>
        </div>
        {canAdmin('users.create') ? (
          <Button variant="primary" icon="plus" onClick={() => setAdding(true)}>
            Create user
          </Button>
        ) : null}
      </div>
      <div className="atool">
        <div className="spill" style={{ width: 240 }}>
          <Icon name="search" size={14} />
          <input
            placeholder="Name, email or external id"
            aria-label="Search users"
            value={find}
            onChange={(e) => {
              setFind(e.target.value);
              setPage(0);
            }}
          />
        </div>
        {fRole.length ? (
          <span className="fchip">
            <span className="fk">Role</span>
            {fRole.join(', ')}
            <button type="button" aria-label="Remove role filter" onClick={() => setFRole([])}>
              <Icon name="x" size={12} />
            </button>
          </span>
        ) : null}
        <Menu
          trigger={
            <button type="button" className="fchip add">
              <Icon name="plus" size={12} />
              Filter
            </button>
          }
          items={[
            { kind: 'label', label: 'Role' },
            ...roles.map((r) => ({
              kind: 'check' as const,
              label: r,
              checked: fRole.includes(r),
              onCheckedChange: (c: boolean) => setFRole(c ? [...fRole, r] : fRole.filter((x) => x !== r)),
            })),
          ]}
        />
      </div>
      <div
        className="acard atb"
        style={{
          ['--cols' as string]: '108px minmax(150px,1.4fr) minmax(0,1.3fr) 110px 70px 64px 110px 32px',
        }}
      >
        <div className="r h">
          <span>Status</span>
          <span>User ↑</span>
          <span className="x">Email</span>
          <span className="x">Role</span>
          <span className="x">2FA</span>
          <span className="x num">Servers</span>
          <span className="x">Joined</span>
          <span />
        </div>
        {q.isPending ? (
          <div className="r skr">
            <span className="skel" style={{ width: '70%' }} />
          </div>
        ) : q.isError ? (
          <div className="erow">
            <b>The user list isn’t available</b>
            {(q.error as Error).message}
          </div>
        ) : slice.length ? (
          slice.map((u) => {
            const st = userState(u);
            return (
              <div className="r" key={u.uuid}>
                <span className="chip">
                  <span className={`dot ${st.dot}`} />
                  {st.label}
                </span>
                <span className="who">
                  <span className="ava">{ini(u.username)}</span>
                  <span className="nm">
                    <Link to="/manage/users/$id" params={{ id: u.uuid }} className="h0-plain">
                      <b>{u.username}</b>
                    </Link>
                    {u.name_first || u.name_last ? (
                      <small>{[u.name_first, u.name_last].filter(Boolean).join(' ')}</small>
                    ) : null}
                  </span>
                </span>
                <span className="x mute" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {u.email}
                </span>
                <span className="x">
                  <span className="atag">{roleOf(u)}</span>
                </span>
                <span className="x">
                  {u.totp_enabled || u.two_factor_methods?.length ? 'On' : <span className="mute">Off</span>}
                </span>
                <span className="x num">{owned(u)}</span>
                <span className="x mute">{day(u.created)}</span>
                <span className="acts">
                  <Menu
                    trigger={<IconButton icon="dots" label={`Actions for ${u.username}`} />}
                    items={menu(u)}
                  />
                </span>
              </div>
            );
          })
        ) : (
          <div className="erow">
            <b>No results for these filters</b>
            Clear the search or the role filter.
          </div>
        )}
        <div className="pgft">
          <span>
            Showing {rows.length ? pg * per + 1 : 0}–{Math.min(rows.length, pg * per + per)} of {rows.length}
          </span>
          <span className="grow" />
          <span className="x">Rows per page</span>
          <Select
            label="Rows per page"
            value={String(per)}
            onChange={(x) => {
              setPer(Number(x));
              setPage(0);
            }}
            options={['10', '25', '50', '100'].map((x) => ({ value: x, label: x }))}
          />
          <span>
            Page {pg + 1} of {pages}
          </span>
          <IconButton icon="arrl" label="Previous page" disabled={pg === 0} onClick={() => setPage(pg - 1)} />
          <IconButton
            icon="arrr"
            label="Next page"
            disabled={pg >= pages - 1}
            onClick={() => setPage(pg + 1)}
          />
        </div>
      </div>
      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
        tone="warn"
        icon="lock"
        title={`Suspend ${confirm?.username ?? ''}?`}
        description="They can’t sign in until you unsuspend them. Their servers keep running."
        confirmLabel="Suspend"
        busy={busy}
        onConfirm={async () => {
          if (!confirm) return;
          setBusy(true);
          try {
            await patchUser(confirm, { suspended: true });
            await qc.invalidateQueries({ queryKey: ['admin'] });
            setConfirm(null);
          } catch (e) {
            toast({ title: 'Couldn’t suspend them', description: (e as Error).message, tone: 'error' });
          } finally {
            setBusy(false);
          }
        }}
      />
      <NewUserDialog open={adding} onOpenChange={setAdding} />
    </div>
  );
}

export function UserDetail() {
  const { id } = useParams({ strict: false }) as { id: string };
  const qc = useQueryClient();
  const nav = useNavigate();
  const q = useQuery({
    queryKey: ['admin', 'user', id],
    queryFn: () =>
      unwrap(api.GET('/api/admin/users/{user}', { params: { path: { user: id } } })).then(
        (d) => (d as { user: AdminUser }).user,
      ),
    retry: false,
  });
  const servers = useAdminServers().data ?? [];
  const [tab, setTab] = useState<'overview' | 'servers' | 'links' | 'activity'>('overview');
  const [confirm, setConfirm] = useState<'suspend' | '2fa' | 'delete' | null>(null);
  const [busy, setBusy] = useState(false);
  if (q.isError)
    return (
      <div className="adm2">
        <EmptyState icon="x" title="This user couldn’t be loaded">
          {(q.error as Error).message}
        </EmptyState>
      </div>
    );
  const u = q.data;
  if (!u)
    return (
      <div className="adm2" aria-busy="true">
        <Skeleton w={240} h={28} />
        <Skeleton w="100%" h={240} />
      </div>
    );
  const st = userState(u);
  const mine: AdminServer[] = servers.filter((s) => s.owner.uuid === u.uuid);
  const act = async (label: string, f: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await f();
      toast({ title: label, tone: 'ok' });
      setConfirm(null);
      await qc.invalidateQueries({ queryKey: ['admin'] });
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const may = canAdmin('users.update');
  return (
    <div className="adm2">
      <nav className="crumb" aria-label="Breadcrumb">
        <Link className="cr" to="/manage/users">
          Users
        </Link>
        <Icon name="chevr" size={14} />
        <span>{u.username}</span>
      </nav>
      <div className="ahd">
        <span className="tile" style={{ background: 'var(--w2)' }}>
          {ini(u.username)}
        </span>
        <div className="grow">
          <h2>
            {u.username}
            <span className="chip">
              <span className={`dot ${st.dot}`} />
              {st.label}
            </span>
            <span className="atag">{roleOf(u)}</span>
          </h2>
          <div className="meta">
            <span>{u.email}</span>
            <span>Joined {day(u.created)}</span>
            <span>2FA {u.totp_enabled || u.two_factor_methods?.length ? 'on' : 'off'}</span>
          </div>
        </div>
        <div className="acts">
          <a className="pbtn ol" href={`${CLASSIC}/admin/users/${u.uuid}`}>
            <Icon name="out" size={14} />
            Open in classic admin
          </a>
        </div>
      </div>
      <Tabs
        label="User sections"
        value={tab}
        onChange={setTab}
        items={[
          { value: 'overview', label: 'Overview' },
          { value: 'servers', label: 'Servers', count: mine.length },
          { value: 'links', label: 'Sign-in links' },
          { value: 'activity', label: 'Activity' },
        ]}
      >
        <TabPanel value="overview">
          <div className="ag2" style={{ gridTemplateColumns: 'minmax(0,1fr) 300px' }}>
            <div className="acol">
              <div className="acard">
                <div className="acard-h">
                  <div className="grow">
                    <h3>Account</h3>
                    <small>What they see in their account settings.</small>
                  </div>
                </div>
                <div className="arow">
                  <div className="grow">
                    <b>Email</b>
                    <small>{u.email}</small>
                  </div>
                  <span className="chip">
                    <span className={`dot ${u.email_verified ? 'running' : 'starting'}`} />
                    {u.email_verified ? 'Verified' : 'Not verified'}
                  </span>
                  {may && !u.email_verified ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        void act('Marked as verified', () =>
                          unwrap(
                            api.POST('/api/admin/users/{user}/email/verify', {
                              params: { path: { user: u.uuid } },
                            }),
                          ),
                        )
                      }
                    >
                      Mark verified
                    </Button>
                  ) : null}
                </div>
                <div className="arow">
                  <div className="grow">
                    <b>Password</b>
                    <small>Sends them a link to choose a new one.</small>
                  </div>
                  {may ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        void act('Reset email sent', () =>
                          unwrap(
                            api.POST('/api/admin/users/{user}/email/reset-password', {
                              params: { path: { user: u.uuid } },
                            }),
                          ),
                        )
                      }
                    >
                      Send reset email
                    </Button>
                  ) : null}
                </div>
                <div className="arow">
                  <div className="grow">
                    <b>Two-step sign-in</b>
                    <small>
                      {u.totp_enabled || u.two_factor_methods?.length
                        ? `On (${(u.two_factor_methods ?? []).join(', ') || 'app'})`
                        : 'Off'}
                    </small>
                  </div>
                  {may && (u.totp_enabled || u.two_factor_methods?.length) ? (
                    <Button variant="danger-outline" size="sm" onClick={() => setConfirm('2fa')}>
                      Turn off…
                    </Button>
                  ) : null}
                </div>
              </div>
              {may ? (
                <div className="danger">
                  <div className="dh">
                    <Icon name="shield" size={16} />
                    Danger zone
                  </div>
                  <div className="arow">
                    <div className="grow">
                      <b>{u.suspended ? 'Unsuspend' : 'Suspend'}</b>
                      <small>
                        {u.suspended
                          ? 'They can sign in again.'
                          : 'They can’t sign in until you unsuspend them.'}
                      </small>
                    </div>
                    <Button
                      variant="danger-outline"
                      size="sm"
                      onClick={() =>
                        u.suspended
                          ? void act('Unsuspended', () => patchUser(u, { suspended: false }))
                          : setConfirm('suspend')
                      }
                    >
                      {u.suspended ? 'Unsuspend' : 'Suspend…'}
                    </Button>
                  </div>
                  <div className="arow">
                    <div className="grow">
                      <b>Delete user</b>
                      <small>
                        {mine.length
                          ? `Move or delete their ${mine.length === 1 ? 'server' : `${mine.length} servers`} first.`
                          : 'Removes the account for good.'}
                      </small>
                    </div>
                    <Button
                      variant="danger-outline"
                      size="sm"
                      disabled={!!mine.length || !canAdmin('users.delete')}
                      onClick={() => setConfirm('delete')}
                    >
                      Delete…
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
            <dl className="kvl" style={{ margin: 0 }}>
              <div>
                <dt>Name</dt>
                <dd className={u.name_first || u.name_last ? undefined : 'mute'}>
                  {[u.name_first, u.name_last].filter(Boolean).join(' ') || 'Not set'}
                </dd>
              </div>
              <div>
                <dt>Role</dt>
                <dd>{roleOf(u)}</dd>
              </div>
              <div>
                <dt>Language</dt>
                <dd>{u.language}</dd>
              </div>
              <div>
                <dt>Password sign-in</dt>
                <dd>{u.password_login_disabled ? 'Off' : 'On'}</dd>
              </div>
              <div>
                <dt>2FA last used</dt>
                <dd className={u.totp_last_used ? undefined : 'mute'}>
                  {u.totp_last_used ? ago(u.totp_last_used) : 'Never'}
                </dd>
              </div>
              <div>
                <dt>External id</dt>
                <dd className={u.external_id ? undefined : 'mute'}>{u.external_id ?? 'None'}</dd>
              </div>
            </dl>
          </div>
        </TabPanel>
        <TabPanel value="servers">
          {mine.length ? (
            <div className="acard">
              {mine.map((s) => (
                <div className="arow" key={s.uuid}>
                  <div className="grow">
                    <Link to="/manage/servers/$id" params={{ id: s.uuid }} className="h0-plain">
                      <b>{s.name}</b>
                    </Link>
                    <small>
                      {s.egg.name} · {s.node.name}
                    </small>
                  </div>
                  <span className="mono mute">{s.uuid_short}</span>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState icon="box" small title="They own no servers" />
          )}
        </TabPanel>
        <TabPanel value="links">
          <UserLinks user={u} />
        </TabPanel>
        <TabPanel value="activity">
          <ActivityLog
            fileName={u.username}
            queryKey={['admin', 'user', u.uuid, 'activity']}
            fetch={(query) =>
              unwrap(
                api.GET('/api/admin/users/{user}/activity', {
                  params: { path: { user: u.uuid }, query },
                } as never),
              ).then((d) => (d as { activities: Page }).activities)
            }
          />
        </TabPanel>
      </Tabs>
      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
        tone={confirm === 'delete' ? 'bad' : 'warn'}
        icon={confirm === '2fa' ? 'shield' : confirm === 'delete' ? 'trash' : 'lock'}
        title={
          confirm === '2fa'
            ? `Turn off two-step sign-in for ${u.username}?`
            : confirm === 'delete'
              ? `Delete ${u.username}?`
              : `Suspend ${u.username}?`
        }
        description={
          confirm === '2fa'
            ? 'Use this when they lost their phone. They sign in with their password alone until they set it up again.'
            : confirm === 'delete'
              ? 'Their account, keys and sign-in links are removed. This can’t be undone.'
              : 'They can’t sign in until you unsuspend them. Their servers keep running.'
        }
        typeToConfirm={confirm === 'delete' ? u.username : undefined}
        confirmLabel={confirm === '2fa' ? 'Turn off' : confirm === 'delete' ? 'Delete user' : 'Suspend'}
        busy={busy}
        onConfirm={() =>
          confirm === 'delete'
            ? void act(`${u.username} deleted`, async () => {
                await unwrap(api.DELETE('/api/admin/users/{user}', { params: { path: { user: u.uuid } } }));
                await nav({ to: '/manage/users' });
              })
            : confirm === '2fa'
              ? void act('Two-step sign-in turned off', () =>
                  unwrap(
                    api.DELETE('/api/admin/users/{user}/two-factor', { params: { path: { user: u.uuid } } }),
                  ),
                )
              : void act('Suspended', () => patchUser(u, { suspended: true }))
        }
      />
    </div>
  );
}
