// The layout of every /servers/:id page: one Wings socket for all of the server's pages, the Calagopus lock gate
// (one banner, never per-page 409 handling; PITFALLS), the first-run setup dialog (design system SetupProgress) and
// the EULA / Java prompts. It renders no element of its own, so pages stay direct children of `main.dk-c`
// (the design system's `.dk-c > .ov` rule).

import { parseAnsi } from '@h0/core/ansi';
import { api, unwrap } from '@h0/core/api/client';
import type { ApiServer, PowerState } from '@h0/core/api/types';
import { EULA_LINE, eulaPending, imageForJava, JAVA_LINE, requiredJava } from '@h0/core/console/prompts';
import { at } from '@h0/core/minecraft/gameRoot';
import { serverTypeLabel } from '@h0/core/minecraft/software';
import { can } from '@h0/core/permissions';
import { lockProgress, lockReason } from '@h0/core/status';
import {
  Alert,
  Button,
  ConfirmDialog,
  DialogTileProvider,
  Icon,
  RichDialog,
  Ring,
  Select,
  toast,
} from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Outlet, useParams } from '@tanstack/react-router';
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { StoreApi } from 'zustand';
import { retrySetup, useSetupState } from '@/api/h0rizon';
import { useAccount, usePublicSettings } from '@/api/queries';
import { forgetFirst, pendingFirst, runFirstInstall } from '@/features/instances/firstSetup';
import { publishLiveServer } from '@/shell/liveServer';
import { ServerIcon } from '@/shell/ServerIcon';
import { openConsolePopout } from './console/popout';
import { readText, useGameRoot, useServer, writeText } from './queries';
import { type ConsoleState, useConsole, useServerSocket } from './socket';

const Ctx = createContext<StoreApi<ConsoleState> | null>(null);

/** The open server's console store (socket, lines, live stats). Only inside ServerLayout. */
export function useServerStore(): StoreApi<ConsoleState> {
  const s = useContext(Ctx);
  if (!s) throw new Error('useServerStore outside ServerLayout');
  return s;
}

export function ServerLayout() {
  const { id } = useParams({ strict: false }) as { id: string };
  return <ServerScope key={id} id={id} />;
}

function ServerScope({ id }: { id: string }) {
  const server = useServer(id);
  const s = server.data;
  const store = useServerSocket(id, !!s && !s.is_suspended);
  // the shell's status bar reads the same live state (shell/liveServer.ts)
  useEffect(() => publishLiveServer(id, store), [id, store]);
  return (
    <Ctx.Provider value={store}>
      <DialogTileProvider tile={s ? <ServerIcon id={s.uuid_short} name={s.name} decorative /> : null}>
        {s ? <SetupDialog s={s} store={store} /> : null}
        {s ? <FirstInstance s={s} /> : null}
        <Outlet />
      </DialogTileProvider>
    </Ctx.Provider>
  );
}

/**
 * A server made with New server (self-serve) gets its software once the setup is ready: the choice waits in this
 * browser (`firstSetup.ts`) and is installed here as the first instance, with toasts for each step.
 */
function FirstInstance({ s }: { s: ApiServer }) {
  const setup = useSetupState(s.uuid_short, s.status as string | null);
  const qc = useQueryClient();
  const started = useRef(false);
  const ready = setup.data?.phase === 'ready' && s.status == null;
  useEffect(() => {
    if (!ready || started.current) return;
    const p = pendingFirst(s.uuid);
    if (!p) return;
    started.current = true;
    forgetFirst(s.uuid);
    const target = {
      uuid: s.uuid_short,
      image: s.image,
      images: Object.values(s.egg?.docker_images ?? {}),
      canImage: can(s, 'startup.docker-image'),
    };
    toast({ title: `Installing ${p.first.name} ${p.first.version}…`, tone: 'working' });
    runFirstInstall(target, p.first, p.preset, {
      start: p.start,
      onStep: (t) => toast({ title: t, tone: 'working' }),
    }).then(
      () => {
        toast({
          title: `${s.name} is ready`,
          description: `${p.preset?.name ?? `${p.first.name} ${p.first.version}`} is installed.`,
          tone: 'ok',
        });
        void qc.invalidateQueries({ queryKey: ['server', s.uuid_short] });
      },
      (e) =>
        toast({
          title: `Couldn’t install ${p.first.name}`,
          description: `${(e as Error).message} Add it from Instances › New instance.`,
          tone: 'error',
        }),
    );
  }, [ready, s, qc]);
  return null;
}

