import { useMutation } from '@tanstack/react-query';
import { useId, useMemo, useState } from 'react';
import { Button } from '@/components/shadcn/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/shadcn/dialog';
import { Select } from '@/components/ui/Select';
import {
  capturePreset,
  createPreset,
  findSecrets,
  type Manifest,
  submitPreset,
  type Visibility,
} from '@/lib/marketPresets';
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

/**
 * "Save an instance as a preset" as a dialog (owner: pick-and-do flows are dialogs, not pages). Step 1 reads the
 * instance through the extension, which redacts and flags anything secret-looking; step 2 is the listing. Opened
 * from the marketplace frame and from an instance's Content tab.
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
  const [step, setStep] = useState<'source' | 'listing'>('source');
  const [files, setFiles] = useState('');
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
  const [captured, setCaptured] = useState<Awaited<ReturnType<typeof capturePreset>> | null>(null);
  const filesId = useId();
  const capture = useMutation({
    mutationFn: () =>
      capturePreset(target?.serverId as string, {
        target: target?.instance ?? null,
        name: meta.name.trim() || (target?.instanceName ?? 'My preset'),
        include_files: files
          .split('\n')
          .map((f) => f.trim())
          .filter(Boolean)
          .slice(0, 20),
        include_properties: props,
      }),
    onSuccess: (r) => {
      setCaptured(r);
      if (!meta.name.trim()) setMeta({ name: r.manifest.name });
      setStep('listing');
    },
    onError: (e) => toastError((e as Error).message),
  });
  const secrets = useMemo(() => {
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
  const canSave = !!m && !secrets.length && !!meta.name.trim() && !!meta.summary.trim() && !busy;
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="mk-review mk-save">
        <DialogTitle>Save as a preset</DialogTitle>
        <DialogDescription>
          Records the software, the marketplace plugins and mods, the settings you choose and the config files
          you list. Worlds, player data and files you uploaded yourself are not included.
        </DialogDescription>
        <div className="seg" role="group" aria-label="Step">
          <button
            type="button"
            className={step === 'source' ? 'on' : undefined}
            aria-pressed={step === 'source'}
            onClick={() => setStep('source')}
          >
            Instance
          </button>
          <button
            type="button"
            className={step === 'listing' ? 'on' : undefined}
            aria-pressed={step === 'listing'}
            disabled={!captured}
            onClick={() => setStep('listing')}
          >
            Listing
          </button>
        </div>
        {step === 'source' ? (
          <div className="mk-form">
            <TargetPicker targets={targets} value={target} onChange={setTarget} label="From" />
            <label className="mk-check">
              <input type="checkbox" checked={props} onChange={(e) => setProps(e.target.checked)} />
              <span>Include gameplay settings from server.properties (never ports, RCON or passwords)</span>
            </label>
            <label htmlFor={filesId}>
              Config files to include, one per line (text files, at most 20, 64 KB each)
            </label>
            <textarea
              id={filesId}
              className="inp mono"
              rows={4}
              value={files}
              onChange={(e) => setFiles(e.target.value)}
              placeholder={'plugins/Essentials/config.yml\nbukkit.yml'}
            />
          </div>
        ) : m ? (
          <>
            <p className="cap">
              {softwareName(m.software.id)} {m.software.version} · {m.components.length} plugins/mods ·{' '}
              {Object.keys(m.properties ?? {}).length} settings · {m.files?.length ?? 0} files
              {captured?.unmatched.length
                ? `. Not included (not from the marketplace): ${captured.unmatched.map((u) => u.path).join(', ')}`
                : ''}
            </p>
            {secrets.length ? (
              <div className="mk-confirm" role="alert">
                <b>Remove these before saving: they look like passwords or keys.</b>
                <ul className="mk-plan-list">
                  {secrets.map((s) => (
                    <li key={`${s.path}:${s.line}`}>
                      <span className="mono">
                        {s.path}:{s.line}
                      </span>{' '}
                      {s.hint}
                    </li>
                  ))}
                </ul>
                <p className="cap">
                  Edit the file on the server (or leave it out), then go back and read the instance again.
                </p>
              </div>
            ) : null}
            <MetaFields meta={meta} set={setMeta} />
          </>
        ) : null}
        <DialogFooter>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          {step === 'source' ? (
            <Button variant="primary" disabled={!target || busy} onClick={() => capture.mutate()}>
              {capture.isPending ? 'Reading…' : captured ? 'Read again' : 'Read the instance'}
            </Button>
          ) : (
            <Button variant="primary" disabled={!canSave} onClick={() => m && save.mutate(m)}>
              {meta.visibility === 'public' ? 'Save and submit for review' : 'Save'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
