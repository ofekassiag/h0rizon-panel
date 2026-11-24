// The Focus view's badges (shadcn Badge, owner 2026-11-23): status, software with its jar logo, and facts.
import { Ban, CircleAlert, Loader2 } from 'lucide-react';
import type { Power, Row } from '../serverFleet';
import { Badge } from '../ui-shad/badge';
import { cn } from '../ui-shad/cn';

const PENDING_LABEL: Record<Power, string> = {
  start: 'Starting…',
  restart: 'Restarting…',
  stop: 'Stopping…',
  kill: 'Killing…',
};

function Dot({ pulse, className }: { pulse?: boolean; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        'size-1.5 shrink-0 rounded-full',
        pulse && 'animate-[h0-pulse_2.4s_ease-in-out_infinite] motion-reduce:animate-none',
        className,
      )}
    />
  );
}

export function StatusBadge({ row, pending }: { row: Row; pending?: Power }) {
  if (pending)
    return (
      <Badge variant="info">
        <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden />
        {PENDING_LABEL[pending]}
      </Badge>
    );
  const k = row.st.key;
  if (k === 'running')
    return (
      <Badge variant="success">
        <Dot pulse className="bg-success" />
        Running
      </Badge>
    );
  if (k === 'install_failed' || k === 'restore_failed')
    return (
      <Badge variant="destructive" className="bg-destructive/14 text-destructive dark:bg-destructive/14">
        <CircleAlert aria-hidden />
        {row.st.label}
      </Badge>
    );
  if (k === 'suspended')
    return (
      <Badge variant="warning">
        <Ban aria-hidden />
        Suspended
      </Badge>
    );
  if (k === 'starting' || k === 'stopping' || k === 'installing' || k === 'transferring' || k === 'restoring')
    return (
      <Badge variant="info">
        <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden />
        {row.st.label}
      </Badge>
    );
  return (
    <Badge variant="outline" className="text-muted-foreground">
      <Dot className="bg-muted-foreground/60" />
      {row.st.label}
    </Badge>
  );
}

export function SoftwareBadge({ label, icon }: { label: string; icon: string | null }) {
  return (
    <Badge variant="secondary" className="max-w-full">
      {icon ? <img src={icon} alt="" className="size-3.5 shrink-0 rounded-[3px]" /> : null}
      <span className="h0-mc truncate" title={label}>
        {label}
      </span>
    </Badge>
  );
}
