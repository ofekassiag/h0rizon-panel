import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { confirmDialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { Select } from '@/components/ui/Select';
import { Loading, Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import {
  addPresetVersion,
  capturePreset,
  createPreset,
  deletePreset,
  findSecrets,
  getPreset,
  type Manifest,
  myPresets,
  type PresetCard,
  submitPreset,
  updatePreset,
  type Visibility,
} from '@/lib/marketPresets';
import { ago } from '@/lib/time';
import { toast, toastError } from '@/stores/toast';
import { softwareName } from '../compat';
import { TargetPicker, useSelectedTarget, useTargets } from '../targets';
import { presetPath } from './PresetCards';

const STATUS: Record<string, string> = {
  draft: 'Draft',
  pending: 'Waiting for review',
  published: 'Published',
  rejected: 'Rejected',
  removed: 'Removed',
};

/**
 * Creator area (`/market/publish`, MARKETPLACE_PLAN.md §8.6, owner decision D-M3: every user may submit presets):
 * your presets with their status, "Save an instance as a preset" (the extension reads the instance and flags
 * anything that looks like a secret), editing, new versions and submitting for review.
 */
export function PublishPage() {
  const [params, setParams] = useSearchParams();
  const edit = params.get('edit');
  const creating = params.get('new') === '1';
  const mine = useQuery({ queryKey: ['market', 'presets', 'mine'], queryFn: myPresets, retry: false });
  if (edit) return <EditPreset id={edit} onDone={() => setParams({})} />;
  if (creating) return <CapturePreset onDone={() => setParams({})} />;
  return (
    <div className="mk">
      <div className="hdr">
        <div>
          <h2>Your presets</h2>
          <p className="mute">
            Share a server setup. Private presets work for you right away; public ones are checked by a
            moderator first.
          </p>
        </div>
        <button type="button" className="pbtn wh" onClick={() => setParams({ new: '1' })}>
          <Icon name="plus" size={14} /> Save an instance as a preset
        </button>
      </div>
      {mine.isPending ? (
        <Loading>
          <Skeleton h={200} r={14} />
        </Loading>
      ) : mine.error ? (
        <ErrorState error={mine.error} onRetry={() => mine.refetch()} />
      ) : mine.data === null ? (
        <EmptyState>
          Publishing presets needs the marketplace update (extension v0.8) on this panel.
        </EmptyState>
      ) : !mine.data.length ? (
        <EmptyState>You haven't made a preset yet.</EmptyState>
      ) : (
        <div className="lst">
          {mine.data.map((p) => (
            <MyPresetRow key={p.id} p={p} onEdit={() => setParams({ edit: p.id })} />
          ))}
        </div>
      )}
    </div>
  );
}

function MyPresetRow({ p, onEdit }: { p: PresetCard; onEdit: () => void }) {
  const qc = useQueryClient();
  const refresh = () => void qc.invalidateQueries({ queryKey: ['market', 'presets'] });
  const submit = useMutation({
    mutationFn: () => submitPreset(p.id),
    onSuccess: () => {
      toast('Submitted. A moderator reviews it before it is public.');
      refresh();
    },
    onError: (e) => toastError((e as Error).message),
  });
  const del = useMutation({
    mutationFn: () => deletePreset(p.id),
    onSuccess: refresh,
    onError: (e) => toastError((e as Error).message),
  });
  return (
    <div className="lr" style={{ flexWrap: 'wrap' }}>
      <div className="grow" style={{ minWidth: 200 }}>
        <b>
          <Link to={presetPath(p.slug)}>{p.name}</Link>
        </b>
        <small>
          {STATUS[p.status ?? 'draft']} · {p.visibility} · {softwareName(p.software)} {p.version} ·{' '}
          {p.downloads} installs · updated {ago(p.updated_at)}
        </small>
      </div>
      <button type="button" className="pbtn ol" onClick={onEdit}>
        Edit
      </button>
      {p.visibility === 'public' && (p.status === 'draft' || p.status === 'rejected') ? (
        <button type="button" className="pbtn wh" disabled={submit.isPending} onClick={() => submit.mutate()}>
          Submit for review
        </button>
      ) : null}
      <button
        type="button"
        className="pbtn dng"
        onClick={async () => {
          if (
            await confirmDialog({
              title: `Delete ${p.name}?`,
              message: 'It disappears from the marketplace. Servers that use it keep working.',
              confirmLabel: 'Delete',
              danger: true,
            })
          )
            del.mutate();
        }}
      >
        Delete
      </button>
    </div>
  );
}

function MetaFields({
  meta,
  set,
}: {
  meta: {
    name: string;
    summary: string;
    body: string;
    tags: string;
    visibility: Visibility;
    kind: 'preset' | 'bundle';
  };
  set: (m: Partial<typeof meta>) => void;
}) {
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
        rows={6}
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

const tagList = (s: string) =>
  s
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter((t) => /^[a-z0-9-]{2,24}$/.test(t))
    .slice(0, 8);

function CapturePreset({ onDone }: { onDone: () => void }) {
  const nav = useNavigate();
  const { targets } = useTargets();
  const [target, setTarget] = useSelectedTarget(targets);
  const [files, setFiles] = useState('');
  const [props, setProps] = useState(true);
  const [meta, setMetaState] = useState({
    name: '',
    summary: '',
    body: '',
    tags: '',
    visibility: 'private' as Visibility,
    kind: 'preset' as 'preset' | 'bundle',
  });
  const setMeta = (m: Partial<typeof meta>) => setMetaState((x) => ({ ...x, ...m }));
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
    },
    onError: (e) => toastError((e as Error).message),
  });
  const localSecrets = useMemo(
    () => (captured ? findSecrets(captured.manifest.files ?? []) : []),
    [captured],
  );
  const secrets = captured
    ? [
        ...captured.secrets,
        ...localSecrets
          .filter((l) => !captured.secrets.some((s) => s.path === l.path && s.line === l.line))
          .map((l) => ({ ...l, hint: 'looks like a secret' })),
      ]
    : [];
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
      nav(presetPath(p.slug));
    },
    onError: (e) => toastError((e as Error).message),
  });
  return (
    <div className="mk">
      <div className="hdr">
        <div>
          <h2>Save an instance as a preset</h2>
          <p className="mute">
            The preset records the software, the plugins and mods that come from the marketplace, the settings
            you choose and the config files you list. Worlds, player data and files you uploaded yourself are
            not included.
          </p>
        </div>
        <button type="button" className="pbtn ol" onClick={onDone}>
          Back
        </button>
      </div>
      <section className="card mk-form" aria-label="Source">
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
        <div className="hdr" style={{ justifyContent: 'flex-end' }}>
          <button
            type="button"
            className="pbtn wh"
            disabled={!target || capture.isPending}
            onClick={() => capture.mutate()}
          >
            {capture.isPending ? 'Reading…' : captured ? 'Read again' : 'Read the instance'}
          </button>
        </div>
      </section>
      {captured ? (
        <>
          <section className="card" aria-label="What the preset contains">
            <h3>
              {softwareName(captured.manifest.software.id)} {captured.manifest.software.version} ·{' '}
              {captured.manifest.components.length} plugins/mods ·{' '}
              {Object.keys(captured.manifest.properties ?? {}).length} settings ·{' '}
              {captured.manifest.files?.length ?? 0} files
            </h3>
            {captured.unmatched.length ? (
              <p className="cap">
                Not included (not from the marketplace, so others couldn't download them):{' '}
                {captured.unmatched.map((u) => u.path).join(', ')}
              </p>
            ) : null}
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
                  Edit the file on the server (or leave it out above), then read the instance again.
                </p>
              </div>
            ) : null}
          </section>
          <section className="card" aria-label="Listing">
            <MetaFields meta={meta} set={setMeta} />
            <div className="hdr" style={{ justifyContent: 'flex-end', marginTop: 10 }}>
              <button
                type="button"
                className="pbtn wh"
                disabled={!!secrets.length || !meta.name.trim() || !meta.summary.trim() || save.isPending}
                onClick={() => save.mutate(captured.manifest)}
              >
                {meta.visibility === 'public' ? 'Save and submit for review' : 'Save'}
              </button>
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}

function EditPreset({ id, onDone }: { id: string; onDone: () => void }) {
  const qc = useQueryClient();
  const mine = useQuery({ queryKey: ['market', 'presets', 'mine'], queryFn: myPresets, retry: false });
  const card = mine.data?.find((p) => p.id === id);
  const detail = useQuery({
    queryKey: ['market', 'preset', card?.slug],
    queryFn: () => getPreset(card?.slug as string),
    enabled: !!card,
  });
  const [meta, setMetaState] = useState<null | {
    name: string;
    summary: string;
    body: string;
    tags: string;
    visibility: Visibility;
    kind: 'preset' | 'bundle';
  }>(null);
  const [version, setVersion] = useState('');
  const [changelog, setChangelog] = useState('');
  const vId = useId();
  const cId = useId();
  const d = detail.data;
  const m =
    meta ??
    (d
      ? {
          name: d.name,
          summary: d.summary,
          body: d.body,
          tags: d.tags.join(', '),
          visibility: d.visibility,
          kind: d.kind,
        }
      : null);
  const saveMeta = useMutation({
    mutationFn: () =>
      updatePreset(id, {
        name: m?.name,
        summary: m?.summary,
        body: m?.body,
        tags: tagList(m?.tags ?? ''),
        visibility: m?.visibility,
      }),
    onSuccess: () => {
      toast('Saved.');
      void qc.invalidateQueries({ queryKey: ['market', 'preset'] });
    },
    onError: (e) => toastError((e as Error).message),
  });
  const newVersion = useMutation({
    mutationFn: () =>
      addPresetVersion(id, {
        version: version.trim(),
        changelog,
        manifest: { ...(d?.manifest as Manifest), version: version.trim() },
      }),
    onSuccess: () => {
      toast('New version saved.');
      setVersion('');
      setChangelog('');
      void qc.invalidateQueries({ queryKey: ['market', 'preset'] });
    },
    onError: (e) => toastError((e as Error).message),
  });
  if (mine.isPending || detail.isPending)
    return (
      <Loading>
        <Skeleton h={300} r={14} />
      </Loading>
    );
  if (!card || !d || !m) return <EmptyState>That preset isn't yours or doesn't exist.</EmptyState>;
  return (
    <div className="mk">
      <div className="hdr">
        <div>
          <h2>Edit {d.name}</h2>
          <p className="mute">
            {STATUS[d.status]} · version {d.current_version}
            {d.reject_reason ? ` · rejected: ${d.reject_reason}` : ''}
          </p>
        </div>
        <button type="button" className="pbtn ol" onClick={onDone}>
          Back
        </button>
      </div>
      <section className="card" aria-label="Listing">
        <MetaFields meta={m} set={(x) => setMetaState({ ...m, ...x })} />
        <div className="hdr" style={{ justifyContent: 'flex-end', marginTop: 10 }}>
          <button
            type="button"
            className="pbtn wh"
            disabled={saveMeta.isPending}
            onClick={() => saveMeta.mutate()}
          >
            Save listing
          </button>
        </div>
      </section>
      <section className="card mk-form" aria-label="New version">
        <h3>Publish a new version</h3>
        <p className="cap">
          It uses the preset's current contents. To change what's inside, save the instance as a preset again.
          Servers using the preset see "Update available" and choose themselves; their own changes are kept.
        </p>
        <label htmlFor={vId}>Version</label>
        <input
          id={vId}
          className="inp"
          value={version}
          onChange={(e) => setVersion(e.target.value)}
          placeholder="1.1.0"
        />
        <label htmlFor={cId}>What changed</label>
        <textarea
          id={cId}
          className="inp"
          rows={3}
          value={changelog}
          onChange={(e) => setChangelog(e.target.value)}
        />
        <div className="hdr" style={{ justifyContent: 'flex-end' }}>
          <button
            type="button"
            className="pbtn wh"
            disabled={!/^[0-9][0-9A-Za-z.+-]{0,31}$/.test(version.trim()) || newVersion.isPending}
            onClick={() => newVersion.mutate()}
          >
            Publish version
          </button>
        </div>
      </section>
    </div>
  );
}
