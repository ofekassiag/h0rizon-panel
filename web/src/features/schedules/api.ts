// Schedules with their steps, and saving an edited schedule back (core Calagopus routes [Verified: openapi 1.2.9]:
// GET/POST /schedules, PATCH/DELETE /schedules/{s}, GET/POST /schedules/{s}/steps, PATCH/DELETE …/steps/{step},
// POST /schedules/{s}/trigger {skip_condition}). Colours aren't stored by Calagopus: they live in this browser.
import { api, unwrap } from '@h0/core/api/client';
import type { Action, Condition, Schedule, Step, Trigger } from '@h0/core/schedules/model';
import { storage } from '@h0/core/storage';
import { useQuery } from '@tanstack/react-query';

const P = (id: string) => ({ path: { server: id } });
const PS = (id: string, schedule: string) => ({ path: { server: id, schedule } });
export const schedKey = (id: string) => ['server', id, 'schedules', 'full'] as const;

export interface Full {
  s: Schedule;
  steps: Step[];
}

export function useSchedules(id: string, enabled: boolean) {
  return useQuery({
    queryKey: schedKey(id),
    queryFn: async (): Promise<Full[]> => {
      const list = await unwrap(
        api.GET('/api/client/servers/{server}/schedules', {
          params: { ...P(id), query: { page: 1, per_page: 100 } } as never,
        }),
      );
      const ss = (list as unknown as { schedules: { data: Schedule[] } }).schedules.data;
      return Promise.all(
        ss.map(async (s) => {
          const r = await unwrap(
            api.GET('/api/client/servers/{server}/schedules/{schedule}/steps', { params: PS(id, s.uuid) }),
          );
          const steps = ((r as unknown as { schedule_steps: Step[] }).schedule_steps ?? []).sort(
            (a, b) => a.order - b.order,
          );
          return { s, steps };
        }),
      );
    },
    enabled,
    retry: false,
  });
}

const COLOURS = 'h0:sched-colours';
export const savedColours = () => storage.json<Record<string, number>>(COLOURS, {});
export const saveColour = (uuid: string, slot: number) =>
  storage.setJson(COLOURS, { ...savedColours(), [uuid]: slot });

export interface Draft {
  name: string;
  enabled: boolean;
  triggers: Trigger[];
  condition: Condition;
  steps: { uuid?: string; action: Action }[];
}

/** Creates or updates a schedule and makes its steps match the draft (delete, update, add; order = position). */
export async function saveSchedule(id: string, existing: Full | null, d: Draft): Promise<string> {
  let uuid = existing?.s.uuid;
  const body = { name: d.name, enabled: d.enabled, triggers: d.triggers, condition: d.condition };
  if (uuid) {
    await unwrap(
      api.PATCH('/api/client/servers/{server}/schedules/{schedule}', {
        params: PS(id, uuid),
        body: body as never,
      }),
    );
  } else {
    const r = await unwrap(
      api.POST('/api/client/servers/{server}/schedules', { params: P(id), body: body as never }),
    );
    uuid = (r as unknown as { schedule: Schedule }).schedule.uuid;
  }
  const keep = new Set(d.steps.map((x) => x.uuid).filter(Boolean));
  for (const st of existing?.steps ?? [])
    if (!keep.has(st.uuid))
      await unwrap(
        api.DELETE('/api/client/servers/{server}/schedules/{schedule}/steps/{step}', {
          params: { path: { server: id, schedule: uuid, step: st.uuid } },
        }),
      );
  for (const [i, st] of d.steps.entries()) {
    const order = i + 1;
    const old = existing?.steps.find((x) => x.uuid === st.uuid);
    if (st.uuid && old) {
      if (old.order !== order || JSON.stringify(old.action) !== JSON.stringify(st.action))
        await unwrap(
          api.PATCH('/api/client/servers/{server}/schedules/{schedule}/steps/{step}', {
            params: { path: { server: id, schedule: uuid, step: st.uuid } },
            body: { action: st.action, order } as never,
          }),
        );
    } else {
      await unwrap(
        api.POST('/api/client/servers/{server}/schedules/{schedule}/steps', {
          params: PS(id, uuid),
          body: { action: st.action, order } as never,
        }),
      );
    }
  }
  return uuid;
}

export const setEnabled = (id: string, uuid: string, enabled: boolean) =>
  unwrap(
    api.PATCH('/api/client/servers/{server}/schedules/{schedule}', {
      params: PS(id, uuid),
      body: { enabled } as never,
    }),
  );

export const runNow = (id: string, uuid: string) =>
  unwrap(
    api.POST('/api/client/servers/{server}/schedules/{schedule}/trigger', {
      params: PS(id, uuid),
      body: { skip_condition: false },
    }),
  );

export const removeSchedule = (id: string, uuid: string) =>
  unwrap(api.DELETE('/api/client/servers/{server}/schedules/{schedule}', { params: PS(id, uuid) }));

export const duplicateSchedule = (id: string, uuid: string, name: string) =>
  unwrap(
    api.POST('/api/client/servers/{server}/schedules/{schedule}/duplicate', {
      params: PS(id, uuid),
      body: { name },
    }),
  );

// ---- running state, stop, export and import (core routes [Verified: openapi 1.2.9]:
// GET …/schedules/{s}/status → {status: {running, step, errors}}, POST …/{s}/abort, GET …/{s}/export → the schedule
// as JSON (ExportedServerSchedule), POST /schedules/import with that JSON → {schedule}) ----
export interface RunState {
  running: boolean;
  step?: string | null;
}

/** Polls each schedule's state: every 2 s while one runs, every 20 s otherwise (and right after Run now). */
export function useRunStates(id: string, uuids: string[], enabled: boolean) {
  return useQuery({
    queryKey: ['server', id, 'schedules', 'status', uuids.join(',')],
    queryFn: async () => {
      const out: Record<string, RunState> = {};
      await Promise.all(
        uuids.map(async (u) => {
          try {
            const r = await unwrap(
              api.GET('/api/client/servers/{server}/schedules/{schedule}/status', { params: PS(id, u) }),
            );
            out[u] = r.status as RunState;
          } catch {
            out[u] = { running: false };
          }
        }),
      );
      return out;
    },
    enabled: enabled && uuids.length > 0,
    refetchInterval: (q) => (Object.values(q.state.data ?? {}).some((x) => x.running) ? 2_000 : 20_000),
    retry: false,
  });
}

export const abortSchedule = (id: string, uuid: string) =>
  unwrap(api.POST('/api/client/servers/{server}/schedules/{schedule}/abort', { params: PS(id, uuid) }));

export const exportSchedule = (id: string, uuid: string) =>
  unwrap(api.GET('/api/client/servers/{server}/schedules/{schedule}/export', { params: PS(id, uuid) }));

export const importSchedule = (id: string, data: unknown) =>
  unwrap(api.POST('/api/client/servers/{server}/schedules/import', { params: P(id), body: data as never }));
