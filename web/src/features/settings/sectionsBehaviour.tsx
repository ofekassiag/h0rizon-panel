// Settings › Behaviour: Automation, Storage & trash, Users, Danger zone.
// Routes [Verified: openapi 1.2.9]: settings/auto-start {behavior always|unless_stopped|never} (settings.auto-start),
// settings/auto-kill {enabled, seconds 1–3600} (settings.auto-kill), settings/trash {custom: {retention s,
// usage_threshold %} | null} (settings.trash), /subusers GET/POST {email, permissions, ignored_files}/PATCH/DELETE
// (subusers.*; path id = user UUID), settings/install {truncate_directory, start_on_completion} (settings.install).
// Stop when empty is the extension v1.0 `automation` route (GET/PUT, PUT needs control.stop; the stop later runs as
// the user who saved it) [Verified: extension src/routes/extras.rs; not installed yet].
// Crash restarts are Wings' own crash detection (node config `system.crash_detection`, [Verified: wings
// application/src/server/mod.rs]); a client can't change it, so the row only says what the node does.
import { api, unwrap } from '@h0/core/api/client';
import type { ApiServer } from '@h0/core/api/types';
import { ACTIVE_FILE, QUEUE_FILE, SLUG_RE } from '@h0/core/instances';
import { trimLine } from '@h0/core/minecraft/gameRoot';
import { can } from '@h0/core/permissions';
import { platform } from '@h0/core/platform';
import { PRESETS } from '@h0/core/presets';
import { ago } from '@h0/core/time';
import {
  Button,
  CheckField,
  Chip,
  ConfirmDialog,
  Field,
  Icon,
  IconButton,
  Input,
  Menu,
  type MenuEntry,
  PermissionMatrix,
  RichDialog,
  Switch,
  ToggleGroup,
  toast,
} from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { saveAutomation, useAutomation } from '@/api/extras';
import { useSubuserActivity } from '@/api/extrasSettings';
import { toGroups, usePermissionCatalog } from '@/api/permissions';
import { useAccount, usePublicSettings } from '@/api/queries';
import { popupChallenge } from '@/features/auth/captchaWidgets';
import { useCaptchaField } from '@/features/auth/Turnstile';
import { readText, writeText } from '@/features/server/queries';
import { Row, Section, Unit, usePending, useRefreshServer } from './kit';
import { fail } from './sectionsResources';

const P = (id: string) => ({ path: { server: id } });
const DAY = 86_400;

/* ---------------- Automation ---------------- */

type AutoStart = 'always' | 'unless_stopped' | 'never';

