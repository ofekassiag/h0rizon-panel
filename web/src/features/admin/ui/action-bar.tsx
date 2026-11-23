// Action Bar (D-039): a floating toolbar for the current selection, composed from shadcn primitives (neither ReUI nor
// HextaUI ships one). One entrance, honours prefers-reduced-motion, arrow keys move between its buttons.
import { X } from 'lucide-react';
import type * as React from 'react';
import { cn } from './cn';
import { Kbd } from './kbd';
import { Separator } from './separator';

function ActionBar({
  count,
  onClear,
  className,
  children,
  ...props
}: React.ComponentProps<'div'> & { count: number; onClear: () => void }) {
  const move = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const items = [...e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled)')];
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (i < 0) return;
    e.preventDefault();
    items[(i + (e.key === 'ArrowRight' ? 1 : -1) + items.length) % items.length]?.focus();
  };
  return (
    <div className="h0-shad pointer-events-none fixed inset-x-0 bottom-5 z-40 flex justify-center px-4">
      <div
        role="toolbar"
        aria-label={`${count} selected`}
        data-slot="action-bar"
        onKeyDown={move}
        className={cn(
          'pointer-events-auto flex max-w-full items-center gap-1 overflow-x-auto rounded-xl border bg-popover p-1.5 text-popover-foreground shadow-2xl shadow-black/40',
          'motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-3 motion-safe:duration-200 motion-safe:ease-[cubic-bezier(0.22,1,0.36,1)]',
          className,
        )}
        {...props}
      >
        <span className="flex shrink-0 items-center gap-1 pl-2 text-sm">
          <b className="font-semibold tabular-nums">{count}</b>
          <span className="text-muted-foreground">selected</span>
          <button
            type="button"
            aria-label="Clear selection"
            onClick={onClear}
            className="ml-0.5 grid size-7 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </span>
        <Separator orientation="vertical" className="mx-1 h-6!" />
        {children}
        <Kbd className="ml-1 hidden sm:inline-flex">Esc</Kbd>
      </div>
    </div>
  );
}

function ActionBarSeparator() {
  return <Separator orientation="vertical" className="mx-1 h-6!" />;
}

export { ActionBar, ActionBarSeparator };
