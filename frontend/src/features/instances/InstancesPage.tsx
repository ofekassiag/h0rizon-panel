import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { confirmDialog, promptDialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { Menu, type MenuEntry } from '@/components/ui/Menu';
import { Select } from '@/components/ui/Select';
import { Loading, Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { Dot, type DotTone } from '@/components/ui/Status';
import { ApiError } from '@/lib/api/client';
import { qk, useResources, useServer } from '@/lib/api/queries';
import type { ApiServer } from '@/lib/api/types';
import { serverStatus } from '@/lib/api/types';
import { bytes } from '@/lib/format';
import { presetsAvailable } from '@/lib/marketCatalog';
import { can } from '@/lib/permissions';
import { toast, toastError } from '@/stores/toast';
import {
  activateInstance,
  backupInstance,
  deleteInstance,
  duplicateInstance,
  installInstance,
  instancesKey,
  renameInstance,
  useInstanceSizes,
  useInstances,
} from './api';
import {
  freeSlug,
  type Instance,
  type InstanceState,
  instanceState,
  isMultiInstance,
  javaImage,
  SOFTWARE,
  SUGGESTED_VERSIONS,
  slugify,
  softwareLabel,
  VERSION_RE,
  validateNew,
} from './model';

const errMsg = (e: unknown, f: string) =>
  e instanceof ApiError ? e.messages.join(' ') || f : e instanceof Error ? e.message || f : f;

const STATE: Record<InstanceState | 'failed', { tone: DotTone; label: string }> = {
  active: { tone: 'running', label: 'Active' },
  installing: { tone: 'starting', label: 'Installing' },
  queued: { tone: 'idle', label: 'Not installed yet' },
  failed: { tone: 'error', label: 'Install failed' },
  ready: { tone: 'idle', label: 'Ready' },
  'not-installed': { tone: 'error', label: 'Not installed' },
  broken: { tone: 'error', label: 'No instance.json' },
};

export function InstancesPage() {
  const { id = '' } = useParams();
  const server = useServer(id);
  if (server.isPending)
    return (
      <Loading label="Loading instances">
        <Skeleton w={200} h={28} r={8} />
        <div style={{ height: 12 }} />
        <Skeleton h={160} r={14} />
      </Loading>
    );
  if (server.error) return <ErrorState error={server.error} onRetry={() => server.refetch()} />;
  const s = server.data;
  if (s.is_suspended)
    return (
      <div className="card ck2 wn" role="status">
        <Icon name="lock" />
        <span>This server is suspended. Instances are locked until it is unsuspended.</span>
      </div>
    );
  if (!isMultiInstance(s)) return <NotMultiInstance />;
  if (!can(s, 'files.read') || !can(s, 'files.read-content'))
    return (
      <EmptyState>
        You don't have permission to view this server's files, which hold its instances.
      </EmptyState>
    );
  return <Instances server={s} />;
}

function NotMultiInstance() {
  return (
    <>
      <div className="hdr">
        <div>
          <h2>Instances</h2>
          <p className="mute">Several Minecraft setups in one server, one running at a time.</p>
        </div>
      </div>
      <section className="card" aria-label="Instances aren't set up on this server">
        <h3 style={{ marginTop: 0 }}>This server doesn't use instances</h3>
        <p className="mute" style={{ margin: '0 0 8px' }}>
          Instances (for example a Paper survival world and a Fabric test world you switch between) need the
          server to run the <b>H0rizon Minecraft (multi-instance)</b> egg. An administrator imports it once in
          the classic admin (Nests → Eggs → Import) and creates or moves a server onto it.
        </p>
        <p className="mute" style={{ margin: 0 }}>
          Until then: keep several worlds on one server and switch under <b>Properties → Worlds</b>, change
          the software version under <b>Startup</b>, and make a <b>Backup</b> before big changes.
        </p>
      </section>
    </>
  );
}

function Instances({ server }: { server: ApiServer }) {
  const id = server.uuid;
  const qc = useQueryClient();
  const status = serverStatus(server);
  const installing = status === 'installing';
  const list = useInstances(id, true, installing);
  // "New instance" first asks blank or preset (MARKETPLACE_PLAN.md §13); the marketplace's fix-it links open
  // the blank form prefilled (`?new=blank&software=fabric&version=1.21.4&name=…`)
  const [params, setParams] = useSearchParams();
  const [mode, setMode] = useState<null | 'choose' | 'blank'>(() =>
    params.get('new') === 'blank' ? 'blank' : null,
  );
  const [prefill] = useState(() => ({
    name: params.get('name') ?? '',
    software: params.get('software') ?? '',
    version: params.get('version') ?? '',
  }));
  const creating = mode !== null;
  const setCreating = (on: boolean) => {
    setMode(on ? 'choose' : null);
    if (!on && params.has('new')) setParams({}, { replace: true });
  };
  const [step, setStep] = useState<string | null>(null);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: instancesKey(id) });
    void qc.invalidateQueries({ queryKey: qk.server(id) });
  };
  const images = Object.values(server.egg.docker_images ?? {});
  const canWrite = can(server, 'files.create');
  const canInstall = canWrite && can(server, 'settings.install');
  const canSwitch = canWrite && can(server, 'control.stop') && can(server, 'control.start');

  const activate = useMutation({
    mutationFn: (i: Instance) =>
      activateInstance(
        id,
        {
          slug: i.slug,
          java: i.meta?.java,
          currentImage: server.image,
          images,
          canImage: can(server, 'startup.docker-image'),
          start: true,
        },
        setStep,
      ),
    onSuccess: (_r, i) => toast(`Switched to ${i.meta?.name || i.slug}. It's starting.`),
    onError: (e) => toastError(errMsg(e, 'Switching instances failed')),
    onSettled: () => {
      setStep(null);
      refresh();
    },
  });
  const reinstall = useMutation({
    mutationFn: (i: Instance) =>
      installInstance(id, i.slug, null, false, { canStop: can(server, 'control.stop'), onStep: setStep }),
    onSuccess: (_r, i) => toast(`Reinstalling ${i.meta?.name || i.slug}. Progress shows at the top.`),
    onError: (e) => toastError(errMsg(e, 'Starting the install failed')),
    onSettled: () => {
      setStep(null);
      refresh();
    },
  });
  const backup = useMutation({
    mutationFn: (i: Instance) =>
      backupInstance(
        id,
        i.slug,
        (list.data?.items ?? []).map((x) => x.slug),
        i.meta?.name || i.slug,
      ),
    onSuccess: (_r, i) => toast(`Backing up ${i.meta?.name || i.slug}. It shows under Backups.`),
    onError: (e) => toastError(errMsg(e, 'Starting the backup failed')),
  });
  const power = useResources(id).data?.state;
  const sizes = useInstanceSizes(id, !!list.data?.items.length && !installing).data;
  const duplicate = useMutation({
    mutationFn: (a: { from: string; to: string; name: string }) => {
      setStep('Copying the instance…');
      return duplicateInstance(id, a.from, a.to, a.name);
    },
    onSuccess: (_r, a) => toast(`${a.name} is ready in instances/${a.to}. Switch to it to play.`),
    onError: (e) => toastError(errMsg(e, 'Copying the instance failed')),
    onSettled: () => {
      setStep(null);
      refresh();
    },
  });
  const askDuplicate = async (i: Instance) => {
    const taken = (list.data?.items ?? []).map((x) => x.slug);
    const from = i.meta?.name || i.slug;
    const name = await promptDialog({
      title: `Duplicate ${from}`,
      message: `Copies everything in instances/${i.slug} (worlds, plugins or mods, configs) into a new instance. It needs as much free disk as the original uses${sizes?.[i.slug] !== undefined ? ` (${bytes(sizes[i.slug] ?? 0)})` : ''}.`,
      confirmLabel: 'Duplicate',
      input: {
        label: 'Name of the copy',
        value: `${from} copy`.slice(0, 64),
        validate: (v) =>
          !v.trim()
            ? 'Give the copy a name.'
            : v.trim().length > 64
              ? 'Names are at most 64 characters.'
              : freeSlug(v, taken)
                ? null
                : 'Use at least two letters or digits.',
      },
      hint: (v) => (freeSlug(v, taken) ? `Folder: instances/${freeSlug(v, taken)}` : null),
    });
    if (!name) return;
    duplicate.mutate({ from: i.slug, to: freeSlug(name, taken), name: name.trim() });
  };
  const rename = useMutation({
    mutationFn: (a: { slug: string; name: string }) => renameInstance(id, a.slug, a.name),
    onSuccess: (_r, a) => toast(`Renamed to ${a.name}`),
    onError: (e) => toastError(errMsg(e, 'Renaming the instance failed')),
    onSettled: refresh,
  });
  const remove = useMutation({
    mutationFn: (i: Instance) => deleteInstance(id, i.slug, queued === i.slug),
    onSuccess: (_r, i) => toast(`${i.meta?.name || i.slug} moved to the trash`),
    onError: (e) => toastError(errMsg(e, 'Deleting the instance failed')),
    onSettled: refresh,
  });
  const busy =
    activate.isPending ||
    reinstall.isPending ||
    remove.isPending ||
    backup.isPending ||
    duplicate.isPending ||
    rename.isPending ||
    installing;

  if (list.isPending && !list.data) return <Skeleton h={160} r={14} />;
  if (!list.data)
    return installing ? (
      <EmptyState>The server is installing. Instances show again when it finishes.</EmptyState>
    ) : (
      <ErrorState error={list.error} onRetry={() => list.refetch()} />
    );
  const { active, queued, items } = list.data;
  const ctx = { active, queued, serverInstalling: installing };

  return (
    <>
      <div className="hdr">
        <div>
          <h2>Instances</h2>
          <p className="mute">
            {items.length === 0
              ? 'No instances yet.'
              : `${items.length} instance${items.length === 1 ? '' : 's'}, one runs at a time. They share this server's memory, disk and port.`}
          </p>
        </div>
        {canInstall && !creating ? (
          <button type="button" className="pbtn wh" disabled={busy} onClick={() => setCreating(true)}>
            <Icon name="plus" />
            New instance
          </button>
        ) : null}
      </div>
      {step ? (
        <div className="card ck2" role="status" aria-live="polite">
          <Icon name="refresh" />
          <span>{step}</span>
        </div>
      ) : null}
      {mode === 'choose' ? (
        <NewInstanceChoice
          server={server}
          onBlank={() => setMode('blank')}
          onCancel={() => setCreating(false)}
        />
      ) : null}
      {mode === 'blank' ? (
        <CreateInstance
          server={server}
          initial={prefill}
          taken={items.map((i) => i.slug)}
          firstOne={!active}
          onStep={setStep}
          onDone={() => {
            setCreating(false);
            refresh();
          }}
        />
      ) : null}
      {items.length === 0 && !creating ? (
        <EmptyState>
          {canInstall
            ? 'Create the first instance: pick a software and a Minecraft version, and the server installs it.'
            : "This server has no instances yet, and you don't have permission to install one."}
        </EmptyState>
      ) : null}
      {items.length > 0 ? (
        <section className="card" aria-label="Instances">
          <div className="lst">
            {items.map((i) => {
              const st = instanceState(i, ctx);
              const shown = st === 'queued' && status === 'install_failed' ? STATE.failed : STATE[st];
              const name = i.meta?.name || i.slug;
              const entries: MenuEntry[] = [
                {
                  type: 'item',
                  label: st === 'active' ? 'Restart on this instance' : 'Switch to this instance',
                  icon: 'play',
                  hint: 'Stops the server, switches, starts',
                  disabled: busy || !canSwitch || (st !== 'ready' && st !== 'active'),
                  onSelect: async () => {
                    const ok = await confirmDialog({
                      title: `Switch to ${name}?`,
                      message:
                        st === 'active'
                          ? 'The server stops and starts again on this instance.'
                          : `The server stops, then starts ${name}. Players are disconnected. Other instances keep their files.`,
                      confirmLabel: 'Switch',
                    });
                    if (ok) activate.mutate(i);
                  },
                },
                {
                  type: 'item',
                  label: 'Back up this instance',
                  icon: 'shield',
                  hint:
                    server.feature_limits.backups === 0
                      ? 'Backups are turned off for this server'
                      : 'A server backup without the other instances',
                  disabled: busy || !can(server, 'backups.create') || server.feature_limits.backups === 0,
                  onSelect: () => backup.mutate(i),
                },
                {
                  type: 'item',
                  label: 'Rename…',
                  icon: 'edit',
                  hint: 'Changes the name shown here; the folder stays',
                  disabled: busy || !canWrite || !can(server, 'files.read-content') || !i.meta,
                  onSelect: async () => {
                    const v = await promptDialog({
                      title: `Rename ${name}`,
                      confirmLabel: 'Rename',
                      input: {
                        label: 'Name',
                        value: name,
                        validate: (x) =>
                          !x.trim()
                            ? 'Give the instance a name.'
                            : x.trim().length > 64
                              ? 'Names are at most 64 characters.'
                              : null,
                      },
                    });
                    if (v && v.trim() !== name) rename.mutate({ slug: i.slug, name: v.trim() });
                  },
                },
                {
                  type: 'item',
                  label: 'Duplicate…',
                  icon: 'copy',
                  hint:
                    st === 'active' && power && power !== 'offline'
                      ? 'Stop the server first: its world is in use'
                      : 'A new instance with the same files',
                  disabled:
                    busy ||
                    !canWrite ||
                    !can(server, 'files.read-content') ||
                    !i.meta ||
                    (st === 'active' && (!power || power !== 'offline')),
                  onSelect: () => void askDuplicate(i),
                },
                {
                  type: 'item',
                  label: 'Reinstall software',
                  icon: 'refresh',
                  hint: 'Downloads the server jar again; worlds and configs stay',
                  disabled: busy || !canInstall || !i.meta,
                  onSelect: async () => {
                    const ok = await confirmDialog({
                      title: `Reinstall ${name}?`,
                      message: `Downloads ${softwareLabel(i.meta?.software ?? '')} ${i.meta?.version ?? ''} again into instances/${i.slug}. Worlds, plugins and configs stay. The server stops while it installs.`,
                      confirmLabel: 'Reinstall',
                    });
                    if (ok) reinstall.mutate(i);
                  },
                },
                { type: 'sep' },
                {
                  type: 'item',
                  label: 'Delete',
                  icon: 'trash',
                  danger: true,
                  hint:
                    st === 'active'
                      ? "The active instance can't be deleted"
                      : 'Moves its folder to the trash',
                  disabled: busy || !can(server, 'files.delete') || st === 'active' || st === 'installing',
                  onSelect: async () => {
                    const ok = await confirmDialog({
                      title: `Delete ${name}?`,
                      message: `instances/${i.slug} (worlds, plugins, configs) moves to the trash.`,
                      confirmLabel: 'Delete',
                      danger: true,
                    });
                    if (ok) remove.mutate(i);
                  },
                },
              ];
              return (
                <div className="lr" key={i.slug}>
                  <Icon name="box" />
                  <div className="grow">
                    <b>{name}</b>
                    <small>
                      {i.meta ? (
                        <>
                          {softwareLabel(i.meta.software)} {i.meta.version}
                          {i.meta.build
                            ? ` · ${i.meta.software === 'paper' || i.meta.software === 'purpur' ? `build ${i.meta.build}` : i.meta.build}`
                            : ''}
                          {i.meta.java ? ` · Java ${i.meta.java}` : ''}
                          {' · '}
                        </>
                      ) : null}
                      <span className="mono">instances/{i.slug}</span>
                      {sizes?.[i.slug] !== undefined ? ` · ${bytes(sizes[i.slug] ?? 0)}` : ''}
                    </small>
                    {st === 'active' && i.meta?.java && javaImage(i.meta.java) !== server.image ? (
                      <span className="bad">
                        Needs Java {i.meta.java}; this server runs another image. Use “Restart on this
                        instance” to switch.
                      </span>
                    ) : null}
                  </div>
                  <span className="chip">
                    <Dot tone={shown.tone} />
                    {shown.label}
                  </span>
                  <Menu
                    label={`Actions for ${name}`}
                    placement="bottom-end"
                    trigger={(pp) => (
                      <button type="button" className="ib" aria-label={`Actions for ${name}`} {...pp}>
                        <Icon name="dots" />
                      </button>
                    )}
                    entries={entries}
                  />
                </div>
              );
            })}
          </div>
        </section>
      ) : null}
      <p className="mute" style={{ fontSize: 13 }}>
        Each instance lives in its own folder under <span className="mono">instances/</span>; the file
        manager's <span className="mono">active</span> link points at the running one. Backups cover all
        instances.
      </p>
    </>
  );
}

