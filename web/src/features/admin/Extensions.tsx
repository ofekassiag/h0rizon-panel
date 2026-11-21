// Admin › System › Extensions (CLASSIC_PARITY item 10): what is installed, its version and the panel version it was
// built for, and whether it is on, pending off or failed. For the owner (a root admin) when the panel allows
// management: add an archive (with its licence), turn one on or off, remove one, then build and restart. Building
// runs beside the live panel and is shown as a pipeline (staged → building → built → restart) with the build log
// tailing underneath; restarting reloads the panel for everyone, so it takes a typed confirm (CLAUDE.md rule 2 is
// about agents acting without the owner; here the owner presses the button).
// Core routes [Verified: openapi 1.2.9, backend routes/api/admin/extensions]: GET /api/admin/extensions,
// PATCH …/{extension} {enabled} → {pending_restart}, PUT …/manage/add?accept_license (raw archive body) →
// {extension, needs_license_acceptance}, DELETE …/manage/{extension} {remove_migrations}, GET …/manage/status,
// POST …/manage/rebuild?force, POST …/manage/rebuild/cancel, GET …/manage/logs?from_offset&build_id,
// POST …/manage/restart. Permissions extensions.read / extensions.manage.
import { api, unwrap } from '@h0/core/api/client';
import { Alert, Button, CheckField, ConfirmDialog, EmptyState, Icon, Menu, Skeleton, toast } from '@h0/ds';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useAccount } from '@/api/queries';

interface Ext {
  package_name: string;
  description: string;
  authors: string[];
  version: string;
  metadata_toml: { name: string; panel_version: string; license_text?: string | null };
}
interface Res {
  extensions: Ext[];
  disabled: string[];
  pending_disabled: string[];
  failed: Record<string, string>;
  management_disabled: boolean;
}
type Sup =
  | { type: 'idle' }
  | { type: 'queued' }
  | { type: 'building'; phase?: unknown }
  | { type: 'succeeded' }
  | { type: 'failed' }
  | { type: string };
interface Status {
  is_building: boolean;
  running_panel_version: string;
  supervisor?: {
    state: Sup;
    build_id?: number | null;
    finished_at?: string | null;
    failure_reason?: string | null;
    failed_extensions?: string[];
  } | null;
  pending_extensions: Ext[];
  removed_extensions: Ext[];
}

const KEY = ['admin', 'extensions'] as const;
const H0 = 'com.ofekassiag.h0rizon';

/** Whether the panel runs in an image that can add, build and restart extensions itself. */
export function isHeavy(containerType: string | undefined) {
  return containerType === 'official_heavy' || containerType === 'official_heavy_aio';
}

/** Where a build stands, as the four pipeline steps. */
export function pipeline(st: Status | undefined, changes: number) {
  const s = st?.supervisor?.state.type ?? 'idle';
  const building = st?.is_building || s === 'queued' || s === 'building';
  const built = s === 'succeeded';
  const failed = s === 'failed';
  return {
    building,
    built,
    failed,
    steps: [
      { label: 'Changes staged', state: changes > 0 || building || built ? 'done' : 'todo' },
      { label: 'Build', state: building ? 'on' : built ? 'done' : failed ? 'bad' : 'todo' },
      { label: 'Ready to restart', state: built ? 'on' : 'todo' },
    ] as { label: string; state: 'todo' | 'on' | 'done' | 'bad' }[],
  };
}

