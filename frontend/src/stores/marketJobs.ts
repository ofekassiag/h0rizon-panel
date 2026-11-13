import { create } from 'zustand';
import { getJob, isFinal, type Job } from '@/lib/marketEngine';

/**
 * Running marketplace jobs (MARKETPLACE_PLAN.md §6 "State"): the only client state the marketplace keeps. Jobs live
 * on the server; this store just remembers which ones this browser is watching (localStorage, so a reload resumes)
 * and polls them every 1.5 s until they finish. The tray (`JobTray`) renders it.
 */
const KEY = 'h0.market.jobs';
type Tracked = Job & { server: string };

const load = (): { id: string; server: string }[] => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
    return Array.isArray(v)
      ? v.filter((x) => x && typeof x.id === 'string' && typeof x.server === 'string').slice(-10)
      : [];
  } catch {
    return [];
  }
};
const save = (jobs: Record<string, Tracked>) => {
  try {
    const live = Object.values(jobs)
      .filter((j) => !isFinal(j.state))
      .map((j) => ({ id: j.id, server: j.server }));
    localStorage.setItem(KEY, JSON.stringify(live));
  } catch {
    /* private mode */
  }
};

interface JobsState {
  jobs: Record<string, Tracked>;
  /** called once per job when it reaches a final state */
  onFinish: ((j: Tracked) => void) | null;
  track: (server: string, job: Job) => void;
  dismiss: (id: string) => void;
  resume: () => void;
}

const timers = new Map<string, ReturnType<typeof setTimeout>>();

export const useMarketJobs = create<JobsState>((set, get) => {
  const poll = (server: string, id: string, delay = 1500) => {
    clearTimeout(timers.get(id));
    timers.set(
      id,
      setTimeout(async () => {
        let j: Job | null = null;
        try {
          j = await getJob(server, id);
        } catch {
          poll(server, id, 5000); // network blip: keep watching, slower
          return;
        }
        if (!j) {
          timers.delete(id);
          set((s) => {
            const { [id]: _, ...rest } = s.jobs;
            save(rest);
            return { jobs: rest };
          });
          return;
        }
        const job: Tracked = { ...j, server };
        set((s) => {
          const jobs = { ...s.jobs, [id]: job };
          save(jobs);
          return { jobs };
        });
        if (isFinal(job.state)) {
          timers.delete(id);
          get().onFinish?.(job);
        } else poll(server, id, job.state === 'waiting_restart' ? 15_000 : 1500);
      }, delay),
    );
  };
  return {
    jobs: {},
    onFinish: null,
    track: (server, job) => {
      set((s) => {
        const jobs = { ...s.jobs, [job.id]: { ...job, server } };
        save(jobs);
        return { jobs };
      });
      if (!isFinal(job.state)) poll(server, job.id, 800);
    },
    dismiss: (id) => {
      clearTimeout(timers.get(id));
      timers.delete(id);
      set((s) => {
        const { [id]: _, ...rest } = s.jobs;
        save(rest);
        return { jobs: rest };
      });
    },
    resume: () => {
      for (const { id, server } of load()) if (!timers.has(id)) poll(server, id, 200);
    },
  };
});
