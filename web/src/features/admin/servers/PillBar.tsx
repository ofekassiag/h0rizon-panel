// The bulk action bar (owner, from a reference screenshot, 2026-11-23; shown only with a selection, 2026-11-24): one
// floating pill at the bottom of the table area that rises in when the first server is selected and sinks away
// when the selection clears. Start, Restart, Stop, Suspend, Transfer, Delete, ⋯ (Kill, Move to H0rizon) and Clear.
// Same actions and permissions as the old selection bar. Create server and Share live in the page header.
import type { AdminServer } from '@h0/core/api/types';
import { canAdmin } from '@h0/core/permissions';
import {
  ArrowRight,
  Ban,
  Ellipsis,
  Layers,
  type LucideIcon,
  Play,
  RotateCcw,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { useRef } from 'react';
import { cannotMove } from '../move';
import type { useServerActions } from '../serverFleet';
import { cn } from '../ui-shad/cn';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../ui-shad/dropdown-menu';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui-shad/tooltip';
import { RollingNumber } from './RollingNumber';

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
}: {
  selected: AdminServer[];
  onClear: () => void;
  actions: Actions;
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
          {shown.length ? <BulkMode selected={shown} onClear={onClear} actions={actions} /> : null}
        </div>
      </div>
    </div>
  );
}

function BulkMode({
  selected,
  onClear,
  actions,
}: {
  selected: AdminServer[];
  onClear: () => void;
  actions: Actions;
}) {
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
