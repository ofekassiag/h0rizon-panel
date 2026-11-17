// Access sections of the account page: SSH keys (SFTP), API keys and connected sign-in accounts (OAuth links).

import { api, unwrap } from '@h0/core/api/client';
import { ago } from '@h0/core/time';
import {
  Button,
  Chip,
  ConfirmDialog,
  DialogTabs,
  Field,
  Icon,
  IconButton,
  Input,
  Menu,
  RichDialog,
  Segmented,
  Switch,
  toast,
} from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Row, Section } from '@/features/settings/kit';
import { day, fail } from './AccountPage';
import {
  type ApiKey,
  ak,
  apiKeyCreate,
  apiKeyDelete,
  apiKeyRecreate,
  apiKeySetEnabled,
  type OauthLink,
  oauthUnlink,
  type SshKey,
  sshAdd,
  sshDelete,
  sshImport,
  sshRename,
  useApiKeys,
  useOauthLinks,
  usePermissionKeys,
  useSshKeys,
} from './api';
import { NameDialog } from './Security';

export function SshKeys() {
  const qc = useQueryClient();
  const list = useSshKeys();
  const [adding, setAdding] = useState(false);
  const [rename, setRename] = useState<SshKey | null>(null);
  const [del, setDel] = useState<SshKey | null>(null);
  const [busy, setBusy] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ak.ssh });
  const keys = list.data ?? [];
  return (
    <Section
      id="ssh"
      title="SSH keys"
      sub="Sign in to SFTP with a key instead of your password."
      action={
        <Button variant="outline" size="sm" icon="plus" onClick={() => setAdding(true)}>
          Add key
        </Button>
      }
    >
      {keys.length ? (
        <div className="sst-us">
          {keys.map((k) => (
            <div key={k.uuid}>
              <span className="av">
                <Icon name="lock" size={16} />
              </span>
              <span>
                <b>{k.name}</b>
                <small className="mono">{k.fingerprint}</small>
              </span>
              <span />
              <span className="mute">Added {day(k.created)}</span>
              <Menu
                trigger={<IconButton icon="dots" label={`Actions for ${k.name}`} />}
                items={[
                  { label: 'Rename', icon: 'edit', onSelect: () => setRename(k) },
                  {
                    label: 'Copy fingerprint',
                    icon: 'copy',
                    onSelect: () => void navigator.clipboard?.writeText(k.fingerprint),
                  },
                  { kind: 'separator' },
                  { label: 'Remove', icon: 'trash', danger: true, onSelect: () => setDel(k) },
                ]}
              />
            </div>
          ))}
        </div>
      ) : (
        <Row
          label={list.isPending ? 'Loading…' : 'No SSH keys'}
          hint="Paste a public key, or import the ones on your GitHub or GitLab profile."
        >
          <span />
        </Row>
      )}
      <AddSshDialog open={adding} onClose={() => setAdding(false)} onDone={refresh} />
      <NameDialog
        open={!!rename}
        title="Rename SSH key"
        initial={rename?.name ?? ''}
        onClose={() => setRename(null)}
        onSave={async (name) => {
          if (rename) await sshRename(rename.uuid, name);
          await refresh();
        }}
      />
      <ConfirmDialog
        open={!!del}
        onOpenChange={(o) => !o && setDel(null)}
        tone="bad"
        title={`Remove ${del?.name ?? 'key'}?`}
        description="SFTP clients using this key won’t be able to sign in."
        confirmLabel="Remove key"
        busy={busy}
        onConfirm={async () => {
          setBusy(true);
          try {
            if (del) await sshDelete(del.uuid);
            await refresh();
            setDel(null);
          } catch (e) {
            fail('Couldn’t remove the key')(e);
          } finally {
            setBusy(false);
          }
        }}
      />
    </Section>
  );
}

