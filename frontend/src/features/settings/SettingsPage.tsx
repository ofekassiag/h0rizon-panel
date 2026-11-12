import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { confirmDialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { Loading, Skeleton } from '@/components/ui/Skeleton';
import { ErrorState } from '@/components/ui/States';
import { installInstance } from '@/features/instances/api';
import { useGameRoot } from '@/features/instances/gameRoot';
import { useConsole } from '@/features/servers/socket';
import { ApiError, api, unwrap } from '@/lib/api/client';
import { qk, useAccount, usePublicSettings, useResources, useServer } from '@/lib/api/queries';
import type { ApiServer } from '@/lib/api/types';
import { serverStatus } from '@/lib/api/types';
import { can } from '@/lib/permissions';
import { maskAddress, useRedact } from '@/lib/redact';
import { toast, toastError } from '@/stores/toast';

const p = (id: string) => ({ path: { server: id } });
const errMsg = (e: unknown, f: string) => (e instanceof ApiError ? e.messages.join(' ') || f : f);

type AutoStart = 'always' | 'unless_stopped' | 'never';
const AUTO_START: { v: AutoStart; label: string }[] = [
  { v: 'unless_stopped', label: 'Unless stopped' },
  { v: 'always', label: 'Always' },
  { v: 'never', label: 'Never' },
];

function timezones(): string[] {
  try {
    return (Intl as unknown as { supportedValuesOf(k: string): string[] }).supportedValuesOf('timeZone');
  } catch {
    return ['UTC'];
  }
}

export function SettingsPage() {
  const { id = '' } = useParams();
  const server = useServer(id);
  if (server.isPending)
    return (
      <Loading label="Loading settings">
        <Skeleton w={200} h={28} r={8} />
        <div style={{ height: 12 }} />
        <Skeleton h={260} r={14} />
      </Loading>
    );
  if (server.error) return <ErrorState error={server.error} onRetry={() => server.refetch()} />;
  return <Settings server={server.data} />;
}

function useServerAction<A>(id: string, fn: (a: A) => Promise<unknown>, ok: string, fail: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: qk.server(id) });
      void qc.invalidateQueries({ queryKey: ['servers'] });
      toast(ok);
    },
    onError: (e) => toastError(errMsg(e, fail)),
  });
}