export function Automation({ s }: { s: ApiServer }) {
  const id = s.uuid_short;
  const refresh = useRefreshServer(s);
  const [start, setStart] = useState<AutoStart | null>(null);
  const [killOn, setKillOn] = useState<boolean | null>(null);
  const [killS, setKillS] = useState<string | null>(null);
  const startNow = s.auto_start_behavior as AutoStart;
  const startV = start ?? startNow;
  const killOnV = killOn ?? s.auto_kill.enabled;
  const killSV = killS ?? String(s.auto_kill.seconds || 60);
  const killChanged = killOnV !== s.auto_kill.enabled || (killOnV && Number(killSV) !== s.auto_kill.seconds);
  const badKill = killOnV && !(Number(killSV) >= 1 && Number(killSV) <= 3600);
  // stop when empty: extension v1.0 (null = not installed)
  const qc = useQueryClient();
  const auto = useAutomation(id);
  const emptyNow = auto.data?.automation?.stop_when_empty_minutes ?? null;
  const [emptyOn, setEmptyOn] = useState<boolean | null>(null);
  const [emptyM, setEmptyM] = useState<string | null>(null);
  const emptyOnV = emptyOn ?? emptyNow !== null;
  const emptyMV = emptyM ?? String(emptyNow ?? 30);
  const emptyChanged = emptyOnV !== (emptyNow !== null) || (emptyOnV && Number(emptyMV) !== emptyNow);
  const badEmpty = emptyOnV && !(Number(emptyMV) >= 5 && Number(emptyMV) <= 1440);
  const canEmpty = !!auto.data && can(s, 'control.stop');
  const labels = [
    startV !== startNow ? 'Start with the node' : null,
    killChanged ? 'Kill if stuck stopping' : null,
    emptyChanged ? 'Stop when empty' : null,
  ].filter(Boolean) as string[];
  usePending('automation', {
    labels,
    save: async () => {
      if (badKill) throw new Error('Kill after must be between 1 and 3600 seconds.');
      if (badEmpty) throw new Error('Stop when empty takes 5 to 1440 minutes.');
      if (startV !== startNow)
        await unwrap(
          api.PUT('/api/client/servers/{server}/settings/auto-start', {
            params: P(id),
            body: { behavior: startV },
          }),
        );
      if (killChanged)
        await unwrap(
          api.PUT('/api/client/servers/{server}/settings/auto-kill', {
            params: P(id),
            body: { enabled: killOnV, seconds: killOnV ? Number(killSV) : null },
          }),
        );
      if (emptyChanged) await saveAutomation(qc, id, emptyOnV ? Number(emptyMV) : null);
      setStart(null);
      setKillOn(null);
      setKillS(null);
      setEmptyOn(null);
      setEmptyM(null);
      await refresh();
    },
    discard: () => {
      setStart(null);
      setKillOn(null);
      setKillS(null);
      setEmptyOn(null);
      setEmptyM(null);
    },
  });
  const a = auto.data?.automation;
  const emptyHint = auto.isPending
    ? 'Saves resources when nobody plays.'
    : !auto.data
      ? 'Saves resources when nobody plays. Needs the H0rizon extension v1.0, which isn’t installed yet.'
      : a?.last_error
        ? a.last_error
        : !can(s, 'control.stop')
          ? 'Saves resources when nobody plays. Only people who may stop the server can change this.'
          : a?.empty_since && emptyNow !== null
            ? `Nobody has played since ${new Date(a.empty_since).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}. Checked once a minute.`
            : emptyNow !== null && auto.data.set_by_me === false
              ? 'Saves resources when nobody plays. Someone else switched it on; saving makes it stop as you.'
              : 'Saves resources when nobody plays. Checked once a minute, and it stops the server as you.';
  const node = s.node_name || 'the node';
  return (
    <Section
      id="automation"
      title="Automation"
      sub="What the server does on its own. Timed tasks live in Schedules."
    >
      <Row
        label="Restart after a crash"
        hint={`${node} restarts a crashed server, unless it crashed again within a minute. Set by your admin.`}
      >
        <Switch label="Restart after a crash" checked disabled onChange={() => {}} />
      </Row>
      <Row
        label="Start with the node"
        hint={
          startV === 'always'
            ? `When ${node} reboots, this server starts too, even if you had stopped it.`
            : startV === 'unless_stopped'
              ? `When ${node} reboots, this server starts too, unless you had stopped it.`
              : `When ${node} reboots, this server stays off until you start it.`
        }
      >
        <Switch
          label="Start with the node"
          checked={startV !== 'never'}
          disabled={!can(s, 'settings.auto-start')}
          onChange={(on) => setStart(on ? (startNow === 'never' ? 'unless_stopped' : startNow) : 'never')}
        />
      </Row>
      <Row label="Kill if stuck stopping" hint="If it hasn’t stopped after this long, end the process.">
        <Unit
          label="Seconds"
          unit="seconds"
          width={150}
          value={killSV}
          disabled={!killOnV || !can(s, 'settings.auto-kill')}
          onChange={setKillS}
        />
        <Switch
          label="Kill if stuck stopping"
          checked={killOnV}
          disabled={!can(s, 'settings.auto-kill')}
          onChange={setKillOn}
        />
      </Row>
      <Row label="Stop when empty" hint={emptyHint}>
        <Unit
          label="Minutes empty"
          unit="minutes"
          width={150}
          value={emptyMV}
          disabled={!emptyOnV || !canEmpty}
          onChange={setEmptyM}
        />
        <Switch label="Stop when empty" checked={emptyOnV} disabled={!canEmpty} onChange={setEmptyOn} />
      </Row>
    </Section>
  );
}

/* ---------------- Storage & trash ---------------- */