function AddSshDialog({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const [how, setHow] = useState<'paste' | 'import'>('paste');
  const [name, setName] = useState('');
  const [key, setKey] = useState('');
  const [provider, setProvider] = useState<'github' | 'gitlab' | 'launchpad'>('github');
  const [user, setUser] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const looksLikeKey = /^(ssh-(rsa|ed25519|dss)|ecdsa-sha2-|sk-)\S* [A-Za-z0-9+/=]+/.test(key.trim());
  const ok = how === 'paste' ? name.trim() && looksLikeKey : user.trim().length >= 3;
  const close = () => {
    setName('');
    setKey('');
    setUser('');
    setErr(null);
    onClose();
  };
  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      if (how === 'paste') {
        await sshAdd(name.trim(), key.trim());
        toast({ title: 'SSH key added', tone: 'ok' });
      } else {
        const r = await sshImport(provider, user.trim());
        const n = r.ssh_keys?.length ?? 0;
        toast({
          title: n ? `${n} ${n === 1 ? 'key' : 'keys'} imported` : 'No new keys found',
          tone: n ? 'ok' : 'info',
        });
      }
      onDone();
      close();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => !o && close()}
      size="md"
      icon="lock"
      title="Add an SSH key"
      description="Then connect to a server’s SFTP address with your username and this key."
      tabs={
        <DialogTabs
          label="How to add"
          value={how}
          onChange={(v) => {
            setHow(v);
            setErr(null);
          }}
          options={[
            { value: 'paste', label: 'Paste a key' },
            { value: 'import', label: 'Import from a profile' },
          ]}
        />
      }
      footer={
        <>
          <Button variant="outline" size="lg" onClick={close}>
            Cancel
          </Button>
          <Button variant="primary" size="lg" disabled={!ok} busy={busy} onClick={() => void submit()}>
            {how === 'paste' ? 'Add key' : 'Import keys'}
          </Button>
        </>
      }
    >
      {how === 'paste' ? (
        <div className="h0-stack">
          <Field label="Name">
            {({ id }) => (
              <Input
                id={id}
                value={name}
                maxLength={31}
                placeholder="Laptop"
                onChange={(e) => setName(e.target.value)}
              />
            )}
          </Field>
          <Field
            label="Public key"
            hint="The contents of a .pub file, starting with ssh-ed25519 or ssh-rsa."
            error={err ?? (key.trim() && !looksLikeKey ? 'That doesn’t look like a public key.' : undefined)}
          >
            {({ id, describedBy, invalid }) => (
              <textarea
                id={id}
                className="inp mono h0-ta"
                rows={4}
                spellCheck={false}
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
                value={key}
                onChange={(e) => setKey(e.target.value)}
              />
            )}
          </Field>
        </div>
      ) : (
        <div className="h0-stack">
          <Field label="Site">
            {() => (
              <Segmented
                label="Site"
                value={provider}
                onChange={setProvider}
                options={[
                  { value: 'github', label: 'GitHub' },
                  { value: 'gitlab', label: 'GitLab' },
                  { value: 'launchpad', label: 'Launchpad' },
                ]}
              />
            )}
          </Field>
          <Field label="Username" hint="We add every public key on that profile." error={err}>
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                aria-describedby={describedBy}
                invalid={invalid}
                value={user}
                spellCheck={false}
                onChange={(e) => setUser(e.target.value)}
              />
            )}
          </Field>
        </div>
      )}
    </RichDialog>
  );
}

const access = (k: ApiKey) => {
  const all = [...k.user_permissions, ...k.server_permissions];
  if (!all.length) return 'No access';
  if (all.every((p) => p.endsWith('.read') || p.endsWith('.read-content') || p.endsWith('.read-console')))
    return 'Read only';
  return `${all.length} permissions`;
};

