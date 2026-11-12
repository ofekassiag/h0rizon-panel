import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useBlocker, useParams } from 'react-router';
import { confirmDialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { Loading, Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { isMultiInstance } from '@/features/instances/model';
import { usePower } from '@/features/servers/power';
import { useConsole } from '@/features/servers/socket';
import { ApiError, api, unwrap } from '@/lib/api/client';
import { qk, usePublicSettings, useResources, useServer } from '@/lib/api/queries';
import type { ApiServer } from '@/lib/api/types';
import { can } from '@/lib/permissions';
import { redactLine, useRedact } from '@/lib/redact';
import { renderStartup, ruleInfo, validateVariable } from '@/lib/startup/rules';
import { toast, toastError } from '@/stores/toast';

const p = (id: string) => ({ path: { server: id } });
const varsKey = (id: string) => ['server', id, 'startup', 'variables'] as const;
const errMsg = (e: unknown, f: string) => (e instanceof ApiError ? e.messages.join(' ') || f : f);

type Variable = {
  name: string;
  description?: string | null;
  env_variable: string;
  default_value?: string | null;
  value: string;
  is_editable: boolean;
  is_secret: boolean;
  rules: string[];
};

export function StartupPage() {
  const { id = '' } = useParams();
  const server = useServer(id);
  if (server.isPending)
    return (
      <Loading label="Loading startup settings">
        <Skeleton w={200} h={28} r={8} />
        <div style={{ height: 12 }} />
        <Skeleton h={260} r={14} />
      </Loading>
    );
  if (server.error) return <ErrorState error={server.error} onRetry={() => server.refetch()} />;
  if (server.data.is_suspended)
    return (
      <div className="card ck2 wn" role="status">
        <Icon name="lock" />
        <span>This server is suspended. Startup settings are locked until it is unsuspended.</span>
      </div>
    );
  if (!can(server.data, 'startup.read'))
    return <EmptyState>You don't have permission to view startup settings.</EmptyState>;
  return <Startup server={server.data} />;
}

function useRestartHint(id: string) {
  const res = useResources(id);
  const wsPower = useConsole((s) => s.power);
  const state = wsPower ?? res.data?.state;
  return state === 'running' || state === 'starting';
}

function Startup({ server }: { server: ApiServer }) {
  const redact = useRedact((x) => x.on);
  const id = server.uuid;
  const qc = useQueryClient();
  const running = useRestartHint(id);
  const vars = useQuery({
    queryKey: varsKey(id),
    queryFn: () =>
      unwrap(api.GET('/api/client/servers/{server}/startup/variables', { params: p(id) })).then(
        (d) => d.variables as Variable[],
      ),
  });
  const [values, setValues] = useState<Record<string, string>>({});
  const original = useMemo(
    () => Object.fromEntries((vars.data ?? []).map((v) => [v.env_variable, v.value])),
    [vars.data],
  );
  useEffect(() => setValues(original), [original]);

  const changed = Object.keys(values).filter((k) => values[k] !== original[k]);
  const dirty = changed.length > 0;
  const errors = Object.fromEntries(
    (vars.data ?? [])
      // Calagopus validates every variable on save, not just the changed ones, so an invalid
      // untouched (but editable) value would also make the save fail: show it too.
      .filter((v) => changed.includes(v.env_variable) || v.is_editable)
      .map((v) => [v.env_variable, validateVariable(v.rules, values[v.env_variable] ?? '')] as const)
      .filter(([, e]) => e),
  ) as Record<string, string>;
  const invalid = Object.keys(errors).length > 0;

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname,
  );
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    void confirmDialog({
      title: 'Discard changes?',
      message: 'You have unsaved startup variable changes.',
      confirmLabel: 'Discard',
      danger: true,
    }).then((ok) => (ok ? blocker.proceed() : blocker.reset()));
  }, [blocker]);

  /** Saved while running: offer a restart until it happens (or the server stops). */
  const [needsRestart, setNeedsRestart] = useState(false);
  useEffect(() => {
    if (!running) setNeedsRestart(false);
  }, [running]);
  const power = usePower(id);
  const restartToast = (msg: string) => {
    toast(msg);
    if (running) setNeedsRestart(true);
  };
  const saveVars = useMutation({
    mutationFn: () =>
      unwrap(
        api.PUT('/api/client/servers/{server}/startup/variables', {
          params: p(id),
          body: { variables: changed.map((k) => ({ env_variable: k, value: values[k] ?? '' })) },
        }),
      ),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: varsKey(id) });
      restartToast(`Saved ${changed.length} variable${changed.length > 1 ? 's' : ''}`);
    },
    onError: (e) => toastError(errMsg(e, 'Saving variables failed')),
  });
  const setImage = useMutation({
    mutationFn: (image: string) =>
      unwrap(
        api.PUT('/api/client/servers/{server}/startup/docker-image', { params: p(id), body: { image } }),
      ),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: qk.server(id) });
      restartToast('Docker image updated');
    },
    onError: (e) => toastError(errMsg(e, 'Changing the image failed')),
  });
  const setCommand = useMutation({
    mutationFn: (command: string) =>
      unwrap(api.PUT('/api/client/servers/{server}/startup/command', { params: p(id), body: { command } })),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: qk.server(id) });
      restartToast('Startup command updated');
    },
    onError: (e) => toastError(errMsg(e, 'Changing the startup command failed')),
  });

  const images = Object.entries(server.egg.docker_images ?? {});
  const customImage = !images.some(([, img]) => img === server.image);
  const settings = usePublicSettings();
  /** Admin flag: may users replace an admin-set custom image with an egg image? (enforced by Calagopus too) */
  const mayOverwrite = !customImage || !!settings.data?.server?.allow_overwriting_custom_docker_image;
  const commands = Object.entries(server.egg.startup_commands ?? {});
  const preview = renderStartup(server.startup, vars.data ?? [], {
    SERVER_MEMORY: String(server.limits.memory),
    SERVER_IP: server.allocation?.ip ?? '0.0.0.0',
    SERVER_PORT: String(server.allocation?.port ?? ''),
  });
  const canVars = can(server, 'startup.update');

  return (
    <>
      {needsRestart ? (
        <div className="card ck2" role="status">
          <Icon name="refresh" />
          <span className="grow">Saved changes apply after a restart.</span>
          {can(server, 'control.restart') ? (
            <button
              type="button"
              className="pbtn wh"
              disabled={power.isPending}
              onClick={() => power.mutate('restart', { onSuccess: () => setNeedsRestart(false) })}
            >
              Restart now
            </button>
          ) : null}
          <button type="button" className="ib" aria-label="Dismiss" onClick={() => setNeedsRestart(false)}>
            <Icon name="x" size={14} />
          </button>
        </div>
      ) : null}
      <div className="hdr">
        <div>
          <h2>Startup</h2>
          <p className="mute">How {server.egg.name} starts: command, Java image and variables.</p>
        </div>
        {dirty ? <span className="chip">{changed.length} unsaved</span> : null}
        {canVars ? (
          <>
            <button
              type="button"
              className="pbtn ol"
              disabled={!dirty || saveVars.isPending}
              onClick={() => setValues(original)}
            >
              Discard
            </button>
            <button
              type="button"
              className="pbtn wh"
              disabled={!dirty || invalid || saveVars.isPending}
              onClick={() => saveVars.mutate()}
            >
              {saveVars.isPending ? 'Saving…' : 'Save variables'}
            </button>
          </>
        ) : (
          <span className="chip">Read-only</span>
        )}
      </div>

      <section>
        <h3 className="sec2">Startup command</h3>
        <div className="term" style={{ padding: 14 }}>
          <div className="ln mono" style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
            {redact ? redactLine(preview) : preview}
          </div>
        </div>
        {commands.length > 1 && can(server, 'startup.command') ? (
          <div className="lst">
            <div className="lr">
              <div className="grow">
                <b>Command preset</b>
                <small>Presets defined by the egg.</small>
              </div>
              <select
                className="sel"
                aria-label="Command preset"
                value={commands.find(([, c]) => c === server.startup)?.[1] ?? ''}
                disabled={setCommand.isPending}
                onChange={(e) => e.target.value && setCommand.mutate(e.target.value)}
              >
                {!commands.some(([, c]) => c === server.startup) ? <option value="">Custom</option> : null}
                {commands.map(([label, c]) => (
                  <option key={label} value={c}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        ) : null}
      </section>

      <section>
        <h3 className="sec2">Docker image</h3>
        <div className="lst">
          <div className="lr">
            <div className="grow" style={{ minWidth: 0 }}>
              <b>Runtime image</b>
              <small className="mono">{server.image}</small>
              {customImage ? (
                <small className="mute">This server uses a custom image set by an administrator.</small>
              ) : null}
              {isMultiInstance(server) ? (
                <small className="mute">
                  Instances set this to the Java each instance needs when you switch to it, so a change here
                  lasts until the next switch.
                </small>
              ) : null}
            </div>
            {images.length > (customImage ? 0 : 1) && mayOverwrite && can(server, 'startup.docker-image') ? (
              <select
                className="sel"
                aria-label="Docker image"
                value={server.image}
                disabled={setImage.isPending}
                onChange={(e) => setImage.mutate(e.target.value)}
              >
                {customImage ? <option value={server.image}>Custom (current)</option> : null}
                {images.map(([label, img]) => (
                  <option key={img} value={img}>
                    {label}
                  </option>
                ))}
              </select>
            ) : (
              <span className="chip">{images.find(([, img]) => img === server.image)?.[0] ?? 'Custom'}</span>
            )}
          </div>
        </div>
      </section>

      <section>
        <h3 className="sec2">Variables</h3>
        {vars.isPending ? (
          <Skeleton h={160} r={14} />
        ) : vars.error ? (
          <ErrorState error={vars.error} onRetry={() => vars.refetch()} />
        ) : !vars.data.length ? (
          <EmptyState>This egg has no variables you can see.</EmptyState>
        ) : (
          <div className="lst">
            {vars.data.map((v) => (
              <VarRow
                key={v.env_variable}
                v={v}
                value={values[v.env_variable] ?? ''}
                changed={values[v.env_variable] !== original[v.env_variable]}
                error={errors[v.env_variable]}
                disabled={!canVars || !v.is_editable || saveVars.isPending}
                onChange={(nv) => setValues((cur) => ({ ...cur, [v.env_variable]: nv }))}
              />
            ))}
          </div>
        )}
      </section>
      {running ? <p className="cap">Changes apply the next time the server starts.</p> : null}
    </>
  );
}

function VarRow({
  v,
  value,
  changed,
  error,
  disabled,
  onChange,
}: {
  v: Variable;
  value: string;
  changed: boolean;
  error?: string;
  disabled: boolean;
  onChange: (v: string) => void;
}) {
  const [reveal, setReveal] = useState(false);
  const info = ruleInfo(v.rules);
  const boolPair = info.boolean && ['0', '1', 'true', 'false'].includes(value);
  let control: React.ReactNode;
  if (boolPair) {
    const on = value === '1' || value === 'true';
    const off = value === '1' || value === '0' ? '0' : 'false';
    const yes = value === '1' || value === '0' ? '1' : 'true';
    control = (
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={v.name}
        className="swb"
        disabled={disabled}
        onClick={() => onChange(on ? off : yes)}
      >
        <span className={on ? 'sw on' : 'sw'}>
          <i />
        </span>
      </button>
    );
  } else if (info.options?.includes(value)) {
    control = (
      <select
        className="sel"
        aria-label={v.name}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      >
        {info.options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    );
  } else {
    control = (
      <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
        <input
          className="inp prin mono"
          style={{ width: 240, textAlign: 'left' }}
          aria-label={v.name}
          type={v.is_secret && !reveal ? 'password' : 'text'}
          inputMode={info.numeric ? 'numeric' : undefined}
          value={value}
          placeholder={v.default_value ?? ''}
          maxLength={4096}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
        {v.is_secret ? (
          <button
            type="button"
            className="ib"
            aria-label={reveal ? 'Hide value' : 'Show value'}
            onClick={() => setReveal(!reveal)}
          >
            <Icon name={reveal ? 'lock' : 'search'} size={14} />
          </button>
        ) : null}
      </span>
    );
  }
  return (
    <div className={changed ? 'lr on' : 'lr'}>
      <div className="grow" style={{ minWidth: 0 }}>
        <b>{v.name}</b>
        <small>
          <code>{v.env_variable}</code>
          {v.description ? ` · ${v.description}` : ''}
        </small>
        {!v.is_editable ? <small className="mute">🔒 Read-only</small> : null}
        {error ? <span className="bad">{error}</span> : null}
      </div>
      {control}
      {v.is_editable && v.default_value != null && value !== v.default_value ? (
        <button
          type="button"
          className="ib"
          aria-label={`Reset ${v.name} to default`}
          title={
            v.is_secret
              ? 'Reset to the egg default'
              : `Reset to the egg default (${v.default_value || 'empty'})`
          }
          disabled={disabled}
          onClick={() => onChange(v.default_value ?? '')}
        >
          <Icon name="refresh" size={14} />
        </button>
      ) : null}
    </div>
  );
}
