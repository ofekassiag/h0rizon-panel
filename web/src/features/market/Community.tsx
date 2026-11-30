// Community pieces of the marketplace (extension v0.9 routes, docs/marketplace-api-presets-community.md):
// the item page's Alternatives panel, Add to collection, and the Report dialog used for listings, presets and
// creators. Reports land in Admin → Marketplace → Moderation (its Reports tab lists every open report).

import type { ProviderId } from '@h0/core/market';
import type { CategoryId, Listing } from '@h0/core/marketCatalog';
import { compactNumber, httpsOnly, searchCatalog } from '@h0/core/marketCatalog';
import { hueOf } from '@h0/core/marketCompat';
import {
  type Collection,
  getCollection,
  listCollections,
  PresetError,
  type ReportReason,
  report,
  saveCollection,
} from '@h0/core/marketPresets';
import { Button, EmptyState, Field, Icon, Input, RichDialog, Select, Skeleton, toast } from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { itemRouteId } from './Fused';

const REASONS: { value: ReportReason; label: string }[] = [
  { value: 'broken', label: 'It doesn’t work' },
  { value: 'malware', label: 'It looks harmful' },
  { value: 'spam', label: 'Spam or a copy' },
  { value: 'inappropriate', label: 'Not OK for this place' },
  { value: 'copyright', label: 'Someone else’s work' },
  { value: 'other', label: 'Something else' },
];

const errMsg = (e: unknown) =>
  e instanceof PresetError && e.status === 429
    ? 'You did that a moment ago. Try again in a minute.'
    : (e as Error).message;

export type ReportTarget = {
  kind: 'listing' | 'preset' | 'publisher';
  ref: string;
  /** What people see: "Warp Master", "the creator Alex" */
  name: string;
};

/** Report something to the moderators: a reason and a few words. */
export function ReportDialog({ target, onClose }: { target: ReportTarget | null; onClose: () => void }) {
  const [reason, setReason] = useState<ReportReason>('broken');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const needText = reason === 'other' && !body.trim();
  const send = async () => {
    if (!target) return;
    setBusy(true);
    setError('');
    try {
      const r = await report({ target_kind: target.kind, target_ref: target.ref, reason, body: body.trim() });
      if (r === null) setError('Reports need the marketplace update on this panel.');
      else {
        toast({ title: 'Thanks, the moderators will take a look', tone: 'ok' });
        setBody('');
        onClose();
      }
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <RichDialog
      open={!!target}
      onOpenChange={(o) => !o && onClose()}
      title={`Report ${target?.name ?? ''}`}
      description="Only the panel's moderators see this. They check every report."
      icon="shield"
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" busy={busy} disabled={needText} onClick={send}>
            Send report
          </Button>
        </>
      }
    >
      <Field label="What's wrong?">
        {({ id }) => (
          <Select id={id} value={reason} onChange={(v) => setReason(v as ReportReason)} options={REASONS} />
        )}
      </Field>
      <Field
        label={reason === 'other' ? 'Tell us more' : 'Tell us more (optional)'}
        error={error || undefined}
        aside={<small className="mute">{body.length} / 2000</small>}
      >
        {({ id, describedBy }) => (
          <textarea
            id={id}
            aria-describedby={describedBy}
            className="inp"
            rows={4}
            maxLength={2000}
            value={body}
            placeholder="What happened, and where?"
            onChange={(e) => setBody(e.target.value)}
          />
        )}
      </Field>
    </RichDialog>
  );
}

