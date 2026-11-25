// The bulk action bar (owner, from a reference screenshot, 2026-11-23; shown only with a selection, 2026-11-24): one
// floating pill at the bottom of the table area that rises in when the first server is selected and sinks away
// when the selection clears. Start, Restart, Stop, Suspend, Transfer, Delete, ⋯ (Kill, Move to H0rizon) and Clear.
// Same actions and permissions as the old selection bar. Create server and Share live in the page header.
import type { AdminServer } from '@h0/core/api/types';
import { canAdmin } from '@h0/core/permissions';
import { ConfirmDialog, toast } from '@h0/ds';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  Ban,
  CircleArrowUp,
  Ellipsis,
  Layers,
  type LucideIcon,
  Play,
  RotateCcw,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { instancesKey } from '@/features/instances/api';
import { cannotMove } from '../move';
import type { useServerActions } from '../serverFleet';
import { runInTray } from '../Tray';
import { cn } from '../ui-shad/cn';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../ui-shad/dropdown-menu';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui-shad/tooltip';
import { useUpdates } from './data';
import { RollingNumber } from './RollingNumber';
import { updateServer } from './UpdateButton';

const NONE = new Set<string>();

type Actions = ReturnType<typeof useServerActions>;

const ring =
  'inline-flex rounded-full border border-white/8 bg-white/3 p-1 shadow-[0_12px_32px_rgba(0,0,0,.55)] [[data-theme=light]_&]:border-black/8 [[data-theme=light]_&]:bg-black/3 [[data-theme=light]_&]:shadow-[0_12px_32px_rgba(0,0,0,.15)]';
const inner =
  'flex items-center gap-0.5 rounded-full border border-white/7 bg-[#161618] p-1 [[data-theme=light]_&]:border-black/8 [[data-theme=light]_&]:bg-white';

const PillButton = ({
  label,
  hint,
  icon: I,
  danger,
  count,
  onClick,
  asTrigger,
  ...rest
}: {
  label: string;
  hint?: string;
  icon: LucideIcon;
  danger?: boolean;
  count?: number;
  onClick?: () => void;
  asTrigger?: boolean;
} & React.ComponentProps<'button'>) => {
  const button = (
    <button
      type="button"
      aria-label={count ? undefined : label}
      onClick={onClick}
      className={cn(
        'relative flex size-10 items-center justify-center rounded-full text-foreground/90 outline-none transition-[color,background-color,scale] duration-150 ease-(--ease-out) hover:bg-foreground/8 focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.92] motion-reduce:active:scale-100',
        danger && 'text-destructive',
      )}
      {...rest}
    >
      <I className="size-5" aria-hidden />
      {/* with a count the name comes from the content, "Needs you (3)", so the visible number is part of it */}
      {count ? <span className="sr-only">{label} (</span> : null}
      {count ? (
        <span className="absolute top-0.5 right-px flex h-[19px] min-w-[19px] items-center justify-center rounded-full bg-foreground px-[5px] font-bold text-[11.5px] text-background tabular-nums shadow-[0_0_0_2px_#161618]">
          {count > 99 ? '99+' : count}
        </span>
      ) : null}
      {count ? <span className="sr-only">)</span> : null}
    </button>
  );
  if (asTrigger) return button;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent>
        {label}
        {hint ? <span className="ml-1.5 opacity-60">{hint}</span> : null}
      </TooltipContent>
    </Tooltip>
  );
};

const Sep = () => <span aria-hidden className="mx-1 h-[22px] w-px bg-foreground/10" />;

export function PillBar({
  selected,
  onClear,
  actions,
  live = NONE,
}: {
  selected: AdminServer[];
  onClear: () => void;
  actions: Actions;
  /** uuids of servers running now (bulk Update starts those again) */
  live?: Set<string>;
}) {
  const open = selected.length > 0;
  // the bar keeps showing the last selection while it sinks away, so its buttons don't vanish mid-exit
  const last = useRef(selected);
  if (open) last.current = selected;
  const shown = open ? selected : last.current;
  return (
    <div className="pointer-events-none sticky bottom-[calc(env(safe-area-inset-bottom)+22px)] z-30 mt-auto flex pt-4 justify-center max-sm:bottom-[calc(env(safe-area-inset-bottom)+72px)]">
      <div
        data-open={open || undefined}
        aria-hidden={open ? undefined : true}
        inert={!open}
        className={cn(ring, 'h0-pill', open && 'pointer-events-auto')}
      >
        <div role="toolbar" aria-label="Selected servers" className={inner}>
          {shown.length ? (
            <BulkMode selected={shown} onClear={onClear} actions={actions} live={live} />
          ) : null}
        </div>
      </div>
    </div>
  );
}