function Settings({ server }: { server: ApiServer }) {
  const id = server.uuid;
  const account = useAccount();
  const publicSettings = usePublicSettings();
  const res = useResources(id);
  const wsPower = useConsole((s) => s.power);
  const state = wsPower ?? res.data?.state;
  const status = serverStatus(server);
  const locked = server.is_suspended;

  const [name, setName] = useState(server.name);
  const [desc, setDesc] = useState(server.description ?? '');
  useEffect(() => {
    setName(server.name);
    setDesc(server.description ?? '');
  }, [server.name, server.description]);
  const [killOn, setKillOn] = useState(server.auto_kill.enabled);
  const [killSec, setKillSec] = useState(String(server.auto_kill.seconds || 30));
  useEffect(() => {
    setKillOn(server.auto_kill.enabled);
    setKillSec(String(server.auto_kill.seconds || 30));
  }, [server.auto_kill.enabled, server.auto_kill.seconds]);
  const [tz, setTz] = useState(server.timezone ?? '');
  useEffect(() => setTz(server.timezone ?? ''), [server.timezone]);
  const zones = useMemo(timezones, []);

  const rename = useServerAction(
    id,
    () =>
      unwrap(
        api.POST('/api/client/servers/{server}/settings/rename', {
          params: p(id),
          body: { name: name.trim(), description: desc.trim() || null },
        }),
      ),
    'Server details saved',
    'Saving server details failed',
  );
  const autoStart = useServerAction(
    id,
    (behavior: AutoStart) =>
      unwrap(
        api.PUT('/api/client/servers/{server}/settings/auto-start', { params: p(id), body: { behavior } }),
      ),
    'Auto-start updated',
    'Updating auto-start failed',
  );
  const autoKill = useServerAction(
    id,
    (v: { enabled: boolean; seconds: number }) =>
      unwrap(api.PUT('/api/client/servers/{server}/settings/auto-kill', { params: p(id), body: v })),
    'Auto-kill updated',
    'Updating auto-kill failed',
  );
  const trashCustom = server.trash.custom;
  const [trashDays, setTrashDays] = useState(
    String(((trashCustom ? server.trash.retention : server.trash.defaults.retention) ?? 0) / 86400),
  );
  const [trashPct, setTrashPct] = useState(
    String((trashCustom ? server.trash.usage_threshold : server.trash.defaults.usage_threshold) ?? 0),
  );
  // re-sync after a save or "use default" (the server object is refetched)
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-seed only when the stored policy changes
  useEffect(() => {
    const c = server.trash.custom;
    setTrashDays(String(((c ? server.trash.retention : server.trash.defaults.retention) ?? 0) / 86400));
    setTrashPct(String((c ? server.trash.usage_threshold : server.trash.defaults.usage_threshold) ?? 0));
  }, [server.trash.custom, server.trash.retention, server.trash.usage_threshold]);
  const trash = useServerAction(
    id,
    (custom: { retention: number; usage_threshold: number } | null) =>
      unwrap(api.PUT('/api/client/servers/{server}/settings/trash', { params: p(id), body: { custom } })),
    'Trash settings saved',
    'Saving trash settings failed',
  );
  const daysN = Number(trashDays);
  const pctN = Number(trashPct);
  const trashErr =
    !Number.isFinite(daysN) || daysN < 0 || daysN > 365
      ? 'Retention: 0–365 days.'
      : !Number.isInteger(pctN) || pctN < 0 || pctN > 100
        ? 'Usage threshold: 0–100%.'
        : null;
  const timezone = useServerAction(
    id,
    (t: string) =>
      unwrap(
        api.PUT('/api/client/servers/{server}/settings/timezone', {
          params: p(id),
          body: { timezone: t || null },
        }),
      ),
    'Timezone updated',
    'Updating timezone failed',
  );
  const reinstall = useServerAction(
    id,
    (truncate: boolean) =>
      unwrap(
        api.POST('/api/client/servers/{server}/settings/install', {
          params: p(id),
          body: { truncate_directory: truncate },
        }),
      ),
    'Reinstall started. Follow progress in the console.',
    'Reinstall failed to start',
  );
  const cancelInstall = useServerAction(
    id,
    () => unwrap(api.POST('/api/client/servers/{server}/settings/install/cancel', { params: p(id) })),
    'Installation cancelled',
    'Cancelling installation failed',
  );

  const nameErr = !name.trim()
    ? 'A name is required.'
    : name.trim().length > 191
      ? 'At most 191 characters.'
      : null;
  const detailsDirty = name !== server.name || desc !== (server.description ?? '');
  const killNum = Number(killSec);
  const killErr =
    killOn && (!Number.isInteger(killNum) || killNum < 1 || killNum > 3600) ? '1–3600 seconds.' : null;
  const killDirty = killOn !== server.auto_kill.enabled || (killOn && killNum !== server.auto_kill.seconds);
  const tzErr = tz && !zones.includes(tz) ? 'Pick a timezone from the list.' : null;

  const sftpUser = account.data ? `${account.data.username}.${server.uuid_short}` : null;
  const sftpUrl = sftpUser ? `sftp://${sftpUser}@${server.sftp_host}:${server.sftp_port}` : null;
  const redact = useRedact((x) => x.on);
  const copy = (v: string, what: string) =>
    navigator.clipboard?.writeText(v).then(() => toast(`${what} copied`));

  // Instance servers (CLAUDE.md rule 7): never offer "delete all files", and reinstall the active instance through
  // the same path as Instances (graceful stop, queue the slug, truncate false). A bare reinstall would only rewrite
  // the launcher, because the installer acts on the queue file alone.
  const game = useGameRoot(server);
  const reinstallInstance = useServerAction(
    id,
    (slug: string | null) =>
      slug
        ? installInstance(id, slug, null, false, { canStop: can(server, 'control.stop') })
        : unwrap(
            api.POST('/api/client/servers/{server}/settings/install', {
              params: p(id),
              body: { truncate_directory: false },
            }),
          ),
    'Reinstall started. Follow progress in the console.',
    'Reinstall failed to start',
  );
  const doReinstall = async () => {
    if (game.multi) {
      const slug = game.instance;
      const ok = await confirmDialog({
        title: slug ? `Reinstall instance ${slug}?` : 'Reinstall the launcher?',
        message: slug ? (
          <>
            Downloads the server software of the active instance (<code>instances/{slug}</code>) again.
            Worlds, plugins and configs stay, and other instances aren't touched. To reinstall another
            instance, use <Link to={`/servers/${id}/instances`}>Instances</Link>.
          </>
        ) : (
          <>
            No instance is active, so this only rewrites the H0rizon launcher. Instances and their files stay.
            Create or switch instances under <Link to={`/servers/${id}/instances`}>Instances</Link>.
          </>
        ),
        confirmLabel: 'Reinstall',
      });
      if (ok) reinstallInstance.mutate(slug);
      return;
    }
    const r = await confirmDialog({
      title: 'Reinstall server?',
      message: (
        <>
          The server is stopped and the egg's install script runs again (downloads the server jar, etc.). Your
          worlds and configs are kept unless you tick the box below.
          {state === 'running' || state === 'starting' ? ' The server is running and will be stopped.' : ''}
        </>
      ),
      confirmLabel: 'Reinstall',
      danger: true,
      checkbox: { label: 'Delete ALL files first (worlds, plugins, configs). This cannot be undone.' },
    });
    if (!r) return;
    if (r.checked) {
      const sure = await confirmDialog({
        title: 'Delete every file?',
        message: `All files of “${server.name}” will be permanently deleted before reinstalling. Make a backup first if you might need anything.`,
        confirmLabel: 'Delete and reinstall',
        danger: true,
      });
      if (!sure) return;
    }
    reinstall.mutate(r.checked);
  };

  return (
    <>
      <div className="hdr">
        <div>
          <h2>Settings</h2>
          <p className="mute">Server details, behaviour, SFTP access and reinstall.</p>
        </div>
      </div>

      {status === 'installing' ? (
        <div className="card ck2 wn" role="status" style={{ alignItems: 'center' }}>
          <Icon name="refresh" />
          <span className="grow">The server is installing. Progress is shown in the console.</span>
          {can(server, 'settings.cancel-install') ? (
            <button
              type="button"
              className="pbtn ol"
              disabled={cancelInstall.isPending}
              onClick={() => cancelInstall.mutate(undefined)}
            >
              Cancel install
            </button>
          ) : null}
        </div>
      ) : status === 'install_failed' ? (
        <div className="card ck2 wn" role="alert" style={{ alignItems: 'center' }}>
          <Icon name="x" />
          <span className="grow">
            The last installation failed, so Calagopus has locked this server (power, files and settings are
            refused). Check the console for the reason. Acknowledging clears the lock so you can fix files or
            reinstall.
          </span>
          {can(server, 'settings.cancel-install') &&
          (publicSettings.data?.server.allow_acknowledging_installation_failure || account.data?.admin) ? (
            <button
              type="button"
              className="pbtn ol"
              disabled={cancelInstall.isPending}
              onClick={() => cancelInstall.mutate(undefined)}
            >
              Acknowledge and unlock
            </button>
          ) : (
            <small className="mute">An administrator has to reset it.</small>
          )}
        </div>
      ) : null}

      <section>
        <h3 className="sec2">Details</h3>
        <div className="lst">
          <div className="lr">
            <div className="grow">
              <b>Name</b>
              {nameErr && detailsDirty ? <span className="bad">{nameErr}</span> : null}
            </div>
            <input
              className="inp prin"
              style={{ width: 280, textAlign: 'left' }}
              aria-label="Server name"
              value={name}
              maxLength={191}
              disabled={!can(server, 'settings.rename') || rename.isPending}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="lr">
            <div className="grow">
              <b>Description</b>
              <small>Shown on the dashboard card.</small>
            </div>
            <input
              className="inp prin"
              style={{ width: 280, textAlign: 'left' }}
              aria-label="Server description"
              value={desc}
              maxLength={255}
              disabled={!can(server, 'settings.rename') || rename.isPending}
              onChange={(e) => setDesc(e.target.value)}
            />
          </div>
        </div>
        {can(server, 'settings.rename') ? (
          <div className="hdr" style={{ justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="pbtn ol"
              disabled={!detailsDirty || rename.isPending}
              onClick={() => {
                setName(server.name);
                setDesc(server.description ?? '');
              }}
            >
              Discard
            </button>
            <button
              type="button"
              className="pbtn wh"
              disabled={!detailsDirty || !!nameErr || rename.isPending}
              onClick={() => rename.mutate(undefined)}
            >
              Save details
            </button>
          </div>
        ) : null}
      </section>

      <section>
        <h3 className="sec2">Behaviour</h3>
        <div className="lst">
          <div className="lr">
            <div className="grow">
              <b>Auto-start</b>
              <small>What happens when the node restarts.</small>
            </div>
            <div className="seg" role="radiogroup" aria-label="Auto-start">
              {AUTO_START.map((o) => (
                <button
                  key={o.v}
                  type="button"
                  role="radio"
                  aria-checked={server.auto_start_behavior === o.v}
                  className={server.auto_start_behavior === o.v ? 'on' : ''}
                  disabled={!can(server, 'settings.auto-start') || autoStart.isPending || locked}
                  onClick={() => server.auto_start_behavior !== o.v && autoStart.mutate(o.v)}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>
          <div className="lr">
            <div className="grow">
              <b>Auto-kill</b>
              <small>Force-kill the server if it hasn't stopped this many seconds after a stop.</small>
              {killErr ? <span className="bad">{killErr}</span> : null}
            </div>
            <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
              {killOn ? (
                <input
                  className="inp prin mono"
                  style={{ width: 80 }}
                  aria-label="Auto-kill seconds"
                  inputMode="numeric"
                  value={killSec}
                  disabled={!can(server, 'settings.auto-kill') || locked}
                  onChange={(e) => setKillSec(e.target.value)}
                />
              ) : null}
              <button
                type="button"
                role="switch"
                aria-checked={killOn}
                aria-label="Auto-kill"
                className="swb"
                disabled={!can(server, 'settings.auto-kill') || locked}
                onClick={() => setKillOn(!killOn)}
              >
                <span className={killOn ? 'sw on' : 'sw'}>
                  <i />
                </span>
              </button>
              {killDirty ? (
                <button
                  type="button"
                  className="pbtn wh"
                  disabled={!!killErr || autoKill.isPending}
                  onClick={() =>
                    autoKill.mutate({
                      enabled: killOn,
                      seconds: killOn ? killNum : server.auto_kill.seconds || 30,
                    })
                  }
                >
                  Save
                </button>
              ) : null}
            </span>
          </div>
          {(can(server, 'settings.trash') || can(server, 'files.delete')) &&
          // trash.rs has no admin bypass: the panel setting decides for everyone
          publicSettings.data?.server.allow_changing_trash_settings !== false ? (
            <div className="lr">
              <div className="grow">
                <b>Trash</b>
                <small>
                  {trashCustom
                    ? 'Custom for this server.'
                    : `Panel default: ${server.trash.defaults.retention / 86400} days, cleared at ${server.trash.defaults.usage_threshold}% disk.`}{' '}
                  Retention 0 turns the trash off (deletes become permanent).
                </small>
                {trashErr ? <span className="bad">{trashErr}</span> : null}
              </div>
              <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <input
                  className="inp prin mono"
                  style={{ width: 70 }}
                  aria-label="Trash retention (days)"
                  inputMode="decimal"
                  value={trashDays}
                  disabled={!can(server, 'settings.trash') || locked}
                  onChange={(e) => setTrashDays(e.target.value)}
                />
                <small className="mute">days</small>
                <input
                  className="inp prin mono"
                  style={{ width: 60 }}
                  aria-label="Clear trash at disk usage (%)"
                  inputMode="numeric"
                  value={trashPct}
                  disabled={!can(server, 'settings.trash') || locked}
                  onChange={(e) => setTrashPct(e.target.value)}
                />
                <small className="mute">% disk</small>
                {can(server, 'settings.trash') ? (
                  <>
                    <button
                      type="button"
                      className="pbtn wh"
                      disabled={!!trashErr || trash.isPending || locked}
                      onClick={() =>
                        trash.mutate({ retention: Math.round(daysN * 86400), usage_threshold: pctN })
                      }
                    >
                      Save
                    </button>
                    {trashCustom ? (
                      <button
                        type="button"
                        className="pbtn ol"
                        disabled={trash.isPending || locked}
                        onClick={() => trash.mutate(null)}
                      >
                        Use default
                      </button>
                    ) : null}
                  </>
                ) : null}
              </span>
            </div>
          ) : null}
          <div className="lr">
            <div className="grow">
              <b>Timezone</b>
              <small>Passed to the server as TZ. Empty uses the node default.</small>
              {tzErr ? <span className="bad">{tzErr}</span> : null}
            </div>
            <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
              <input
                className="inp prin"
                style={{ width: 220, textAlign: 'left' }}
                aria-label="Timezone"
                list="h0-tz"
                placeholder="Node default"
                value={tz}
                disabled={!can(server, 'settings.timezone') || locked}
                onChange={(e) => setTz(e.target.value)}
              />
              <datalist id="h0-tz">
                {zones.map((z) => (
                  <option key={z} value={z} />
                ))}
              </datalist>
              {tz !== (server.timezone ?? '') ? (
                <button
                  type="button"
                  className="pbtn wh"
                  disabled={!!tzErr || timezone.isPending}
                  onClick={() => timezone.mutate(tz)}
                >
                  Save
                </button>
              ) : null}
            </span>
          </div>
        </div>
      </section>

      <section>
        <h3 className="sec2">SFTP</h3>
        <div className="card">
          <div className="det" style={{ padding: 0 }}>
            <span>Address</span>
            <span className="mono">
              {redact ? maskAddress(server.sftp_host) : server.sftp_host}:{server.sftp_port}
            </span>
            <span>Username</span>
            <span className="mono">{sftpUser ?? '—'}</span>
            <span>Password</span>
            <span>
              {account.data &&
              (!account.data.has_password ||
                account.data.password_login_disabled ||
                publicSettings.data?.app.password_login_enabled === false) ? (
                <span className="bad">
                  Your password can't be used for SFTP here. Add an <Link to="/me?tab=ssh">SSH key</Link>{' '}
                  instead.
                </span>
              ) : (
                <>
                  Your panel password, or an <Link to="/me?tab=ssh">SSH key</Link>
                </>
              )}
            </span>
          </div>
          {sftpUrl && sftpUser ? (
            <div className="hdr" style={{ marginTop: 12 }}>
              <button type="button" className="pbtn ol" onClick={() => copy(sftpUser, 'Username')}>
                <Icon name="copy" size={14} /> Copy username
              </button>
              <a className="pbtn wh" href={sftpUrl}>
                Open in SFTP client
              </a>
            </div>
          ) : null}
        </div>
      </section>

      <section>
        <h3 className="sec2">Debug information</h3>
        <div className="card">
          <p className="mute" style={{ marginTop: 0 }}>
            Useful when asking for support. Click a value to copy it.
          </p>
          <div className="det" style={{ padding: 0 }}>
            {(
              [
                ['Node', namedId(server.node_name, server.node_uuid)],
                ['Location', namedId(server.location_name, server.location_uuid)],
                ['Server ID', server.uuid],
              ] as const
            ).map(([k, v]) => (
              <span key={k} style={{ display: 'contents' }}>
                <span>{k}</span>
                <button
                  type="button"
                  className="pbtn mono"
                  title={`Copy ${k.toLowerCase()}`}
                  style={{ padding: 0, background: 'none', textAlign: 'left', wordBreak: 'break-all' }}
                  onClick={() => copy(v, k)}
                >
                  {v}
                </button>
              </span>
            ))}
          </div>
        </div>
      </section>

      {can(server, 'settings.install') ? (
        <section>
          <h3 className="sec2">Danger zone</h3>
          <div className="lst">
            <div className="lr">
              <div className="grow">
                <b>Reinstall server</b>
                <small>
                  {game.multi
                    ? 'Reinstalls the active instance’s software; worlds, configs and other instances stay.'
                    : 'Runs the egg install script again. Files are kept unless you choose to delete them.'}
                </small>
              </div>
              <button
                type="button"
                className="pbtn dng"
                disabled={reinstall.isPending || reinstallInstance.isPending || status !== null || locked}
                title={
                  status !== null
                    ? 'Not available while the server is installing, restoring or after a failed install'
                    : undefined
                }
                onClick={() => void doReinstall()}
              >
                Reinstall
              </button>
            </div>
          </div>
        </section>
      ) : null}
      <p className="cap mono">ID {server.uuid}</p>
    </>
  );
}

/** "name (id)", tolerating either part missing (never "undefined (undefined)"). */
function namedId(name?: string | null, id?: string | null): string {
  if (name && id) return `${name} (${id})`;
  return name || id || 'Unknown';
}