/**
 * First step of "New instance": a blank server, or one built from a marketplace preset. Presets come with
 * extension v0.8; until then (presets route 404) the card explains that and stays disabled.
 */
function NewInstanceChoice({
  server,
  onBlank,
  onCancel,
}: {
  server: ApiServer;
  onBlank: () => void;
  onCancel: () => void;
}) {
  const presets = useQuery({
    queryKey: ['market', 'presets', 'available'],
    queryFn: () => presetsAvailable(),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const ready = presets.data === true;
  return (
    <section className="card" aria-label="New instance">
      <h3 style={{ marginTop: 0 }}>New instance</h3>
      <p className="mute" style={{ margin: '0 0 10px' }}>
        Start from scratch, or from a preset that sets up the software, plugins and settings for you.
      </p>
      <div className="cols mk-choice">
        <button type="button" className="card click mk-choice-card" onClick={onBlank}>
          <Icon name="plus-sq" />
          <b>Blank server</b>
          <small className="mute">
            Pick a software and a Minecraft version. You add plugins and mods later.
          </small>
        </button>
        {ready ? (
          <Link
            to={`/market/c/preset?server=${encodeURIComponent(server.uuid)}&create=1`}
            className="card click mk-choice-card"
          >
            <Icon name="store" />
            <b>From a preset</b>
            <small className="mute">
              Choose a ready-made setup from the marketplace, then adjust it before installing.
            </small>
          </Link>
        ) : (
          <div className="card mk-choice-card" aria-disabled="true">
            <Icon name="store" />
            <b>From a preset</b>
            <small className="mute">
              {presets.isPending
                ? 'Checking for presets…'
                : 'Presets need the marketplace update (extension v0.8) on this panel.'}
            </small>
          </div>
        )}
      </div>
      <div className="hdr" style={{ justifyContent: 'flex-end', marginTop: 10 }}>
        <button type="button" className="pbtn ol" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </section>
  );
}

function CreateInstance({
  server,
  initial,
  taken,
  firstOne,
  onDone,
  onStep,
}: {
  server: ApiServer;
  initial?: { name: string; software: string; version: string };
  taken: string[];
  firstOne: boolean;
  onDone: () => void;
  onStep: (s: string | null) => void;
}) {
  const id = server.uuid;
  const [name, setName] = useState(initial?.name.slice(0, 64) ?? '');
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [software, setSoftware] = useState<string>(
    SOFTWARE.some((s) => s.id === initial?.software) ? (initial?.software as string) : 'paper',
  );
  const [version, setVersion] = useState(
    initial?.version && VERSION_RE.test(initial.version) ? initial.version : (SUGGESTED_VERSIONS[0] ?? ''),
  );
  const effSlug = slugEdited ? slug : slugify(name);
  const err = validateNew({ name, slug: effSlug, software, version }, taken);
  const create = useMutation({
    mutationFn: () =>
      installInstance(
        id,
        effSlug,
        { name: name.trim(), software, version: version.trim(), created: new Date().toISOString() },
        firstOne,
        { canStop: can(server, 'control.stop'), onStep },
      ),
    onSuccess: () => {
      toast(`Installing ${name.trim()}. Progress shows at the top.`);
      onDone();
    },
    onError: (e) => toastError(errMsg(e, 'Creating the instance failed')),
    onSettled: () => onStep(null),
  });
  const hint = SOFTWARE.find((s) => s.id === software)?.hint;
  return (
    <section className="card" aria-label="New instance">
      <h3 style={{ marginTop: 0 }}>New instance</h3>
      <div className="lst">
        <div className="lr">
          <div className="grow">
            <b>Name</b>
            {name && err === 'Give the instance a name.' ? <span className="bad">{err}</span> : null}
          </div>
          <input
            className="inp prin"
            style={{ width: 240, textAlign: 'left' }}
            aria-label="Instance name"
            placeholder="Survival"
            value={name}
            maxLength={64}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="lr">
          <div className="grow">
            <b>Folder</b>
            <small>
              Lowercase letters, digits and dashes. It can't be changed later.
              {effSlug && taken.includes(effSlug) ? <span className="bad"> Already used.</span> : null}
            </small>
          </div>
          <input
            className="inp prin mono"
            style={{ width: 240, textAlign: 'left' }}
            aria-label="Folder name"
            value={effSlug}
            maxLength={31}
            onChange={(e) => {
              setSlugEdited(true);
              setSlug(e.target.value.toLowerCase());
            }}
          />
        </div>
        <div className="lr">
          <div className="grow">
            <b>Software</b>
            <small>{hint}</small>
          </div>
          <Select
            aria-label="Software"
            value={software}
            onChange={setSoftware}
            options={SOFTWARE.map((s) => ({ value: s.id, label: s.label }))}
          />
        </div>
        <div className="lr">
          <div className="grow">
            <b>Minecraft version</b>
            <small>Any release, for example 1.21.4. The installer checks it exists for this software.</small>
          </div>
          <input
            className="inp prin mono"
            style={{ width: 240, textAlign: 'left' }}
            aria-label="Minecraft version"
            list="h0-mc-versions"
            value={version}
            maxLength={32}
            onChange={(e) => setVersion(e.target.value)}
          />
          <datalist id="h0-mc-versions">
            {SUGGESTED_VERSIONS.map((v) => (
              <option key={v} value={v} />
            ))}
          </datalist>
        </div>
      </div>
      <p className="mute" style={{ fontSize: 13, margin: '10px 0 0' }}>
        The server stops while the instance installs (about a minute).
        {firstOne
          ? ' This first instance becomes the active one.'
          : " Switch to it from its menu when it's ready."}
      </p>
      {name && err && err !== 'Give the instance a name.' ? (
        <p className="bad" role="alert" style={{ margin: '6px 0 0' }}>
          {err}
        </p>
      ) : null}
      <div className="hdr" style={{ justifyContent: 'flex-end', marginTop: 10 }}>
        <button type="button" className="pbtn ol" onClick={onDone}>
          Cancel
        </button>
        <button
          type="button"
          className="pbtn wh"
          disabled={!!err || create.isPending}
          onClick={() => create.mutate()}
        >
          Create and install
        </button>
      </div>
    </section>
  );
}