/** The Alternatives tab: other popular projects of the same kind that share this one's main tag. */
export function AlternativesPanel({
  provider,
  project,
  category,
  tags,
}: {
  provider: ProviderId;
  project: string;
  category: CategoryId;
  tags: string[];
}) {
  const tag = tags[0] ?? '';
  // ATLauncher publishes no download counts
  const noCounts = provider === 'atlauncher';
  const q = useQuery({
    queryKey: ['market', 'alternatives', provider, category, tag],
    queryFn: ({ signal }) => searchCatalog(provider, { category, q: tag, sort: 'downloads' }, signal),
    retry: false,
    staleTime: 10 * 60_000,
  });
  if (q.isPending) return <Skeleton w="100%" h={200} />;
  const hits = ((q.data?.hits ?? []) as Listing[])
    .filter((h) => h.project_id !== project && h.slug !== project)
    .slice(0, 8);
  if (!hits.length)
    return (
      <EmptyState icon="store" title="No alternatives found">
        {q.isError ? (q.error as Error).message : 'Nothing else like this one turned up.'}
      </EmptyState>
    );
  return (
    <div className="acard atb" style={{ ['--cols' as string]: 'minmax(0,1fr) 100px' }}>
      <div className="r h">
        <span>{tag ? `Also tagged “${tag}”` : 'Popular alternatives'}</span>
        <span className="x">Downloads</span>
      </div>
      {hits.map((h) => {
        const icon = httpsOnly(h.icon_url);
        return (
          <div className="r" key={h.project_id}>
            <span className="it">
              <span
                className="ptile h0-sm"
                style={{ background: `hsl(${hueOf(h.title)} 55% 45%/.35)` }}
                aria-hidden="true"
              >
                {icon ? <img src={icon} alt="" width={24} height={24} /> : <Icon name="plug" size={16} />}
              </span>
              <span style={{ minWidth: 0 }}>
                <Link
                  className="lnk"
                  to="/market/$provider/$id"
                  params={{ provider, id: itemRouteId(provider, h.project_id, h.slug) }}
                  search={{ category } as never}
                >
                  <b>{h.title}</b>
                </Link>
                <small className="mute h0-1l">{h.description}</small>
              </span>
            </span>
            <span className="x mute">{noCounts ? '–' : compactNumber(h.downloads)}</span>
          </div>
        );
      })}
    </div>
  );
}

export type CollectionItem = {
  provider: string;
  project_id: string;
  category: CategoryId;
  title: string;
};

/** Add to collection: pick one of your collections, or start a new one with this item in it. */
export function AddToCollectionDialog({
  item,
  onClose,
}: {
  item: CollectionItem | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const mine = useQuery({
    queryKey: ['market', 'collections', 'mine'],
    queryFn: () => listCollections('mine'),
    enabled: !!item,
    retry: false,
  });
  const [pick, setPick] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const list: Collection[] = mine.data ?? [];
  const choice = pick || list[0]?.id || 'new';
  const add = async () => {
    if (!item) return;
    setBusy(true);
    setError('');
    const entry = { provider: item.provider, project_id: item.project_id, category: item.category };
    try {
      if (choice === 'new') {
        await saveCollection(null, { name: name.trim(), description: '', public: false, items: [entry] });
      } else {
        const c = await getCollection(choice);
        if (!c) throw new Error('That collection is gone.');
        const items = (c.items ?? []).map((x) => ({
          provider: x.provider,
          project_id: x.project_id,
          category: x.category,
          note: x.note ?? null,
        }));
        if (!items.some((x) => x.provider === entry.provider && x.project_id === entry.project_id))
          items.push({ ...entry, note: null });
        await saveCollection(c.id, { name: c.name, description: c.description, public: c.public, items });
      }
      toast({
        title: `${item.title} added to ${choice === 'new' ? name.trim() : list.find((c) => c.id === choice)?.name}`,
        tone: 'ok',
      });
      qc.invalidateQueries({ queryKey: ['market', 'collections'] });
      setName('');
      setPick('');
      onClose();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  const unavailable = mine.isSuccess && mine.data === null;
  return (
    <RichDialog
      open={!!item}
      onOpenChange={(o) => !o && onClose()}
      title="Add to collection"
      description={item ? `Keep ${item.title} in a list you can come back to or share.` : undefined}
      icon="layers"
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            busy={busy}
            disabled={unavailable || mine.isPending || (choice === 'new' && name.trim().length < 2)}
            onClick={add}
          >
            Add
          </Button>
        </>
      }
    >
      {mine.isPending ? (
        <Skeleton w="100%" h={60} />
      ) : unavailable ? (
        <p className="mute">Collections come with the marketplace update.</p>
      ) : (
        <>
          <Field label="Collection">
            {({ id }) => (
              <Select
                id={id}
                value={choice}
                onChange={setPick}
                options={[
                  ...list.map((c) => ({ value: c.id, label: c.name, aside: `${c.items_count} items` })),
                  { value: 'new', label: 'New collection…' },
                ]}
              />
            )}
          </Field>
          {choice === 'new' ? (
            <Field label="Name" error={error || undefined} hint="Only you see it until you make it public.">
              {({ id, describedBy, invalid }) => (
                <Input
                  id={id}
                  aria-describedby={describedBy}
                  invalid={invalid}
                  value={name}
                  maxLength={60}
                  placeholder="Survival must-haves"
                  onChange={(e) => setName(e.target.value)}
                />
              )}
            </Field>
          ) : error ? (
            <p className="hint" style={{ color: 'var(--bad)' }}>
              {error}
            </p>
          ) : null}
        </>
      )}
    </RichDialog>
  );
}