export function Storage({ s }: { s: ApiServer }) {
  const id = s.uuid_short;
  const refresh = useRefreshServer(s);
  const account = useAccount();
  const t = s.trash;
  const eff = {
    retention: t.custom ? (t.retention ?? 0) : t.defaults.retention,
    usage: t.custom ? (t.usage_threshold ?? 0) : t.defaults.usage_threshold,
  };
  const [days, setDays] = useState<string | null>(null);
  const [pct, setPct] = useState<string | null>(null);
  const [useDefault, setUseDefault] = useState(false);
  const daysV = days ?? String(Math.round(eff.retention / DAY));
  const pctV = pct ?? String(eff.usage);
  const changed = useDefault ? t.custom : days !== null || pct !== null;
  const bad = Number(pctV) > 100;
  usePending('storage', {
    labels: changed ? ['Trash'] : [],
    save: async () => {
      if (bad) throw new Error('The disk threshold is a percentage from 0 to 100.');
      await unwrap(
        api.PUT('/api/client/servers/{server}/settings/trash', {
          params: P(id),
          body: {
            custom: useDefault ? null : { retention: Number(daysV) * DAY, usage_threshold: Number(pctV) },
          } as never,
        }),
      );
      setDays(null);
      setPct(null);
      setUseDefault(false);
      await refresh();
    },
    discard: () => {
      setDays(null);
      setPct(null);
      setUseDefault(false);
    },
  });
  const canTrash = can(s, 'settings.trash');
  const user = account.data?.username;
  const sftp = user && s.sftp_host ? `${user}.${s.uuid_short}@${s.sftp_host}:${s.sftp_port}` : null;
  const dflt = useDefault ? t.defaults : null;
  return (
    <Section
      id="storage"
      title="Storage & trash"
      sub="Where deleted files go, and how to reach the files from outside."
    >
      <Row
        label="Keep deleted files"
        hint={
          Number(dflt ? dflt.retention : daysV)
            ? 'Files move to Files › Trash first.'
            : '0 turns the trash off: deletes are permanent.'
        }
      >
        <Unit
          label="Days"
          unit="days"
          value={dflt ? String(Math.round(dflt.retention / DAY)) : daysV}
          disabled={!canTrash}
          onChange={(v) => {
            setUseDefault(false);
            setDays(v);
          }}
        />
      </Row>
      <Row label="Empty the trash early" hint="When the disk is fuller than this. 0 never empties it early.">
        <Unit
          label="Percent"
          unit="%"
          max={100}
          value={dflt ? String(dflt.usage_threshold) : pctV}
          disabled={!canTrash}
          onChange={(v) => {
            setUseDefault(false);
            setPct(v);
          }}
        />
        {canTrash && (t.custom || days !== null || pct !== null) && !useDefault ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setDays(null);
              setPct(null);
              setUseDefault(true);
            }}
          >
            Use default
          </Button>
        ) : null}
      </Row>
      {sftp ? (
        <Row label="SFTP" hint="Your panel password, or an SSH key from your account.">
          <code className="mono" style={{ fontSize: 12.5 }}>
            {sftp}
          </code>
          <IconButton
            icon="copy"
            label="Copy SFTP address"
            onClick={() =>
              void platform()
                .copy(sftp)
                .then(() => toast({ title: 'SFTP address copied', tone: 'ok' }))
            }
          />
        </Row>
      ) : null}
    </Section>
  );
}

/* ---------------- Users ---------------- */

interface Sub {
  user: {
    uuid: string;
    username: string;
    email?: string;
    avatar?: string | null;
    name_first?: string;
    name_last?: string;
    totp_enabled?: boolean;
  };
  permissions: string[];
  ignored_files: string[];
  created: string;
}

/** The preset whose keys equal these permissions, if any. */
export function presetOf(perms: string[]) {
  const set = new Set(perms);
  return PRESETS.find((p) => p.perms.length === set.size && p.perms.every((k) => set.has(k))) ?? null;
}

/** Keys of a preset the current user may hand out (like stock: you can't grant what you don't have). */
const grantable = (s: ApiServer, perms: string[]) => perms.filter((k) => can(s, k));

export function useSubusers(s: ApiServer) {
  return useQuery({
    queryKey: ['server', s.uuid_short, 'subusers'],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/subusers', {
          params: { ...P(s.uuid_short), query: { page: 1, per_page: 100 } } as never,
        }),
      ).then((d) => (d as unknown as { subusers: { data: Sub[] } }).subusers.data),
    enabled: can(s, 'subusers.read'),
    retry: false,
  });
}

