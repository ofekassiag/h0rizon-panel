// The pill action bar (owner, from a reference screenshot, 2026-11-23; mockup pill-v1.html): one floating pill at the
// bottom of the table area. Page mode: Create server, Search, Share (save a view or copy the link), Needs you with
// its count. With rows selected it becomes the bulk bar: Start, Restart, Stop, Suspend, Transfer, Delete, ⋯ (Kill,
// Move to H0rizon) and Clear. Same actions and permissions as the old selection bar.
import type { AdminServer } from '@h0/core/api/types';
import { canAdmin } from '@h0/core/permissions';
import {
  ArrowRight,
  Ban,
  Bell,
  Ellipsis,
  Layers,
  Link2,
  type LucideIcon,
  Play,
  Plus,
  RotateCcw,
  Search,
  Share2,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { cannotMove } from '../move';
import type { useServerActions } from '../serverFleet';
import { Button } from '../ui-shad/button';
import { cn } from '../ui-shad/cn';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../ui-shad/dropdown-menu';
import { Input } from '../ui-shad/input';
import { Popover, PopoverContent, PopoverTrigger } from '../ui-shad/popover';
import { Switch } from '../ui-shad/switch';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui-shad/tooltip';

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
        'relative flex size-10 items-center justify-center rounded-full text-foreground/90 outline-none transition-colors hover:bg-foreground/8 focus-visible:ring-2 focus-visible:ring-ring',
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
  attention,
  onCreate,
  onSearch,
  onShowAttention,
  onSaveView,
  viewsAvailable,
  onCopyLink,
  actions,
}: {
  selected: AdminServer[];
  onClear: () => void;
  attention: number;
  onCreate: () => void;
  onSearch: () => void;
  onShowAttention: () => void;
  onSaveView: (name: string, shared: boolean) => Promise<void>;
  viewsAvailable: boolean;
  onCopyLink: () => void;
  actions: Actions;
}) {
  const bulk = selected.length > 0;
  return (
    <div
      className={cn(
        'pointer-events-none sticky bottom-[calc(env(safe-area-inset-bottom)+22px)] z-30 mt-4 flex justify-center max-sm:bottom-[calc(env(safe-area-inset-bottom)+72px)]',
      )}
    >
      <div className={cn(ring, 'pointer-events-auto')}>
        <div
          role="toolbar"
          aria-label={bulk ? 'Selected servers' : 'Page actions'}
          className={cn(inner, 'fade-in-0 zoom-in-95 animate-in duration-200 motion-reduce:animate-none')}
          key={bulk ? 'bulk' : 'page'}
        >
          {bulk ? (
            <BulkMode selected={selected} onClear={onClear} actions={actions} />
          ) : (
            <>
              {canAdmin('servers.create') ? (
                <PillButton label="Create server" icon={Plus} onClick={onCreate} />
              ) : null}
              <PillButton label="Search" hint="/" icon={Search} onClick={onSearch} />
              <ShareButton onSaveView={onSaveView} viewsAvailable={viewsAvailable} onCopyLink={onCopyLink} />
              <PillButton label="Needs you" icon={Bell} count={attention} onClick={onShowAttention} />
            </>
          )}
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
      <span className="pr-2.5 pl-3 font-semibold text-[13px] tabular-nums">{selected.length} selected</span>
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

function ShareButton({
  onSaveView,
  viewsAvailable,
  onCopyLink,
}: {
  onSaveView: (name: string, shared: boolean) => Promise<void>;
  viewsAvailable: boolean;
  onCopyLink: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [shared, setShared] = useState(false);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      await onSaveView(name.trim(), shared);
      setOpen(false);
      setName('');
      setShared(false);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <PillButton label="Share" icon={Share2} asTrigger />
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>Share</TooltipContent>
      </Tooltip>
      <PopoverContent side="top" className="w-72">
        {viewsAvailable ? (
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <Field label="Save as a view">
              <Input
                aria-label="View name"
                placeholder="e.g. node2 Paper"
                maxLength={60}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <div className="flex items-center justify-between gap-3 text-sm">
              <span id="h0-share-admins">Share with admins</span>
              <Switch aria-labelledby="h0-share-admins" checked={shared} onCheckedChange={setShared} />
            </div>
            <Button type="submit" size="sm" disabled={!name.trim() || busy}>
              Save view
            </Button>
          </form>
        ) : null}
        <Button
          variant="ghost"
          size="sm"
          className={cn('w-full justify-start', viewsAvailable && 'mt-2')}
          onClick={() => {
            onCopyLink();
            setOpen(false);
          }}
        >
          <Link2 />
          Copy link
        </Button>
      </PopoverContent>
    </Popover>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="font-medium text-sm">{label}</span>
      {children}
    </div>
  );
}
