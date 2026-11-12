import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, api, unwrap } from '@/lib/api/client';
import type { Action, Condition, Schedule, Step, Trigger } from '@/lib/schedules/model';
import { toast, toastError } from '@/stores/toast';

export const schedKey = (id: string) => ['server', id, 'schedules'] as const;
const sp = (server: string, schedule: string) => ({ path: { server, schedule } });
export const errMsg = (e: unknown, f: string) => (e instanceof ApiError ? e.messages.join(' ') || f : f);

export function useSchedules(id: string, search = '') {
  return useQuery({
    queryKey: [...schedKey(id), 'list', search],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/schedules', {
          params: { path: { server: id }, query: { page: 1, per_page: 100, search: search || undefined } },
        }),
      ).then((d) => d.schedules),
    placeholderData: keepPreviousData,
  });
}

export function useSchedule(id: string, uuid: string) {
  return useQuery({
    queryKey: [...schedKey(id), uuid],
    queryFn: () =>
      unwrap(api.GET('/api/client/servers/{server}/schedules/{schedule}', { params: sp(id, uuid) })).then(
        (d) => d.schedule as Schedule,
      ),
  });
}

export function useSteps(id: string, uuid: string) {
  return useQuery({
    queryKey: [...schedKey(id), uuid, 'steps'],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/schedules/{schedule}/steps', { params: sp(id, uuid) }),
      ).then((d) => [...(d.schedule_steps as Step[])].sort((a, b) => a.order - b.order)),
  });
}

/** Polled fallback for the WS schedule events (fast while running). */
export function useScheduleStatus(id: string, uuid: string, live: boolean) {
  return useQuery({
    queryKey: [...schedKey(id), uuid, 'status'],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/schedules/{schedule}/status', { params: sp(id, uuid) }),
      ).then((d) => d.status as { running: boolean; step?: string | null; errors: Record<string, string> }),
    refetchInterval: (q) => (live || q.state.data?.running ? 2000 : 15000),
  });
}

export const scheduleApi = {
  create: (id: string, body: { name: string; enabled: boolean; triggers: Trigger[]; condition: Condition }) =>
    unwrap(
      api.POST('/api/client/servers/{server}/schedules', { params: { path: { server: id } }, body }),
    ).then((d) => d.schedule as Schedule),
  patch: (
    id: string,
    uuid: string,
    body: { name?: string; enabled?: boolean; triggers?: Trigger[]; condition?: Condition },
  ) => unwrap(api.PATCH('/api/client/servers/{server}/schedules/{schedule}', { params: sp(id, uuid), body })),
  remove: (id: string, uuid: string) =>
    unwrap(api.DELETE('/api/client/servers/{server}/schedules/{schedule}', { params: sp(id, uuid) })),
  trigger: (id: string, uuid: string, skip_condition: boolean) =>
    unwrap(
      api.POST('/api/client/servers/{server}/schedules/{schedule}/trigger', {
        params: sp(id, uuid),
        body: { skip_condition },
      }),
    ),
  abort: (id: string, uuid: string) =>
    unwrap(api.POST('/api/client/servers/{server}/schedules/{schedule}/abort', { params: sp(id, uuid) })),
  duplicate: (id: string, uuid: string, name: string) =>
    unwrap(
      api.POST('/api/client/servers/{server}/schedules/{schedule}/duplicate', {
        params: sp(id, uuid),
        body: { name },
      }),
    ).then((d) => d.schedule as Schedule),
  export: (id: string, uuid: string) =>
    unwrap(api.GET('/api/client/servers/{server}/schedules/{schedule}/export', { params: sp(id, uuid) })),
  import: (id: string, body: unknown) =>
    unwrap(
      api.POST('/api/client/servers/{server}/schedules/import', {
        params: { path: { server: id } },
        // biome-ignore lint/suspicious/noExplicitAny: validated by Calagopus; shape is ExportedServerSchedule
        body: body as any,
      }),
    ).then((d) => d.schedule as Schedule),
  addStep: (id: string, uuid: string, action: Action, order: number) =>
    unwrap(
      api.POST('/api/client/servers/{server}/schedules/{schedule}/steps', {
        params: sp(id, uuid),
        body: { action, order },
      }),
    ).then((d) => d.schedule_step as Step),
  patchStep: (id: string, uuid: string, step: string, action: Action) =>
    unwrap(
      api.PATCH('/api/client/servers/{server}/schedules/{schedule}/steps/{step}', {
        params: { path: { server: id, schedule: uuid, step } },
        body: { action },
      }),
    ),
  removeStep: (id: string, uuid: string, step: string) =>
    unwrap(
      api.DELETE('/api/client/servers/{server}/schedules/{schedule}/steps/{step}', {
        params: { path: { server: id, schedule: uuid, step } },
      }),
    ),
  order: (id: string, uuid: string, order: string[]) =>
    unwrap(
      api.PUT('/api/client/servers/{server}/schedules/{schedule}/steps/order', {
        // the 1.2.9 spec omits this route's path parameters; the URL template still needs them
        params: sp(id, uuid) as never,
        body: { schedule_step_order: order },
      }),
    ),
};

export function useScheduleOp<A>(
  id: string,
  fn: (a: A) => Promise<unknown>,
  ok: ((a: A) => string) | null,
  fail: string,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (_r, a) => {
      if (ok) toast(ok(a));
    },
    onError: (e) => toastError(errMsg(e, fail)),
    onSettled: () => qc.invalidateQueries({ queryKey: schedKey(id) }),
  });
}