export function ApiKeys() {
  const qc = useQueryClient();
  const list = useApiKeys();
  const [adding, setAdding] = useState(false);
  const [shown, setShown] = useState<{ name: string; key: string } | null>(null);
  const [del, setDel] = useState<ApiKey | null>(null);
  const [roll, setRoll] = useState<ApiKey | null>(null);
  const [busy, setBusy] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ak.apiKeys });
  const keys = list.data ?? [];
  return (
    <Section
      id="api"
      title="API keys"
      sub="Let scripts and tools act as you. Each key has its own permissions and allowed addresses."
      action={
        <Button variant="outline" size="sm" icon="plus" onClick={() => setAdding(true)}>
          Create key
        </Button>
      }
    >
      {keys.length ? (
        <div className="sst-us">
          {keys.map((k) => (
            <div key={k.uuid} className={k.enabled ? undefined : 'h0-off'}>
              <Switch
                label={`${k.enabled ? 'Turn off' : 'Turn on'} ${k.name}`}
                checked={k.enabled}
                onChange={(on) =>
                  apiKeySetEnabled(k.uuid, on).then(refresh).catch(fail('Couldn’t change the key'))
                }
              />
              <span>
                <b>{k.name}</b>
                <small className="mono">
                  {k.key_start}…{k.allowed_ips.length ? ` · ${k.allowed_ips.join(', ')}` : ''}
                </small>
              </span>
              <span>
                <Chip>{access(k)}</Chip>
              </span>
              <span className="mute" title="Last used">
                {k.last_used ? ago(k.last_used) : 'Never used'}
              </span>
              <Menu
                trigger={<IconButton icon="dots" label={`Actions for ${k.name}`} />}
                items={[
                  { label: 'New secret…', icon: 'refresh', onSelect: () => setRoll(k) },
                  { kind: 'separator' },
                  { label: 'Delete', icon: 'trash', danger: true, onSelect: () => setDel(k) },
                ]}
              />
            </div>
          ))}
        </div>
      ) : (
        <Row
          label={list.isPending ? 'Loading…' : 'No API keys'}
          hint="Create one for a bot, a script or a home-automation tool."
        >
          <span />
        </Row>
      )}
      <CreateApiKeyDialog
        open={adding}
        onClose={() => setAdding(false)}
        onCreated={(name, key) => {
          setShown({ name, key });
          void refresh();
        }}
      />
      <RichDialog
        open={!!shown}
        onOpenChange={(o) => !o && setShown(null)}
        size="md"
        icon="key"
        iconTone="acc"
        title={`Copy the key for ${shown?.name ?? ''}`}
        description="This is the only time it’s shown. Store it somewhere safe, like a password manager."
        footer={
          <Button variant="primary" size="lg" onClick={() => setShown(null)}>
            Done
          </Button>
        }
      >
        <Field label="API key">
          {({ id }) => (
            <Input
              id={id}
              mono
              readOnly
              value={shown?.key ?? ''}
              onFocus={(e) => e.currentTarget.select()}
              tail={
                <IconButton
                  icon="copy"
                  label="Copy key"
                  onClick={() =>
                    navigator.clipboard
                      ?.writeText(shown?.key ?? '')
                      .then(() => toast({ title: 'Key copied', tone: 'ok' }))
                  }
                />
              }
            />
          )}
        </Field>
      </RichDialog>
      <ConfirmDialog
        open={!!roll}
        onOpenChange={(o) => !o && setRoll(null)}
        tone="warn"
        icon="refresh"
        title={`New secret for ${roll?.name ?? 'key'}?`}
        description="The old secret stops working right away. Anything using it needs the new one."
        confirmLabel="Make new secret"
        busy={busy}
        onConfirm={async () => {
          if (!roll) return;
          setBusy(true);
          try {
            const r = await apiKeyRecreate(roll.uuid);
            setShown({ name: roll.name, key: r.key });
            setRoll(null);
            await refresh();
          } catch (e) {
            fail('Couldn’t make a new secret')(e);
          } finally {
            setBusy(false);
          }
        }}
      />
      <ConfirmDialog
        open={!!del}
        onOpenChange={(o) => !o && setDel(null)}
        tone="bad"
        title={`Delete ${del?.name ?? 'key'}?`}
        description="Anything using it stops working. This can’t be undone."
        confirmLabel="Delete key"
        busy={busy}
        onConfirm={async () => {
          setBusy(true);
          try {
            if (del) await apiKeyDelete(del.uuid);
            await refresh();
            setDel(null);
          } catch (e) {
            fail('Couldn’t delete the key')(e);
          } finally {
            setBusy(false);
          }
        }}
      />
    </Section>
  );
}

function CreateApiKeyDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (name: string, key: string) => void;
}) {
  const perms = usePermissionKeys();
  const [name, setName] = useState('');
  const [ips, setIps] = useState('');
  const [scope, setScope] = useState<'full' | 'read'>('read');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ipList = ips
    .split(/[\s,]+/)
    .map((x) => x.trim())
    .filter(Boolean);
  const badIp = ipList.find((x) => !/^[0-9a-fA-F:.]+(\/\d{1,3})?$/.test(x));
  const close = () => {
    setName('');
    setIps('');
    setScope('read');
    setErr(null);
    onClose();
  };
  const submit = async () => {
    if (!perms.data) return;
    setBusy(true);
    setErr(null);
    const pick = (l: string[]) =>
      scope === 'full' ? l : l.filter((p) => /\.(read|read-content|read-console)$/.test(p));
    try {
      const r = await apiKeyCreate({
        name: name.trim(),
        allowed_ips: ipList,
        user_permissions: pick(perms.data.user),
        server_permissions: pick(perms.data.server),
      });
      onCreated(name.trim(), r.key);
      close();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => !o && close()}
      size="md"
      icon="bolt"
      title="Create an API key"
      footer={
        <>
          <Button variant="outline" size="lg" onClick={close}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="lg"
            disabled={!name.trim() || !!badIp || !perms.data}
            busy={busy}
            onClick={() => void submit()}
          >
            Create key
          </Button>
        </>
      }
    >
      <div className="h0-stack">
        <Field label="Name" error={err}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              aria-describedby={describedBy}
              invalid={invalid}
              value={name}
              maxLength={31}
              placeholder="Discord bot"
              onChange={(e) => setName(e.target.value)}
            />
          )}
        </Field>
        <Field
          label="What it can do"
          hint={
            scope === 'read'
              ? 'Look at servers, files, consoles and settings. It can’t change anything.'
              : 'Everything you can do on your servers and your account. Admin powers are never included.'
          }
        >
          {() => (
            <Segmented
              label="What it can do"
              value={scope}
              onChange={setScope}
              options={[
                { value: 'read', label: 'Read only' },
                { value: 'full', label: 'Everything I can do' },
              ]}
            />
          )}
        </Field>
        <Field
          label="Allowed addresses"
          hint="Optional. IPs or ranges like 203.0.113.0/24, separated by commas. Empty allows any address."
          error={badIp ? `“${badIp}” isn’t an IP address or range.` : undefined}
        >
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              mono
              aria-describedby={describedBy}
              invalid={invalid}
              value={ips}
              onChange={(e) => setIps(e.target.value)}
            />
          )}
        </Field>
      </div>
    </RichDialog>
  );
}

export function Connected() {
  const qc = useQueryClient();
  const links = useOauthLinks();
  const providers = useQuery({
    queryKey: ak.providers,
    queryFn: () =>
      unwrap(api.GET('/api/client/account/oauth-links/providers')).then(
        (d) => d.oauth_providers as { uuid: string; name: string; user_manageable: boolean }[],
      ),
    retry: false,
  });
  const [del, setDel] = useState<OauthLink | null>(null);
  const [busy, setBusy] = useState(false);
  const linked = links.data ?? [];
  const free = (providers.data ?? []).filter(
    (p) => p.user_manageable && !linked.some((l) => l.oauth_provider.uuid === p.uuid),
  );
  return (
    <Section
      id="connected"
      title="Connected accounts"
      sub="Other accounts you can sign in with."
      action={
        free.length ? (
          <Menu
            trigger={
              <Button variant="outline" size="sm" icon="plus">
                Connect
              </Button>
            }
            items={free.map((p) => ({
              label: p.name,
              icon: 'plug' as const,
              // core runs the provider round trip and comes back signed in [Verified: stock DashboardOAuthLinks]
              onSelect: () => location.assign(`/api/auth/oauth/redirect/${p.uuid}`),
            }))}
          />
        ) : undefined
      }
    >
      {linked.length ? (
        <div className="sst-us">
          {linked.map((l) => (
            <div key={l.uuid}>
              <span className="av">
                <Icon name="plug" size={16} />
              </span>
              <span>
                <b>{l.oauth_provider.name}</b>
                <small>{l.identifier}</small>
              </span>
              <span />
              <span className="mute">
                {l.last_used ? `Used ${ago(l.last_used)}` : `Since ${day(l.created)}`}
              </span>
              <IconButton icon="x" label={`Disconnect ${l.oauth_provider.name}`} onClick={() => setDel(l)} />
            </div>
          ))}
        </div>
      ) : (
        <Row
          label={links.isPending ? 'Loading…' : 'None connected'}
          hint={
            free.length
              ? `Connect ${free.map((p) => p.name).join(' or ')} to sign in with it.`
              : 'This panel has no sign-in providers you can connect.'
          }
        >
          <span />
        </Row>
      )}
      <ConfirmDialog
        open={!!del}
        onOpenChange={(o) => !o && setDel(null)}
        tone="warn"
        icon="x"
        title={`Disconnect ${del?.oauth_provider.name ?? ''}?`}
        description="You won’t be able to sign in with it until you connect it again."
        confirmLabel="Disconnect"
        busy={busy}
        onConfirm={async () => {
          setBusy(true);
          try {
            if (del) await oauthUnlink(del.uuid);
            await qc.invalidateQueries({ queryKey: ak.oauth });
            setDel(null);
          } catch (e) {
            fail('Couldn’t disconnect it')(e);
          } finally {
            setBusy(false);
          }
        }}
      />
    </Section>
  );
}
