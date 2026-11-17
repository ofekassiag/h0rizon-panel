// Admin › Users › Sign-in providers › a provider (T2 page: Settings as T3 cards with the save bar, Role mappings and
// Linked people as T1 lists) and New provider (a Dialog, with OpenID discovery). Routes [Verified: openapi 1.2.9;
// panel shared/src/models/oauth_provider.rs]:
//  - POST /api/admin/oauth-providers, GET/PATCH/DELETE …/{oauth_provider}, POST …/duplicate {name},
//    POST …/discover {url} → DiscoveredOAuthProvider.
//  - PATCH `client_secret` is a double option: absent keeps it, null removes it, a string replaces it. The admin GET
//    returns it decrypted, so it is never rendered (write-only, like the settings secrets).
//  - …/{oauth_provider}/mappings (GET/POST, …/{mapping} PATCH/DELETE): {matcher, mapping} (oauthMatcher.ts);
//    …/users (linked people, paged, `search`).
// Redirect URL: <panel address>/api/auth/oauth/{uuid} for app.url and each additional URL, as the stock page shows.
import { api, unwrap } from '@h0/core/api/client';
import { canAdmin } from '@h0/core/permissions';
import { ago } from '@h0/core/time';
import {
  Button,
  Checkbox,
  ConfirmDialog,
  EmptyState,
  Field,
  Icon,
  IconButton,
  Input,
  Menu,
  PermissionMatrix,
  RichDialog,
  Select,
  Skeleton,
  SwitchRow,
  TabPanel,
  Tabs,
  ToggleGroup,
  toast,
} from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { toGroups, usePermissionCatalog } from '@/api/permissions';
import { all, useAdminServers, useAdminSettings } from './api';
import {
  build,
  COND_KINDS,
  type Cond,
  condProblem,
  describeMatcher,
  type Flat,
  flatten,
  type Matcher,
} from './oauthMatcher';

export interface ProviderFull {
  uuid: string;
  name: string;
  icon?: string | null;
  enabled: boolean;
  login_viewable: boolean;
  login_only: boolean;
  login_bypass_two_factor: boolean;
  link_viewable: boolean;
  api_linkable: boolean;
  user_manageable: boolean;
  basic_auth: boolean;
  pkce: boolean;
  client_id: string;
  client_secret?: string | null;
  auth_url: string;
  token_url: string;
  info_url: string;
  info_urls?: Record<string, string> | null;
  scopes: string[];
  identifier_path: string;
  email_path?: string | null;
  username_path?: string | null;
  name_first_path?: string | null;
  name_last_path?: string | null;
  avatar_url_template?: string | null;
  avatar_overwrite: boolean;
}
type Form = Omit<ProviderFull, 'uuid' | 'client_secret'> & {
  /** undefined: keep; null: remove; string: replace */
  secret?: string | null;
};

const OPTIONAL = [
  'icon',
  'email_path',
  'username_path',
  'name_first_path',
  'name_last_path',
  'avatar_url_template',
] as const;

export const providerForm = (p?: Partial<ProviderFull> | null): Form => ({
  name: p?.name ?? '',
  icon: p?.icon ?? null,
  enabled: p?.enabled ?? true,
  login_viewable: p?.login_viewable ?? true,
  login_only: p?.login_only ?? false,
  login_bypass_two_factor: p?.login_bypass_two_factor ?? false,
  link_viewable: p?.link_viewable ?? true,
  api_linkable: p?.api_linkable ?? false,
  user_manageable: p?.user_manageable ?? true,
  basic_auth: p?.basic_auth ?? false,
  pkce: p?.pkce ?? true,
  client_id: p?.client_id ?? '',
  auth_url: p?.auth_url ?? '',
  token_url: p?.token_url ?? '',
  info_url: p?.info_url ?? '',
  info_urls: p?.info_urls ?? {},
  scopes: p?.scopes ?? [],
  identifier_path: p?.identifier_path ?? '',
  email_path: p?.email_path ?? null,
  username_path: p?.username_path ?? null,
  name_first_path: p?.name_first_path ?? null,
  name_last_path: p?.name_last_path ?? null,
  avatar_url_template: p?.avatar_url_template ?? null,
  avatar_overwrite: p?.avatar_overwrite ?? false,
});

const norm = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? null : v);

/** PATCH body: only what changed; blank optional paths go as null; the secret only when touched. */
export function providerPatch(saved: ProviderFull, f: Form): Record<string, unknown> {
  const base = providerForm(saved);
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(base) as (keyof Form)[]) {
    if (k === 'secret') continue;
    const a = (OPTIONAL as readonly string[]).includes(k) ? norm(base[k]) : base[k];
    const b = (OPTIONAL as readonly string[]).includes(k) ? norm(f[k]) : f[k];
    if (JSON.stringify(a) !== JSON.stringify(b)) out[k] = typeof b === 'string' ? b.trim() : b;
  }
  if (f.secret !== undefined) out.client_secret = f.secret;
  return out;
}

