// Community pieces of the marketplace (extension v0.9 routes, docs/marketplace-api-presets-community.md):
// the item page's Reviews and Alternatives tabs, Add to collection, and the one Report dialog used for listings,
// reviews and creators. Reports land in Admin → Moderation (its Reports tab lists every open report).

import type { ProviderId } from '@h0/core/market';
import type { CategoryId, Listing } from '@h0/core/marketCatalog';
import { compactNumber, httpsOnly, searchCatalog } from '@h0/core/marketCatalog';
import { hueOf } from '@h0/core/marketCompat';
import {
  type Collection,
  deleteReview,
  getCollection,
  getReviewRules,
  getReviews,
  listCollections,
  PresetError,
  putReview,
  type ReportReason,
  type Review,
  report,
  saveCollection,
} from '@h0/core/marketPresets';
import { ago } from '@h0/core/time';
import { Button, EmptyState, Field, Icon, Input, RichDialog, Select, Skeleton, toast } from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';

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

/** Stars as text glyphs with a label for screen readers. */
export function Stars({ value, size = 13 }: { value: number; size?: number }) {
  const full = Math.round(value);
  return (
    <span
      className="h0-stars"
      role="img"
      aria-label={`${value.toFixed(1)} out of 5`}
      style={{ fontSize: size }}
    >
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} aria-hidden="true" className={i <= full ? 'on' : undefined}>
          ★
        </span>
      ))}
    </span>
  );
}

