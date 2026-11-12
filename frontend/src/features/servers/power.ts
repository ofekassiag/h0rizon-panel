import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiError, api, unwrap } from '@/lib/api/client';
import { qk } from '@/lib/api/queries';
import { toast, toastError } from '@/stores/toast';

export type PowerAction = 'start' | 'stop' | 'restart' | 'kill';

export function usePower(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (action: PowerAction) =>
      unwrap(
        api.POST('/api/client/servers/{server}/power', {
          params: { path: { server: id } },
          body: { action },
        }),
      ),
    onSuccess: (_d, action) => {
      toast(`${action[0]?.toUpperCase()}${action.slice(1)} sent`);
      setTimeout(() => qc.invalidateQueries({ queryKey: qk.resources(id) }), 1500);
    },
    onError: (e) => toastError(e instanceof ApiError ? e.message : 'Power action failed'),
  });
}
