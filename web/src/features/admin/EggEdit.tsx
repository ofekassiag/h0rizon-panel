// Admin › Nests & eggs › an egg: Settings tab (T3 `.frow` cards + save bar) and the variable dialog.
// Settings edits name, author, description, startup commands and images (label → value lists), the stop command, the
// port and outgoing-IP switches and the install script, sending one PATCH of what changed [Verified: openapi 1.2.9
// PATCH /api/admin/nests/{nest}/eggs/{egg}]. Config-file parsers, startup-done patterns, features and the file deny
// list are kept and edited in the classic admin. Variables: POST /api/admin/nests/{nest}/eggs/{egg}/variables
// {name, name_translations, description, description_translations, order, env_variable, default_value, user_viewable,
// user_editable, secret, rules}, PATCH/DELETE …/variables/{variable}.
import { api, unwrap } from '@h0/core/api/client';
import { canAdmin } from '@h0/core/permissions';
import { Button, Field, IconButton, Input, RichDialog, Select, Switch, toast } from '@h0/ds';
import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useEffect, useState } from 'react';

type Pairs = [string, string][];
export interface EditableEgg {
  name: string;
  author: string;
  description?: string | null;
  startup_commands?: Record<string, string> | null;
  docker_images?: Record<string, string> | null;
  config_stop?: { type: string; value?: string | null } | null;
  config_script?: { container: string; entrypoint: string; content: string } | null;
  separate_port?: boolean;
  force_outgoing_ip?: boolean;
  config_files?: unknown[] | null;
  config_startup?: { done?: string[]; strip_ansi?: boolean } | null;
  features?: string[] | null;
  file_denylist?: string[] | null;
}

const toPairs = (o?: Record<string, string> | null): Pairs => Object.entries(o ?? {});
const toObj = (p: Pairs) =>
  Object.fromEntries(p.filter(([k, v]) => k.trim() && v.trim()).map(([k, v]) => [k.trim(), v.trim()]));

