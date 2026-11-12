import type * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * shadcn/ui Kbd: a keyboard key hint ("Enter", "↑", "Ctrl"). Styled by `.kbd` in panel.css (recessed hairline
 * key, muted text, DS caption size). `KbdGroup` sets keys of one chord side by side.
 */
export function Kbd({ className, ...props }: React.ComponentProps<'kbd'>) {
  return <kbd data-slot="kbd" className={cn('kbd', className)} {...props} />;
}

export function KbdGroup({ className, ...props }: React.ComponentProps<'span'>) {
  return <span data-slot="kbd-group" className={cn('kbdg', className)} {...props} />;
}
