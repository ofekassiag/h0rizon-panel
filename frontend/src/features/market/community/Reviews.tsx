import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { formDialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { Loading, Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { deleteReview, getReviews, putReview, type ReportReason, report } from '@/lib/marketPresets';
import { ago } from '@/lib/time';
import { toast, toastError } from '@/stores/toast';

/** Star input as a radio group (keyboard: arrows), always with a text label. */
function StarInput({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const name = useId();
  return (
    <fieldset className="mk-stars">
      <legend className="cap">Your rating</legend>
      {[1, 2, 3, 4, 5].map((n) => (
        <label key={n} title={`${n} star${n === 1 ? '' : 's'}`}>
          <input
            type="radio"
            name={name}
            value={n}
            checked={value === n}
            onChange={() => onChange(n)}
            className="sr"
          />
          <span aria-hidden className={n <= value ? 'on' : undefined}>
            ★
          </span>
          <span className="sr">
            {n} star{n === 1 ? '' : 's'}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/**
 * Ratings and reviews (MARKETPLACE_PLAN.md Phase 7, extension v0.9) for any listing or preset (`provider` "local").
 * One review per user; "verified install" marks reviewers who installed it through the marketplace.
 */
export function Reviews({ provider, id }: { provider: string; id: string }) {
  const qc = useQueryClient();
  const key = ['market', 'reviews', provider, id];
  const q = useQuery({ queryKey: key, queryFn: () => getReviews(provider, id), retry: false });
  const mine = q.data?.reviews.find((r) => r.mine);
  const [editing, setEditing] = useState(false);
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState('');
  const bodyId = useId();
  const save = useMutation({
    mutationFn: () => putReview(provider, id, { rating, body: body.trim() }),
    onSuccess: () => {
      toast('Thanks for the review.');
      setEditing(false);
      void qc.invalidateQueries({ queryKey: key });
    },
    onError: (e) => toastError((e as Error).message),
  });
  const del = useMutation({
    mutationFn: () => deleteReview(provider, id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: key }),
    onError: (e) => toastError((e as Error).message),
  });
  if (q.isPending)
    return (
      <Loading>
        <Skeleton h={160} r={14} />
      </Loading>
    );
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data)
    return <EmptyState>Reviews need the marketplace update (extension v0.9) on this panel.</EmptyState>;
  const { summary, reviews } = q.data;
  const max = Math.max(1, ...summary.dist);
  return (
    <div className="mk">
      <section className="card mk-rating" aria-label="Rating summary">
        <div>
          <b className="mk-big">{summary.avg != null ? summary.avg.toFixed(1) : '–'}</b>
          <small className="mute">
            {summary.count} rating{summary.count === 1 ? '' : 's'}
          </small>
        </div>
        <div className="grow">
          {[5, 4, 3, 2, 1].map((n) => (
            <div key={n} className="mk-dist">
              <span>{n}★</span>
              <div className="bar" aria-hidden>
                <i style={{ width: `${((summary.dist[n - 1] ?? 0) / max) * 100}%` }} />
              </div>
              <small className="mute">{summary.dist[n - 1] ?? 0}</small>
            </div>
          ))}
        </div>
      </section>
      {editing ? (
        <form
          className="card mk-review-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (rating) save.mutate();
          }}
        >
          <StarInput value={rating} onChange={setRating} />
          <label htmlFor={bodyId} className="cap">
            What worked, what didn't (optional, plain text)
          </label>
          <textarea
            id={bodyId}
            className="inp"
            rows={4}
            maxLength={2000}
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
          <div className="hdr" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="pbtn ol" onClick={() => setEditing(false)}>
              Cancel
            </button>
            <button type="submit" className="pbtn wh" disabled={!rating || save.isPending}>
              {mine ? 'Update review' : 'Post review'}
            </button>
          </div>
        </form>
      ) : (
        <div className="hdr">
          <button
            type="button"
            className="pbtn ol"
            onClick={() => {
              setRating(mine?.rating ?? 0);
              setBody(mine?.body ?? '');
              setEditing(true);
            }}
          >
            <Icon name="star" size={14} /> {mine ? 'Edit your review' : 'Write a review'}
          </button>
          {mine ? (
            <button type="button" className="pbtn dng" disabled={del.isPending} onClick={() => del.mutate()}>
              Delete your review
            </button>
          ) : null}
        </div>
      )}
      {reviews.length ? (
        <div className="lst">
          {reviews.map((r) => (
            <div key={r.id} className="lr" style={{ alignItems: 'flex-start' }}>
              <div className="grow" style={{ minWidth: 0 }}>
                <b>
                  {'★'.repeat(r.rating)}
                  <span className="mute">{'★'.repeat(5 - r.rating)}</span>{' '}
                  <span className="sr">{r.rating} of 5</span> {r.user_name}
                </b>
                <small>
                  {ago(r.created_at)}
                  {r.verified_install ? ' · installed it' : ''}
                </small>
                {r.body ? <p className="mk-review-body">{r.body}</p> : null}
              </div>
              {!r.mine ? <ReportButton kind="review" target={r.id} compact /> : null}
            </div>
          ))}
        </div>
      ) : (
        <EmptyState>No reviews yet.</EmptyState>
      )}
    </div>
  );
}

const REASONS: { value: ReportReason; label: string }[] = [
  { value: 'malware', label: 'Malware or harmful code' },
  { value: 'broken', label: "Broken: doesn't install or work" },
  { value: 'spam', label: 'Spam or advertising' },
  { value: 'inappropriate', label: 'Inappropriate content' },
  { value: 'copyright', label: 'Copyright or stolen content' },
  { value: 'other', label: 'Something else' },
];

/** "Report" for listings, presets, reviews and publishers; goes to the admins' moderation queue. */
export function ReportButton({
  kind,
  target,
  compact = false,
}: {
  kind: 'listing' | 'review' | 'preset' | 'publisher';
  target: string;
  compact?: boolean;
}) {
  const send = async () => {
    const r = await formDialog({
      title: 'Report this',
      message: 'An admin of this panel reviews every report.',
      choice: { label: 'Reason', value: 'broken', options: REASONS },
      input: { label: 'What is wrong? (optional)', value: '', placeholder: 'Details help the admins' },
      confirmLabel: 'Send report',
    });
    if (!r) return;
    try {
      await report({
        target_kind: kind,
        target_ref: target,
        reason: (r.choice || 'other') as ReportReason,
        body: r.value.slice(0, 2000),
      });
      toast('Thanks, the admins will look at it.');
    } catch (e) {
      toastError((e as Error).message);
    }
  };
  return (
    <button
      type="button"
      className={compact ? 'pbtn' : 'pbtn ol'}
      onClick={() => void send()}
      aria-label={compact ? 'Report' : undefined}
    >
      <Icon name="shield" size={14} />
      {compact ? null : ' Report'}
    </button>
  );
}
