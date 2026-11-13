import { useMutation } from '@tanstack/react-query';
import { type KeyboardEvent, type ReactNode, useId, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/shadcn/button';
import { Icon, type IconName } from '@/components/ui/Icon';
import { RichDialog } from '@/components/ui/RichDialog';
import { Select } from '@/components/ui/Select';
import {
  capturePreset,
  createPreset,
  findSecrets,
  type Manifest,
  submitPreset,
  type Visibility,
} from '@/lib/marketPresets';
import { cn } from '@/lib/utils';
import { toast, toastError } from '@/stores/toast';
import { softwareName } from '../compat';
import { TargetPicker, useSelectedTarget, useTargets } from '../targets';

export interface PresetMeta {
  name: string;
  summary: string;
  body: string;
  tags: string;
  visibility: Visibility;
  kind: 'preset' | 'bundle';
}

export const tagList = (s: string) =>
  s
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter((t) => /^[a-z0-9-]{2,24}$/.test(t))
    .slice(0, 8);

/** Listing fields shared by "save as preset" and "edit preset". */
export function MetaFields({ meta, set }: { meta: PresetMeta; set: (m: Partial<PresetMeta>) => void }) {
  const ids = { name: useId(), summary: useId(), body: useId(), tags: useId() };
  return (
    <div className="mk-form">
      <label htmlFor={ids.name}>Name</label>
      <input
        id={ids.name}
        className="inp"
        maxLength={64}
        value={meta.name}
        onChange={(e) => set({ name: e.target.value })}
      />
      <label htmlFor={ids.summary}>One-line summary</label>
      <input
        id={ids.summary}
        className="inp"
        maxLength={160}
        value={meta.summary}
        onChange={(e) => set({ summary: e.target.value })}
      />
      <label htmlFor={ids.body}>Description (markdown)</label>
      <textarea
        id={ids.body}
        className="inp"
        rows={4}
        maxLength={20000}
        value={meta.body}
        onChange={(e) => set({ body: e.target.value })}
      />
      <label htmlFor={ids.tags}>Tags, comma separated</label>
      <input
        id={ids.tags}
        className="inp"
        value={meta.tags}
        onChange={(e) => set({ tags: e.target.value })}
        placeholder="survival, economy"
      />
      <span>Who can use it</span>
      <Select
        aria-label="Visibility"
        value={meta.visibility}
        onChange={(v) => set({ visibility: v as Visibility })}
        options={[
          { value: 'private', label: 'Only me' },
          { value: 'unlisted', label: 'Anyone with the link (not listed)' },
          { value: 'public', label: 'Everyone (after a moderator approves it)' },
        ]}
      />
      <span>Kind</span>
      <Select
        aria-label="Kind"
        value={meta.kind}
        onChange={(v) => set({ kind: v as 'preset' | 'bundle' })}
        options={[
          { value: 'preset', label: 'Server preset' },
          { value: 'bundle', label: 'Starter bundle (plugins only, no settings)' },
        ]}
      />
    </div>
  );
}

type Captured = Awaited<ReturnType<typeof capturePreset>>;
type Secret = { path: string; line: number; hint: string };

const MAX_FILES = 20;
const MAX_TAGS = 8;
const TAG_RE = /^[a-z0-9-]{2,24}$/;

/** One row of the step list: number badge (check when done, muted when locked), title, hint, action, controls. */
function StepRow({
  n,
  title,
  hint,
  state,
  action,
  children,
}: {
  n: number;
  title: string;
  hint: string;
  state: 'todo' | 'done' | 'locked';
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className={cn('pc-step', state)} aria-disabled={state === 'locked' ? true : undefined}>
      <span className="pc-badge" aria-hidden="true">
        {state === 'done' ? <Icon name="check" size={14} /> : n}
      </span>
      <div className="pc-step-main">
        <div className="pc-step-hd">
          <div className="pc-step-ti">
            <h3>{title}</h3>
            <p>{hint}</p>
          </div>
          {action}
        </div>
        {children ? <div className="pc-step-body">{children}</div> : null}
      </div>
    </section>
  );
}

/** Text field plus Add button (or Enter) that turns entries into removable chips. Pasting several lines adds them all. */
function ChipInput({
  label,
  addLabel,
  values,
  onChange,
  max,
  placeholder,
  mono,
  normalize = (v) => v.trim(),
  valid = (v) => v.length > 0,
  invalidText,
  disabled,
}: {
  label: string;
  addLabel: string;
  values: string[];
  onChange: (v: string[]) => void;
  max: number;
  placeholder?: string;
  mono?: boolean;
  normalize?: (v: string) => string;
  valid?: (v: string) => boolean;
  invalidText?: string;
  disabled?: boolean;
}) {
  const id = useId();
  const [draft, setDraft] = useState('');
  const [bad, setBad] = useState(false);
  const full = values.length >= max;
  const add = (raw: string) => {
    const parts = raw.split(/[\n,]/).map(normalize).filter(Boolean);
    const next = [...values];
    let rejected = false;
    for (const p of parts) {
      if (!valid(p)) rejected = true;
      else if (!next.includes(p) && next.length < max) next.push(p);
    }
    setBad(rejected);
    if (next.length !== values.length) onChange(next);
    if (!rejected) setDraft('');
  };
  return (
    <div className="pc-chips">
      <label htmlFor={id}>{label}</label>
      <div className="pc-chips-row">
        <input
          id={id}
          className={cn('inp', mono && 'mono')}
          value={draft}
          disabled={disabled || full}
          placeholder={full ? `Limit of ${max} reached` : placeholder}
          aria-invalid={bad || undefined}
          onChange={(e) => {
            setDraft(e.target.value);
            setBad(false);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (draft.trim()) add(draft);
            }
          }}
          onPaste={(e) => {
            const t = e.clipboardData.getData('text');
            if (/[\n,]/.test(t)) {
              e.preventDefault();
              add(t);
            }
          }}
        />
        <Button
          variant="outline"
          aria-label={addLabel}
          disabled={disabled || full || !draft.trim()}
          onClick={() => add(draft)}
        >
          Add
        </Button>
      </div>
      {bad && invalidText ? (
        <p className="cap pc-err" role="alert">
          {invalidText}
        </p>
      ) : null}
      {values.length ? (
        <ul className="pc-chiplist" aria-label={`${label}, ${values.length} of ${max}`}>
          {values.map((v) => (
            <li key={v} className={cn('pc-chip', mono && 'mono')}>
              <span>{v}</span>
              <button
                type="button"
                aria-label={`Remove ${v}`}
                disabled={disabled}
                onClick={() => onChange(values.filter((x) => x !== v))}
              >
                <Icon name="x" size={14} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="cap">
        {values.length} of {max}
      </p>
    </div>
  );
}

/** Full-width segmented control: radiogroup with roving focus and arrow keys. */
function Segmented<T extends string>({
  label,
  value,
  onChange,
  options,
  disabled,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; icon?: IconName }[];
  disabled?: boolean;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const idx = options.findIndex((o) => o.value === value);
  const move = (e: KeyboardEvent, i: number) => {
    const d =
      e.key === 'ArrowRight' || e.key === 'ArrowDown'
        ? 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
          ? -1
          : 0;
    if (!d) return;
    e.preventDefault();
    const n = (i + d + options.length) % options.length;
    onChange((options[n] as { value: T }).value);
    refs.current[n]?.focus();
  };
  return (
    <div className="pc-seg" role="radiogroup" aria-label={label}>
      {options.map((o, i) => (
        <button
          key={o.value}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          tabIndex={o.value === value || (idx < 0 && i === 0) ? 0 : -1}
          disabled={disabled}
          onClick={() => onChange(o.value)}
          onKeyDown={(e) => move(e, i)}
        >
          {o.icon ? <Icon name={o.icon} size={14} /> : null}
          {o.label}
        </button>
      ))}
    </div>
  );
}

const VIS: { value: Visibility; label: string; icon: IconName; badge: string }[] = [
  { value: 'private', label: 'Only me', icon: 'lock', badge: 'Only me' },
  { value: 'unlisted', label: 'Anyone with the link', icon: 'copy', badge: 'Link' },
  { value: 'public', label: 'Everyone (reviewed)', icon: 'globe', badge: 'Everyone' },
];

/** The preset as it will look in the marketplace, on the gradient hero. Updates while typing. */
function PreviewCard({ meta, software }: { meta: PresetMeta; software: string | null }) {
  const vis = VIS.find((v) => v.value === meta.visibility) ?? (VIS[0] as (typeof VIS)[number]);
  const tags = tagList(meta.tags);
  return (
    <div className="pc-hero">
      <article className="pc-card" aria-label="Preview">
        <div className="pc-badges">
          <span className="pc-pill">{meta.kind === 'bundle' ? 'Starter bundle' : 'Server preset'}</span>
          <span className="pc-pill">
            <Icon name={vis.icon} size={14} />
            {vis.badge}
          </span>
        </div>
        <h4 className={cn(!meta.name.trim() && 'ph')}>{meta.name.trim() || 'Untitled preset'}</h4>
        <p className={cn(!meta.summary.trim() && 'ph')}>
          {meta.summary.trim() || 'Your one-line summary shows up here.'}
        </p>
        <div className="pc-card-ft">
          <span className="pc-pill soft">{software ?? 'Software · version'}</span>
          {tags.slice(0, 3).map((t) => (
            <span key={t} className="pc-pill soft">
              {t}
            </span>
          ))}
        </div>
      </article>
    </div>
  );
}

function ContentsCard({ captured }: { captured: Captured | null }) {
  const m = captured?.manifest;
  if (!m)
    return (
      <div className="pc-contents empty">
        <span className="pc-empty-ic" aria-hidden="true">
          <Icon name="box" size={20} />
        </span>
        <p>Read an instance to see what goes in</p>
        <div className="pc-skel" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
      </div>
    );
  const props = Object.keys(m.properties ?? {});
  const files = m.files ?? [];
  const comps = m.components;
  return (
    <div className="pc-contents">
      <h3 className="pc-group-ti">
        Plugins &amp; mods <b>{comps.length}</b>
      </h3>
      {comps.length ? (
        <ul className="pc-list">
          {comps.slice(0, 6).map((c) => (
            <li key={c.id}>{c.title || c.project}</li>
          ))}
          {comps.length > 6 ? <li className="pc-more">+{comps.length - 6} more</li> : null}
        </ul>
      ) : (
        <p className="cap">None from the marketplace.</p>
      )}
      <h3 className="pc-group-ti">
        Settings <b>{props.length}</b>
      </h3>
      {props.length ? (
        <ul className="pc-inline">
          {props.slice(0, 12).map((k) => (
            <li key={k} className="pc-key mono">
              {k}
            </li>
          ))}
          {props.length > 12 ? <li className="pc-more">+{props.length - 12} more</li> : null}
        </ul>
      ) : (
        <p className="cap">No settings.</p>
      )}
      <h3 className="pc-group-ti">
        Files <b>{files.length}</b>
      </h3>
      {files.length ? (
        <ul className="pc-list mono">
          {files.slice(0, 6).map((f) => (
            <li key={f.path}>{f.path}</li>
          ))}
          {files.length > 6 ? <li className="pc-more">+{files.length - 6} more</li> : null}
        </ul>
      ) : (
        <p className="cap">No config files.</p>
      )}
      {captured?.unmatched.length ? (
        <p className="cap pc-unmatched" title={captured.unmatched.map((u) => u.path).join('\n')}>
          Not included: {captured.unmatched.length} file{captured.unmatched.length === 1 ? '' : 's'} that
          didn&apos;t come from the marketplace
        </p>
      ) : null}
    </div>
  );
}

function TipsPanel({ secrets }: { secrets: Secret[] }) {
  if (secrets.length)
    return (
      <div className="pc-tips warn" role="alert">
        <h3>
          <Icon name="shield" size={16} />
          Remove these before saving: they look like passwords or keys
        </h3>
        <ul className="pc-secrets">
          {secrets.map((s) => (
            <li key={`${s.path}:${s.line}`}>
              <span className="mono">
                {s.path}:{s.line}
              </span>{' '}
              {s.hint}
            </li>
          ))}
        </ul>
        <p className="cap">Edit the file on the server (or leave it out), then read the instance again.</p>
      </div>
    );
  return (
    <aside className="pc-tips" aria-label="Before you share">
      <h3>
        <Icon name="shield" size={16} />
        Before you share
      </h3>
      <ul>
        <li>Worlds, player data and files you uploaded yourself are never included.</li>
        <li>Passwords and keys in config files are flagged and must be removed.</li>
        <li>Public presets are checked by a moderator first.</li>
      </ul>
    </aside>
  );
}

/**
 * "Save an instance as a preset" as a dialog (owner: pick-and-do flows are dialogs, not pages). Preset creator:
 * live preview on the left, three steps on the right. Step 1 picks the instance, step 2 reads it through the
 * extension (which redacts and flags anything secret-looking), step 3 is the listing. Opened from the marketplace
 * frame and from an instance's Content tab.
 */
export function SavePresetDialog({
  preferKey,
  onClose,
  onSaved,
}: {
  preferKey?: string | null;
  onClose: () => void;
  onSaved: (slug: string) => void;
}) {
  const { targets } = useTargets();
  const [target, setTarget] = useSelectedTarget(targets, preferKey);
  const [files, setFiles] = useState<string[]>([]);
  const [props, setProps] = useState(true);
  const [meta, setMetaState] = useState<PresetMeta>({
    name: '',
    summary: '',
    body: '',
    tags: '',
    visibility: 'private',
    kind: 'preset',
  });
  const setMeta = (m: Partial<PresetMeta>) => setMetaState((x) => ({ ...x, ...m }));
  const [captured, setCaptured] = useState<Captured | null>(null);
  const ids = { name: useId(), summary: useId(), body: useId(), propsId: useId() };
  const capture = useMutation({
    mutationFn: () =>
      capturePreset(target?.serverId as string, {
        target: target?.instance ?? null,
        name: meta.name.trim() || (target?.instanceName ?? 'My preset'),
        include_files: files.slice(0, MAX_FILES),
        include_properties: props,
      }),
    onSuccess: (r) => {
      setCaptured(r);
      if (!meta.name.trim()) setMeta({ name: r.manifest.name });
    },
    onError: (e) => toastError((e as Error).message),
  });
  const secrets = useMemo<Secret[]>(() => {
    if (!captured) return [];
    const local = findSecrets(captured.manifest.files ?? []);
    return [
      ...captured.secrets,
      ...local
        .filter((l) => !captured.secrets.some((s) => s.path === l.path && s.line === l.line))
        .map((l) => ({ ...l, hint: 'looks like a secret' })),
    ];
  }, [captured]);
  const save = useMutation({
    mutationFn: (manifest: Manifest) =>
      createPreset({
        name: meta.name.trim(),
        summary: meta.summary.trim(),
        body: meta.body,
        tags: tagList(meta.tags),
        kind: meta.kind,
        visibility: meta.visibility,
        version: '1.0.0',
        changelog: 'First version.',
        manifest: { ...manifest, name: meta.name.trim() },
      }),
    onSuccess: async (p) => {
      if (meta.visibility === 'public') {
        await submitPreset(p.id).catch(() => undefined);
        toast('Saved and submitted for review.');
      } else toast('Saved.');
      onSaved(p.slug);
    },
    onError: (e) => toastError((e as Error).message),
  });
  const busy = capture.isPending || save.isPending;
  const m = captured?.manifest;
  const named = !!meta.name.trim() && !!meta.summary.trim();
  const canSave = !!m && !secrets.length && named && !busy;
  const locked = !m;
  const stepNo = !m ? (target ? 2 : 1) : 3;
  const sw = m
    ? `${softwareName(m.software.id)} ${m.software.version}`
    : target?.software
      ? `${softwareName(target.software)} ${target.version ?? ''}`.trim()
      : null;
  return (
    <RichDialog
      title="Create a preset"
      icon="store"
      size="xl"
      bodyClassName="pc-body"
      busy={busy}
      onClose={onClose}
      footerStart={
        <span className="cap" aria-live="polite">
          {secrets.length ? 'Remove the flagged secrets to save' : `Step ${stepNo} of 3`}
        </span>
      }
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!canSave} onClick={() => m && save.mutate(m)}>
            {meta.visibility === 'public' ? 'Save and submit for review' : 'Save'}
          </Button>
        </>
      }
    >
      <div className="pc-left">
        <PreviewCard meta={meta} software={sw} />
      </div>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable region must be keyboard focusable */}
      <div className="pc-contents-wrap" role="region" aria-label="What goes in" tabIndex={0}>
        <ContentsCard captured={captured} />
      </div>
      <div className="pc-steps">
        <StepRow
          n={1}
          title="Pick the instance"
          hint="The server or instance to record as a preset."
          state={target ? 'done' : 'todo'}
        >
          <TargetPicker targets={targets} value={target} onChange={setTarget} label="From" />
        </StepRow>
        <StepRow
          n={2}
          title="Choose what goes in"
          hint="Software, marketplace plugins and mods are always recorded."
          state={m ? 'done' : 'todo'}
          action={
            <Button variant="primary" disabled={!target || busy} onClick={() => capture.mutate()}>
              {capture.isPending ? 'Reading…' : captured ? 'Read again' : 'Read the instance'}
            </Button>
          }
        >
          <label className="pc-toggle" htmlFor={ids.propsId}>
            <span>
              <b>Gameplay settings</b>
              <small>From server.properties. Never ports, RCON or passwords.</small>
            </span>
            <input
              id={ids.propsId}
              type="checkbox"
              checked={props}
              onChange={(e) => setProps(e.target.checked)}
            />
            <i aria-hidden="true" />
          </label>
          <ChipInput
            label="Config files to include"
            addLabel="Add config file"
            values={files}
            onChange={setFiles}
            max={MAX_FILES}
            mono
            placeholder="plugins/Essentials/config.yml"
          />
          <p className="cap">Text files only, 64 KB each. Paste several lines to add them at once.</p>
        </StepRow>
        <StepRow
          n={3}
          title="Describe it"
          hint={locked ? 'Read the instance first.' : 'How it appears in the marketplace.'}
          state={locked ? 'locked' : named ? 'done' : 'todo'}
        >
          <div className="pc-fields" role="group" aria-label="Listing" aria-disabled={locked || undefined}>
            <label htmlFor={ids.name}>Name</label>
            <input
              id={ids.name}
              className="inp"
              maxLength={64}
              disabled={locked}
              value={meta.name}
              onChange={(e) => setMeta({ name: e.target.value })}
            />
            <label htmlFor={ids.summary}>One-line summary</label>
            <input
              id={ids.summary}
              className="inp"
              maxLength={160}
              disabled={locked}
              value={meta.summary}
              onChange={(e) => setMeta({ summary: e.target.value })}
            />
            <span className="pc-lbl">Who can use it</span>
            <Segmented
              label="Who can use it"
              value={meta.visibility}
              onChange={(v) => setMeta({ visibility: v })}
              disabled={locked}
              options={VIS.map((v) => ({ value: v.value, label: v.label, icon: v.icon }))}
            />
            <span className="pc-lbl">Kind</span>
            <Segmented
              label="Kind"
              value={meta.kind}
              onChange={(v) => setMeta({ kind: v })}
              disabled={locked}
              options={[
                { value: 'preset', label: 'Server preset' },
                { value: 'bundle', label: 'Starter bundle' },
              ]}
            />
            <ChipInput
              label="Tags"
              addLabel="Add tag"
              values={tagList(meta.tags)}
              onChange={(v) => setMeta({ tags: v.join(',') })}
              max={MAX_TAGS}
              placeholder="survival, economy"
              normalize={(v) => v.trim().toLowerCase()}
              valid={(v) => TAG_RE.test(v)}
              invalidText="Tags are 2 to 24 lowercase letters, numbers or dashes."
              disabled={locked}
            />
            {locked ? (
              <p className="pc-more-desc pc-sum-locked">Add a longer description</p>
            ) : (
              <details className="pc-more-desc">
                <summary>Add a longer description</summary>
                <label htmlFor={ids.body}>Description (markdown)</label>
                <textarea
                  id={ids.body}
                  className="inp"
                  rows={4}
                  maxLength={20000}
                  value={meta.body}
                  onChange={(e) => setMeta({ body: e.target.value })}
                />
              </details>
            )}
          </div>
        </StepRow>
        <TipsPanel secrets={secrets} />
      </div>
    </RichDialog>
  );
}