export type ReportTarget = {
  kind: 'listing' | 'review' | 'preset' | 'publisher';
  ref: string;
  /** What people see: "Warp Master", "Alex's review", "the creator Alex" */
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

/** The Reviews tab: average, how many of each star, everyone's reviews, and yours to write or change. */
export function ReviewsPanel({
  provider,
  project,
  title,
  onReport,
}: {
  provider: string;
  project: string;
  title: string;
  onReport: (t: ReportTarget) => void;
}) {
  const qc = useQueryClient();
  const key = ['market', 'reviews', provider, project];
  const q = useQuery({ queryKey: key, queryFn: () => getReviews(provider, project), retry: false });
  const rules = useQuery({
    queryKey: ['market', 'review-rules'],
    queryFn: getReviewRules,
    staleTime: 300_000,
  }).data;
  const [edit, setEdit] = useState<{ rating: number; body: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (q.isPending) return <Skeleton w="100%" h={200} />;
  if (q.isError)
    return (
      <EmptyState icon="star" title="Reviews couldn’t be loaded">
        {(q.error as Error).message}
      </EmptyState>
    );
  if (!q.data)
    return (
      <EmptyState icon="star" title="Reviews come with the marketplace update">
        Ask the panel's admin to update the H0rizon extension.
      </EmptyState>
    );
  const { summary, reviews } = q.data;
  const mine = reviews.find((r) => r.mine);
  const save = async () => {
    if (!edit) return;
    setBusy(true);
    setError('');
    try {
      const saved = await putReview(provider, project, { rating: edit.rating, body: edit.body.trim() });
      toast(
        saved?.held
          ? {
              title: 'Your review waits for a moderator',
              description: `${saved.held_reason || 'The panel’s rules hold it'}. Only you see it until then.`,
              tone: 'info',
            }
          : { title: mine ? 'Review updated' : 'Thanks for the review', tone: 'ok' },
      );
      setEdit(null);
      qc.invalidateQueries({ queryKey: key });
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    try {
      await deleteReview(provider, project);
      toast({ title: 'Your review was removed', tone: 'ok' });
      qc.invalidateQueries({ queryKey: key });
    } catch (e) {
      toast({ title: errMsg(e), tone: 'error' });
    }
  };
  const max = Math.max(1, ...summary.dist);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="card h0-rvs">
        <div className="h0-rvs-avg">
          <b>{summary.avg != null ? summary.avg.toFixed(1) : '—'}</b>
          <Stars value={summary.avg ?? 0} size={15} />
          <span className="mute">
            {summary.count} {summary.count === 1 ? 'review' : 'reviews'}
          </span>
        </div>
        <div className="h0-rvs-dist">
          {[5, 4, 3, 2, 1].map((n) => (
            <div key={n} className="h0-rvs-row">
              <span className="mute">{n}★</span>
              <span className="h0-rvs-bar">
                <span style={{ width: `${((summary.dist[n - 1] ?? 0) / max) * 100}%` }} />
              </span>
              <span className="mute">{summary.dist[n - 1] ?? 0}</span>
            </div>
          ))}
        </div>
        <div>
          <Button
            variant={mine ? 'outline' : 'primary'}
            icon={mine ? 'edit' : 'star'}
            onClick={() => setEdit({ rating: mine?.rating ?? 5, body: mine?.body ?? '' })}
          >
            {mine ? 'Edit your review' : 'Write a review'}
          </Button>
          {rules?.installed_only ? (
            <small className="hint" style={{ display: 'block', marginTop: 6 }}>
              Only people who installed it through this panel can review it.
            </small>
          ) : null}
        </div>
      </div>
      {reviews.length ? (
        reviews.map((r) => (
          <ReviewRow
            key={r.id}
            r={r}
            onDelete={remove}
            onReport={() => onReport({ kind: 'review', ref: r.id, name: `${r.user_name}'s review` })}
          />
        ))
      ) : (
        <EmptyState icon="star" title="No reviews yet" small>
          Be the first to say how {title} worked for you.
        </EmptyState>
      )}
      <RichDialog
        open={!!edit}
        onOpenChange={(o) => !o && setEdit(null)}
        title={mine ? 'Edit your review' : `Review ${title}`}
        icon="star"
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setEdit(null)}>
              Cancel
            </Button>
            <Button variant="primary" busy={busy} onClick={save}>
              {mine ? 'Save' : 'Post review'}
            </Button>
          </>
        }
      >
        <div className="fl">
          <span id="h0-rate-l" className="h0-lbl">
            Your rating
          </span>
          <div className="h0-rate" role="radiogroup" aria-labelledby="h0-rate-l">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={edit?.rating === n}
                aria-label={`${n} ${n === 1 ? 'star' : 'stars'}`}
                className={edit && n <= edit.rating ? 'on' : undefined}
                onClick={() => setEdit((e) => (e ? { ...e, rating: n } : e))}
              >
                ★
              </button>
            ))}
          </div>
        </div>
        <Field
          label="What did you think? (optional)"
          error={error || undefined}
          aside={<small className="mute">{edit?.body.length ?? 0} / 2000</small>}
          hint={
            rules?.hold_links || rules?.word_filter
              ? 'Reviews with links or filtered words wait for a moderator.'
              : undefined
          }
        >
          {({ id, describedBy }) => (
            <textarea
              id={id}
              aria-describedby={describedBy}
              className="inp"
              rows={5}
              maxLength={2000}
              value={edit?.body ?? ''}
              placeholder="What it does well, what could be better"
              onChange={(e) => {
                const body = e.target.value;
                setEdit((x) => (x ? { ...x, body } : x));
              }}
            />
          )}
        </Field>
      </RichDialog>
    </div>
  );
}

function ReviewRow({ r, onDelete, onReport }: { r: Review; onDelete: () => void; onReport: () => void }) {
  return (
    <div className="card h0-rv">
      <div className="ex" style={{ gap: 10 }}>
        <span className="h0-rv-av" aria-hidden="true">
          {(r.user_name || '?').slice(0, 1).toUpperCase()}
        </span>
        <b>{r.user_name || 'Someone'}</b>
        <Stars value={r.rating} />
        {r.held ? (
          <span className="mf-chip wn" title={r.held_reason || undefined}>
            Waiting for a moderator
          </span>
        ) : null}
        {r.verified_install ? (
          <span className="chip" title="Installed it through this panel">
            <Icon name="check" size={12} /> Installed it
          </span>
        ) : null}
        <span className="mute" style={{ marginInlineStart: 'auto' }}>
          {ago(r.created_at)}
        </span>
      </div>
      {r.body ? <p style={{ margin: '8px 0 0', whiteSpace: 'pre-wrap' }}>{r.body}</p> : null}
      <div className="ex" style={{ gap: 6, marginTop: 8 }}>
        {r.mine ? (
          <Button variant="link" size="sm" onClick={onDelete}>
            Remove
          </Button>
        ) : (
          <Button variant="link" size="sm" onClick={onReport}>
            Report
          </Button>
        )}
      </div>
    </div>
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
                  params={{ provider, id: h.slug || h.project_id }}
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
