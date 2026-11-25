// "Alert me" on a server's Focus sheet (owner, 2026-11-25: "tell me when this server crashes or goes over 90 %
// memory"). Extension 1.6 `GET|PUT /api/admin/h0rizon/servers/{server}/watch` {crash, memory_pct}; the extension
// checks once a minute and the alerts land in the bell (at most one memory alert an hour). Before 1.6 is deployed
// the route answers 404 and the button is simply not there.
import { toast } from '@h0/ds';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, BellRing } from 'lucide-react';
import { H0Error, h0json } from '../api';
import { Button } from '../ui-shad/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../ui-shad/dropdown-menu';

export interface Watch {
  crash: boolean;
  memory_pct: number | null;
}

const url = (uuid: string) => `/api/admin/h0rizon/servers/${uuid}/watch`;
export const watchKey = (uuid: string) => ['admin', 'servers', 'watch', uuid] as const;
export const MEMORY_STEPS = [80, 90, 95] as const;

/** The admin's alerts for one server; null when the extension doesn't have them (before 1.6, or no permission). */
export function useWatch(uuid: string) {
  return useQuery({
    queryKey: watchKey(uuid),
    queryFn: async (): Promise<Watch | null> => {
      try {
        return await h0json<Watch>('GET', url(uuid));
      } catch (e) {
        if (e instanceof H0Error && (e.status === 404 || e.status === 403)) return null;
        throw e;
      }
    },
    staleTime: 60_000,
    retry: false,
  });
}

/** "Crashes · memory over 90 %" */
export function watchSummary(w: Watch): string {
  const parts = [w.crash ? 'crashes' : null, w.memory_pct ? `memory over ${w.memory_pct} %` : null].filter(
    Boolean,
  );
  return parts.length ? `Alerts on: ${parts.join(' · ')}` : 'No alerts';
}

export function ServerAlerts({ uuid, name }: { uuid: string; name: string }) {
  const qc = useQueryClient();
  const q = useWatch(uuid);
  const save = useMutation({
    mutationFn: (w: Watch) => h0json<Watch>('PUT', url(uuid), w),
    onMutate: async (w) => {
      await qc.cancelQueries({ queryKey: watchKey(uuid) });
      const before = qc.getQueryData<Watch | null>(watchKey(uuid));
      qc.setQueryData(watchKey(uuid), w);
      return { before };
    },
    onError: (e, _w, ctx) => {
      qc.setQueryData(watchKey(uuid), ctx?.before ?? null);
      toast({ title: 'The alert didn’t save', description: (e as Error).message, tone: 'error' });
    },
    onSuccess: (w) => qc.setQueryData(watchKey(uuid), w),
  });
  const w = q.data;
  if (!w) return null;
  const on = w.crash || w.memory_pct != null;
  const Icon = on ? BellRing : Bell;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="icon-xs"
          aria-label={`Alerts for ${name}: ${watchSummary(w).toLowerCase()}`}
          title={watchSummary(w)}
          className={on ? 'border-brand/50 text-brand' : undefined}
        >
          <Icon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel>Tell me when {name}…</DropdownMenuLabel>
        <DropdownMenuCheckboxItem
          checked={w.crash}
          onSelect={(e) => e.preventDefault()}
          onCheckedChange={(c) => save.mutate({ ...w, crash: c === true })}
        >
          crashes
        </DropdownMenuCheckboxItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="font-normal text-muted-foreground text-xs">
          uses more memory than
        </DropdownMenuLabel>
        {MEMORY_STEPS.map((p) => (
          <DropdownMenuCheckboxItem
            key={p}
            checked={w.memory_pct === p}
            onSelect={(e) => e.preventDefault()}
            onCheckedChange={(c) => save.mutate({ ...w, memory_pct: c === true ? p : null })}
          >
            {p} % of its limit
          </DropdownMenuCheckboxItem>
        ))}
        <DropdownMenuSeparator />
        <p className="px-2 py-1.5 text-[11.5px] text-muted-foreground leading-snug">
          Alerts arrive in your bell, checked once a minute; memory at most once an hour.
        </p>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