function BuildLog({ buildId, live }: { buildId: number | null; live: boolean }) {
  const [text, setText] = useState('');
  const off = useRef(0);
  const box = useRef<HTMLPreElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new build starts the log over
  useEffect(() => {
    off.current = 0;
    setText('');
  }, [buildId]);
  useQuery({
    queryKey: [...KEY, 'log', buildId, live],
    queryFn: async () => {
      const d = (await unwrap(
        api.GET('/api/admin/extensions/manage/logs', {
          params: { query: { from_offset: off.current, ...(buildId ? { build_id: buildId } : {}) } },
        } as never),
      )) as unknown as { offset: number; data: string; eof: boolean };
      off.current = d.offset;
      if (d.data) setText((t) => (t + d.data).slice(-60_000));
      return d.offset;
    },
    refetchInterval: live ? 1500 : false,
    retry: false,
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: follow the tail as text arrives
  useEffect(() => {
    const b = box.current;
    if (b) b.scrollTop = b.scrollHeight;
  }, [text]);
  return (
    <pre ref={box} className="h0-ext-log mono" role="log" aria-label="Build log">
      {text || (live ? 'Waiting for output…' : 'No build log yet.')}
    </pre>
  );
}

export function Extensions() {
  const qc = useQueryClient();
  const me = useAccount();
  const q = useQuery({
    queryKey: KEY,
    queryFn: () => unwrap(api.GET('/api/admin/extensions')).then((d) => d as unknown as Res),
    retry: false,
  });
  const owner = !!me.data?.admin;
  // Managing (manage/*) only works in the official heavy image: every handler calls ensure_extension_management,
  // which answers 501 otherwise [Verified: upstream/shared/src/lib.rs:187-203]. The H0rizon fork image is
  // `official` with the extension compiled in (deploy/image/Dockerfile), so changes there go through a deploy.
  const sys = useQuery({
    queryKey: ['admin', 'system', 'overview'],
    queryFn: () =>
      unwrap(api.GET('/api/admin/system/overview')).then((d) => d as unknown as { container_type?: string }),
    enabled: owner,
    retry: false,
  });
  const heavy = isHeavy(sys.data?.container_type);
  const manage = owner && q.data?.management_disabled === false && heavy;
  const st = useQuery({
    queryKey: [...KEY, 'status'],
    queryFn: () => unwrap(api.GET('/api/admin/extensions/manage/status')).then((d) => d as unknown as Status),
    enabled: manage,
    refetchInterval: (x) => (x.state.data?.is_building ? 2000 : false),
    retry: false,
  });
  const [restart, setRestart] = useState(false);
  const [remove, setRemove] = useState<Ext | null>(null);
  const [dropMig, setDropMig] = useState(false);
  const [license, setLicense] = useState<{ file: File; ext: Ext } | null>(null);
  const [showLog, setShowLog] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const fail = (title: string) => (e: unknown) =>
    toast({ title, description: (e as Error).message, tone: 'error' });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: KEY });
  };

  const add = useMutation({
    mutationFn: async ({ f, accept }: { f: File; accept: boolean }) => {
      const r = await fetch(`/api/admin/extensions/manage/add?accept_license=${accept}`, {
        method: 'PUT',
        body: f,
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/octet-stream' },
      });
      const body = (await r.json().catch(() => ({}))) as {
        extension?: Ext;
        needs_license_acceptance?: boolean;
        errors?: string[];
      };
      if (!r.ok) throw new Error(body.errors?.join(' ') || `Adding failed (HTTP ${r.status}).`);
      return { f, ...body };
    },
    onSuccess: (r) => {
      if (r.needs_license_acceptance && r.extension) setLicense({ file: r.f, ext: r.extension });
      else {
        setLicense(null);
        toast({
          title: `${r.extension?.metadata_toml.name ?? 'Extension'} staged`,
          description: 'Build, then restart to load it.',
          tone: 'ok',
        });
        refresh();
      }
    },
    onError: fail('Couldn’t add the extension'),
  });
  const toggle = useMutation({
    mutationFn: ({ e, enabled }: { e: Ext; enabled: boolean }) =>
      unwrap(
        api.PATCH('/api/admin/extensions/{extension}', {
          params: { path: { extension: e.package_name } },
          body: { enabled },
        }),
      ),
    onSuccess: (_d, v) => {
      toast({
        title: `${v.e.metadata_toml.name} turns ${v.enabled ? 'on' : 'off'} after a restart`,
        tone: 'ok',
      });
      refresh();
    },
    onError: fail('Couldn’t change the extension'),
  });
  const del = useMutation({
    mutationFn: (e: Ext) =>
      unwrap(
        api.DELETE(
          `/api/admin/extensions/manage/${encodeURIComponent(e.package_name)}` as never,
          {
            body: { remove_migrations: dropMig },
          } as never,
        ),
      ),
    onSuccess: (_d, e) => {
      setRemove(null);
      toast({ title: `${e.metadata_toml.name} is removed after the next build and restart`, tone: 'ok' });
      refresh();
    },
    onError: fail('Couldn’t remove the extension'),
  });
  const build = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST('/api/admin/extensions/manage/rebuild', { params: { query: { force: true } } } as never),
      ),
    onSuccess: () => {
      setShowLog(true);
      refresh();
    },
    onError: fail('Couldn’t start the build'),
  });
  const cancel = useMutation({
    mutationFn: () => unwrap(api.POST('/api/admin/extensions/manage/rebuild/cancel', {} as never)),
    onSuccess: refresh,
    onError: fail('Couldn’t stop the build'),
  });
  const doRestart = useMutation({
    mutationFn: () => unwrap(api.POST('/api/admin/extensions/manage/restart')),
    onSuccess: () => {
      setRestart(false);
      toast({
        title: 'The panel is restarting',
        description: 'This page reconnects in a minute.',
        tone: 'working',
      });
    },
    onError: fail('Couldn’t restart the panel'),
  });

  const failed = Object.entries(q.data?.failed ?? {});
  const changes =
    (st.data?.pending_extensions.length ?? 0) +
    (st.data?.removed_extensions.length ?? 0) +
    (q.data?.pending_disabled.length ?? 0);
  const pipe = pipeline(st.data, changes);
  const state = (e: Ext) =>
    q.data?.failed[e.package_name]
      ? { label: 'Failed', dot: 'error' }
      : q.data?.pending_disabled.includes(e.package_name)
        ? { label: 'Off after restart', dot: 'starting' }
        : q.data?.disabled.includes(e.package_name)
          ? { label: 'Off', dot: '' }
          : { label: 'On', dot: 'running' };
  const removing = new Set(st.data?.removed_extensions.map((e) => e.package_name));

  return (
    <div className="adm2">
      <nav className="crumb" aria-label="Breadcrumb">
        <span>System</span>
        <Icon name="chevr" size={14} />
        <span>Extensions</span>
      </nav>
      <div className="scr-h">
        <div className="grow">
          <h2>
            Extensions <small>{q.data?.extensions.length ?? ''}</small>
          </h2>
          <p>Add-ons built into the panel. H0rizon’s own backend is one of them.</p>
        </div>
        {manage ? (
          <>
            <Button
              variant="outline"
              icon="upload"
              busy={add.isPending}
              onClick={() => file.current?.click()}
            >
              Add extension
            </Button>
            <input
              ref={file}
              type="file"
              hidden
              aria-label="Extension archive"
              accept=".c7s.zip,.zip,application/zip"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) add.mutate({ f, accept: false });
              }}
            />
          </>
        ) : null}
      </div>
      {failed.length ? (
        <Alert
          tone="error"
          icon="x"
          title={`${failed.length} ${failed.length === 1 ? 'extension' : 'extensions'} failed to load`}
        >
          {failed.map(([k, v]) => `${k}: ${v}`).join(' · ')}
        </Alert>
      ) : null}
      {owner && sys.data && !heavy && !q.data?.management_disabled ? (
        <Alert tone="neutral" icon="plug" title="Extensions are built into this panel’s image">
          Adding, updating, turning off or removing one is done with a deploy of the panel, not here.
        </Alert>
      ) : null}

      {manage && st.data ? (
        <section className="acard h0-ext-pipe" aria-label="Build and restart">
          <ol className="h0-ext-steps">
            {pipe.steps.map((s, i) => (
              <li key={s.label} className={s.state}>
                <span className="n">
                  {s.state === 'done' ? (
                    <Icon name="check" size={12} />
                  ) : s.state === 'bad' ? (
                    <Icon name="x" size={12} />
                  ) : (
                    i + 1
                  )}
                </span>
                {s.label}
              </li>
            ))}
          </ol>
          <div className="h0-ext-act">
            <span className="hint grow">
              {pipe.building
                ? 'Building beside the running panel. Nothing changes until you restart.'
                : pipe.failed
                  ? `The build failed${st.data.supervisor?.failure_reason ? `: ${st.data.supervisor.failure_reason}` : ''}. The running panel is untouched.`
                  : pipe.built
                    ? 'Built. Restart to load it: everyone is disconnected for about a minute.'
                    : changes
                      ? `${changes} ${changes === 1 ? 'change waits' : 'changes wait'} for a build.`
                      : `Running panel ${st.data.running_panel_version}. Nothing waiting.`}
            </span>
            <Button variant="ghost" size="sm" onClick={() => setShowLog((v) => !v)}>
              {showLog ? 'Hide log' : 'Build log'}
            </Button>
            {pipe.building ? (
              <Button variant="outline" size="sm" busy={cancel.isPending} onClick={() => cancel.mutate()}>
                Stop build
              </Button>
            ) : (
              <Button
                variant={pipe.built ? 'outline' : 'primary'}
                size="sm"
                busy={build.isPending}
                onClick={() => build.mutate()}
              >
                {pipe.built || pipe.failed ? 'Build again' : 'Build'}
              </Button>
            )}
            <Button
              variant={pipe.built ? 'primary' : 'outline'}
              size="sm"
              icon="refresh"
              disabled={pipe.building}
              onClick={() => setRestart(true)}
            >
              Restart panel
            </Button>
          </div>
          {showLog ? <BuildLog buildId={st.data.supervisor?.build_id ?? null} live={pipe.building} /> : null}
        </section>
      ) : null}

      <div
        className="acard atb"
        style={{ ['--cols' as string]: `28px minmax(0,1.6fr) 140px 110px 140px${manage ? ' 40px' : ''}` }}
      >
        <div className="r h">
          <span />
          <span>Extension</span>
          <span className="x">Status</span>
          <span className="x">Version</span>
          <span className="x">Built for</span>
          {manage ? <span /> : null}
        </div>
        {q.isPending ? (
          <Skeleton w="100%" h={80} />
        ) : q.isError ? (
          <div className="erow">
            <b>Extensions aren’t available</b>
            {(q.error as Error).message}
          </div>
        ) : q.data.extensions.length || st.data?.pending_extensions.length ? (
          <>
            {q.data.extensions.map((e) => {
              const s = removing.has(e.package_name)
                ? { label: 'Removed after restart', dot: 'starting' }
                : state(e);
              const on =
                !q.data.disabled.includes(e.package_name) &&
                !q.data.pending_disabled.includes(e.package_name);
              return (
                <div className="r" key={e.package_name}>
                  <span className="tile h0-tile28" style={{ background: 'var(--w2)' }}>
                    <Icon name="plug" size={14} />
                  </span>
                  <span className="nm">
                    <b>{e.metadata_toml.name}</b>
                    <small>
                      {e.description || e.package_name}
                      {e.authors.length ? ` · by ${e.authors.join(', ')}` : ''}
                    </small>
                  </span>
                  <span className="x">
                    <span className="chip">
                      <span className={`dot ${s.dot}`} />
                      {s.label}
                    </span>
                  </span>
                  <span className="x mono" style={{ fontSize: 12.5 }}>
                    {e.version}
                  </span>
                  <span className="x mono mute" style={{ fontSize: 12.5 }}>
                    Panel {e.metadata_toml.panel_version}
                  </span>
                  {manage ? (
                    <Menu
                      align="end"
                      trigger={
                        <button
                          type="button"
                          className="ib"
                          aria-label={`Actions for ${e.metadata_toml.name}`}
                        >
                          <Icon name="dots" size={16} />
                        </button>
                      }
                      items={[
                        {
                          label: on ? 'Turn off' : 'Turn on',
                          icon: on ? 'stop' : 'play',
                          disabled: e.package_name === H0 && on,
                          onSelect: () => toggle.mutate({ e, enabled: !on }),
                        },
                        { kind: 'separator' },
                        {
                          label: 'Remove…',
                          icon: 'trash',
                          danger: true,
                          disabled: e.package_name === H0,
                          onSelect: () => {
                            setDropMig(false);
                            setRemove(e);
                          },
                        },
                      ]}
                    />
                  ) : null}
                </div>
              );
            })}
            {(st.data?.pending_extensions ?? [])
              .filter(
                (p) =>
                  !q.data.extensions.some(
                    (e) => e.package_name === p.package_name && e.version === p.version,
                  ),
              )
              .map((e) => (
                <div className="r" key={`pending-${e.package_name}`}>
                  <span className="tile h0-tile28" style={{ background: 'var(--w2)' }}>
                    <Icon name="download" size={14} />
                  </span>
                  <span className="nm">
                    <b>{e.metadata_toml.name}</b>
                    <small>{e.description || e.package_name}</small>
                  </span>
                  <span className="x">
                    <span className="chip">
                      <span className="dot starting" />
                      Waiting for a build
                    </span>
                  </span>
                  <span className="x mono" style={{ fontSize: 12.5 }}>
                    {e.version}
                  </span>
                  <span className="x mono mute" style={{ fontSize: 12.5 }}>
                    Panel {e.metadata_toml.panel_version}
                  </span>
                  {manage ? <span /> : null}
                </div>
              ))}
          </>
        ) : (
          <EmptyState icon="plug" title="No extensions installed" />
        )}
      </div>
      <span className="hint">
        {q.data?.management_disabled
          ? 'Managing extensions is switched off on this panel (APP_DISABLE_EXTENSION_MANAGEMENT).'
          : owner && sys.data && !heavy
            ? 'This list shows what the running panel was built with.'
            : owner
              ? 'Adding, turning off and removing take effect after a build and a restart. H0rizon’s own extension can’t be turned off or removed here.'
              : 'Only the owner (a root admin) can add, build or restart extensions.'}
      </span>

      <ConfirmDialog
        open={restart}
        onOpenChange={setRestart}
        tone="warn"
        icon="refresh"
        title="Restart the panel"
        description="Everyone is signed out of live consoles and the panel is away for about a minute while the new build starts. Servers keep running."
        confirmLabel="Restart panel"
        typeToConfirm="restart"
        busy={doRestart.isPending}
        onConfirm={() => doRestart.mutate()}
      />
      <ConfirmDialog
        open={!!remove}
        onOpenChange={(o) => !o && setRemove(null)}
        tone="bad"
        title={`Remove ${remove?.metadata_toml.name ?? ''}`}
        description="It stays loaded until the next build and restart."
        confirmLabel="Remove extension"
        typeToConfirm={remove?.package_name}
        busy={del.isPending}
        onConfirm={() => remove && del.mutate(remove)}
      >
        <CheckField
          title="Also remove its database tables"
          description="Runs its down migrations. Its data is gone for good."
          checked={dropMig}
          onChange={setDropMig}
        />
      </ConfirmDialog>
      <ConfirmDialog
        open={!!license}
        onOpenChange={(o) => !o && setLicense(null)}
        title={`${license?.ext.metadata_toml.name ?? 'This extension'} has a licence`}
        description="Read it before adding the extension."
        icon="lock"
        confirmLabel="Accept and add"
        busy={add.isPending}
        onConfirm={() => license && add.mutate({ f: license.file, accept: true })}
      >
        <pre className="h0-ext-lic">{license?.ext.metadata_toml.license_text}</pre>
      </ConfirmDialog>
    </div>
  );
}
