import { cancelJob, getJob, isFinal, type Job, rollbackJob } from '@h0/core/marketEngine';
import { storage } from '@h0/core/storage';
import { Button, ConfirmDialog, Icon, RichDialog, toast } from '@h0/ds';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { useMarketCopy } from './i18n';

interface InstallRecord {
  account: string;
  server: string;
  serverName: string;
  title: string;
  restart: boolean;
  job: Job;
  unavailable?: boolean;
}

const KEY = 'h0:market:install-jobs';
const initial = storage.json<InstallRecord[]>(KEY, []);
const recordKey = (record: InstallRecord) => `${record.account}:${record.server}:${record.job.id}`;

const useJobs = create<{
  records: InstallRecord[];
  upsert: (record: InstallRecord) => void;
  remove: (record: InstallRecord) => void;
}>((set) => ({
  records: Array.isArray(initial) ? initial.filter((r) => r?.account && r?.server && r?.job?.id) : [],
  remove: (record) =>
    set((s) => {
      const records = s.records.filter((r) => recordKey(r) !== recordKey(record));
      storage.setJson(KEY, records);
      return { records };
    }),
  upsert: (record) =>
    set((s) => {
      const previous = s.records.find((r) => recordKey(r) === recordKey(record));
      if (previous && JSON.stringify(previous) === JSON.stringify(record)) return s;
      const all = [record, ...s.records.filter((r) => recordKey(r) !== recordKey(record))];
      // Running jobs are never evicted; keep a short history of completed jobs.
      const records = [
        ...all.filter((r) => !r.unavailable && !isFinal(r.job.state)),
        ...all.filter((r) => r.unavailable || isFinal(r.job.state)).slice(0, 15),
      ];
      storage.setJson(KEY, records);
      return { records };
    }),
}));

function errorText(job: Job) {
  return typeof job.error === 'string' ? job.error : job.error?.message;
}

export function notifyInstall(record: InstallRecord) {
  const { title, job, restart } = record;
  if (job.state === 'succeeded')
    toast({
      title: job.kind === 'rollback' ? `${title} completed` : `${title} installed`,
      description: restart ? 'Restart the server to load it.' : undefined,
      tone: 'ok',
    });
  else if (isFinal(job.state))
    toast({
      title: job.state === 'failed' ? 'Install failed' : `Install ${job.state.replace('_', ' ')}`,
      description: errorText(job) ?? title,
      tone: job.state === 'failed' ? 'error' : 'info',
    });
}

export function trackInstall(record: InstallRecord) {
  useJobs.getState().upsert(record);
  if (isFinal(record.job.state)) notifyInstall(record);
  else
    toast({
      title: record.job.kind === 'rollback' ? `${record.title}…` : `Installing ${record.title}…`,
      description: record.serverName,
      tone: 'working',
    });
}

/** The signed-in shell keeps monitoring installations when users leave Marketplace. */
export function useInstallJobMonitor(allowedServers: string[], accountId: string | undefined) {
  const qc = useQueryClient();
  const records = useJobs((s) => s.records);
  const upsert = useJobs((s) => s.upsert);
  const active = records.filter(
    (r) =>
      r.account === accountId && allowedServers.includes(r.server) && !r.unavailable && !isFinal(r.job.state),
  );
  const queries = useQueries({
    queries: active.map((r) => ({
      queryKey: ['market', 'install-job', r.server, r.job.id, r.account],
      queryFn: () => getJob(r.server, r.job.id),
      refetchInterval: 2_000,
      retry: false,
    })),
  });
  useEffect(() => {
    active.forEach((record, index) => {
      const job = queries[index]?.data;
      if (job === null) {
        upsert({ ...record, unavailable: true });
        return;
      }
      if (!job) return;
      const previous = useJobs.getState().records.find((r) => recordKey(r) === recordKey(record));
      if (!previous || isFinal(previous.job.state)) return;
      upsert({ ...record, job });
      if (isFinal(job.state)) {
        notifyInstall({ ...record, job });
        void qc.invalidateQueries({ queryKey: ['server', record.server, 'content'] });
        void qc.invalidateQueries({ queryKey: ['market', 'recommendations', record.server] });
        void qc.invalidateQueries({ queryKey: ['market', 'library'] });
      }
    });
  }, [active, queries, qc, upsert]);
}