export function Users({ s }: { s: ApiServer }) {
  const id = s.uuid_short;
  const qc = useQueryClient();
  const subs = useSubusers(s);
  // "Last active 4 min ago" / "Invite sent · not joined yet": extension v1.2 (null without it: the email shows)
  const act = useSubuserActivity(id, can(s, 'subusers.read') && !!subs.data?.length);
  const [invite, setInvite] = useState(false);
  const [edit, setEdit] = useState<Sub | null>(null);
  const [del, setDel] = useState<Sub | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ['server', id, 'subusers'] });
  const ini = (n: string) =>
    n
      .replace(/[^A-Za-z0-9]/g, '')
      .slice(0, 2)
      .toUpperCase() || '?';
  const menu = (u: Sub): MenuEntry[] => [
    ...(can(s, 'subusers.update')
      ? [{ label: 'Change access…', icon: 'shield', onSelect: () => setEdit(u) } as MenuEntry]
      : []),
    ...(can(s, 'subusers.delete')
      ? [
          { kind: 'separator' } as MenuEntry,
          { label: 'Remove…', icon: 'trash', danger: true, onSelect: () => setDel(u) } as MenuEntry,
        ]
      : []),
  ];
  return (
    <Section
      id="users"
      title="Users"
      sub="People who can help run this server, each with what they may do."
      action={
        can(s, 'subusers.create') ? (
          <Button variant="outline" size="sm" icon="plus" onClick={() => setInvite(true)}>
            Invite
          </Button>
        ) : undefined
      }
    >
      {subs.data?.length ? (
        <div className="sst-us">
          {subs.data.map((u) => {
            const p = presetOf(u.permissions);
            const a = act.data?.subusers[u.user.uuid];
            const pending = a ? !a.joined : false;
            return (
              <div key={u.user.uuid}>
                <span className="av">{ini(u.user.username)}</span>
                <span>
                  <b>{u.user.username}</b>
                  <small>
                    {pending
                      ? 'Invite sent · not joined yet'
                      : a?.last_active
                        ? `Last active ${ago(a.last_active)}`
                        : a
                          ? 'Not active here yet'
                          : (u.user.email ?? '')}
                  </small>
                </span>
                <span>
                  <Chip>
                    {u.permissions.includes('*')
                      ? 'Full access'
                      : p
                        ? p.label
                        : `Custom · ${u.permissions.length}`}
                  </Chip>
                </span>
                <span className="mute">
                  {pending
                    ? ago(u.created)
                    : `Since ${new Date(u.created).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`}
                </span>
                <Menu
                  trigger={<IconButton icon="dots" label={`Actions for ${u.user.username}`} />}
                  items={menu(u)}
                />
              </div>
            );
          })}
        </div>
      ) : subs.isPending && can(s, 'subusers.read') ? null : (
        <Row label="Only you so far" hint="Invite someone by email to help moderate or build.">
          <span />
        </Row>
      )}
      <Row
        label="Presets"
        hint={`${PRESETS.map((p) => p.label).join(', ')}, or Custom to pick each permission in the matrix (Change access).`}
      >
        <span />
      </Row>
      <AccessDialog
        s={s}
        mode={invite ? 'invite' : edit ? 'edit' : null}
        sub={edit}
        onClose={() => {
          setInvite(false);
          setEdit(null);
        }}
        onDone={refresh}
      />
      <ConfirmDialog
        open={!!del}
        onOpenChange={(o) => !o && setDel(null)}
        title={`Remove ${del?.user.username ?? ''}?`}
        description="They lose access to this server right away. Their account stays."
        icon="trash"
        tone="bad"
        confirmLabel="Remove user"
        onConfirm={async () => {
          const u = del;
          setDel(null);
          if (!u) return;
          try {
            await unwrap(
              api.DELETE('/api/client/servers/{server}/subusers/{subuser}', {
                params: { path: { server: id, subuser: u.user.uuid } },
              }),
            );
            toast({ title: `${u.user.username} removed`, tone: 'ok' });
            await refresh();
          } catch (e) {
            fail('Couldn’t remove them')(e);
          }
        }}
      />
    </Section>
  );
}

