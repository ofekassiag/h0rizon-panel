import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Button } from '@/components/shadcn/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/shadcn/dialog';
import { confirmDialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { Loading, Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import {
  addPresetVersion,
  deletePreset,
  getPreset,
  type Manifest,
  myPresets,
  type PresetCard,
  submitPreset,
  updatePreset,
} from '@/lib/marketPresets';
import { ago } from '@/lib/time';
import { toast, toastError } from '@/stores/toast';
import { softwareName } from '../compat';
import { presetPath } from './PresetCards';
import { MetaFields, type PresetMeta, SavePresetDialog, tagList } from './SavePresetDialog';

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
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const edit = params.get('edit');
  const creating = params.get('new') === '1';
  const mine = useQuery({ queryKey: ['market', 'presets', 'mine'], queryFn: myPresets, retry: false });
  return (
    <div className="mk">
      {edit ? <EditPreset id={edit} onDone={() => setParams({})} /> : null}
      {creating ? (
        <SavePresetDialog
          onClose={() => setParams({})}
          onSaved={(slug) => {
            setParams({});
            nav(presetPath(slug));
          }}
        />
      ) : null}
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

function EditPreset({ id, onDone }: { id: string; onDone: () => void }) {
  const qc = useQueryClient();
  const mine = useQuery({ queryKey: ['market', 'presets', 'mine'], queryFn: myPresets, retry: false });
  const card = mine.data?.find((p) => p.id === id);
  const detail = useQuery({
    queryKey: ['market', 'preset', card?.slug],
    queryFn: () => getPreset(card?.slug as string),
    enabled: !!card,
  });
  const [meta, setMetaState] = useState<null | PresetMeta>(null);
  const [tab, setTab] = useState<'listing' | 'version'>('listing');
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
  const wait = mine.isPending || detail.isPending;
  return (
    <Dialog open onOpenChange={(o) => !o && onDone()}>
      <DialogContent className="mk-review mk-save">
        {wait ? (
          <>
            <DialogTitle>Edit preset</DialogTitle>
            <Loading>
              <Skeleton h={200} r={14} />
            </Loading>
          </>
        ) : !card || !d || !m ? (
          <>
            <DialogTitle>Edit preset</DialogTitle>
            <EmptyState>That preset isn't yours or doesn't exist.</EmptyState>
          </>
        ) : (
          <>
            <DialogTitle>Edit {d.name}</DialogTitle>
            <DialogDescription>
              {STATUS[d.status]} · version {d.current_version}
              {d.reject_reason ? ` · rejected: ${d.reject_reason}` : ''}
            </DialogDescription>
            <div className="seg" role="group" aria-label="Section">
              <button
                type="button"
                className={tab === 'listing' ? 'on' : undefined}
                aria-pressed={tab === 'listing'}
                onClick={() => setTab('listing')}
              >
                Listing
              </button>
              <button
                type="button"
                className={tab === 'version' ? 'on' : undefined}
                aria-pressed={tab === 'version'}
                onClick={() => setTab('version')}
              >
                New version
              </button>
            </div>
            {tab === 'listing' ? (
              <MetaFields meta={m} set={(x) => setMetaState({ ...m, ...x })} />
            ) : (
              <div className="mk-form">
                <p className="cap">
                  It uses the preset's current contents. To change what's inside, save the instance as a
                  preset again. Servers using the preset see "Update available" and choose themselves; their
                  own changes are kept.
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
              </div>
            )}
            <DialogFooter>
              <Button onClick={onDone}>Close</Button>
              {tab === 'listing' ? (
                <Button variant="primary" disabled={saveMeta.isPending} onClick={() => saveMeta.mutate()}>
                  Save listing
                </Button>
              ) : (
                <Button
                  variant="primary"
                  disabled={!/^[0-9][0-9A-Za-z.+-]{0,31}$/.test(version.trim()) || newVersion.isPending}
                  onClick={() => newVersion.mutate()}
                >
                  Publish version
                </Button>
              )}
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