export function providerProblem(f: Form): string | null {
  if (!f.name.trim()) return 'Give it a name.';
  if (!f.client_id.trim()) return 'Add the client id.';
  for (const [k, l] of [
    ['auth_url', 'sign-in'],
    ['token_url', 'token'],
    ['info_url', 'user info'],
  ] as const)
    if (f[k].trim().length < 3) return `Add the ${l} address.`;
  if (f.identifier_path.trim().length < 3) return 'Say where the user id is (identifier path).';
  return null;
}

const kv = (o: Record<string, string> | null | undefined) =>
  Object.entries(o ?? {})
    .map(([a, b]) => `${a}=${b}`)
    .join('\n');
const parseKv = (t: string) =>
  Object.fromEntries(
    t
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.includes('='))
      .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
  );

const pid = (id: string) => ({ params: { path: { oauth_provider: id } } });
const KEY = ['admin', 'oauth-providers'];

function Row({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="frow">
      <div className="fl2">
        <b>{label}</b>
        {hint ? <small>{hint}</small> : null}
      </div>
      <div className="ctl">{children}</div>
    </div>
  );
}

/** The provider's fields as cards; used by the Settings tab. */
function ProviderFields({
  f,
  set,
  ro,
  hasSecret,
}: {
  f: Form;
  set: (p: Partial<Form>) => void;
  ro: boolean;
  hasSecret: boolean;
}) {
  const [infoText, setInfoText] = useState(() => kv(f.info_urls));
  const text = (k: keyof Form, label: string, hint?: string, mono = true) => (
    <Row label={label} hint={hint}>
      <Input
        aria-label={label}
        mono={mono}
        disabled={ro}
        value={String(f[k] ?? '')}
        onChange={(e) => set({ [k]: e.target.value } as Partial<Form>)}
      />
    </Row>
  );
  const sw = (k: keyof Form, title: string, description: string) => (
    <SwitchRow
      title={title}
      description={description}
      checked={!!f[k]}
      disabled={ro}
      onChange={(v) => set({ [k]: v } as Partial<Form>)}
    />
  );
  return (
    <>
      <div className="acard">
        <div className="acard-h">
          <div className="grow">
            <h3>Provider</h3>
            <small>The app you registered with the provider.</small>
          </div>
        </div>
        {text('name', 'Name', 'Shown on the sign-in button.', false)}
        {text('icon', 'Icon', 'An image address; leave empty for the default.')}
        {text('client_id', 'Client id')}
        <Row
          label="Client secret"
          hint={
            f.secret === null
              ? 'Removed when you save (for public clients that use PKCE only).'
              : f.secret !== undefined
                ? 'Replaced when you save.'
                : hasSecret
                  ? 'Set · stored encrypted and never shown.'
                  : 'Not set: only for public clients that use PKCE.'
          }
        >
          <Input
            aria-label="Client secret"
            type="password"
            autoComplete="new-password"
            disabled={ro}
            placeholder={hasSecret && f.secret === undefined ? '••••••••' : ''}
            value={f.secret ?? ''}
            onChange={(e) => set({ secret: e.target.value === '' ? undefined : e.target.value })}
          />
          {hasSecret && f.secret === undefined && !ro ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => set({ secret: null })}
              style={{ color: 'var(--bad)' }}
            >
              Remove
            </Button>
          ) : null}
        </Row>
        {text('auth_url', 'Sign-in address', 'Where people are sent to sign in (authorization endpoint).')}
        {text('token_url', 'Token address')}
        {text('info_url', 'User info address', 'Read with the access token after sign-in.')}
        <Row label="Scopes" hint="Separated by spaces; include the ones for email and profile.">
          <Input
            aria-label="Scopes"
            mono
            disabled={ro}
            value={f.scopes.join(' ')}
            onChange={(e) => set({ scopes: e.target.value.split(/\s+/).filter(Boolean) })}
          />
        </Row>
        <Row
          label="More info addresses"
          hint="Extra endpoints read at every sign-in, usable by mappings. One per line, name=address."
        >
          <textarea
            className="inp mono"
            aria-label="More info addresses"
            rows={3}
            disabled={ro}
            style={{ width: '100%', height: 'auto', padding: 10, resize: 'vertical' }}
            value={infoText}
            onChange={(e) => {
              setInfoText(e.target.value);
              set({ info_urls: parseKv(e.target.value) });
            }}
          />
        </Row>
        {sw('pkce', 'PKCE', 'Sends a proof key with every sign-in; most modern providers support it.')}
        {sw(
          'basic_auth',
          'Basic auth',
          'Sends the client id and secret as HTTP Basic auth (rarely needed now).',
        )}
      </div>
      <div className="acard">
        <div className="acard-h">
          <div className="grow">
            <h3>What to read from the provider</h3>
            <small>JSON paths into the user info response, such as $.id or $.email.</small>
          </div>
        </div>
        {text('identifier_path', 'User id', 'Required: the account’s unique id.')}
        {text('email_path', 'Email')}
        {text('username_path', 'Username')}
        {text('name_first_path', 'First name')}
        {text('name_last_path', 'Last name')}
        {text(
          'avatar_url_template',
          'Avatar address',
          'With {placeholders} filled from the response. Empty: never import.',
        )}
        {sw(
          'avatar_overwrite',
          'Replace avatars',
          'Imports it at every sign-in, even over one the person chose.',
        )}
      </div>
      <div className="acard">
        <div className="acard-h">
          <div className="grow">
            <h3>How people use it</h3>
          </div>
        </div>
        {sw('enabled', 'On', 'Off stops every sign-in with it; links stay.')}
        {sw(
          'login_viewable',
          'On the sign-in page',
          'Off, it still works from the account page and its direct link.',
        )}
        {sw('login_only', 'Sign-in only', 'People can sign in with it but not link it from their account.')}
        {sw(
          'login_bypass_two_factor',
          'Skips two-step sign-in',
          'People signing in with it don’t get the second step.',
        )}
        {sw('link_viewable', 'People see the link', 'Shows the connection and its id in their account.')}
        {sw('user_manageable', 'People manage the link', 'They can connect and disconnect it themselves.')}
        {sw(
          'api_linkable',
          'Linkable with API keys',
          'API keys with users.oauth-links and users.impersonate can link accounts to it (billing integrations).',
        )}
      </div>
    </>
  );
}

