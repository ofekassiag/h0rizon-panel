import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useState } from 'react';
import { create } from 'zustand';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/shadcn/dialog';
import { Icon } from '@/components/ui/Icon';
import { bytes } from '@/lib/format';
import {
  cancelJob,
  isDestructive,
  isFinal,
  type Job,
  type Plan,
  rollbackJob,
  startJob,
} from '@/lib/marketEngine';
import { useMarketJobs } from '@/stores/marketJobs';
import { toast, toastError } from '@/stores/toast';

/**
 * Plan review (MARKETPLACE_PLAN.md §6 PlanReview, §8.4 safeguards): shows what a plan adds, replaces and removes,
 * the restore point and warnings, and only then starts the job. Destructive plans need a typed confirmation and an
 * "I understand" tick; a blocked plan can't be started at all.
 */
interface ReviewReq {
  server: string;
  plan: Plan;
  title: string;
  /** what to type for destructive plans (instance or server name) */
  confirmName: string;
  allowOnRestart: boolean;
  resolve: (job: Job | null) => void;
}
const useReview = create<{ req: ReviewReq | null; set: (r: ReviewReq | null) => void }>((set) => ({
  req: null,
  set: (req) => set({ req }),
}));

/** Opens the review; resolves with the started job (already tracked by the tray) or null. */
export function reviewPlan(o: Omit<ReviewReq, 'resolve'>): Promise<Job | null> {
  return new Promise((resolve) => useReview.getState().set({ ...o, resolve }));
}

const OP_LABEL: Record<string, string> = {
  pull: 'Download',
  remove: 'Move to trash',
  move: 'Move',
  extract: 'Unpack',
  write_text: 'Write',
  properties_set: 'Change settings in',
  snapshot: 'Save a copy of',
  backup: 'Back up',
  mkdir: 'Create folder',
  verify: 'Check',
  set_java: 'Change Java',
  instance_create: 'Create instance',
  record: 'Record',
};

