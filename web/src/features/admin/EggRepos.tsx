// Admin › Software › Egg repositories, from the admin templates (D-031: T1 list + a Dialog): Git repositories the
// panel pulls eggs from. Each row shows the repository address (without any user:password in it), how many eggs it
// has, when it last synced, an Auto-sync switch, and Sync now / Eggs and install / Delete. New repository adds a public
// one or a private one with a username and token or an SSH key (EggRepositoryCredentials none | password |
// private_key); those are typed once and never rendered (the list carries `credentials`: PITFALLS).
// Routes [Verified: openapi 1.2.9]: GET/POST /api/admin/egg-repositories, GET …/counts,
// PATCH/DELETE …/{egg_repository}, POST …/{egg_repository}/sync {found}.
import { api, unwrap } from '@h0/core/api/client';
import { canAdmin } from '@h0/core/permissions';
import { ago } from '@h0/core/time';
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
  Segmented,
  Skeleton,
  Switch,
  toast,
} from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { all } from './api';
import { RepoEggsDialog } from './RepoEggs';

interface Repo {
  uuid: string;
  name: string;
  description?: string | null;
  git_repository: string;
  default_nest?: { uuid: string; name: string } | null;
  auto_sync: boolean;
  last_synced?: string | null;
  credentials?: { type: string };
}
const KEY = ['admin', 'egg-repositories'] as const;

/** The address without a `user:password@` part, which some people paste into the URL. */
export const safeRepo = (u: string) => {
  try {
    const url = new URL(u);
    return `${url.host}${url.pathname}`.replace(/\.git$/, '');
  } catch {
    return u.replace(/^[^@/]+@/, '').replace(/\.git$/, '');
  }
};

/** The full address with any `user:password@` taken out (http only; `git@host:` is not a sign-in). */
export const scrubRepo = (u: string) => {
  try {
    const url = new URL(u);
    if (!/^https?:$/.test(url.protocol)) return u;
    url.username = '';
    url.password = '';
    return url.toString();
  } catch {
    return u;
  }
};

const BLANK = {
  name: '',
  git_repository: '',
  description: '',
  auto_sync: true,
  access: 'none' as 'none' | 'password' | 'private_key',
  username: '',
  password: '',
  private_key: '',
  passphrase: '',
};

/** The `credentials` the panel expects (EggRepositoryCredentials) for what the form chose. */
export function repoCredentials(d: typeof BLANK) {
  if (d.access === 'password') return { type: 'password', username: d.username.trim(), password: d.password };
  if (d.access === 'private_key')
    return {
      type: 'private_key',
      username: d.username.trim() || 'git',
      private_key: d.private_key.trim(),
      passphrase: d.passphrase || null,
    };
  return { type: 'none' };
}
const repoCredsOk = (d: typeof BLANK) =>
  d.access === 'none' ||
  (d.access === 'password' ? !!d.username.trim() && !!d.password : !!d.private_key.trim());