function AccessDialog({
  s,
  mode,
  sub,
  onClose,
  onDone,
}: {
  s: ApiServer;
  mode: 'invite' | 'edit' | null;
  sub: Sub | null;
  onClose: () => void;
  onDone: () => unknown;
}) {
  const id = s.uuid_short;
  const [email, setEmail] = useState('');
  const [preset, setPreset] = useState<string | null>(null);
  const [custom, setCustom] = useState<Set<string> | null>(null);
  const [busy, setBusy] = useState(false);
  const catalog = usePermissionCatalog();
  // Calagopus checks the panel's captcha on every invite (subusers/mod.rs: captcha.verify), not only on sign-up
  const provider = usePublicSettings().data?.captcha_provider;
  const captcha = useCaptchaField(provider);
  const current = sub ? (presetOf(sub.permissions)?.id ?? 'custom') : 'viewer';
  const pick = preset ?? current;
  const chosen = PRESETS.find((p) => p.id === pick);
  // the matrix starts from what they have, or from the preset that was picked before switching to Custom
  const grants = custom ?? new Set(sub?.permissions ?? chosen?.perms ?? []);
  const okEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const close = () => {
    setEmail('');
    setPreset(null);
    setCustom(null);
    onClose();
  };
  const missing = chosen ? chosen.perms.filter((k) => !can(s, k)) : [];
  return (
    <RichDialog
      open={!!mode}
      onOpenChange={(o) => !o && close()}
      title={mode === 'edit' ? `Access for ${sub?.user.username ?? ''}` : 'Invite a user'}
      icon={mode === 'edit' ? 'shield' : 'users'}
      size={pick === 'custom' ? 'lg' : 'sm'}
      modal={!(mode === 'invite' && popupChallenge(provider))}
      footer={
        <>
          <Button variant="outline" onClick={close}>
            Cancel
          </Button>
          <Button
            variant="primary"
            busy={busy}
            disabled={(pick === 'custom' ? !grants.size : !chosen) || (mode === 'invite' && !okEmail)}
            onClick={async () => {
              if (pick !== 'custom' && !chosen) return;
              setBusy(true);
              try {
                const permissions = grantable(s, pick === 'custom' ? [...grants] : (chosen?.perms ?? []));
                if (mode === 'invite') {
                  const tok = captcha.needed ? (captcha.token ?? (await captcha.waitToken())) : null;
                  if (captcha.needed && !tok) throw new Error('We couldn’t check you’re human. Try again.');
                  try {
                    await unwrap(
                      api.POST('/api/client/servers/{server}/subusers', {
                        params: P(id),
                        body: {
                          email: email.trim(),
                          permissions,
                          ignored_files: [],
                          ...(tok ? { captcha: tok } : {}),
                        } as never,
                      }),
                    );
                  } finally {
                    if (captcha.needed) captcha.reset(); // the token is spent either way
                  }
                } else if (sub)
                  await unwrap(
                    api.PATCH('/api/client/servers/{server}/subusers/{subuser}', {
                      params: { path: { server: id, subuser: sub.user.uuid } },
                      body: { permissions } as never,
                    }),
                  );
                toast({ title: mode === 'invite' ? 'Invite sent' : 'Access changed', tone: 'ok' });
                close();
                void onDone();
              } catch (e) {
                fail(mode === 'invite' ? 'Couldn’t invite them' : 'Couldn’t change their access')(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            {mode === 'invite' ? 'Send invite' : 'Save access'}
          </Button>
        </>
      }
    >
      {mode === 'invite' ? (
        <Field label="Email" hint="They get an email to join. New people get an account.">
          {({ id: fid, describedBy }) => (
            <Input
              id={fid}
              aria-describedby={describedBy}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="alex@example.com"
            />
          )}
        </Field>
      ) : null}
      <Field
        label="Role"
        hint={chosen?.help ?? 'Pick exactly what they may do. You can only hand out what you have yourself.'}
      >
        {() => (
          <ToggleGroup
            label="Role"
            outline
            value={pick}
            onChange={(v) => {
              if (v === 'custom' && !custom) setCustom(new Set(sub?.permissions ?? chosen?.perms ?? []));
              setPreset(v);
            }}
            options={[
              ...PRESETS.map((p) => ({ value: p.id, label: p.label })),
              { value: 'custom', label: 'Custom' },
            ]}
          />
        )}
      </Field>
      {pick === 'custom' ? (
        catalog.data ? (
          <PermissionMatrix
            title="Server permissions"
            sub={sub ? sub.user.username : 'new user'}
            groups={toGroups(catalog.data.server_permissions, (k) => !can(s, k))}
            value={grants}
            onChange={setCustom}
          />
        ) : (
          <p className="hint">
            {catalog.isError ? 'The permission list isn’t available.' : 'Loading permissions…'}
          </p>
        )
      ) : null}
      {missing.length ? (
        <p className="hint">
          <Icon name="help" size={12} /> You can only hand out what you have yourself, so {missing.length} of
          its permissions are left out.
        </p>
      ) : null}
      {mode === 'invite' ? captcha.widget : null}
    </RichDialog>
  );
}

/* ---------------- Danger zone ---------------- */

export function Danger({ s, multi }: { s: ApiServer; multi: boolean }) {
  const id = s.uuid_short;
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [wipe, setWipe] = useState(false);
  const [startAfter, setStartAfter] = useState(true);
  const admin = useAccount().data?.admin;
  return (
    <Section id="danger" title="Danger zone" sub="Each of these asks again before it runs." danger>
      {can(s, 'settings.install') ? (
        <Row label="Reinstall" hint="Runs the install again. Your files stay unless you choose to wipe them.">
          <Button variant="danger-outline" icon="refresh" onClick={() => setOpen(true)}>
            Reinstall…
          </Button>
        </Row>
      ) : null}
      <Row
        label="Move to another node"
        hint={
          admin
            ? 'Copies everything, then switches over. Done from the admin area.'
            : 'Ask your admin: moving needs the admin area.'
        }
      >
        {admin ? (
          <Link className="pbtn ol" to="/manage/servers/$id" params={{ id: s.uuid }}>
            <Icon name="arrr" size={14} />
            Move…
          </Link>
        ) : (
          <Button variant="outline" icon="arrr" disabled>
            Move…
          </Button>
        )}
      </Row>
      <Row
        label="Delete server"
        hint={
          admin
            ? 'Removes the server, its files and its backups for good. Done from the admin area.'
            : 'Only an admin can delete a server.'
        }
      >
        {admin ? (
          <Link className="pbtn ol dng" to="/manage/servers/$id" params={{ id: s.uuid }}>
            <Icon name="trash" size={14} />
            Delete…
          </Link>
        ) : (
          <Button variant="danger-outline" icon="trash" disabled>
            Delete…
          </Button>
        )}
      </Row>
      <ConfirmDialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) setWipe(false);
        }}
        title={`Reinstall ${s.name}?`}
        description={
          multi
            ? 'The install runs again for the active instance. Files of every instance stay; wiping is off for servers with instances.'
            : 'The server stops and the install script runs again.'
        }
        icon="refresh"
        tone={wipe ? 'bad' : 'warn'}
        confirmLabel={wipe ? 'Wipe and reinstall' : 'Reinstall'}
        typeToConfirm={wipe ? s.name : undefined}
        onConfirm={async () => {
          setOpen(false);
          try {
            if (multi) {
              // the egg's installer only installs a queued instance: queue the active one (HOW_IT_WORKS §7)
              const slug = trimLine(await readText(id, ACTIVE_FILE));
              if (!slug || !SLUG_RE.test(slug))
                throw new Error('No active instance to reinstall. Pick one in Instances.');
              await writeText(id, QUEUE_FILE, `${slug}\n`);
            }
            await unwrap(
              api.POST('/api/client/servers/{server}/settings/install', {
                params: P(id),
                // rule 7: never wipe a multi-instance server (it removes every instance)
                body: { truncate_directory: multi ? false : wipe, start_on_completion: startAfter },
              }),
            );
            toast({ title: 'Reinstalling', description: 'Follow it in the console.', tone: 'working' });
            setWipe(false);
            await qc.invalidateQueries({ queryKey: ['server', id] });
          } catch (e) {
            fail('Couldn’t start the reinstall')(e);
          }
        }}
      >
        {!multi ? (
          <CheckField
            title="Wipe all files first"
            description="Worlds, plugins and configs are deleted."
            checked={wipe}
            onChange={setWipe}
          />
        ) : null}
        <CheckField title="Start the server when it’s done" checked={startAfter} onChange={setStartAfter} />
      </ConfirmDialog>
    </Section>
  );
}