export function InstallJobs({
  allowedServers,
  actionServers,
  accountId,
}: {
  allowedServers: string[];
  actionServers: string[];
  accountId: string | undefined;
}) {
  const copy = useMarketCopy();
  const qc = useQueryClient();
  const records = useJobs((s) => s.records);
  const upsert = useJobs((s) => s.upsert);
  const remove = useJobs((s) => s.remove);
  const visible = records.filter((r) => r.account === accountId && allowedServers.includes(r.server));
  const active = visible.filter((r) => !r.unavailable && !isFinal(r.job.state));
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState<{ record: InstallRecord; action: 'cancel' | 'rollback' } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const queries = useQueries({
    queries: visible.map((r) => ({
      queryKey: ['market', 'install-job', r.server, r.job.id, r.account],
      queryFn: () => getJob(r.server, r.job.id),
      enabled: open && !r.unavailable && isFinal(r.job.state) && r.job.can_rollback,
      retry: false,
    })),
  });
  useEffect(() => {
    if (!open) return;
    visible.forEach((record, index) => {
      if (!isFinal(record.job.state) || record.unavailable) return;
      const job = queries[index]?.data;
      if (job === null) upsert({ ...record, unavailable: true });
      else if (job && isFinal(job.state)) upsert({ ...record, job });
    });
  }, [open, visible, queries, upsert]);
  const runAction = async () => {
    if (!confirm || busy || !actionServers.includes(confirm.record.server)) return;
    setBusy(true);
    const { record, action } = confirm;
    try {
      const job = await (action === 'cancel' ? cancelJob : rollbackJob)(record.server, record.job.id);
      if (!job) throw new Error(copy('This job is unavailable.', 'הפעולה אינה זמינה.'));
      const next = { ...record, job, restart: action === 'rollback' ? false : record.restart };
      if (action === 'rollback')
        trackInstall({ ...next, title: copy(`Restore ${record.title}`, `שחזור ${record.title}`) });
      else {
        upsert(next);
        if (isFinal(job.state)) notifyInstall(next);
      }
      if (isFinal(job.state)) {
        void qc.invalidateQueries({ queryKey: ['server', record.server, 'content'] });
        void qc.invalidateQueries({ queryKey: ['market', 'library'] });
        void qc.invalidateQueries({ queryKey: ['market', 'recommendations', record.server] });
      }
      setConfirm(null);
      void qc.invalidateQueries({ queryKey: ['market', 'install-job', record.server] });
    } catch (error) {
      toast({
        title: copy('Couldn’t update the job', 'לא ניתן לעדכן את הפעולה'),
        description: (error as Error).message,
        tone: 'error',
      });
    } finally {
      setBusy(false);
    }
  };
  if (!visible.length) return null;
  return (
    <>
      <button
        type="button"
        className="mf-btn sm mf-install-jobs"
        onClick={() => setOpen(true)}
        aria-label={copy('Installation jobs', 'פעולות התקנה')}
      >
        <Icon name="download" size={16} />
        {copy('Jobs', 'התקנות')}
        {active.length ? ` · ${active.length}` : ''}
      </button>
      <RichDialog
        open={open}
        onOpenChange={setOpen}
        title={copy('Installation jobs', 'פעולות התקנה')}
        size="md"
        footer={
          <Button variant="outline" onClick={() => setOpen(false)}>
            {copy('Close', 'סגירה')}
          </Button>
        }
      >
        <div className="lst">
          {visible.map((record) => {
            const { job } = record;
            const query = queries[visible.findIndex((r) => recordKey(r) === recordKey(record))];
            const canAct = !record.unavailable && actionServers.includes(record.server);
            const stateLabel: Record<Job['state'], string> = {
              queued: copy('Queued', 'בתור'),
              waiting_restart: copy('Waiting for restart', 'ממתין להפעלה מחדש'),
              running: copy('Installing', 'מתקין'),
              cancelling: copy('Cancelling', 'מבטל'),
              rolling_back: copy('Restoring', 'משחזר'),
              succeeded: copy('Complete', 'הושלם'),
              failed: copy('Failed', 'נכשל'),
              rolled_back: copy('Restored', 'שוחזר'),
              cancelled: copy('Cancelled', 'בוטל'),
            };
            return (
              <div className="lr" key={recordKey(record)}>
                <div className="grow" style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                  <b>{record.title}</b>
                  <small>
                    {record.serverName} ·{' '}
                    {record.unavailable
                      ? copy('Job unavailable', 'הפעולה אינה זמינה')
                      : stateLabel[job.state]}
                  </small>
                  {!record.unavailable && !isFinal(job.state) && job.total > 0 ? (
                    <progress
                      aria-label={copy('Installation progress', 'התקדמות התקנה')}
                      value={Math.min(job.step, job.total)}
                      max={job.total}
                      style={{ width: '100%' }}
                    />
                  ) : null}
                  {job.progress?.current && !isFinal(job.state) ? (
                    <small>{job.progress.current}</small>
                  ) : null}
                  {errorText(job) ? <small role="status">{errorText(job)}</small> : null}
                  {query?.isError ? (
                    <small>{copy('Connection lost. Retrying status…', 'החיבור אבד. מנסה שוב…')}</small>
                  ) : null}
                  {job.state === 'succeeded' && record.restart ? (
                    <small>{copy('Restart required', 'נדרשת הפעלה מחדש')}</small>
                  ) : null}
                </div>
                {canAct && job.can_cancel ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setConfirm({ record, action: 'cancel' })}
                  >
                    {copy('Cancel', 'ביטול')}
                  </Button>
                ) : null}
                {canAct && job.can_rollback ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={
                      query?.isFetching ||
                      query?.isError ||
                      visible.some((r) => r.job.rollback_of === job.id && !isFinal(r.job.state))
                    }
                    onClick={() => setConfirm({ record, action: 'rollback' })}
                  >
                    {copy('Restore', 'שחזור')}
                  </Button>
                ) : null}
                {record.unavailable ? (
                  <Button size="sm" variant="outline" onClick={() => remove(record)}>
                    {copy('Dismiss', 'סגירה')}
                  </Button>
                ) : null}
              </div>
            );
          })}
        </div>
      </RichDialog>
      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={
          confirm?.action === 'rollback'
            ? copy('Restore before installation?', 'לשחזר למצב שלפני ההתקנה?')
            : copy('Cancel installation?', 'לבטל את ההתקנה?')
        }
        description={confirm?.record.title}
        tone="warn"
        confirmLabel={
          confirm?.action === 'rollback'
            ? copy('Restore', 'שחזור')
            : copy('Cancel installation', 'ביטול ההתקנה')
        }
        busy={busy}
        onConfirm={() => void runAction()}
      />
    </>
  );
}