export function EggRepoList() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: KEY,
    queryFn: () => all<Repo>('/api/admin/egg-repositories', 'egg_repositories'),
  });
  const counts = useQuery({
    queryKey: [...KEY, 'counts'],
    queryFn: () =>
      unwrap(api.GET('/api/admin/egg-repositories/counts')).then(
        (d) => (d as { egg_repositories: Record<string, { egg_repository_eggs: number }> }).egg_repositories,
      ),
    retry: false,
  });
  const ro = !canAdmin('egg-repositories.update');
  const [busy, setBusy] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  /** editing an existing repository (the same dialog); its saved credentials go back only when replaced */
  const [editing, setEditing] = useState<Repo | null>(null);
  const [replace, setReplace] = useState(false);
  const [del, setDel] = useState<Repo | null>(null);
  const [d, setD] = useState(BLANK);
  const [eggsOf, setEggsOf] = useState<Repo | null>(null);
  const urlBad = d.git_repository && !/^(https?:\/\/|git@)/.test(d.git_repository.trim());
  const run = async (id: string, f: () => Promise<unknown>, ok: (r: unknown) => string, bad: string) => {
    setBusy(id);
    try {
      const r = await f();
      toast({ title: ok(r), tone: 'ok' });
      await qc.invalidateQueries({ queryKey: KEY });
      return true;
    } catch (e) {
      toast({ title: bad, description: (e as Error).message, tone: 'error' });
      return false;
    } finally {
      setBusy(null);
    }
  };
  const openEdit = (r: Repo) => {
    setD({
      ...BLANK,
      name: r.name,
      // a sign-in inside the address is never put in the field; the address goes back only when changed
      git_repository: scrubRepo(r.git_repository),
      description: r.description ?? '',
      auto_sync: r.auto_sync,
      access: (r.credentials?.type as typeof BLANK.access) ?? 'none',
    });
    setReplace(false);
    setEditing(r);
    setAdding(true);
  };
  const create = async () => {
    if (editing) {
      const body = {
        name: d.name.trim(),
        ...(d.git_repository.trim() !== scrubRepo(editing.git_repository)
          ? { git_repository: d.git_repository.trim() }
          : {}),
        description: d.description.trim() || null,
        auto_sync: d.auto_sync,
        ...(replace ? { credentials: repoCredentials(d) } : {}),
      };
      const done = await run(
        editing.uuid,
        () =>
          unwrap(
            api.PATCH('/api/admin/egg-repositories/{egg_repository}', {
              params: { path: { egg_repository: editing.uuid } },
              body: body as never,
            }),
          ),
        () => `${body.name} saved`,
        'Couldn’t save the repository',
      );
      if (done) {
        setAdding(false);
        setEditing(null);
      }
      return;
    }
    const body = {
      name: d.name.trim(),
      git_repository: d.git_repository.trim(),
      description: d.description.trim() || null,
      auto_sync: d.auto_sync,
      credentials: repoCredentials(d),
    };
    const done = await run(
      'new',
      () => unwrap(api.POST('/api/admin/egg-repositories', { body: body as never })),
      () => `${body.name} added`,
      'Couldn’t add the repository',
    );
    if (done) setAdding(false);
  };
  const path = (r: Repo) => ({ params: { path: { egg_repository: r.uuid } } });
  return (
    <div className="adm2">
      <nav className="crumb" aria-label="Breadcrumb">
        <Link className="cr" to="/manage/eggs">
          Software
        </Link>
        <Icon name="chevr" size={14} />
        <span>Egg repositories</span>
      </nav>
      <div className="scr-h">
        <div className="grow">
          <h2>
            Egg repositories <small>{q.data?.length ?? ''}</small>
          </h2>
          <p>Git repositories the panel pulls eggs from, so you can install and update them in one place.</p>
        </div>
        {canAdmin('egg-repositories.create') ? (
          <Button
            variant="primary"
            icon="plus"
            onClick={() => {
              setD(BLANK);
              setAdding(true);
            }}
          >
            New repository
          </Button>
        ) : null}
      </div>
      <div
        className="acard atb"
        style={{ ['--cols' as string]: '28px minmax(0,1.3fr) minmax(0,1.3fr) 70px 120px 90px 32px' }}
      >
        <div className="r h">
          <span />
          <span>Repository</span>
          <span className="x">Address</span>
          <span className="x">Eggs</span>
          <span className="x">Last synced</span>
          <span className="x">Auto-sync</span>
          <span />
        </div>
        {q.isPending ? (
          <Skeleton w="100%" h={100} />
        ) : q.isError ? (
          <div className="erow">
            <b>Egg repositories aren’t available</b>
            {(q.error as Error).message}
          </div>
        ) : q.data.length ? (
          q.data.map((r) => (
            <div className="r" key={r.uuid}>
              <span className="tile h0-tile28" style={{ background: 'var(--w2)' }}>
                <Icon name="download" size={14} />
              </span>
              <span className="nm">
                <b>{r.name}</b>
                <small>
                  {[
                    r.description,
                    r.default_nest ? `Into ${r.default_nest.name}` : null,
                    r.credentials && r.credentials.type !== 'none' ? 'Private' : null,
                  ]
                    .filter(Boolean)
                    .join(' · ') || 'Public'}
                </small>
              </span>
              <span className="x mono mute" style={{ fontSize: 12 }}>
                {safeRepo(r.git_repository)}
              </span>
              <span className="x">{counts.data?.[r.uuid]?.egg_repository_eggs ?? '—'}</span>
              <span className="x">{r.last_synced ? ago(r.last_synced) : 'Never'}</span>
              <span className="x">
                <Switch
                  label={`Auto-sync ${r.name}`}
                  checked={r.auto_sync}
                  disabled={ro || busy === r.uuid}
                  onChange={(auto_sync) =>
                    void run(
                      r.uuid,
                      () =>
                        unwrap(
                          api.PATCH('/api/admin/egg-repositories/{egg_repository}', {
                            ...path(r),
                            body: { auto_sync } as never,
                          }),
                        ),
                      () => (auto_sync ? `${r.name} syncs on its own` : `${r.name} syncs only when you ask`),
                      'That didn’t work',
                    )
                  }
                />
              </span>
              <span className="acts">
                <Menu
                  trigger={<IconButton icon="dots" label={`Actions for ${r.name}`} />}
                  items={[
                    ...(canAdmin('egg-repositories.update')
                      ? [
                          { label: 'Edit…', icon: 'edit' as const, onSelect: () => openEdit(r) },
                          {
                            label: 'Sync now',
                            icon: 'refresh' as const,
                            disabled: busy === r.uuid,
                            onSelect: () =>
                              void run(
                                r.uuid,
                                () =>
                                  unwrap(
                                    api.POST(
                                      '/api/admin/egg-repositories/{egg_repository}/sync',
                                      path(r) as never,
                                    ),
                                  ),
                                (res) => {
                                  const n = (res as { found?: number })?.found ?? 0;
                                  return `${r.name} synced: ${n} ${n === 1 ? 'egg' : 'eggs'} found`;
                                },
                                'Couldn’t sync it',
                              ),
                          },
                        ]
                      : []),
                    { label: 'Eggs and install…', icon: 'download', onSelect: () => setEggsOf(r) },
                    ...(canAdmin('egg-repositories.delete')
                      ? [
                          { kind: 'separator' as const },
                          {
                            label: 'Delete…',
                            icon: 'trash' as const,
                            danger: true,
                            onSelect: () => setDel(r),
                          },
                        ]
                      : []),
                  ]}
                />
              </span>
            </div>
          ))
        ) : (
          <EmptyState icon="download" title="No egg repositories">
            Add one to pull eggs from Git instead of importing them one by one.
          </EmptyState>
        )}
      </div>
      <span className="hint">
        Passwords and keys for private repositories are stored encrypted and never shown again.
      </span>
      <RichDialog
        open={adding}
        onOpenChange={(o) => {
          setAdding(o);
          if (!o) {
            setEditing(null);
            setD(BLANK);
          }
        }}
        size="sm"
        icon={editing ? 'edit' : 'plus'}
        title={editing ? `Edit ${editing.name}` : 'New repository'}
        footer={
          <>
            <Button variant="outline" size="lg" onClick={() => setAdding(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="lg"
              busy={busy === (editing?.uuid ?? 'new')}
              disabled={
                !d.name.trim() ||
                !d.git_repository.trim() ||
                !!urlBad ||
                ((!editing || replace) && !repoCredsOk(d))
              }
              onClick={() => void create()}
            >
              {editing ? 'Save' : 'Add'}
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
              placeholder="Pelican eggs"
            />
          )}
        </Field>
        <Field
          label="Git address"
          hint={d.access === 'none' ? 'A public repository.' : undefined}
          error={urlBad ? 'Use an https:// or git@ address.' : undefined}
        >
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              mono
              aria-describedby={describedBy}
              aria-invalid={invalid}
              value={d.git_repository}
              onChange={(e) => setD({ ...d, git_repository: e.target.value })}
              placeholder="https://github.com/pelican-eggs/minecraft.git"
            />
          )}
        </Field>
        {editing ? (
          <div className="frow" style={{ padding: 0, gridTemplateColumns: 'minmax(0,1fr) auto' }}>
            <div className="fl2">
              <b>Replace sign-in details</b>
              <small>
                {editing.credentials?.type && editing.credentials.type !== 'none'
                  ? 'Off keeps the saved ones (never shown).'
                  : 'It is public now.'}
              </small>
            </div>
            <div className="ctl">
              <Switch label="Replace sign-in details" checked={replace} onChange={setReplace} />
            </div>
          </div>
        ) : null}
        {editing && !replace ? null : (
          <Field label="Access">
            {() => (
              <Segmented
                label="Access"
                value={d.access}
                onChange={(access) => setD({ ...d, access })}
                options={[
                  { value: 'none', label: 'Public' },
                  { value: 'password', label: 'Username and token' },
                  { value: 'private_key', label: 'SSH key' },
                ]}
              />
            )}
          </Field>
        )}
        {(!editing || replace) && d.access !== 'none' ? (
          <Field label="Username">
            {({ id }) => (
              <Input
                id={id}
                mono
                autoComplete="off"
                value={d.username}
                onChange={(e) => setD({ ...d, username: e.target.value })}
                placeholder={d.access === 'private_key' ? 'git' : ''}
              />
            )}
          </Field>
        ) : null}
        {(!editing || replace) && d.access === 'password' ? (
          <Field label="Password or token" hint="Stored encrypted. Never shown again.">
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
        ) : null}
        {(!editing || replace) && d.access === 'private_key' ? (
          <>
            <Field label="Private key" hint="Stored encrypted. Never shown again.">
              {({ id, describedBy }) => (
                <textarea
                  id={id}
                  className="inp mono"
                  rows={4}
                  aria-describedby={describedBy}
                  autoComplete="off"
                  spellCheck={false}
                  style={{ height: 'auto', padding: 10, fontSize: 12, resize: 'vertical' }}
                  value={d.private_key}
                  onChange={(e) => setD({ ...d, private_key: e.target.value })}
                  placeholder="Paste the whole key file"
                />
              )}
            </Field>
            <Field label="Passphrase" hint="Optional.">
              {({ id }) => (
                <Input
                  id={id}
                  type="password"
                  autoComplete="new-password"
                  value={d.passphrase}
                  onChange={(e) => setD({ ...d, passphrase: e.target.value })}
                />
              )}
            </Field>
          </>
        ) : null}
        <Field label="Description" hint="Optional.">
          {({ id }) => (
            <Input
              id={id}
              value={d.description}
              onChange={(e) => setD({ ...d, description: e.target.value })}
            />
          )}
        </Field>
        <div className="frow" style={{ padding: 0, gridTemplateColumns: 'minmax(0,1fr) auto' }}>
          <div className="fl2">
            <b>Auto-sync</b>
            <small>Pull new and changed eggs on its own.</small>
          </div>
          <div className="ctl">
            <Switch
              label="Auto-sync"
              checked={d.auto_sync}
              onChange={(auto_sync) => setD({ ...d, auto_sync })}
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
        description="Eggs already installed from it stay; they just stop getting updates."
        confirmLabel="Delete"
        busy={busy === del?.uuid}
        onConfirm={() =>
          del &&
          void run(
            del.uuid,
            () => unwrap(api.DELETE('/api/admin/egg-repositories/{egg_repository}', path(del) as never)),
            () => `${del.name} deleted`,
            'Couldn’t delete it',
          ).then((ok) => ok && setDel(null))
        }
      />
      <RepoEggsDialog repo={eggsOf} onOpenChange={(o) => !o && setEggsOf(null)} />
    </div>
  );
}
