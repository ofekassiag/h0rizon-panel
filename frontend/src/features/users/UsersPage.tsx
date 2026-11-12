import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router';
import { confirmDialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { Menu } from '@/components/ui/Menu';
import { Loading, Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { ApiError, api, unwrap } from '@/lib/api/client';
import { useAccount, usePublicSettings, useServer } from '@/lib/api/queries';
import type { ApiServer } from '@/lib/api/types';
import { can } from '@/lib/permissions';
import { ago } from '@/lib/time';
import { toast, toastError } from '@/stores/toast';
import { IgnoredFilesField } from './IgnoredFilesField';
import { appendInherited, stripInherited } from './inherit';
import { PRESETS } from './presets';

/**
 * Calagopus subusers (docs: /docs/panel/features/server/subusers, 1.2.9):
 * - invite by email; if no account exists and password login is on, Calagopus creates one and emails a
 *   set-password link, otherwise the account must exist (two distinct 404 messages);
 * - per-server limit is the panel-wide `server.max_subuser_count` (GET /api/settings);
 * - you can't grant permissions you don't hold, can't edit your own access, can't add the owner;
 * - ignored files are gitignore patterns, enforced by the panel and Wings; the node counts matches;
 * - the subuser path id is the user's UUID [Verified: stock UI].
 */
const p = (id: string) => ({ path: { server: id } });
const subKey = (id: string) => ['server', id, 'subusers'] as const;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** server_permissions of GET /api/client/permissions (PermissionGroup is a dangling $ref; shape from the stock UI). */
export type PermissionCatalog = Record<string, { description: string; permissions: Record<string, string> }>;

type Subuser = {
  user: { uuid: string; username: string; avatar?: string | null; totp_enabled: boolean };
  permissions: string[];
  ignored_files: string[];
  created: string;
};

export function subuserError(e: unknown, fallback: string): string {
  if (!(e instanceof ApiError)) return fallback;
  const msg = e.messages.join(' ');
  if (e.status === 404 && /must sign in/.test(msg))
    return 'No account uses this email. They need to sign in to the panel once with this exact email, then you can add them.';
  if (e.status === 404 && /administrat/.test(msg))
    return 'No account uses this email. Ask an administrator to create their account first.';
  if (e.status === 409) return 'That user already has access to this server.';
  if (e.status === 429) return 'Too many invites in a short time. Try again later.';
  return msg || fallback;
}

function usePermissionCatalog() {
  return useQuery({
    queryKey: ['permissions'],
    queryFn: () =>
      unwrap(api.GET('/api/client/permissions')).then(
        (d) => d.server_permissions as unknown as PermissionCatalog,
      ),
    staleTime: 10 * 60_000,
  });
}

export function UsersPage() {
  const { id = '' } = useParams();
  const server = useServer(id);
  if (server.isPending)
    return (
      <Loading label="Loading users">
        <Skeleton w={200} h={28} r={8} />
        <div style={{ height: 12 }} />
        <Skeleton h={160} r={14} />
      </Loading>
    );
  if (server.error) return <ErrorState error={server.error} onRetry={() => server.refetch()} />;
  if (!can(server.data, 'subusers.read'))
    return <EmptyState>You don't have permission to view this server's users.</EmptyState>;
  return <Users server={server.data} />;
}

type Editing = { mode: 'add' } | { mode: 'edit'; sub: Subuser } | null;

function Users({ server }: { server: ApiServer }) {
  const id = server.uuid;
  const qc = useQueryClient();
  const me = useAccount();
  const settings = usePublicSettings();
  const [editing, setEditing] = useState<Editing>(null);
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);

  const list = useQuery({
    queryKey: [...subKey(id), q],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/subusers', {
          params: { ...p(id), query: { page: 1, per_page: 100, search: q || undefined } },
        }),
      ).then((d) => d.subusers),
    placeholderData: keepPreviousData,
  });
  const removeMany = useMutation({
    mutationFn: async (uuids: string[]) => {
      for (const uuid of uuids)
        await unwrap(
          api.DELETE('/api/client/servers/{server}/subusers/{subuser}', {
            params: { path: { server: id, subuser: uuid } },
          }),
        );
      return uuids.length;
    },
    onSuccess: (n) => {
      toast(n === 1 ? 'Subuser removed' : `${n} subusers removed`);
      setSelected(new Set());
    },
    onError: (e) => toastError(subuserError(e, 'Removing failed')),
    onSettled: () => qc.invalidateQueries({ queryKey: subKey(id) }),
  });

  const items = (list.data?.data ?? []) as Subuser[];
  const total = list.data?.total ?? 0;
  const max = settings.data?.server?.max_subuser_count ?? null;
  const atLimit = max !== null && total >= max;
  const myUuid = me.data?.uuid;
  const canDelete = can(server, 'subusers.delete');
  const canUpdate = can(server, 'subusers.update');
  /** Subusers can't edit or remove their own access. */
  const isMe = (s: Subuser) => s.user.uuid === myUuid;
  const selectable = items.filter((s) => !isMe(s));
  const allSel = selectable.length > 0 && selectable.every((s) => selected.has(s.user.uuid));

  const confirmRemove = async (subs: Subuser[]) => {
    const names = subs.map((s) => s.user.username).join(', ');
    const ok = await confirmDialog({
      title: subs.length === 1 ? `Remove ${names}?` : `Remove ${subs.length} subusers?`,
      message: `${subs.length === 1 ? names : names} will lose access to this server only; their account is kept. Open console and SFTP sessions are disconnected.`,
      confirmLabel: 'Remove',
      danger: true,
    });
    if (ok) removeMany.mutate(subs.map((s) => s.user.uuid));
  };
  const toggleSel = (uuid: string) =>
    setSelected((cur) => {
      const n = new Set(cur);
      if (n.has(uuid)) n.delete(uuid);
      else n.add(uuid);
      return n;
    });

  return (
    <>
      <div className="hdr">
        <div>
          <h2>Users</h2>
          <p className="mute">
            {max !== null ? `${total} of ${max} maximum subusers` : `${total} subusers`} · each with only the
            permissions you choose
          </p>
        </div>
        <label className="spill">
          <Icon name="search" size={14} />
          <input
            aria-label="Search subusers"
            placeholder="Search users"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        {canDelete && selected.size ? (
          <button
            type="button"
            className="pbtn dng"
            disabled={removeMany.isPending}
            onClick={() => void confirmRemove(items.filter((s) => selected.has(s.user.uuid)))}
          >
            <Icon name="trash" size={14} /> Remove {selected.size}
          </button>
        ) : null}
        {can(server, 'subusers.create') && editing?.mode !== 'add' ? (
          <button
            type="button"
            className="pbtn wh"
            disabled={atLimit}
            title={atLimit ? `This server is limited to ${max} subusers.` : undefined}
            onClick={() => setEditing({ mode: 'add' })}
          >
            <Icon name="plus" size={14} /> Add user
          </button>
        ) : null}
      </div>

      {editing ? (
        <SubuserEditor
          key={editing.mode === 'edit' ? editing.sub.user.uuid : 'add'}
          server={server}
          sub={editing.mode === 'edit' ? editing.sub : null}
          onDone={() => setEditing(null)}
        />
      ) : null}

      {list.isPending ? (
        <Skeleton h={120} r={14} />
      ) : list.error ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : !items.length ? (
        <EmptyState>
          {q
            ? `No subusers match “${q}”.`
            : can(server, 'subusers.create')
              ? 'Nobody else has access to this server. Add a subuser to share it, with only the permissions you choose.'
              : 'Nobody else has been given access to this server.'}
        </EmptyState>
      ) : (
        <div className="lst">
          {canDelete && selectable.length ? (
            <div className="lr" style={{ minHeight: 0 }}>
              <button
                type="button"
                role="checkbox"
                aria-checked={allSel}
                aria-label="Select all subusers"
                className={allSel ? 'cb on' : 'cb'}
                onClick={() => setSelected(allSel ? new Set() : new Set(selectable.map((s) => s.user.uuid)))}
              />
              <small className="mute grow">{selected.size ? `${selected.size} selected` : 'Select'}</small>
            </div>
          ) : null}
          {items.map((s) => (
            <div key={s.user.uuid} className={selected.has(s.user.uuid) ? 'lr on' : 'lr'}>
              {canDelete ? (
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={selected.has(s.user.uuid)}
                  aria-label={`Select ${s.user.username}`}
                  className={selected.has(s.user.uuid) ? 'cb on' : 'cb'}
                  disabled={isMe(s)}
                  style={isMe(s) ? { visibility: 'hidden' } : undefined}
                  onClick={() => toggleSel(s.user.uuid)}
                />
              ) : null}
              <div className="grow" style={{ minWidth: 0 }}>
                <b>
                  {s.user.username}
                  {isMe(s) ? <span className="mute"> (you)</span> : null}
                </b>
                <small>
                  {s.permissions.length} permission{s.permissions.length === 1 ? '' : 's'}
                  {` · ${s.ignored_files.length} ignored file pattern${s.ignored_files.length === 1 ? '' : 's'}`}
                  {` · added ${ago(s.created)}`}
                </small>
              </div>
              <span
                className="chip"
                title={
                  s.user.totp_enabled ? 'Two-factor authentication enabled' : 'No two-factor authentication'
                }
              >
                <Icon name="lock" size={14} /> {s.user.totp_enabled ? '2FA' : 'No 2FA'}
              </span>
              {(canUpdate || canDelete) && !isMe(s) ? (
                <Menu
                  label={`Actions for ${s.user.username}`}
                  placement="bottom-end"
                  trigger={(pp) => (
                    <button
                      type="button"
                      className="ib"
                      aria-label={`Actions for ${s.user.username}`}
                      {...pp}
                    >
                      <Icon name="dots" />
                    </button>
                  )}
                  entries={[
                    ...(canUpdate
                      ? [
                          {
                            type: 'item' as const,
                            label: 'Edit',
                            onSelect: () => setEditing({ mode: 'edit', sub: s }),
                          },
                        ]
                      : []),
                    ...(canDelete
                      ? [
                          {
                            type: 'item' as const,
                            label: 'Remove',
                            danger: true,
                            disabled: removeMany.isPending,
                            onSelect: () => void confirmRemove([s]),
                          },
                        ]
                      : []),
                  ]}
                />
              ) : null}
            </div>
          ))}
        </div>
      )}
      <p className="cap">
        Changes reach the node immediately: open console and SFTP sessions switch to the new permissions, and
        removed users are disconnected.
      </p>
    </>
  );
}