const plainText = (t: string) =>
  parseAnsi(t)
    .map((x) => x.text)
    .join('')
    .trimEnd();

/* ---------------- lock banner ---------------- */

const LOCK_TITLE: Record<string, string> = {
  installing: 'Installing',
  install_failed: 'The installation failed',
  restoring_backup: 'Restoring a backup',
  backup_restore_failed: 'The backup restore failed',
};

/** One banner while Calagopus locks the server (installing, moving, restoring, or after a failure). */
export function LockBanner({ s }: { s: ApiServer }) {
  const store = useServerStore();
  const work = useConsole(store, (x) => x.work);
  const qc = useQueryClient();
  const account = useAccount();
  const settings = usePublicSettings();
  const setup = useSetupState(s.uuid_short, s.status as string | null);
  const [ask, setAsk] = useState<'restore' | 'install' | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = lockReason(s);
  // the setup dialog explains a self-serve server's first install itself
  const setupOwns =
    setup.data?.self_serve === true &&
    (setup.data.phase === 'installing' || setup.data.phase === 'install_failed');
  if (!lock || setupOwns) return null;
  const status = String(s.status ?? '');
  const prog = lockProgress(s, work);
  // stock ServerStateGuard: a failed restore is acknowledged with backups/unlock (backups.restore) [Verified:
  // backups/unlock.rs]; a failed install with settings/install/cancel (settings.cancel-install, and the panel
  // setting allow_acknowledging_installation_failure unless you are an admin) [Verified: settings/install/cancel.rs]
  const canUnlockRestore = status === 'backup_restore_failed' && can(s, 'backups.restore');
  const canAckInstall =
    status === 'install_failed' &&
    can(s, 'settings.cancel-install') &&
    (!!settings.data?.server?.allow_acknowledging_installation_failure || !!account.data?.admin);
  const run = async () => {
    setBusy(true);
    try {
      if (ask === 'restore')
        await unwrap(
          api.POST('/api/client/servers/{server}/backups/unlock', {
            params: { path: { server: s.uuid_short } },
          }),
        );
      else
        await unwrap(
          api.POST('/api/client/servers/{server}/settings/install/cancel', {
            params: { path: { server: s.uuid_short } },
          }),
        );
      toast({ title: 'Server unlocked', tone: 'ok' });
      await qc.invalidateQueries({ queryKey: ['server', s.uuid_short] });
    } catch (e) {
      toast({ title: 'Couldn’t unlock the server', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
      setAsk(null);
    }
  };
  const title = s.is_transferring ? 'Moving to another node' : (LOCK_TITLE[status] ?? 'Locked');
  return (
    <div role={lock.tone === 'error' ? 'alert' : 'status'}>
      <Alert
        tone={lock.tone === 'error' ? 'error' : 'info'}
        icon={lock.tone === 'error' ? 'x' : 'lock'}
        title={
          <>
            {title}
            {prog ? ` · ${Math.round(prog.pct)} %` : ''}
          </>
        }
        action={
          canUnlockRestore || canAckInstall ? (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => setAsk(canUnlockRestore ? 'restore' : 'install')}
            >
              {canUnlockRestore ? 'Acknowledge and unlock' : 'Acknowledge'}
            </Button>
          ) : undefined
        }
      >
        {/* the title already names the state; the console sits right under this banner */}
        {lock.text.replace(/^Installing\. /, '')}
        {prog?.detail ? ` ${prog.detail}.` : ''}
        {prog ? (
          <span className="bar" style={{ display: 'block', marginTop: 8 }} aria-hidden="true">
            <i style={{ width: `${prog.pct}%` }} />
          </span>
        ) : null}
      </Alert>
      <ConfirmDialog
        open={ask !== null}
        onOpenChange={(o) => !o && setAsk(null)}
        icon="lock"
        title={
          ask === 'restore' ? 'Unlock after the failed restore?' : 'Acknowledge the failed installation?'
        }
        description={
          ask === 'restore'
            ? 'The restore didn’t finish, so some files may be from the backup and some from before. Unlocking lets you use the server again; check the files or restore again.'
            : 'The server unlocks as it is now. The installer’s work may be incomplete: check the console output first, or reinstall.'
        }
        confirmLabel="Unlock"
        busy={busy}
        onConfirm={() => void run()}
      />
    </div>
  );
}

/* ---------------- EULA and Java prompts ---------------- */

/** Minecraft stopped because the EULA isn't accepted: write eula=true where the game runs, then start. */
export function EulaPrompt({ s, power }: { s: ApiServer; power: PowerState | null }) {
  const store = useServerStore();
  const lines = useConsole(store, (x) => x.lines);
  const game = useGameRoot(s);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const file = game.root ? at(game.root, 'eula.txt') : null;
  const inConsole = lines.slice(-200).some((l) => !l.kind && EULA_LINE.test(l.text));
  // Wings sends no history for an offline server, so after a reload or reconnect the console is empty: ask the file
  const onDisk = useQuery({
    queryKey: ['server', s.uuid_short, 'eula', file],
    queryFn: () => readText(s.uuid_short, file ?? ''),
    enabled: power === 'offline' && !inConsole && !done && !!file && can(s, 'files.read-content'),
    retry: false,
  });
  const needed = !done && power === 'offline' && (inConsole || eulaPending(onDisk.data));
  if (!needed || !can(s, 'files.create') || !file) return null;
  const start = can(s, 'control.start');
  const accept = async () => {
    setBusy(true);
    try {
      await writeText(
        s.uuid_short,
        file,
        `# Accepted in H0rizon Panel on ${new Date().toISOString()}\neula=true\n`,
      );
      setDone(true);
      if (start)
        await unwrap(
          api.POST('/api/client/servers/{server}/power', {
            params: { path: { server: s.uuid_short } },
            body: { action: 'start' },
          }),
        );
      toast({ title: start ? 'EULA accepted, starting the server' : 'EULA accepted', tone: 'ok' });
    } catch (e) {
      toast({ title: 'Couldn’t accept the EULA', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div role="alert">
      <Alert
        tone="warn"
        icon="bulb"
        title="Accept the Minecraft EULA to start"
        action={
          <Button variant="primary" disabled={busy} onClick={() => void accept()}>
            {busy ? 'Accepting…' : start ? 'Accept and start' : 'Accept EULA'}
          </Button>
        }
      >
        Minecraft won’t start until you accept the{' '}
        <a className="lnk" href="https://aka.ms/MinecraftEULA" target="_blank" rel="noopener noreferrer">
          Minecraft EULA
        </a>
        . This writes <code>eula=true</code> to <code>{file}</code>.
      </Alert>
    </div>
  );
}

/** The jar needs another Java: pick one of the egg's images (startup/docker-image), then start. */
export function JavaPrompt({ s, power }: { s: ApiServer; power: PowerState | null }) {
  const store = useServerStore();
  const lines = useConsole(store, (x) => x.lines);
  const settings = usePublicSettings();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [pick, setPick] = useState('');
  const recent = useMemo(
    () =>
      lines
        .slice(-300)
        .filter((l) => !l.kind)
        .map((l) => plainText(l.text)),
    [lines],
  );
  const hit = !done && power === 'offline' && recent.some((t) => JAVA_LINE.test(t));
  const images = (s.egg.docker_images ?? {}) as Record<string, string>;
  const entries = Object.entries(images);
  const need = requiredJava(recent);
  const suggested = imageForJava(images, need) || entries.find(([, img]) => img !== s.image)?.[1] || '';
  const choice = pick || suggested;
  // an admin-set custom image may only be replaced when the panel allows it (same rule as Startup; 417 otherwise)
  const custom = !entries.some(([, img]) => img === s.image);
  const mayOverwrite = !custom || !!settings.data?.server?.allow_overwriting_custom_docker_image;
  if (!hit || entries.length < 2 || !can(s, 'startup.docker-image') || !mayOverwrite) return null;
  const start = can(s, 'control.start');
  const apply = async () => {
    setBusy(true);
    try {
      await unwrap(
        api.PUT('/api/client/servers/{server}/startup/docker-image', {
          params: { path: { server: s.uuid_short } },
          body: { image: choice },
        }),
      );
      setDone(true);
      void qc.invalidateQueries({ queryKey: ['server', s.uuid_short] });
      // Wings picks up the new image in a batch a few seconds later (PITFALLS "Instances")
      if (start) {
        await new Promise((r) => setTimeout(r, 7000));
        await unwrap(
          api.POST('/api/client/servers/{server}/power', {
            params: { path: { server: s.uuid_short } },
            body: { action: 'start' },
          }),
        );
      }
      toast({ title: start ? 'Java changed, starting the server' : 'Java changed', tone: 'ok' });
    } catch (e) {
      toast({ title: 'Couldn’t change the Java version', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div role="alert">
      <Alert
        tone="warn"
        icon="bulb"
        title={`Wrong Java version${need ? `: this server needs Java ${need}` : ''}`}
        action={
          <>
            <Select
              label="Java image"
              value={choice}
              onChange={setPick}
              options={entries.map(([label, img]) => ({
                value: img,
                label: `${label}${img === s.image ? ' (now)' : ''}`,
              }))}
            />
            <Button
              variant="primary"
              disabled={busy || !choice || choice === s.image}
              onClick={() => void apply()}
            >
              {busy ? 'Changing…' : start ? 'Change and start' : 'Change Java'}
            </Button>
          </>
        }
      >
        The server stopped because its jar doesn’t run on this image’s Java. Pick another one.
      </Alert>
    </div>
  );
}

/* ---------------- first-run setup (SetupProgress) ---------------- */

function leftWords(sec: number): string {
  if (sec < 45) return 'Less than a minute left';
  if (sec < 90) return 'About a minute left';
  return `About ${Math.round(sec / 60)} minutes left`;
}

/**
 * A self-serve server's first install (extension v0.4 setup route, ADR 0006) as the design system's SetupProgress:
 * a locked dialog with the steps, the installer's progress and output, Open console and, after a failure, Try again.
 * Other servers keep the plain lock banner.
 */
function SetupDialog({ s, store }: { s: ApiServer; store: StoreApi<ConsoleState> }) {
  const setup = useSetupState(s.uuid_short, s.status as string | null);
  const work = useConsole(store, (x) => x.work);
  const lines = useConsole(store, (x) => x.lines);
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const firstSeen = useRef<{ t: number; pct: number } | null>(null);
  const phase = setup.data?.phase;
  const open = setup.data?.self_serve === true && (phase === 'installing' || phase === 'install_failed');
  const failed = phase === 'install_failed';
  const prog = lockProgress(s, work);
  const pct = prog?.pct ?? 0;
  useEffect(() => {
    if (prog && !firstSeen.current) firstSeen.current = { t: Date.now(), pct: prog.pct };
  }, [prog]);
  if (!open) return null;
  const tail = lines
    .filter((l) => !l.kind)
    .slice(-8)
    .map((l) => plainText(l.text))
    .filter(Boolean);
  const steps = 3;
  const doneSteps = 1;
  const overall = Math.round(((doneSteps + pct / 100) / steps) * 100);
  let left: string | null = null;
  const fs = firstSeen.current;
  if (!failed && fs && pct > fs.pct + 2) {
    const rate = (pct - fs.pct) / ((Date.now() - fs.t) / 1000);
    if (rate > 0) left = leftWords((100 - pct) / rate);
  }
  const retry = async () => {
    setBusy(true);
    setErr(null);
    try {
      await retrySetup(s.uuid_short);
      firstSeen.current = null;
      await qc.invalidateQueries({ queryKey: ['server', s.uuid_short] });
    } catch (e) {
      const status = (e as { status?: number }).status;
      setErr(status === 429 ? 'Too many tries in a row. Wait a few minutes.' : (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const isErr = (t: string) => /error|fail|exception|denied|timed out/i.test(t);
  return (
    <RichDialog
      open
      onOpenChange={() => {}}
      size="sm"
      bodyClass="sp2"
      locked="Locked"
      title={failed ? 'Setup stopped at step 2' : `Setting up ${s.name}`}
      description={
        failed
          ? 'Nothing was lost. Try again, or ask an administrator.'
          : `${left ?? 'This takes a few minutes'}. You can leave; it unlocks by itself.`
      }
      meta={
        <>
          <span>{serverTypeLabel(s.egg.name)}</span>
          <span>{s.node_name}</span>
          <span>
            <Icon name="clock" size={13} />
            {doneSteps} of {steps} done
          </span>
        </>
      }
      footerStart={failed ? undefined : <span className="hint">Locked until setup finishes.</span>}
      footer={
        <>
          <Button variant="outline" icon="list" onClick={() => openConsolePopout(s.uuid_short)}>
            Open console
          </Button>
          {failed && setup.data?.can_retry ? (
            <Button variant="primary" icon="refresh" disabled={busy} onClick={() => void retry()}>
              {busy ? 'Starting…' : 'Try again'}
            </Button>
          ) : null}
        </>
      }
    >
      {failed ? null : (
        <div className="sp2-hero">
          <Ring value={overall} max={100} label="Setup" />
          <div className="grow">
            <b>Installing the launcher</b>
            <small>
              Step 2 of {steps}
              {left ? ` · ${left.toLowerCase()}` : ''}
            </small>
          </div>
        </div>
      )}
      <div className="lst">
        <div className="stg done">
          <span className="ico">
            <Icon name="check" size={13} />
          </span>
          <div className="grow">
            Server created<small>A port is reserved</small>
          </div>
          <span className="t">Done</span>
        </div>
        {failed ? (
          <div className="stg fail">
            <span className="ico">
              <Icon name="x" size={13} />
            </span>
            <div className="grow">
              Installing the launcher
              <small>{tail.filter(isErr).at(-1) ?? 'The installer stopped with an error'}</small>
            </div>
            <span className="t">Failed</span>
          </div>
        ) : (
          <div className="stg">
            <span className="spin" role="status" aria-label="In progress" />
            <div className="grow">
              Installing the launcher
              {prog?.detail ? <small>{prog.detail}</small> : <small>Java, the launcher and its files</small>}
              {prog ? (
                <div className="bar" style={{ marginTop: 6 }}>
                  <i style={{ width: `${pct}%` }} />
                </div>
              ) : null}
            </div>
            <span className="t">{prog ? `${Math.round(pct)} %` : ''}</span>
          </div>
        )}
        <div className="stg wait">
          <span className="ico" />
          <div className="grow mute">
            Ready for Minecraft<small>Then add Minecraft under Instances</small>
          </div>
          <span className="t" />
        </div>
      </div>
      {tail.length ? (
        <details className="sp2-log" open={failed}>
          <summary>
            <Icon name="list" size={14} />
            <span className="grow">{failed ? 'Output' : 'Live output'}</span>
            <span className="hint">
              {failed ? 'Last ' : ''}
              {tail.length} line{tail.length === 1 ? '' : 's'}
            </span>
            <Icon name="chev" size={14} />
          </summary>
          <pre>
            {tail.map((t, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: a short tail replaced wholesale
              <span key={i} className={isErr(t) ? 'e' : undefined}>
                {t}
                {'\n'}
              </span>
            ))}
          </pre>
        </details>
      ) : null}
      {failed ? (
        <Alert tone="info" icon="bulb" title="Usually a download that didn’t finish">
          Try again in a minute. If it stops at the same place, ask an administrator.
        </Alert>
      ) : null}
      {err ? (
        <p className="bad" role="alert">
          {err}
        </p>
      ) : null}
    </RichDialog>
  );
}
