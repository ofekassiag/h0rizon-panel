import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { confirmDialog, promptDialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { Select } from '@/components/ui/Select';
import { Loading, Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { planInstall } from '@/lib/marketEngine';
import {
  type Collection,
  compareManifests,
  deleteCollection,
  followCollection,
  getCollection,
  getPreset,
  getPublisher,
  listCollections,
  listPresets,
  saveCollection,
} from '@/lib/marketPresets';
import { toast, toastError } from '@/stores/toast';
import { itemPath, ListingIcon, PROVIDER_NAME, setParam } from '../components';
import { reviewPlan } from '../engineUi';
import { PresetCardView, presetPath } from '../presets/PresetCards';
import { SafeMarkdown } from '../SafeMarkdown';
import { TargetPicker, useSelectedTarget, useTargets } from '../targets';
import { ReportButton } from './Reviews';

/** Two presets side by side (§13 #10): software, memory, components and settings; differences highlighted. */
export function ComparePage() {
  const [params, setParams] = useSearchParams();
  const a = params.get('a') ?? '';
  const b = params.get('b') ?? '';
  const pa = useQuery({
    queryKey: ['market', 'preset', a],
    queryFn: () => getPreset(a),
    enabled: !!a,
    retry: false,
  });
  const pb = useQuery({
    queryKey: ['market', 'preset', b],
    queryFn: () => getPreset(b),
    enabled: !!b,
    retry: false,
  });
  const options = useQuery({
    queryKey: ['market', 'presets', 'compare-options'],
    queryFn: () => listPresets({ sort: 'popular' }),
    retry: false,
  });
  const list = options.data?.presets ?? [];
  const pick = (k: 'a' | 'b', v: string) => setParams(setParam(k, v || null), { replace: true });
  const c = pa.data && pb.data ? compareManifests(pa.data.manifest, pb.data.manifest) : null;
  const diff = (x: unknown, y: unknown) => (String(x) !== String(y) ? 'mk-diffcell' : undefined);
  return (
    <div className="mk">
      <div className="hdr">
        <div>
          <h2>Compare presets</h2>
          <p className="mute">Differences are highlighted.</p>
        </div>
      </div>
      {options.data === null ? (
        <EmptyState>Presets need the marketplace update (extension v0.8).</EmptyState>
      ) : null}
      <div className="cols">
        {(['a', 'b'] as const).map((k) => (
          <div key={k} className="mk-form">
            <span>{k === 'a' ? 'First' : 'Second'} preset</span>
            <Select
              aria-label={k === 'a' ? 'First preset' : 'Second preset'}
              value={k === 'a' ? a : b}
              onChange={(v) => pick(k, v)}
              placeholder="Choose…"
              options={list.map((p) => ({ value: p.slug, label: p.name }))}
            />
          </div>
        ))}
      </div>
      {pa.isLoading || pb.isLoading ? (
        <Loading>
          <Skeleton h={200} r={14} />
        </Loading>
      ) : c && pa.data && pb.data ? (
        <div className="card" style={{ overflowX: 'auto' }}>
          <table className="mk-compare">
            <thead>
              <tr>
                <th scope="col">
                  <span className="sr">What</span>
                </th>
                <th scope="col">
                  <Link to={presetPath(pa.data.slug)}>{pa.data.name}</Link>
                </th>
                <th scope="col">
                  <Link to={presetPath(pb.data.slug)}>{pb.data.name}</Link>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr className={diff(c.software[0], c.software[1])}>
                <th scope="row">Software</th>
                <td>{c.software[0]}</td>
                <td>{c.software[1]}</td>
              </tr>
              <tr className={diff(c.memory[0], c.memory[1])}>
                <th scope="row">Memory</th>
                <td>{c.memory[0] ? `${(c.memory[0] / 1024).toFixed(1)} GB` : '–'}</td>
                <td>{c.memory[1] ? `${(c.memory[1] / 1024).toFixed(1)} GB` : '–'}</td>
              </tr>
              <tr>
                <th scope="row">Rating</th>
                <td>{pa.data.rating.avg?.toFixed(1) ?? '–'}</td>
                <td>{pb.data.rating.avg?.toFixed(1) ?? '–'}</td>
              </tr>
              {c.components.map((r) => (
                <tr key={r.key} className={!r.a || !r.b ? 'mk-diffcell' : undefined}>
                  <th scope="row">{r.title}</th>
                  <td>{r.a ? (r.a.required ? 'Included' : 'Optional') : '—'}</td>
                  <td>{r.b ? (r.b.required ? 'Included' : 'Optional') : '—'}</td>
                </tr>
              ))}
              {c.properties.map((r) => (
                <tr key={r.key} className={diff(r.a, r.b)}>
                  <th scope="row" className="mono">
                    {r.key}
                  </th>
                  <td>{r.a ?? '—'}</td>
                  <td>{r.b ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState>Pick two presets.</EmptyState>
      )}
    </div>
  );
}

/** A local publisher (preset creator) and their presets. */
export function PublisherPage() {
  const { uuid = '' } = useParams();
  const q = useQuery({
    queryKey: ['market', 'publisher', uuid],
    queryFn: () => getPublisher(uuid),
    retry: false,
  });
  if (q.isPending)
    return (
      <Loading>
        <Skeleton h={300} r={14} />
      </Loading>
    );
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data)
    return <EmptyState>Publisher profiles need the marketplace update (extension v0.9).</EmptyState>;
  const { publisher, presets } = q.data;
  return (
    <div className="mk">
      <div className="hdr">
        <div>
          <h2>
            {publisher.name}{' '}
            {publisher.verified ? <span className="mk-compat compatible">Verified publisher</span> : null}
          </h2>
          <p className="mute">
            {presets.length} presets · joined {new Date(publisher.joined).toLocaleDateString()}
          </p>
        </div>
        <ReportButton kind="publisher" target={publisher.uuid} />
      </div>
      {publisher.bio ? (
        <div className="card">
          <SafeMarkdown text={publisher.bio} format="text" />
        </div>
      ) : null}
      {presets.length ? (
        <div className="mk-grid">
          {presets.map((p) => (
            <PresetCardView key={p.id} p={p} />
          ))}
        </div>
      ) : (
        <EmptyState>No public presets yet.</EmptyState>
      )}
    </div>
  );
}

/** Collections (§13 #12): your lists and public ones. */
export function CollectionsPage() {
  const qc = useQueryClient();
  const [scope, setScope] = useState<'mine' | 'public'>('public');
  const q = useQuery({
    queryKey: ['market', 'collections', scope],
    queryFn: () => listCollections(scope),
    retry: false,
  });
  const create = useMutation({
    mutationFn: (name: string) => saveCollection(null, { name, description: '', public: false, items: [] }),
    onSuccess: () => {
      toast('Collection created. Add items from any item page.');
      setScope('mine');
      void qc.invalidateQueries({ queryKey: ['market', 'collections'] });
    },
    onError: (e) => toastError((e as Error).message),
  });
  return (
    <div className="mk">
      <div className="hdr">
        <div>
          <h2>Collections</h2>
          <p className="mute">
            Lists of plugins and mods people put together. Install everything that fits in one go.
          </p>
        </div>
        <button
          type="button"
          className="pbtn wh"
          onClick={async () => {
            const name = await promptDialog({
              title: 'New collection',
              input: {
                label: 'Name',
                value: '',
                validate: (v) => (v.trim().length >= 2 ? null : 'At least 2 characters'),
              },
              confirmLabel: 'Create',
            });
            if (name) create.mutate(name.trim());
          }}
        >
          <Icon name="plus" size={14} /> New collection
        </button>
      </div>
      <div className="seg" role="group" aria-label="Show">
        {(['public', 'mine'] as const).map((s) => (
          <button
            key={s}
            type="button"
            className={scope === s ? 'on' : undefined}
            aria-pressed={scope === s}
            onClick={() => setScope(s)}
          >
            {s === 'public' ? 'Public' : 'Yours'}
          </button>
        ))}
      </div>
      {q.isPending ? (
        <Loading>
          <Skeleton h={200} r={14} />
        </Loading>
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : q.data === null ? (
        <EmptyState>Collections need the marketplace update (extension v0.9).</EmptyState>
      ) : !q.data.length ? (
        <EmptyState>
          {scope === 'mine' ? "You haven't made a collection yet." : 'No public collections yet.'}
        </EmptyState>
      ) : (
        <div className="mk-grid">
          {q.data.map((c) => (
            <Link key={c.id} to={`/market/collections/${encodeURIComponent(c.id)}`} className="mk-card card">
              <b className="mk-title">{c.name}</b>
              <small className="mute">
                by {c.owner_name} · {c.items_count} items · {c.followers} followers
                {c.public ? '' : ' · private'}
              </small>
              <p className="mk-desc">{c.description}</p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export function CollectionPage() {
  const { cid: id = '' } = useParams();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['market', 'collection', id],
    queryFn: () => getCollection(id),
    retry: false,
  });
  const [editing, setEditing] = useState<Collection | null>(null);
  const nameId = useId();
  const descId = useId();
  const save = useMutation({
    mutationFn: (c: Collection) =>
      saveCollection(c.id, {
        name: c.name,
        description: c.description,
        public: c.public,
        items: (c.items ?? []).map((i) => ({
          provider: i.provider,
          project_id: i.project_id,
          category: i.category,
          note: i.note,
        })),
      }),
    onSuccess: () => {
      setEditing(null);
      void qc.invalidateQueries({ queryKey: ['market', 'collection', id] });
    },
    onError: (e) => toastError((e as Error).message),
  });
  const follow = useMutation({
    mutationFn: (on: boolean) => followCollection(id, on),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['market', 'collection', id] }),
    onError: (e) => toastError((e as Error).message),
  });
  if (q.isPending)
    return (
      <Loading>
        <Skeleton h={300} r={14} />
      </Loading>
    );
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data) return <EmptyState>This collection doesn't exist or is private.</EmptyState>;
  const c = editing ?? q.data;
  return (
    <div className="mk">
      <div className="hdr">
        <div>
          {editing ? (
            <div className="mk-form">
              <label htmlFor={nameId}>Name</label>
              <input
                id={nameId}
                className="inp"
                value={c.name}
                maxLength={64}
                onChange={(e) => setEditing({ ...c, name: e.target.value })}
              />
              <label htmlFor={descId}>Description</label>
              <textarea
                id={descId}
                className="inp"
                rows={2}
                value={c.description}
                maxLength={500}
                onChange={(e) => setEditing({ ...c, description: e.target.value })}
              />
              <label className="mk-check">
                <input
                  type="checkbox"
                  checked={c.public}
                  onChange={(e) => setEditing({ ...c, public: e.target.checked })}
                />
                <span>Public (listed for everyone)</span>
              </label>
            </div>
          ) : (
            <>
              <h2>{c.name}</h2>
              <p className="mute">
                by {c.owner_name} · {c.items?.length ?? 0} items · {c.followers} followers
              </p>
              {c.description ? <p>{c.description}</p> : null}
            </>
          )}
        </div>
        {q.data.mine ? (
          editing ? (
            <>
              <button type="button" className="pbtn ol" onClick={() => setEditing(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="pbtn wh"
                disabled={save.isPending}
                onClick={() => save.mutate(c)}
              >
                Save
              </button>
            </>
          ) : (
            <>
              <button type="button" className="pbtn ol" onClick={() => setEditing(q.data)}>
                Edit
              </button>
              <button
                type="button"
                className="pbtn dng"
                onClick={async () => {
                  if (
                    await confirmDialog({ title: `Delete ${c.name}?`, confirmLabel: 'Delete', danger: true })
                  ) {
                    await deleteCollection(id).catch((e) => toastError((e as Error).message));
                    history.back();
                  }
                }}
              >
                Delete
              </button>
            </>
          )
        ) : (
          <button
            type="button"
            className="pbtn ol"
            aria-pressed={!!q.data.following}
            onClick={() => follow.mutate(!q.data?.following)}
          >
            <Icon name="star" size={14} /> {q.data.following ? 'Following' : 'Follow'}
          </button>
        )}
      </div>
      {c.items?.length ? (
        <div className="lst">
          {c.items.map((i) => (
            <div key={`${i.provider}:${i.project_id}`} className="lr">
              <ListingIcon url={i.icon_url} size={32} />
              <div className="grow" style={{ minWidth: 0 }}>
                <b>
                  <Link to={itemPath(i.provider as never, i.project_id, i.category)}>
                    {i.title || i.project_id}
                  </Link>
                </b>
                <small>
                  {i.category} · {PROVIDER_NAME[i.provider as keyof typeof PROVIDER_NAME] ?? i.provider}
                  {i.note ? ` · ${i.note}` : ''}
                </small>
              </div>
              {editing ? (
                <button
                  type="button"
                  className="pbtn dng"
                  onClick={() => setEditing({ ...c, items: (c.items ?? []).filter((x) => x !== i) })}
                >
                  Remove
                </button>
              ) : null}
            </div>
          ))}
        </div>
      ) : (
        <EmptyState>Empty. Use "Add to collection" on any item page.</EmptyState>
      )}
      {c.items?.length && !editing ? <InstallAll items={c.items} /> : null}
    </div>
  );
}

/**
 * "Install all that fit" (§13 #12): one plan for every collection item; the engine resolves versions for the
 * target and lists what doesn't fit as conflicts, so nothing incompatible is installed silently.
 */
function InstallAll({ items }: { items: NonNullable<Collection['items']> }) {
  const { targets } = useTargets();
  const [target, setTarget] = useSelectedTarget(targets);
  const [busy, setBusy] = useState(false);
  const usable = items.filter((i) => ['plugin', 'mod', 'datapack', 'resourcepack'].includes(i.category));
  const go = async () => {
    if (!target) return;
    setBusy(true);
    try {
      const plan = await planInstall(
        target.serverId,
        target.instance,
        usable.map((i) => ({
          category: i.category,
          provider: i.provider as never,
          project_id: i.project_id,
        })),
      );
      if (!plan)
        return void toastError(
          'Installing a whole collection needs the marketplace update (extension v0.7).',
        );
      const job = await reviewPlan({
        server: target.serverId,
        plan,
        title: `Install ${usable.length} items`,
        confirmName: target.instanceName ?? target.serverName,
        allowOnRestart: true,
      });
      if (job) toast('Started. Progress shows in the corner.');
    } catch (e) {
      toastError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  if (!usable.length) return null;
  return (
    <section className="card mk-install" aria-label="Install all">
      <h3>Install all that fit</h3>
      <TargetPicker targets={targets} value={target} onChange={setTarget} />
      <button type="button" className="pbtn wh" disabled={!target || busy} onClick={() => void go()}>
        {busy ? 'Checking…' : `Check and install ${usable.length} items`}
      </button>
    </section>
  );
}