function BulkMode({
  selected,
  onClear,
  actions,
  live,
}: {
  selected: AdminServer[];
  onClear: () => void;
  actions: Actions;
  live: Set<string>;
}) {
  // which selected servers have a newer build of their software (multi-instance servers; owner, 2026-11-25)
  const updates = useUpdates(selected as (AdminServer & { startup?: string | null })[]);
  const [asking, setAsking] = useState(false);
  const qc = useQueryClient();
  const runUpdates = async () => {
    setAsking(false);
    const byId = new Map(updates.map((u) => [u.uuid, u.next]));
    const list = selected.filter((s) => byId.has(s.uuid));
    const failed = await runInTray(
      `Updating ${list.length} ${list.length === 1 ? 'server' : 'servers'}`,
      list.map((s) => ({ id: s.uuid, name: s.name, s })),
      async ({ s }, report) => {
        const next = byId.get(s.uuid);
        if (next) await updateServer(s, next, live.has(s.uuid), report);
      },
      2,
    );
    if (failed.length) toast({ title: `${failed.length} of ${list.length} didn’t update`, tone: 'error' });
    await qc.invalidateQueries({ queryKey: ['admin', 'servers', 'next-build'] });
    for (const s of list) await qc.invalidateQueries({ queryKey: instancesKey(s.uuid_short) });
    await qc.invalidateQueries({ queryKey: ['admin'] });
  };
  const power = actions.bulkPower(selected, onClear);
  const pick = (label: string) => () => {
    const e = power.find((x) => 'label' in x && x.label === label);
    if (e && 'onSelect' in e && e.onSelect) e.onSelect();
  };
  const update = canAdmin('servers.update');
  const movable = selected.filter((s) => !cannotMove(s));
  return (
    <>
      <span className="pr-2.5 pl-3 font-semibold text-[13px] tabular-nums">
        <span aria-hidden>
          <RollingNumber value={selected.length} /> selected
        </span>
        <span className="sr-only">{selected.length} selected</span>
      </span>
      <Sep />
      <PillButton label="Start" icon={Play} onClick={pick('Start')} />
      <PillButton label="Restart" icon={RotateCcw} onClick={pick('Restart')} />
      <PillButton label="Stop" icon={Square} onClick={pick('Stop')} />
      {updates.length ? (
        <PillButton
          label={updates.length === 1 ? 'Update 1 server' : `Update ${updates.length} servers`}
          hint="newer build"
          icon={CircleArrowUp}
          count={updates.length}
          onClick={() => setAsking(true)}
        />
      ) : null}
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={
          updates.length === 1
            ? 'Update 1 server to its newest build?'
            : `Update ${updates.length} servers to their newest builds?`
        }
        description={`${selected
          .filter((s) => updates.some((u) => u.uuid === s.uuid))
          .map((s) => `${s.name} → build ${updates.find((u) => u.uuid === s.uuid)?.next.number}`)
          .join(
            ', ',
          )}. Running servers stop while the new build installs, then start again. Worlds and files stay.`}
        confirmLabel="Update"
        onConfirm={() => void runUpdates()}
      />
      {update ? (
        <>
          <PillButton label="Suspend" icon={Ban} onClick={() => actions.ask('suspend', selected, onClear)} />
          <PillButton
            label="Transfer"
            icon={ArrowRight}
            onClick={() => actions.transfer(selected, onClear)}
          />
        </>
      ) : null}
      {canAdmin('servers.delete') ? (
        <PillButton
          label="Delete"
          icon={Trash2}
          danger
          onClick={() => actions.ask('delete', selected, onClear)}
        />
      ) : null}
      <DropdownMenu>
        <Tooltip>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>
              <PillButton label="More" icon={Ellipsis} asTrigger />
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent>More</TooltipContent>
        </Tooltip>
        <DropdownMenuContent side="top" align="center">
          <DropdownMenuItem variant="destructive" onSelect={pick('Kill…')}>
            <X aria-hidden />
            Kill…
          </DropdownMenuItem>
          {update && movable.length ? (
            <DropdownMenuItem onSelect={() => actions.moveToH0(movable, onClear)}>
              <Layers aria-hidden />
              Move to H0rizon…
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      <Sep />
      <PillButton label="Clear selection" hint="Esc" icon={X} onClick={onClear} />
    </>
  );
}
