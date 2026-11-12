import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useBlocker, useParams } from 'react-router';
import { confirmDialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { Loading, Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { fileApi, rawContentKey } from '@/features/files/api';
import { at, NoActiveInstance, useGameRoot } from '@/features/instances/gameRoot';
import { usePower } from '@/features/servers/power';
import { useConsole } from '@/features/servers/socket';
import { ApiError } from '@/lib/api/client';
import { useResources, useServer } from '@/lib/api/queries';
import { motdFromInput, motdPlain, motdToInput, parseMotd } from '@/lib/minecraft/motd';
import { keysInOrder, parseProperties, serializeProperties, toRecord } from '@/lib/minecraft/properties';
import {
  DEFS_BY_KEY,
  GROUPS,
  isSecretKey,
  type PropDef,
  validate,
  warning,
} from '@/lib/minecraft/propertySchema';
import { can } from '@/lib/permissions';
import { toast, toastError } from '@/stores/toast';
import { ServerIcon } from './ServerIcon';
import { Worlds } from './Worlds';

/** How the MOTD looks in the multiplayer server list (§ colour/format codes, 2 lines). */
function MotdPreview({ value }: { value: string }) {
  const lines = parseMotd(value);
  return (
    <div className="motd" aria-label={`MOTD preview: ${motdPlain(value) || 'empty'}`} role="img">
      {lines.map((l, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: at most two positional lines
        <div key={i}>
          {l.length
            ? l.map((sp, j) => (
                <span
                  // biome-ignore lint/suspicious/noArrayIndexKey: positional spans
                  key={j}
                  className={sp.obfuscated ? 'obf' : undefined}
                  style={{
                    color: sp.color,
                    fontWeight: sp.bold ? 700 : undefined,
                    fontStyle: sp.italic ? 'italic' : undefined,
                    textDecoration:
                      [sp.underline ? 'underline' : '', sp.strike ? 'line-through' : ''].join(' ').trim() ||
                      undefined,
                  }}
                >
                  {sp.text}
                </span>
              ))
            : '\u00a0'}
        </div>
      ))}
      <small className="hint">
        Use § codes: §a green, §c red, §l bold, §o italic, §r reset; \n for line 2.
      </small>
    </div>
  );
}

function Control({
  def,
  k,
  value,
  onChange,
  disabled,
}: {
  def?: PropDef;
  k: string;
  value: string;
  onChange: (v: string) => void;
  disabled: boolean;
}) {
  const [reveal, setReveal] = useState(false);
  const ty = def?.type;
  if (ty?.t === 'bool' && (value === 'true' || value === 'false'))
    return (
      <button
        type="button"
        role="switch"
        aria-checked={value === 'true'}
        aria-label={def?.label ?? k}
        className="swb"
        disabled={disabled}
        onClick={() => onChange(value === 'true' ? 'false' : 'true')}
      >
        <span className={value === 'true' ? 'sw on' : 'sw'}>
          <i />
        </span>
      </button>
    );
  if (ty?.t === 'enum' && ty.options.includes(value) && ty.options.length <= 5)
    return (
      <div className="seg" role="radiogroup" aria-label={def?.label ?? k}>
        {ty.options.map((o) => (
          <button
            key={o}
            type="button"
            role="radio"
            aria-checked={value === o}
            className={value === o ? 'on' : ''}
            disabled={disabled}
            onClick={() => onChange(o)}
          >
            {o.replace(/^minecraft:/, '')}
          </button>
        ))}
      </div>
    );
  const secret = isSecretKey(k);
  return (
    <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
      <input
        className={`inp prin ${ty?.t === 'int' ? 'mono' : ''}`}
        style={ty?.t === 'text' || !ty ? { width: 240, textAlign: 'left' } : undefined}
        aria-label={def?.label ?? k}
        type={secret && !reveal ? 'password' : 'text'}
        inputMode={ty?.t === 'int' ? 'numeric' : undefined}
        value={k === 'motd' ? motdToInput(value) : value}
        disabled={disabled}
        onChange={(e) => onChange(k === 'motd' ? motdFromInput(e.target.value) : e.target.value)}
        autoComplete="off"
        spellCheck={false}
      />
      {secret ? (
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

export function PropertiesPage() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const server = useServer(id);
  // `/server.properties`, or the active instance's on a multi-instance server (features/instances/gameRoot.tsx)
  const game = useGameRoot(server.data);
  const FILE = game.root ? at(game.root, 'server.properties') : '';
  const BACKUP = game.root ? at(game.root, 'server.properties.h0bak') : '';
  const res = useResources(id);
  const wsPower = useConsole((s) => s.power);
  const power = usePower(id);
  const [values, setValues] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState('');
  const [saving, setSaving] = useState(false);
  const [needsRestart, setNeedsRestart] = useState(false);

  const file = useQuery({
    queryKey: rawContentKey(id, FILE),
    queryFn: () => fileApi.read(id, FILE),
    enabled: server.isSuccess && !server.data.is_suspended && !!game.root,
    retry: false,
    staleTime: 0,
  });
  const doc = useMemo(() => (typeof file.data === 'string' ? parseProperties(file.data) : null), [file.data]);
  const original = useMemo(() => (doc ? toRecord(doc) : {}), [doc]);
  // re-seed the form only when the file text really changed (not on every re-parse or refetch)
  const seeded = useRef<string | null>(null);
  const seededValues = useRef<Record<string, string>>({});
  const [diskChanged, setDiskChanged] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: reacts to new file text only
  useEffect(() => {
    const text = typeof file.data === 'string' ? file.data : null;
    if (text === null || text === seeded.current) return;
    const first = seeded.current === null;
    seeded.current = text;
    // Unsaved edits survive a refetch (tab focus, the server rewriting the file): keep them, take the
    // new file for everything else, and say so. Saving then writes only the user's changed lines.
    const edited = Object.keys(values).filter((k) => values[k] !== seededValues.current[k]);
    seededValues.current = original;
    if (!first && edited.length) {
      setValues({ ...original, ...Object.fromEntries(edited.map((k) => [k, values[k] ?? ''])) });
      setDiskChanged(true);
      return;
    }
    setValues(original);
  }, [file.data, original]);

  const changed = Object.keys(values).filter((k) => values[k] !== original[k]);
  const dirty = changed.length > 0;
  const errors = Object.fromEntries(
    Object.entries(values)
      .map(([k, v]) => [k, validate(DEFS_BY_KEY.get(k), v)] as const)
      .filter(([, e]) => e),
  ) as Record<string, string>;
  const invalid = changed.some((k) => errors[k]);

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname,
  );
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    void confirmDialog({
      title: 'Discard changes?',
      message: 'You have unsaved property changes.',
      confirmLabel: 'Discard',
      danger: true,
    }).then((ok) => (ok ? blocker.proceed() : blocker.reset()));
  }, [blocker]);

  if (server.isPending || game.pending || (file.isPending && file.fetchStatus !== 'idle'))
    return (
      <Loading label="Loading properties">
        <Skeleton w={220} h={28} r={8} />
        <div style={{ height: 12 }} />
        <Skeleton h={320} r={14} />
      </Loading>
    );
  if (server.error) return <ErrorState error={server.error} onRetry={() => server.refetch()} />;
  const s = server.data;
  if (s.is_suspended)
    return (
      <div className="card ck2 wn" role="status">
        <Icon name="lock" />
        <span>This server is suspended. Properties are locked until it is unsuspended.</span>
      </div>
    );
  if (!can(s, 'files.read-content'))
    return <EmptyState>You don't have permission to view server properties.</EmptyState>;
  if (game.error) return <ErrorState error={game.error} />;
  if (!game.root) return <NoActiveInstance serverId={id} />;
  if (file.error) {
    if (file.error instanceof ApiError && file.error.status === 404)
      return (
        <EmptyState
          action={
            <Link className="pbtn wh" to={`/servers/${id}`}>
              Go to console
            </Link>
          }
        >
          No server.properties yet. Start the server once and Minecraft will create it.
        </EmptyState>
      );
    return <ErrorState error={file.error} onRetry={() => file.refetch()} />;
  }
  if (!doc) return null;

  const writable = can(s, 'files.create'); // files/write needs files.create (write.rs)
  const state = wsPower ?? res.data?.state;
  const keys = keysInOrder(doc);
  const f = filter.trim().toLowerCase();
  const match = (k: string) =>
    !f || k.includes(f) || (DEFS_BY_KEY.get(k)?.label.toLowerCase().includes(f) ?? false);
  const known = keys.filter((k) => DEFS_BY_KEY.has(k));
  const advanced = keys.filter((k) => !DEFS_BY_KEY.has(k) && match(k));
  const set = (k: string, v: string) => setValues((cur) => ({ ...cur, [k]: v }));

  const save = async () => {
    if (!file.data) return;
    setSaving(true);
    try {
      // Re-read to detect concurrent edits (another tab, the game rewriting the file on start).
      const latest = await fileApi.read(id, FILE);
      if (latest !== file.data) {
        const ok = await confirmDialog({
          title: 'File changed on the server',
          message: 'server.properties was modified since you opened it. Overwrite those changes with yours?',
          confirmLabel: 'Overwrite',
          danger: true,
        });
        if (!ok) {
          setSaving(false);
          return;
        }
      }
      await fileApi.write(id, BACKUP, latest); // one-step undo copy next to the file
      const out = serializeProperties(parseProperties(latest), {
        ...toRecord(parseProperties(latest)),
        ...Object.fromEntries(changed.map((k) => [k, values[k] ?? ''])),
      });
      await fileApi.write(id, FILE, out);
      await qc.invalidateQueries({ queryKey: rawContentKey(id, FILE) });
      toast(`Saved ${changed.length} change${changed.length > 1 ? 's' : ''}`);
      if (state === 'running' || state === 'starting') setNeedsRestart(true);
    } catch (e) {
      toastError(e instanceof ApiError ? e.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const row = (k: string) => {
    const def = DEFS_BY_KEY.get(k);
    const v = values[k] ?? '';
    const err = values[k] !== original[k] ? errors[k] : undefined;
    const warn = warning(def, v);
    return (
      <div key={k} className={values[k] !== original[k] ? 'lr on' : 'lr'}>
        <div className="grow" style={{ minWidth: 0 }}>
          <b>{def?.label ?? k}</b>
          <small>
            <code>{k}</code>
            {def?.help ? ` · ${def.help}` : ''}
          </small>
          {def?.managed ? <small className="mute">🔒 {def.managed}</small> : null}
          {err ? (
            <span className="bad">{err}</span>
          ) : warn ? (
            <small style={{ color: 'var(--warn)' }}>{warn}</small>
          ) : null}
          {k === 'motd' ? <MotdPreview value={v} /> : null}
        </div>
        <Control
          def={def}
          k={k}
          value={v}
          onChange={(nv) => set(k, nv)}
          disabled={!writable || saving || !!def?.managed}
        />
      </div>
    );
  };

  return (
    <>
      <div className="hdr">
        <div>
          <h2>Properties</h2>
          <p className="mute">
            <code>server.properties</code> · {keys.length} settings
          </p>
        </div>
        {dirty ? <span className="chip">{changed.length} unsaved</span> : null}
        <label className="spill">
          <Icon name="search" size={14} />
          <input
            aria-label="Search properties"
            placeholder="Search settings"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </label>
        {writable ? (
          <>
            <button
              type="button"
              className="pbtn ol"
              disabled={!dirty || saving}
              onClick={() => setValues(original)}
            >
              Discard
            </button>
            <button
              type="button"
              className="pbtn wh"
              disabled={!dirty || invalid || saving}
              onClick={() => void save()}
            >
              {saving ? 'Saving…' : 'Save changes'}
            </button>
          </>
        ) : (
          <span className="chip">Read-only</span>
        )}
      </div>

      {diskChanged && dirty ? (
        <div className="card ck2 wn" role="status">
          <Icon name="bulb" />
          <span className="grow">
            server.properties changed on the server while you were editing. Your unsaved changes are kept;
            other settings now show the new file.
          </span>
          <button type="button" className="ib" aria-label="Dismiss" onClick={() => setDiskChanged(false)}>
            <Icon name="x" size={14} />
          </button>
        </div>
      ) : null}
      {needsRestart && !dirty ? (
        <div className="card ck2 wn" role="status" style={{ alignItems: 'center' }}>
          <Icon name="refresh" />
          <span className="grow">Saved. Restart the server to apply the new settings.</span>
          {can(s, 'control.restart') ? (
            <button
              type="button"
              className="pbtn wh"
              disabled={power.isPending}
              onClick={() => {
                power.mutate('restart');
                setNeedsRestart(false);
              }}
            >
              Restart now
            </button>
          ) : null}
        </div>
      ) : null}

      {!filter.trim() ? (
        <>
          <ServerIcon
            serverId={id}
            root={game.root}
            canWrite={can(s, 'files.create')}
            canDelete={can(s, 'files.delete')}
          />
          <Worlds
            serverId={id}
            root={game.root}
            // the SAVED level-name: an unsaved "Use" must not unlock Delete on the world the server has loaded
            active={original['level-name'] || 'world'}
            pending={values['level-name'] || 'world'}
            running={state === 'running' || state === 'starting'}
            canEdit={writable}
            canDelete={can(s, 'files.delete')}
            canImport={['files.create', 'files.archive', 'files.update', 'files.delete'].every((k) =>
              can(s, k),
            )}
            onUse={(name) => {
              set('level-name', name);
              toast(`level-name set to ${name}. Save, then restart to switch worlds.`);
            }}
          />
        </>
      ) : null}

      {GROUPS.map((g) => {
        const ks = known.filter((k) => DEFS_BY_KEY.get(k)?.group === g && match(k));
        if (!ks.length) return null;
        return (
          <section key={g}>
            <h3 className="sec2">{g}</h3>
            <div className="lst">{ks.map(row)}</div>
          </section>
        );
      })}
      {advanced.length ? (
        <section>
          <h3 className="sec2">Advanced</h3>
          <div className="lst">{advanced.map(row)}</div>
        </section>
      ) : null}
      {f && !advanced.length && !known.some(match) ? (
        <EmptyState>No settings match “{filter}”.</EmptyState>
      ) : null}
      <p className="cap">
        A copy of the previous file is saved as <code>server.properties.h0bak</code> on every save. Comments
        and unknown keys are preserved.
      </p>
    </>
  );
}