export function NewProviderDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const [f, setF] = useState<Form>(() => providerForm());
  const [issuer, setIssuer] = useState('');
  const [busy, setBusy] = useState<'discover' | 'save' | null>(null);
  const set = (p: Partial<Form>) => setF({ ...f, ...p });
  const close = (o: boolean) => {
    if (!o) {
      setF(providerForm());
      setIssuer('');
    }
    onOpenChange(o);
  };
  const discover = async () => {
    setBusy('discover');
    try {
      const r = (await unwrap(
        api.POST('/api/admin/oauth-providers/discover', { body: { url: issuer.trim() } } as never),
      )) as { oauth_provider: Partial<ProviderFull> };
      const d = r.oauth_provider;
      setF({ ...f, ...providerForm({ ...f, ...d, name: f.name || d.name }) });
      toast({ title: 'Filled in from the provider', tone: 'ok' });
    } catch (e) {
      toast({ title: 'Couldn’t read the provider', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(null);
    }
  };
  const problem = providerProblem(f);
  const save = async () => {
    setBusy('save');
    try {
      const { secret, ...rest } = f;
      const body = {
        ...rest,
        ...Object.fromEntries(OPTIONAL.map((k) => [k, norm(f[k])])),
        client_secret: secret || null,
      };
      const r = (await unwrap(api.POST('/api/admin/oauth-providers', { body } as never))) as {
        oauth_provider: { uuid: string };
      };
      toast({
        title: `${f.name.trim()} added`,
        description: 'Now give the provider the redirect address.',
        tone: 'ok',
      });
      await qc.invalidateQueries({ queryKey: KEY });
      close(false);
      await nav({ to: '/manage/sign-in-providers/$id', params: { id: r.oauth_provider.uuid } });
    } catch (e) {
      toast({ title: 'Couldn’t add the provider', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(null);
    }
  };
  const field = (k: keyof Form, label: string, hint?: string, mono = true) => (
    <Field label={label} hint={hint}>
      {({ id }) => (
        <Input
          id={id}
          mono={mono}
          value={String(f[k] ?? '')}
          onChange={(e) => set({ [k]: e.target.value } as Partial<Form>)}
        />
      )}
    </Field>
  );
  return (
    <RichDialog
      open={open}
      onOpenChange={close}
      size="md"
      icon="key"
      iconTone="neutral"
      title="New sign-in provider"
      description="Discord, Google, GitHub, or any OpenID Connect provider."
      footerStart={problem ? <span className="hint">{problem}</span> : undefined}
      footer={
        <>
          <Button variant="outline" size="lg" onClick={() => close(false)}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="lg"
            busy={busy === 'save'}
            disabled={!!problem}
            onClick={() => void save()}
          >
            Add provider
          </Button>
        </>
      }
    >
      <Field label="Fill in from the provider" hint="Its address (issuer), for OpenID Connect providers.">
        {({ id }) => (
          <div style={{ display: 'flex', gap: 8 }}>
            <Input
              id={id}
              mono
              value={issuer}
              placeholder="https://accounts.google.com"
              onChange={(e) => setIssuer(e.target.value)}
            />
            <Button
              variant="outline"
              busy={busy === 'discover'}
              disabled={!/^https?:\/\/\S+/.test(issuer.trim())}
              onClick={() => void discover()}
            >
              Fill in
            </Button>
          </div>
        )}
      </Field>
      {field('name', 'Name', undefined, false)}
      <div className="row2">
        {field('client_id', 'Client id')}
        <Field label="Client secret" hint="Empty for public clients (PKCE only).">
          {({ id }) => (
            <Input
              id={id}
              type="password"
              autoComplete="new-password"
              value={f.secret ?? ''}
              onChange={(e) => set({ secret: e.target.value || undefined })}
            />
          )}
        </Field>
      </div>
      {field('auth_url', 'Sign-in address')}
      {field('token_url', 'Token address')}
      {field('info_url', 'User info address')}
      <div className="row2">
        <Field label="Scopes">
          {({ id }) => (
            <Input
              id={id}
              mono
              value={f.scopes.join(' ')}
              placeholder="openid email profile"
              onChange={(e) => set({ scopes: e.target.value.split(/\s+/).filter(Boolean) })}
            />
          )}
        </Field>
        {field('identifier_path', 'User id path', '$.sub or $.id')}
      </div>
      <div className="row2">
        {field('email_path', 'Email path')}
        {field('username_path', 'Username path')}
      </div>
      <span className="hint">
        More options (avatars, names, who sees it) are on its page after you add it.
      </span>
    </RichDialog>
  );
}

export function SignInProviderDetail() {
  const { id } = useParams({ strict: false }) as { id: string };
  const qc = useQueryClient();
  const nav = useNavigate();
  const settings = useAdminSettings();
  const q = useQuery({
    queryKey: [...KEY, id],
    queryFn: () =>
      unwrap(api.GET('/api/admin/oauth-providers/{oauth_provider}', pid(id) as never)).then(
        (d) => (d as { oauth_provider: ProviderFull }).oauth_provider,
      ),
    retry: false,
  });
  const [tab, setTab] = useState<'settings' | 'mappings' | 'people'>('settings');
  const [f, setF] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);
  const [dup, setDup] = useState<string | null>(null);
  const [drop, setDrop] = useState(false);
  const ro = !canAdmin('oauth-providers.update');
  if (q.isError)
    return (
      <div className="adm2">
        <EmptyState icon="x" title="This provider couldn’t be loaded">
          {(q.error as Error).message}
        </EmptyState>
      </div>
    );
  const p = q.data;
  if (!p)
    return (
      <div className="adm2" aria-busy="true">
        <Skeleton w={240} h={28} />
        <Skeleton w="100%" h={240} />
      </div>
    );
  const form = f ?? providerForm(p);
  const patch = f ? providerPatch(p, f) : {};
  const changed = Object.keys(patch).length;
  const problem = f ? providerProblem(f) : null;
  const urls = [
    (settings.data as { app?: { url?: string; additional_urls?: string[] | null } } | undefined)?.app?.url,
    ...((settings.data as { app?: { additional_urls?: string[] | null } } | undefined)?.app
      ?.additional_urls ?? []),
  ].filter(Boolean) as string[];
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      toast({ title: ok, tone: 'ok' });
      await qc.invalidateQueries({ queryKey: KEY });
      return true;
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'error' });
      return false;
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="adm2">
      <nav className="crumb" aria-label="Breadcrumb">
        <Link className="cr" to="/manage/sign-in-providers">
          Sign-in providers
        </Link>
        <Icon name="chevr" size={14} />
        <span>{p.name}</span>
      </nav>
      <div className="ahd">
        <span className="tile" style={{ width: 48, height: 48, borderRadius: 12, background: 'var(--w2)' }}>
          <Icon name="key" size={20} />
        </span>
        <div className="grow">
          <h2>
            {p.name}
            <span className="chip">
              <span className={`dot ${p.enabled ? 'running' : ''}`} />
              {p.enabled ? 'On' : 'Off'}
            </span>
          </h2>
          <div className="meta">
            <span className="mono">{p.client_id}</span>
          </div>
        </div>
        <div className="acts">
          <Menu
            trigger={<IconButton icon="dots" label="More actions" />}
            items={[
              ...(canAdmin('oauth-providers.create')
                ? [{ label: 'Duplicate…', icon: 'copy' as const, onSelect: () => setDup(`${p.name} (copy)`) }]
                : []),
              ...(canAdmin('oauth-providers.delete')
                ? [{ label: 'Delete…', icon: 'trash' as const, danger: true, onSelect: () => setDrop(true) }]
                : []),
            ]}
          />
        </div>
      </div>
      <div className="acard" style={{ marginBottom: 16 }}>
        <div className="frow">
          <div className="fl2">
            <b>Redirect address</b>
            <small>Give this to the provider when you register the app.</small>
          </div>
          <div className="ctl" style={{ flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
            {(urls.length ? urls : [location.origin]).map((u) => {
              const full = `${u.replace(/\/+$/, '')}/api/auth/oauth/${p.uuid}`;
              return (
                <span key={u} style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                  <span className="mono" style={{ fontSize: 12, wordBreak: 'break-all' }}>
                    {full}
                  </span>
                  <IconButton
                    icon="copy"
                    label={`Copy ${full}`}
                    onClick={() =>
                      void navigator.clipboard
                        ?.writeText(full)
                        .then(() => toast({ title: 'Copied', tone: 'ok' }))
                        .catch(() => toast({ title: 'Couldn’t copy it', tone: 'error' }))
                    }
                  />
                </span>
              );
            })}
          </div>
        </div>
      </div>
      <Tabs
        label="Provider sections"
        value={tab}
        onChange={setTab}
        items={[
          { value: 'settings', label: 'Settings' },
          { value: 'mappings', label: 'Role mappings' },
          { value: 'people', label: 'Linked people' },
        ]}
      >
        <TabPanel value="settings">
          <div className="acol">
            <ProviderFields
              key={q.dataUpdatedAt}
              f={form}
              set={(x) => setF({ ...form, ...x })}
              ro={ro}
              hasSecret={!!p.client_secret}
            />
          </div>
          {changed ? (
            <div className="savebar" role="region" aria-label="Unsaved changes">
              <span className="grow">
                <span className="dot" />
                {problem ?? `Unsaved changes · ${changed} ${changed === 1 ? 'field' : 'fields'}`}
              </span>
              <Button variant="ghost" onClick={() => setF(null)} disabled={busy}>
                Discard
              </Button>
              <Button
                variant="primary"
                busy={busy}
                disabled={!!problem}
                onClick={() =>
                  void run(
                    () =>
                      unwrap(
                        api.PATCH('/api/admin/oauth-providers/{oauth_provider}', {
                          ...pid(p.uuid),
                          body: patch,
                        } as never),
                      ),
                    `${form.name.trim()} saved`,
                  ).then((ok) => ok && setF(null))
                }
              >
                Save
              </Button>
            </div>
          ) : null}
        </TabPanel>
        <TabPanel value="mappings">
          <Mappings provider={p} />
        </TabPanel>
        <TabPanel value="people">
          <People provider={p} />
        </TabPanel>
      </Tabs>
      <RichDialog
        open={dup !== null}
        onOpenChange={(o) => !o && setDup(null)}
        size="sm"
        icon="copy"
        iconTone="neutral"
        title={`Duplicate ${p.name}`}
        description="A copy with the same settings and secret; links and mappings aren’t copied."
        footer={
          <>
            <Button variant="outline" size="lg" onClick={() => setDup(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="lg"
              busy={busy}
              disabled={!dup?.trim()}
              onClick={() =>
                void run(
                  () =>
                    unwrap(
                      api.POST('/api/admin/oauth-providers/{oauth_provider}/duplicate', {
                        ...pid(p.uuid),
                        body: { name: dup?.trim() },
                      } as never),
                    ),
                  `${dup?.trim()} added`,
                ).then((ok) => ok && setDup(null))
              }
            >
              Duplicate
            </Button>
          </>
        }
      >
        <Field label="Name of the copy">
          {({ id: fid }) => <Input id={fid} value={dup ?? ''} onChange={(e) => setDup(e.target.value)} />}
        </Field>
      </RichDialog>
      <ConfirmDialog
        open={drop}
        onOpenChange={setDrop}
        tone="bad"
        title={`Delete ${p.name}?`}
        description="Nobody can sign in with it any more and every link to it is removed."
        typeToConfirm={p.name}
        confirmLabel="Delete provider"
        busy={busy}
        onConfirm={() =>
          void run(async () => {
            await unwrap(api.DELETE('/api/admin/oauth-providers/{oauth_provider}', pid(p.uuid) as never));
            await nav({ to: '/manage/sign-in-providers' });
          }, `${p.name} deleted`)
        }
      />
    </div>
  );
}

interface Mapping {
  uuid: string;
  matcher: Matcher;
  mapping:
    | { type: 'role'; role_uuid: string; revoke_unmatched?: boolean }
    | {
        type: 'server_subuser';
        server_uuid: string;
        permissions: string[];
        ignored_files: string[];
        revoke_unmatched?: boolean;
      };
}

function Mappings({ provider }: { provider: ProviderFull }) {
  const qc = useQueryClient();
  const ro = !canAdmin('oauth-providers.update');
  const key = [...KEY, provider.uuid, 'mappings'];
  const q = useQuery({
    queryKey: key,
    queryFn: () => all<Mapping>(`/api/admin/oauth-providers/${provider.uuid}/mappings`, 'oauth_mappings'),
  });
  const roles = useQuery({
    queryKey: ['admin', 'roles'],
    queryFn: () => all<{ uuid: string; name: string }>('/api/admin/roles', 'roles'),
  });
  const servers = useAdminServers().data ?? [];
  const [edit, setEdit] = useState<Mapping | 'new' | null>(null);
  const [drop, setDrop] = useState<Mapping | null>(null);
  const [busy, setBusy] = useState(false);
  const target = (m: Mapping) =>
    m.mapping.type === 'role'
      ? `Role ${roles.data?.find((r) => r.uuid === (m.mapping as { role_uuid: string }).role_uuid)?.name ?? '?'}`
      : `User on ${servers.find((s) => s.uuid === (m.mapping as { server_uuid: string }).server_uuid)?.name ?? 'a server'}`;
  return (
    <>
      <div className="acard atb" style={{ ['--cols' as string]: 'minmax(0,1.6fr) minmax(0,1fr) 44px' }}>
        <div className="r h">
          <span>When</span>
          <span>They get</span>
          <span />
        </div>
        {q.isPending ? (
          <Skeleton w="100%" h={60} />
        ) : q.isError ? (
          <div className="erow">
            <b>Mappings aren’t available</b>
            {(q.error as Error).message}
          </div>
        ) : q.data.length ? (
          q.data.map((m) => (
            <div className="r" key={m.uuid}>
              <span className="nm">
                <b>{describeMatcher(m.matcher)}</b>
                <small>
                  {m.mapping.revoke_unmatched ? 'Taken away again when it stops matching' : 'Kept once given'}
                </small>
              </span>
              <span>{target(m)}</span>
              <span className="acts">
                {ro ? null : (
                  <Menu
                    trigger={<IconButton icon="dots" label={`Actions for the mapping to ${target(m)}`} />}
                    items={[
                      { label: 'Edit…', icon: 'edit', onSelect: () => setEdit(m) },
                      { label: 'Delete…', icon: 'trash', danger: true, onSelect: () => setDrop(m) },
                    ]}
                  />
                )}
              </span>
            </div>
          ))
        ) : (
          <EmptyState icon="users" title="No mappings">
            Give a role or server access to people based on what the provider says about them.
          </EmptyState>
        )}
      </div>
      {ro ? null : (
        <div style={{ marginTop: 12 }}>
          <Button variant="outline" size="sm" icon="plus" onClick={() => setEdit('new')}>
            Add mapping
          </Button>
        </div>
      )}
      <MappingDialog
        key={edit === 'new' ? 'new' : (edit?.uuid ?? 'none')}
        provider={provider}
        mapping={edit === 'new' ? null : edit}
        open={!!edit}
        onOpenChange={(o) => !o && setEdit(null)}
        roles={roles.data ?? []}
        servers={servers}
        onDone={() => qc.invalidateQueries({ queryKey: key })}
      />
      <ConfirmDialog
        open={!!drop}
        onOpenChange={(o) => !o && setDrop(null)}
        tone="warn"
        title="Delete this mapping?"
        description="People keep what it already gave them."
        confirmLabel="Delete mapping"
        busy={busy}
        onConfirm={async () => {
          if (!drop) return;
          setBusy(true);
          try {
            await unwrap(
              api.DELETE('/api/admin/oauth-providers/{oauth_provider}/mappings/{mapping}', {
                params: { path: { oauth_provider: provider.uuid, mapping: drop.uuid } },
              } as never),
            );
            toast({ title: 'Mapping deleted', tone: 'ok' });
            setDrop(null);
            await qc.invalidateQueries({ queryKey: key });
          } catch (e) {
            toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'error' });
          } finally {
            setBusy(false);
          }
        }}
      />
    </>
  );
}

const blankCond = (): Cond => ({ kind: 'field_equals', not: false, path: '', value: '', source: '' });

function MappingDialog({
  provider,
  mapping,
  open,
  onOpenChange,
  roles,
  servers,
  onDone,
}: {
  provider: ProviderFull;
  mapping: Mapping | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  roles: { uuid: string; name: string }[];
  servers: { uuid: string; name: string }[];
  onDone: () => Promise<unknown>;
}) {
  const catalog = usePermissionCatalog();
  const start = mapping ? flatten(mapping.matcher) : { join: 'all' as const, conds: [] };
  const [flat, setFlat] = useState<Flat | null>(start);
  const [kind, setKind] = useState<'role' | 'server_subuser'>(mapping?.mapping.type ?? 'role');
  const m0 = mapping?.mapping as Record<string, unknown> | undefined;
  const [role, setRole] = useState(String(m0?.role_uuid ?? ''));
  const [server, setServer] = useState(String(m0?.server_uuid ?? ''));
  const [perms, setPerms] = useState(() => new Set((m0?.permissions as string[] | undefined) ?? []));
  const [ignored, setIgnored] = useState(((m0?.ignored_files as string[] | undefined) ?? []).join('\n'));
  const [revoke, setRevoke] = useState(!!m0?.revoke_unmatched);
  const [busy, setBusy] = useState(false);
  const sources = Object.keys(provider.info_urls ?? {});
  const problem =
    flat === null
      ? null
      : (flat.conds.map(condProblem).find(Boolean) ??
        (kind === 'role' ? (role ? null : 'Pick a role.') : server ? null : 'Pick a server.'));
  const setCond = (i: number, p: Partial<Cond>) =>
    flat && setFlat({ ...flat, conds: flat.conds.map((c, n) => (n === i ? { ...c, ...p } : c)) });
  const save = async () => {
    setBusy(true);
    const body = {
      matcher: flat ? build(flat) : mapping?.matcher,
      mapping:
        kind === 'role'
          ? { type: 'role', role_uuid: role, revoke_unmatched: revoke }
          : {
              type: 'server_subuser',
              server_uuid: server,
              permissions: [...perms],
              ignored_files: ignored
                .split('\n')
                .map((l) => l.trim())
                .filter(Boolean),
              revoke_unmatched: revoke,
            },
    };
    try {
      if (mapping)
        await unwrap(
          api.PATCH('/api/admin/oauth-providers/{oauth_provider}/mappings/{mapping}', {
            params: { path: { oauth_provider: provider.uuid, mapping: mapping.uuid } },
            body,
          } as never),
        );
      else
        await unwrap(
          api.POST('/api/admin/oauth-providers/{oauth_provider}/mappings', {
            ...pid(provider.uuid),
            body,
          } as never),
        );
      toast({ title: 'Mapping saved', tone: 'ok' });
      await onDone();
      onOpenChange(false);
    } catch (e) {
      toast({ title: 'Couldn’t save the mapping', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <RichDialog
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      icon="users"
      iconTone="neutral"
      title={mapping ? 'Edit mapping' : 'New mapping'}
      description={`Checked every time someone signs in with ${provider.name}.`}
      footerStart={problem ? <span className="hint">{problem}</span> : undefined}
      footer={
        <>
          <Button variant="outline" size="lg" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="primary" size="lg" busy={busy} disabled={!!problem} onClick={() => void save()}>
            Save
          </Button>
        </>
      }
    >
      <b>When</b>
      {flat === null ? (
        <div className="alert">
          <div className="at">{describeMatcher(mapping?.matcher as Matcher)}</div>
          <div className="ad">
            This rule was built in the classic admin with nested groups. It stays as it is unless you{' '}
            <button
              type="button"
              className="lnk"
              onClick={() => setFlat({ join: 'all', conds: [blankCond()] })}
            >
              start a new one
            </button>
            .
          </div>
        </div>
      ) : (
        <>
          {flat.conds.length > 1 ? (
            <ToggleGroup
              label="Match"
              outline
              value={flat.join}
              onChange={(v) => setFlat({ ...flat, join: v as 'all' | 'any' })}
              options={[
                { value: 'all', label: 'All of these' },
                { value: 'any', label: 'Any of these' },
              ]}
            />
          ) : null}
          {flat.conds.length === 0 ? <span className="hint">Everyone who signs in with it.</span> : null}
          {flat.conds.map((c, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: conditions have no id
            <div key={i} className="acard" style={{ padding: 10, display: 'grid', gap: 8 }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <Select
                  inline
                  label={`Condition ${i + 1}`}
                  value={c.kind}
                  onChange={(v) => setCond(i, { kind: v as Cond['kind'] })}
                  options={COND_KINDS}
                />
                <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                  <Checkbox
                    label={`Condition ${i + 1}: not`}
                    checked={c.not}
                    onChange={(v) => setCond(i, { not: v })}
                  />
                  <span aria-hidden="true">Not</span>
                </span>
                <span className="grow" />
                <IconButton
                  icon="trash"
                  label={`Remove condition ${i + 1}`}
                  onClick={() => setFlat({ ...flat, conds: flat.conds.filter((_, n) => n !== i) })}
                />
              </div>
              {c.kind === 'scopes' ? (
                <Input
                  aria-label={`Condition ${i + 1} scopes`}
                  mono
                  placeholder="guilds.members.read"
                  value={c.value}
                  onChange={(e) => setCond(i, { value: e.target.value })}
                />
              ) : (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <Input
                    aria-label={`Condition ${i + 1} field`}
                    mono
                    placeholder="$.groups"
                    value={c.path}
                    onChange={(e) => setCond(i, { path: e.target.value })}
                  />
                  {c.kind !== 'field_exists' ? (
                    <Input
                      aria-label={`Condition ${i + 1} value`}
                      value={c.value}
                      onChange={(e) => setCond(i, { value: e.target.value })}
                    />
                  ) : null}
                  {sources.length ? (
                    <Select
                      inline
                      label={`Condition ${i + 1} read from`}
                      value={c.source}
                      onChange={(v) => setCond(i, { source: v })}
                      options={[
                        { value: '', label: 'User info' },
                        ...sources.map((s) => ({ value: s, label: s })),
                      ]}
                    />
                  ) : null}
                </div>
              )}
            </div>
          ))}
          <div>
            <Button
              variant="ghost"
              size="sm"
              icon="plus"
              onClick={() => setFlat({ ...flat, conds: [...flat.conds, blankCond()] })}
            >
              Add condition
            </Button>
          </div>
        </>
      )}
      <b>They get</b>
      <ToggleGroup
        label="They get"
        outline
        value={kind}
        onChange={(v) => setKind(v as typeof kind)}
        options={[
          { value: 'role', label: 'A role' },
          { value: 'server_subuser', label: 'Access to a server' },
        ]}
      />
      {kind === 'role' ? (
        <Field label="Role">
          {({ id }) => (
            <Select
              id={id}
              value={role}
              onChange={setRole}
              options={roles.map((r) => ({ value: r.uuid, label: r.name }))}
            />
          )}
        </Field>
      ) : (
        <>
          <Field label="Server">
            {({ id }) => (
              <Select
                id={id}
                value={server}
                onChange={setServer}
                options={servers.map((s) => ({ value: s.uuid, label: s.name }))}
              />
            )}
          </Field>
          {catalog.data ? (
            <PermissionMatrix
              title="What they may do"
              sub="on that server"
              groups={toGroups(catalog.data.server_permissions)}
              value={perms}
              onChange={setPerms}
            />
          ) : (
            <Skeleton w="100%" h={120} />
          )}
          <Field label="Hidden files" hint="One path per line; they can’t see or open these.">
            {({ id }) => (
              <textarea
                id={id}
                className="inp mono"
                rows={3}
                style={{ width: '100%', height: 'auto', padding: 10, resize: 'vertical' }}
                value={ignored}
                onChange={(e) => setIgnored(e.target.value)}
              />
            )}
          </Field>
        </>
      )}
      <SwitchRow
        title="Take it away when it stops matching"
        description="Checked at each sign-in."
        checked={revoke}
        onChange={setRevoke}
      />
    </RichDialog>
  );
}

function People({ provider }: { provider: ProviderFull }) {
  const [find, setFind] = useState('');
  const q = useQuery({
    queryKey: [...KEY, provider.uuid, 'people', find.trim()],
    queryFn: () =>
      unwrap(
        api.GET('/api/admin/oauth-providers/{oauth_provider}/users', {
          params: {
            path: { oauth_provider: provider.uuid },
            query: { page: 1, per_page: 100, ...(find.trim() ? { search: find.trim() } : {}) },
          },
        } as never),
      ).then(
        (d) =>
          (
            d as {
              user_oauth_links: {
                total: number;
                data: {
                  uuid: string;
                  identifier: string;
                  last_used?: string | null;
                  created: string;
                  user: { uuid: string; username: string; email: string };
                }[];
              };
            }
          ).user_oauth_links,
      ),
  });
  return (
    <>
      <div className="atool">
        <div className="spill" style={{ width: 280 }}>
          <Icon name="search" size={14} />
          <input
            placeholder="Username, email or account id"
            aria-label="Search linked people"
            value={find}
            onChange={(e) => setFind(e.target.value)}
          />
        </div>
      </div>
      <div
        className="acard atb"
        style={{ ['--cols' as string]: 'minmax(0,1.4fr) minmax(0,1fr) 130px 130px' }}
      >
        <div className="r h">
          <span>Person</span>
          <span>Account id</span>
          <span className="x">Linked</span>
          <span className="x">Last used</span>
        </div>
        {q.isPending ? (
          <Skeleton w="100%" h={60} />
        ) : q.isError ? (
          <div className="erow">
            <b>Linked people aren’t available</b>
            {(q.error as Error).message}
          </div>
        ) : q.data.data.length ? (
          q.data.data.map((l) => (
            <div className="r" key={l.uuid}>
              <span className="nm">
                <Link to="/manage/users/$id" params={{ id: l.user.uuid }}>
                  <b>{l.user.username}</b>
                </Link>
                <small>{l.user.email}</small>
              </span>
              <span className="mono" style={{ fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {l.identifier}
              </span>
              <span className="x">{ago(l.created)}</span>
              <span className="x">{l.last_used ? ago(l.last_used) : 'Never'}</span>
            </div>
          ))
        ) : (
          <EmptyState icon="users" title={find.trim() ? 'Nobody matches' : 'Nobody linked yet'} />
        )}
      </div>
      {q.data && q.data.total > q.data.data.length ? (
        <span className="hint">
          Showing {q.data.data.length} of {q.data.total}; search to find someone.
        </span>
      ) : null}
    </>
  );
}