interface Form {
  name: string;
  author: string;
  description: string;
  starts: Pairs;
  images: Pairs;
  stopType: string;
  stopValue: string;
  separate: boolean;
  outgoing: boolean;
  scriptContainer: string;
  scriptEntry: string;
  script: string;
  done: string;
  stripAnsi: boolean;
  features: string;
  denylist: string;
  /** config_files as JSON text */
  files: string;
}
const lines = (t: string) =>
  t
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
/** config_files from its JSON text, or the error to show */
export function parseConfigFiles(t: string): { ok: true; value: unknown[] } | { ok: false; error: string } {
  if (!t.trim()) return { ok: true, value: [] };
  try {
    const v = JSON.parse(t);
    if (!Array.isArray(v)) return { ok: false, error: 'It must be a list: [ … ].' };
    for (const x of v)
      if (
        !x ||
        typeof x !== 'object' ||
        typeof x.file !== 'string' ||
        typeof x.parser !== 'string' ||
        !Array.isArray(x.replace)
      )
        return { ok: false, error: 'Each entry needs file, parser and replace.' };
    return { ok: true, value: v };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
const formOf = (e: EditableEgg): Form => ({
  name: e.name,
  author: e.author,
  description: e.description ?? '',
  starts: toPairs(e.startup_commands),
  images: toPairs(e.docker_images),
  stopType: e.config_stop?.type ?? 'command',
  stopValue: e.config_stop?.value ?? '',
  separate: !!e.separate_port,
  outgoing: !!e.force_outgoing_ip,
  scriptContainer: e.config_script?.container ?? '',
  scriptEntry: e.config_script?.entrypoint ?? 'bash',
  script: e.config_script?.content ?? '',
  done: (e.config_startup?.done ?? []).join('\n'),
  stripAnsi: !!e.config_startup?.strip_ansi,
  features: (e.features ?? []).join('\n'),
  denylist: (e.file_denylist ?? []).join('\n'),
  files: e.config_files?.length ? JSON.stringify(e.config_files, null, 2) : '',
});

/** Only the changed fields, in the PATCH's shape. */
export function eggPatch(saved: Form, f: Form): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (f.name.trim() !== saved.name) out.name = f.name.trim();
  if (f.author.trim() !== saved.author) out.author = f.author.trim();
  if (f.description.trim() !== saved.description) out.description = f.description.trim() || null;
  const st = toObj(f.starts);
  if (JSON.stringify(st) !== JSON.stringify(toObj(saved.starts))) out.startup_commands = st;
  const im = toObj(f.images);
  if (JSON.stringify(im) !== JSON.stringify(toObj(saved.images))) out.docker_images = im;
  if (f.stopType !== saved.stopType || f.stopValue !== saved.stopValue)
    out.config_stop = { type: f.stopType, value: f.stopValue || null };
  if (f.separate !== saved.separate) out.separate_port = f.separate;
  if (f.outgoing !== saved.outgoing) out.force_outgoing_ip = f.outgoing;
  if (
    f.script !== saved.script ||
    f.scriptContainer !== saved.scriptContainer ||
    f.scriptEntry !== saved.scriptEntry
  )
    out.config_script = {
      container: f.scriptContainer.trim(),
      entrypoint: f.scriptEntry.trim(),
      content: f.script,
    };
  if (lines(f.done).join('\n') !== lines(saved.done).join('\n') || f.stripAnsi !== saved.stripAnsi)
    out.config_startup = { done: lines(f.done), strip_ansi: f.stripAnsi };
  if (lines(f.features).join('\n') !== lines(saved.features).join('\n')) out.features = lines(f.features);
  if (lines(f.denylist).join('\n') !== lines(saved.denylist).join('\n'))
    out.file_denylist = lines(f.denylist);
  const cf = parseConfigFiles(f.files);
  const was = parseConfigFiles(saved.files);
  if (cf.ok && was.ok && JSON.stringify(cf.value) !== JSON.stringify(was.value)) out.config_files = cf.value;
  return out;
}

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

function PairList({
  title,
  sub,
  keyLabel,
  valueLabel,
  pairs,
  onChange,
  ro,
}: {
  title: string;
  sub: string;
  keyLabel: string;
  valueLabel: string;
  pairs: Pairs;
  onChange: (p: Pairs) => void;
  ro: boolean;
}) {
  return (
    <div className="acard">
      <div className="acard-h">
        <div className="grow">
          <h3>{title}</h3>
          <small>{sub}</small>
        </div>
        {ro ? null : (
          <Button variant="outline" size="sm" icon="plus" onClick={() => onChange([...pairs, ['', '']])}>
            Add
          </Button>
        )}
      </div>
      {pairs.map(([k, v], i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: rows are edited in place; labels can be blank or repeat
        <div className="frow" key={i} style={{ gridTemplateColumns: '180px minmax(0,1fr) auto' }}>
          <Input
            aria-label={`${keyLabel} ${i + 1}`}
            disabled={ro}
            value={k}
            onChange={(e) => onChange(pairs.map((p, j) => (j === i ? [e.target.value, p[1]] : p)))}
          />
          <Input
            aria-label={`${valueLabel} ${i + 1}`}
            mono
            disabled={ro}
            value={v}
            onChange={(e) => onChange(pairs.map((p, j) => (j === i ? [p[0], e.target.value] : p)))}
          />
          {ro ? (
            <span />
          ) : (
            <IconButton
              icon="trash"
              label={`Remove ${k || `row ${i + 1}`}`}
              onClick={() => onChange(pairs.filter((_, j) => j !== i))}
            />
          )}
        </div>
      ))}
    </div>
  );
}

export function EggSettings({ nest, id, egg }: { nest: string; id: string; egg: EditableEgg }) {
  const qc = useQueryClient();
  const ro = !canAdmin('eggs.update');
  const saved = formOf(egg);
  const [f, setF] = useState<Form>(saved);
  const [busy, setBusy] = useState(false);
  const patch = eggPatch(saved, f);
  const changed = Object.keys(patch).length;
  const set = (p: Partial<Form>) => setF({ ...f, ...p });
  const save = async () => {
    setBusy(true);
    try {
      await unwrap(
        api.PATCH('/api/admin/nests/{nest}/eggs/{egg}', {
          params: { path: { nest, egg: id } },
          body: patch as never,
        }),
      );
      toast({ title: `${f.name.trim() || egg.name} saved`, tone: 'ok' });
      await qc.invalidateQueries({ queryKey: ['admin', 'egg', id] });
      await qc.invalidateQueries({ queryKey: ['admin', 'nests'] });
    } catch (e) {
      toast({ title: 'Couldn’t save the egg', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="aset solo">
        <div className="acol">
          <div className="acard">
            <div className="acard-h">
              <div className="grow">
                <h3>Egg</h3>
                <small>Its name and who made it.</small>
              </div>
            </div>
            <Row label="Name">
              <Input
                aria-label="Name"
                disabled={ro}
                value={f.name}
                onChange={(e) => set({ name: e.target.value })}
              />
            </Row>
            <Row label="Author">
              <Input
                aria-label="Author"
                disabled={ro}
                value={f.author}
                onChange={(e) => set({ author: e.target.value })}
              />
            </Row>
            <Row label="Description">
              <Input
                aria-label="Description"
                disabled={ro}
                value={f.description}
                onChange={(e) => set({ description: e.target.value })}
              />
            </Row>
          </div>
          <PairList
            title="Startup commands"
            sub="The first is used for new servers. Owners pick between them."
            keyLabel="Command name"
            valueLabel="Command"
            pairs={f.starts}
            onChange={(starts) => set({ starts })}
            ro={ro}
          />
          <PairList
            title="Images"
            sub="The Java or runtime versions people can switch between."
            keyLabel="Image name"
            valueLabel="Image"
            pairs={f.images}
            onChange={(images) => set({ images })}
            ro={ro}
          />
          <div className="acard">
            <div className="acard-h">
              <div className="grow">
                <h3>Running</h3>
                <small>How the server stops, and its network.</small>
              </div>
            </div>
            <Row
              label="How it stops"
              hint={
                f.stopType === 'command'
                  ? 'Typed into the console, like stop.'
                  : f.stopType === 'signal'
                    ? 'A signal sent to the process.'
                    : 'Docker stops the container.'
              }
            >
              <Select
                label="Stop method"
                width={150}
                disabled={ro}
                value={f.stopType}
                onChange={(v) =>
                  set({
                    stopType: v,
                    stopValue: v === 'signal' ? 'SIGTERM' : v === 'command' ? f.stopValue : '',
                  })
                }
                options={[
                  { value: 'command', label: 'Command' },
                  { value: 'signal', label: 'Signal' },
                  { value: 'docker', label: 'Docker stop' },
                ]}
              />
              {f.stopType === 'command' ? (
                <Input
                  aria-label="Stop command"
                  mono
                  disabled={ro}
                  value={f.stopValue}
                  onChange={(e) => set({ stopValue: e.target.value })}
                />
              ) : f.stopType === 'signal' ? (
                <Select
                  label="Stop signal"
                  width={150}
                  disabled={ro}
                  value={f.stopValue}
                  onChange={(stopValue) => set({ stopValue })}
                  options={['SIGTERM', 'SIGINT', 'SIGQUIT', 'SIGABRT', 'SIGKILL'].map((x) => ({
                    value: x,
                    label: x,
                  }))}
                />
              ) : null}
            </Row>
            <Row
              label="Started when the console shows"
              hint="One per line. Until one appears, the server shows as starting."
            >
              <textarea
                className="inp mono"
                aria-label="Startup done text"
                rows={3}
                disabled={ro}
                style={{ width: '100%', height: 'auto', padding: 10, fontSize: 12.5, resize: 'vertical' }}
                value={f.done}
                onChange={(e) => set({ done: e.target.value })}
              />
            </Row>
            <Row label="Strip colours" hint="Remove colour codes before matching.">
              <Switch
                label="Strip colours"
                checked={f.stripAnsi}
                disabled={ro}
                onChange={(stripAnsi) => set({ stripAnsi })}
              />
            </Row>
            <Row label="Separate port" hint="Give the server its own port apart from the primary address.">
              <Switch
                label="Separate port"
                checked={f.separate}
                disabled={ro}
                onChange={(separate) => set({ separate })}
              />
            </Row>
            <Row label="Force outgoing IP" hint="Traffic leaves from the server’s own address.">
              <Switch
                label="Force outgoing IP"
                checked={f.outgoing}
                disabled={ro}
                onChange={(outgoing) => set({ outgoing })}
              />
            </Row>
          </div>
          <div className="acard">
            <div className="acard-h">
              <div className="grow">
                <h3>Files</h3>
                <small>What the panel writes into config files, and what owners can’t touch.</small>
              </div>
            </div>
            <Row label="Hidden files" hint="One pattern per line; owners and users can’t see or edit these.">
              <textarea
                className="inp mono"
                aria-label="Hidden files"
                rows={3}
                disabled={ro}
                style={{ width: '100%', height: 'auto', padding: 10, fontSize: 12.5, resize: 'vertical' }}
                value={f.denylist}
                onChange={(e) => set({ denylist: e.target.value })}
              />
            </Row>
            <Row
              label="Features"
              hint="One per line, such as eula or java_version; they turn on panel helpers."
            >
              <textarea
                className="inp mono"
                aria-label="Features"
                rows={3}
                disabled={ro}
                style={{ width: '100%', height: 'auto', padding: 10, fontSize: 12.5, resize: 'vertical' }}
                value={f.features}
                onChange={(e) => set({ features: e.target.value })}
              />
            </Row>
            <div style={{ padding: '0 16px 16px' }}>
              <div className="cbk">
                <div className="cbk-h">
                  <span className="t">config files (JSON)</span>
                </div>
                <textarea
                  className="h0-cfg"
                  aria-label="Config files"
                  spellCheck={false}
                  wrap="off"
                  readOnly={ro}
                  rows={10}
                  placeholder={
                    '[\n  { "file": "server.properties", "parser": "properties",\n    "replace": [{ "match": "server-port", "replace_with": "{{server.allocations.default.port}}" }] }\n]'
                  }
                  value={f.files}
                  onChange={(e) => set({ files: e.target.value })}
                />
              </div>
              {(() => {
                const r = parseConfigFiles(f.files);
                return r.ok ? null : (
                  <span className="hint" style={{ color: 'var(--bad)' }}>
                    {r.error}
                  </span>
                );
              })()}
            </div>
          </div>
          <div className="acard">
            <div className="acard-h">
              <div className="grow">
                <h3>Install script</h3>
                <small>Runs once when a server is created or reinstalled.</small>
              </div>
            </div>
            <Row label="Container image">
              <Input
                aria-label="Install container image"
                mono
                disabled={ro}
                value={f.scriptContainer}
                onChange={(e) => set({ scriptContainer: e.target.value })}
              />
            </Row>
            <Row label="Entrypoint">
              <Input
                aria-label="Install entrypoint"
                mono
                disabled={ro}
                value={f.scriptEntry}
                onChange={(e) => set({ scriptEntry: e.target.value })}
              />
            </Row>
            <div style={{ padding: '0 16px 16px' }}>
              <textarea
                className="inp mono"
                aria-label="Install script"
                rows={14}
                disabled={ro}
                spellCheck={false}
                style={{ width: '100%', height: 'auto', padding: 10, fontSize: 12.5, resize: 'vertical' }}
                value={f.script}
                onChange={(e) => set({ script: e.target.value })}
              />
            </div>
          </div>
        </div>
      </div>
      {changed ? (
        <div className="savebar" role="region" aria-label="Unsaved changes">
          <span className="grow">
            <span className="dot" />
            Unsaved changes · {changed} {changed === 1 ? 'field' : 'fields'}
          </span>
          <Button variant="ghost" onClick={() => setF(saved)} disabled={busy}>
            Discard
          </Button>
          <Button
            variant="primary"
            busy={busy}
            disabled={!f.name.trim() || !parseConfigFiles(f.files).ok}
            onClick={() => void save()}
          >
            Save
          </Button>
        </div>
      ) : null}
    </>
  );
}

export interface EggVar {
  uuid: string;
  name: string;
  description?: string | null;
  env_variable: string;
  default_value?: string | null;
  user_viewable: boolean;
  user_editable: boolean;
  is_secret: boolean;
  rules: string[];
  order?: number;
}

/** POST needs translations, order and `secret`; PATCH takes the same fields, changed only. */
export function variableBody(
  v: {
    name: string;
    description: string;
    env: string;
    def: string;
    rules: string;
    viewable: boolean;
    editable: boolean;
    secret: boolean;
  },
  order: number,
) {
  return {
    name: v.name.trim(),
    name_translations: {},
    description: v.description.trim() || null,
    description_translations: {},
    order,
    env_variable: v.env.trim(),
    default_value: v.def,
    user_viewable: v.viewable,
    user_editable: v.viewable && v.editable,
    secret: v.secret,
    rules: v.rules
      .split(/[|,]/)
      .map((r) => r.trim())
      .filter(Boolean),
  };
}

export function VariableDialog({
  nest,
  id,
  variable,
  open,
  count,
  onOpenChange,
}: {
  nest: string;
  id: string;
  variable: EggVar | null;
  open: boolean;
  count: number;
  onOpenChange: (o: boolean) => void;
}) {
  const qc = useQueryClient();
  const blank = {
    name: '',
    description: '',
    env: '',
    def: '',
    rules: 'required|string',
    viewable: true,
    editable: true,
    secret: false,
  };
  const [v, setV] = useState(blank);
  const [busy, setBusy] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset when the dialog opens for a variable
  useEffect(() => {
    if (!open) return;
    setV(
      variable
        ? {
            name: variable.name,
            description: variable.description ?? '',
            env: variable.env_variable,
            def: variable.is_secret ? '' : (variable.default_value ?? ''),
            rules: variable.rules.join('|'),
            viewable: variable.user_viewable,
            editable: variable.user_editable,
            secret: variable.is_secret,
          }
        : blank,
    );
  }, [open, variable]);
  const envBad = v.env && !/^[A-Z0-9_]+$/.test(v.env) ? 'Capital letters, digits and _ only.' : null;
  const save = async () => {
    setBusy(true);
    try {
      const body = variableBody(v, variable?.order ?? count);
      if (variable) {
        // a secret default is write-only: leave it alone unless something was typed
        const { name_translations: _a, description_translations: _b, order: _c, ...rest } = body;
        const patch = variable.is_secret && !v.def ? { ...rest, default_value: undefined } : rest;
        await unwrap(
          api.PATCH('/api/admin/nests/{nest}/eggs/{egg}/variables/{variable}', {
            params: { path: { nest, egg: id, variable: variable.uuid } },
            body: patch as never,
          } as never),
        );
      } else
        await unwrap(
          api.POST('/api/admin/nests/{nest}/eggs/{egg}/variables', {
            params: { path: { nest, egg: id } },
            body: body as never,
          } as never),
        );
      toast({ title: `${body.name} saved`, tone: 'ok' });
      onOpenChange(false);
      await qc.invalidateQueries({ queryKey: ['admin', 'egg', id, 'variables'] });
    } catch (e) {
      toast({ title: 'Couldn’t save the variable', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const sw = (label: string, hint: string, on: boolean, f: (b: boolean) => void, disabled = false) => (
    <div className="frow" style={{ padding: 0, gridTemplateColumns: 'minmax(0,1fr) auto' }}>
      <div className="fl2">
        <b>{label}</b>
        <small>{hint}</small>
      </div>
      <div className="ctl">
        <Switch label={label} checked={on} disabled={disabled} onChange={f} />
      </div>
    </div>
  );
  return (
    <RichDialog
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      icon={variable ? 'edit' : 'plus'}
      iconTone="neutral"
      title={variable ? `Edit ${variable.name}` : 'New variable'}
      description="Passed to the server as an environment variable; startup commands use it as {{NAME}}."
      footer={
        <>
          <Button variant="outline" size="lg" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="lg"
            busy={busy}
            disabled={!v.name.trim() || !v.env || !!envBad}
            onClick={() => void save()}
          >
            {variable ? 'Save' : 'Create'}
          </Button>
        </>
      }
    >
      <Field label="Name">
        {({ id: fid }) => (
          <Input id={fid} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
        )}
      </Field>
      <Field label="Environment variable" error={envBad ?? undefined}>
        {({ id: fid, describedBy, invalid }) => (
          <Input
            id={fid}
            mono
            aria-describedby={describedBy}
            aria-invalid={invalid}
            value={v.env}
            onChange={(e) => setV({ ...v, env: e.target.value.toUpperCase() })}
            placeholder="SERVER_JARFILE"
          />
        )}
      </Field>
      <Field label="Description" hint="Optional.">
        {({ id: fid }) => (
          <Input
            id={fid}
            value={v.description}
            onChange={(e) => setV({ ...v, description: e.target.value })}
          />
        )}
      </Field>
      <Field
        label="Default value"
        hint={variable?.is_secret ? 'Set · type to replace. Never shown.' : undefined}
      >
        {({ id: fid }) => (
          <Input
            id={fid}
            mono
            type={v.secret ? 'password' : 'text'}
            autoComplete="off"
            value={v.def}
            onChange={(e) => setV({ ...v, def: e.target.value })}
          />
        )}
      </Field>
      <Field label="Rules" hint="Separated by |, like required|string|max:64.">
        {({ id: fid }) => (
          <Input id={fid} mono value={v.rules} onChange={(e) => setV({ ...v, rules: e.target.value })} />
        )}
      </Field>
      {sw('Owners can see it', 'Shown on the server’s Startup settings.', v.viewable, (viewable) =>
        setV({ ...v, viewable }),
      )}
      {sw(
        'Owners can change it',
        'Otherwise only admins can.',
        v.editable && v.viewable,
        (editable) => setV({ ...v, editable }),
        !v.viewable,
      )}
      {sw('Secret', 'Shown masked, like a password.', v.secret, (secret) => setV({ ...v, secret }))}
    </RichDialog>
  );
}