function SubuserEditor({
  server,
  sub,
  onDone,
}: {
  server: ApiServer;
  sub: Subuser | null;
  onDone: () => void;
}) {
  const id = server.uuid;
  const qc = useQueryClient();
  const catalog = usePermissionCatalog();
  const settings = usePublicSettings();
  const [email, setEmail] = useState('');
  const [touched, setTouched] = useState(false);
  const [perms, setPerms] = useState<Set<string>>(() => new Set(sub?.permissions ?? []));
  const [open, setOpen] = useState<Set<string>>(new Set());
  /** Paths hidden from the person editing; always re-appended on save (Calagopus requires it). */
  const inheritedIgnored = (server as { ignored_files?: string[] }).ignored_files ?? [];
  const [ignored, setIgnored] = useState(() =>
    stripInherited(sub?.ignored_files ?? [], inheritedIgnored).join('\n'),
  );

  const captcha = settings.data?.captcha_provider.type ?? 'none';
  const passwordLogin = settings.data?.app?.password_login_enabled ?? true;
  const patterns = ignored.split('\n').filter((l) => l.trim() !== '');
  const emailErr = !sub && !EMAIL.test(email.trim()) ? 'Enter a valid email address.' : null;
  const tooMany = patterns.length > 1024 ? 'At most 1024 patterns.' : null;
  /** You can never grant a permission you don't hold yourself (enforced by Calagopus too). */
  const grantable = (perm: string) => can(server, perm);

  const all = useMemo(
    () =>
      Object.entries(catalog.data ?? {}).flatMap(([g, def]) =>
        Object.keys(def.permissions).map((n) => `${g}.${n}`),
      ),
    [catalog.data],
  );
  const allGrantable = all.filter(grantable);

  const save = useMutation({
    mutationFn: () =>
      sub
        ? unwrap(
            api.PATCH('/api/client/servers/{server}/subusers/{subuser}', {
              params: { path: { server: id, subuser: sub.user.uuid } },
              body: { permissions: [...perms], ignored_files: appendInherited(patterns, inheritedIgnored) },
            }),
          )
        : unwrap(
            api.POST('/api/client/servers/{server}/subusers', {
              params: p(id),
              body: {
                email: email.trim(),
                permissions: [...perms],
                ignored_files: appendInherited(patterns, inheritedIgnored),
              },
            }),
          ),
    onSuccess: () => {
      toast(
        sub ? `Updated ${sub.user.username}` : 'Subuser added. They get an email with a link to the server.',
      );
      void qc.invalidateQueries({ queryKey: subKey(id) });
      onDone();
    },
    onError: (e) => toastError(subuserError(e, 'Saving the subuser failed')),
  });

  const setMany = (keys: string[], on: boolean) =>
    setPerms((cur) => {
      const n = new Set(cur);
      for (const k of keys) {
        if (on) n.add(k);
        else n.delete(k);
      }
      return n;
    });
  const copyPerms = () =>
    navigator.clipboard?.writeText(JSON.stringify([...perms].sort())).then(() => toast('Permissions copied'));
  const pastePerms = async () => {
    try {
      const raw = JSON.parse((await navigator.clipboard.readText()) || '[]');
      if (!Array.isArray(raw)) throw new Error('not a list');
      const keep = raw.filter((k): k is string => typeof k === 'string' && allGrantable.includes(k));
      setPerms(new Set(keep));
      toast(
        keep.length === raw.length
          ? `Pasted ${keep.length} permissions`
          : `Pasted ${keep.length} of ${raw.length} (skipped ones you can't grant)`,
      );
    } catch {
      toastError('The clipboard does not contain a permission list.');
    }
  };

  return (
    <section className="card" aria-label={sub ? `Edit ${sub.user.username}` : 'Add subuser'}>
      <div className="hdr">
        <h3 style={{ margin: 0 }}>{sub ? `Edit ${sub.user.username}` : 'Add subuser'}</h3>
      </div>

      {!sub ? (
        <div className="f">
          <label htmlFor="h0-sub-email">Email</label>
          <input
            id="h0-sub-email"
            type="email"
            value={email}
            maxLength={255}
            autoComplete="off"
            placeholder="friend@example.com"
            onChange={(e) => setEmail(e.target.value)}
            onBlur={() => setTouched(true)}
            aria-invalid={touched && !!emailErr}
          />
          {touched && emailErr ? <span className="bad">{emailErr}</span> : null}
          <small className="mute" style={{ display: 'block', marginTop: 4 }}>
            {passwordLogin
              ? "If nobody uses this email yet, an account is created and they're emailed a link to set a password. Either way they get an email with a link to the server."
              : 'The email must belong to an existing account. They get an email with a link to the server.'}
          </small>
          {captcha !== 'none' ? (
            <small className="bad" style={{ display: 'block' }}>
              This panel requires a captcha for invites, which H0rizon doesn't support yet. Add subusers from{' '}
              <a href="https://old.ofekassiag.com">old.ofekassiag.com</a>.
            </small>
          ) : null}
        </div>
      ) : (
        <p className="mute" style={{ margin: '0 0 8px' }}>
          The email can't be changed. Remove and re-add the subuser to change it.
        </p>
      )}

      <div className="hdr" style={{ marginTop: 14, marginBottom: 4 }}>
        <h3 className="sec2 grow" style={{ margin: 0 }}>
          Permissions · {perms.size} selected
        </h3>
        <Menu
          label="Permission presets"
          placement="bottom-end"
          trigger={(pp) => (
            <button type="button" className="pbtn ol" disabled={!allGrantable.length} {...pp}>
              Presets
            </button>
          )}
          entries={PRESETS.map((pr) => ({
            type: 'item' as const,
            label: pr.label,
            hint: `${pr.perms.length}`,
            onSelect: () => {
              const keep = pr.perms.filter((k) => allGrantable.includes(k));
              setPerms(new Set(keep));
              toast(
                keep.length === pr.perms.length
                  ? `${pr.label}: ${pr.help}`
                  : `${pr.label}: ${keep.length} of ${pr.perms.length} selected (you can't grant the rest)`,
              );
            },
          }))}
        />
        <button
          type="button"
          className="pbtn ol"
          disabled={!allGrantable.length}
          onClick={() => setPerms(new Set(allGrantable))}
        >
          Select all
        </button>
        <button type="button" className="pbtn ol" disabled={!perms.size} onClick={() => setPerms(new Set())}>
          Deselect all
        </button>
        <Menu
          label="Permission clipboard"
          placement="bottom-end"
          trigger={(pp) => (
            <button type="button" className="ib" aria-label="Permission clipboard" {...pp}>
              <Icon name="copy" size={14} />
            </button>
          )}
          entries={[
            {
              type: 'item',
              label: 'Copy permissions',
              disabled: !perms.size,
              onSelect: () => void copyPerms(),
            },
            { type: 'item', label: 'Paste permissions', onSelect: () => void pastePerms() },
          ]}
        />
      </div>

      {catalog.isPending ? (
        <Skeleton h={200} r={14} />
      ) : catalog.error ? (
        <ErrorState error={catalog.error} onRetry={() => catalog.refetch()} />
      ) : (
        <div className="lst">
          {Object.entries(catalog.data).map(([group, g]) => {
            const keys = Object.keys(g.permissions).map((k) => `${group}.${k}`);
            const mine = keys.filter(grantable);
            if (!mine.length) return null;
            const on = mine.filter((k) => perms.has(k)).length;
            const state = on === 0 ? false : on === mine.length ? true : 'mixed';
            const expanded = open.has(group);
            return (
              <div key={group}>
                <div className="lr">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={state}
                    aria-label={`All ${group} permissions`}
                    className={state ? 'cb on' : 'cb'}
                    style={state === 'mixed' ? { opacity: 0.6 } : undefined}
                    disabled={save.isPending}
                    onClick={() => setMany(mine, state !== true)}
                  />
                  <button
                    type="button"
                    className="swb grow"
                    style={{ textAlign: 'left', minWidth: 0 }}
                    aria-expanded={expanded}
                    onClick={() =>
                      setOpen((cur) => {
                        const n = new Set(cur);
                        if (n.has(group)) n.delete(group);
                        else n.add(group);
                        return n;
                      })
                    }
                  >
                    <span className="grow" style={{ minWidth: 0 }}>
                      <b style={{ textTransform: 'capitalize' }}>{group.replace(/-/g, ' ')}</b>
                      <small style={{ display: 'block' }}>{g.description}</small>
                    </span>
                    <span className="chip">
                      {on}/{keys.length}
                    </span>
                    <Icon name={expanded ? 'chev' : 'chevr'} size={14} />
                  </button>
                </div>
                {expanded
                  ? Object.entries(g.permissions).map(([name, desc]) => {
                      const key = `${group}.${name}`;
                      const ok = grantable(key);
                      return (
                        <button
                          key={key}
                          type="button"
                          role="checkbox"
                          aria-checked={perms.has(key)}
                          aria-label={key}
                          className="lr swb"
                          style={{ width: '100%', textAlign: 'left', paddingLeft: 40 }}
                          disabled={!ok || save.isPending}
                          title={ok ? undefined : "You can't grant a permission you don't have"}
                          onClick={() => setMany([key], !perms.has(key))}
                        >
                          <span className={perms.has(key) ? 'cb on' : 'cb'} />
                          <span className="grow" style={{ minWidth: 0 }}>
                            <b className="mono">{key}</b>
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
      )}

      <IgnoredFilesField
        server={server}
        value={ignored}
        onChange={setIgnored}
        disabled={save.isPending}
        error={tooMany}
      />

      <div className="hdr" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
        <button type="button" className="pbtn ol" disabled={save.isPending} onClick={onDone}>
          Cancel
        </button>
        <button
          type="button"
          className="pbtn wh"
          disabled={!!emailErr || !!tooMany || save.isPending || (!sub && captcha !== 'none')}
          onClick={() => save.mutate()}
        >
          {save.isPending ? 'Saving…' : sub ? 'Save changes' : 'Add subuser'}
        </button>
      </div>
    </section>
  );
}