export function PlanReviewHost() {
  const { req, set } = useReview();
  const [typed, setTyped] = useState('');
  const [ack, setAck] = useState(false);
  const [onRestart, setOnRestart] = useState(false);
  const [busy, setBusy] = useState(false);
  const typedId = useId();
  const track = useMarketJobs((s) => s.track);
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset the form for each new review
  useEffect(() => {
    setTyped('');
    setAck(false);
    setOnRestart(false);
  }, [req]);
  if (!req) return null;
  const { plan } = req;
  const destructive = isDestructive(plan);
  // the engine compares `typed` with the target name it planned for
  const confirmName = plan.target.name ?? req.confirmName;
  const close = (j: Job | null) => {
    req.resolve(j);
    set(null);
  };
  const ok = !plan.blocked && (!destructive || (ack && typed.trim() === confirmName));
  const visibleOps = plan.ops
    .filter((o) => !['record', 'verify', 'mkdir'].includes(o.op))
    .map((o, n) => ({ ...o, key: `${n}:${o.op}:${String(o.to ?? o.path ?? '')}` }));
  const start = async () => {
    setBusy(true);
    try {
      const job = await startJob(
        req.server,
        plan,
        { typed: destructive ? typed.trim() : undefined, accept_destructive: destructive && ack },
        { on_restart: onRestart },
      );
      if (!job) throw new Error('The install engine is not available on this server.');
      track(req.server, job);
      close(job);
    } catch (e) {
      toastError((e as Error).message || 'Starting failed');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && close(null)}>
      <DialogContent className="mk-review">
        <DialogTitle>{req.title}</DialogTitle>
        <DialogDescription>
          {plan.summary.adds} to add · {plan.summary.replaces} to replace · {plan.summary.removes} to remove
          {plan.summary.download_bytes ? ` · ${bytes(plan.summary.download_bytes)} to download` : ''}
        </DialogDescription>
        {plan.blocked ? (
          <p className="bad" role="alert">
            {plan.blocked.reason}
          </p>
        ) : null}
        {plan.items.length ? (
          <section aria-label="Content">
            <h4>Content</h4>
            <ul className="mk-plan-list">
              {plan.items.map((i) => (
                <li key={`${i.provider}:${i.project_id}`}>
                  <b>{i.title || i.project_id}</b> {i.version_number}
                  {i.required_by?.length ? (
                    <small className="mute"> · needed by {i.required_by.join(', ')}</small>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {visibleOps.length ? (
          <details className="mk-plan-ops">
            <summary>
              {visibleOps.length} step{visibleOps.length === 1 ? '' : 's'}
            </summary>
            <ol>
              {visibleOps.map((o) => (
                <li
                  key={o.key}
                  className={o.op === 'remove' || o.op === 'properties_set' ? 'mk-op-dng' : undefined}
                >
                  {OP_LABEL[o.op] ?? o.op} <span className="mono">{String(o.to ?? o.path ?? '')}</span>
                  {o.size ? <small className="mute"> · {bytes(o.size)}</small> : null}
                  {o.reason ? <small className="mute"> · {o.reason}</small> : null}
                </li>
              ))}
            </ol>
          </details>
        ) : null}
        {plan.conflicts.map((c) => (
          <p key={c.text} className="bad">
            {c.text}
          </p>
        ))}
        {plan.warnings.map((w) => (
          <p key={w.code + w.text} className="cap">
            <Icon name="bulb" size={14} /> {w.text}
          </p>
        ))}
        <p className="cap">
          <Icon name="shield" size={14} />{' '}
          {plan.restore_point.kind === 'none'
            ? 'Nothing existing is changed, so no restore point is needed.'
            : plan.restore_point.kind === 'snapshot'
              ? `A copy of the ${plan.restore_point.paths?.length ?? 0} replaced file(s) is kept for 14 days, so you can roll back.`
              : plan.restore_point.kind === 'backup'
                ? 'A backup of this instance is made first, so you can roll back.'
                : 'A backup of this instance and a copy of the replaced files are made first, so you can roll back.'}
          {plan.restore_point.reason ? ` ${plan.restore_point.reason}` : ''}
        </p>
        {destructive && !plan.blocked ? (
          <div className="mk-confirm">
            <label className="mk-check">
              <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />
              <span>I understand the files listed above will be replaced or removed.</span>
            </label>
            <label htmlFor={typedId} className="cap">
              Type <b>{confirmName}</b> to confirm
            </label>
            <input
              id={typedId}
              className="inp"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
            />
          </div>
        ) : null}
        {req.allowOnRestart && !plan.blocked ? (
          <label className="mk-check">
            <input type="checkbox" checked={onRestart} onChange={(e) => setOnRestart(e.target.checked)} />
            <span>Wait for the next restart (applies while the server is stopped)</span>
          </label>
        ) : null}
        <DialogFooter>
          <button type="button" className="pbtn" disabled={busy} onClick={() => close(null)}>
            Cancel
          </button>
          <button type="button" className="pbtn wh" disabled={!ok || busy} onClick={() => void start()}>
            {busy ? 'Starting…' : onRestart ? 'Schedule' : destructive ? 'Apply' : 'Install'}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const STATE_LABEL: Record<string, string> = {
  queued: 'Queued',
  waiting_restart: 'Waiting for the next restart',
  running: 'Installing',
  cancelling: 'Cancelling',
  rolling_back: 'Rolling back',
  succeeded: 'Done',
  failed: 'Failed',
  rolled_back: 'Rolled back',
  cancelled: 'Cancelled',
};

/** Global progress tray: every job this browser started or resumed, until dismissed. */
export function JobTray() {
  const qc = useQueryClient();
  const { jobs, dismiss, resume } = useMarketJobs();
  useEffect(() => {
    useMarketJobs.setState({
      onFinish: (j) => {
        void qc.invalidateQueries({ queryKey: ['server', j.server] });
        void qc.invalidateQueries({ queryKey: ['market', 'library'] });
        if (j.state === 'succeeded')
          toast(j.kind === 'rollback' ? 'Rolled back.' : 'Done. Restart the server to apply it.');
        else if (j.state === 'failed') toastError(`Install failed: ${errorText(j)}`);
      },
    });
    resume();
  }, [qc, resume]);
  const list = Object.values(jobs).sort((a, b) => b.created_at.localeCompare(a.created_at));
  if (!list.length) return null;
  return (
    <section className="mk-tray" aria-label="Marketplace jobs" aria-live="polite">
      {list.map((j) => (
        <JobRow key={j.id} job={j} onDismiss={() => dismiss(j.id)} />
      ))}
    </section>
  );
}

const errorText = (j: Job) => {
  if (typeof j.error === 'string') return j.error;
  const m = j.error?.message ?? 'unknown error';
  if (j.error?.rolled_back) return `${m} Your files were put back as they were.`;
  if (j.error?.undo_errors?.length)
    return `${m} Some changes could not be undone: use Roll back or restore the backup.`;
  return m;
};

function JobRow({ job, onDismiss }: { job: Job & { server: string }; onDismiss: () => void }) {
  const track = useMarketJobs((s) => s.track);
  const pct = job.total ? Math.round((Math.min(job.step, job.total) / job.total) * 100) : 0;
  const final = isFinal(job.state);
  const what = job.items?.length
    ? job.items
        .map((i) => i.title || i.project_id)
        .slice(0, 2)
        .join(', ') + (job.items.length > 2 ? ` +${job.items.length - 2}` : '')
    : job.kind;
  const act = async (fn: () => Promise<unknown>, msg: string) => {
    try {
      const r = await fn();
      if (r && typeof r === 'object' && 'id' in r) track(job.server, r as Job);
      toast(msg);
    } catch (e) {
      toastError((e as Error).message);
    }
  };
  return (
    <div className={`card mk-job ${job.state}`}>
      <div className="mk-job-top">
        <Icon
          name={job.state === 'succeeded' ? 'check' : job.state === 'failed' ? 'x' : 'refresh'}
          size={14}
        />
        <b className="grow mk-ell">{what}</b>
        {final ? (
          <button type="button" className="pbtn" aria-label="Dismiss" onClick={onDismiss}>
            <Icon name="x" size={14} />
          </button>
        ) : null}
      </div>
      <small className="mute">
        {STATE_LABEL[job.state] ?? job.state}
        {!final && job.total ? ` · step ${Math.min(job.step + 1, job.total)} of ${job.total}` : ''}
        {job.progress?.current ? ` · ${job.progress.current}` : ''}
      </small>
      {!final ? (
        <div
          className="bar"
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Progress"
        >
          <i style={{ width: `${pct}%` }} />
        </div>
      ) : null}
      {job.state === 'failed' ? <small className="bad">{errorText(job)}</small> : null}
      <div className="mk-job-acts">
        {job.can_cancel && !final ? (
          <button
            type="button"
            className="pbtn ol"
            onClick={() => void act(() => cancelJob(job.server, job.id), 'Cancelling…')}
          >
            Cancel
          </button>
        ) : null}
        {job.can_rollback ? (
          <button
            type="button"
            className="pbtn ol"
            onClick={() => void act(() => rollbackJob(job.server, job.id), 'Rolling back…')}
          >
            Roll back
          </button>
        ) : null}
      </div>
    </div>
  );
}
