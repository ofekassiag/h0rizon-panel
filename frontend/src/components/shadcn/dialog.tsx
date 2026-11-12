import { Dialog as P } from 'radix-ui';
import type * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * shadcn/ui Dialog (Radix), restyled to the Panel design system: an opaque `.pbox.dlg` (28px radius, centered
 * title) on the `.scrim`. Radix provides the focus trap, scroll lock, Esc/outside-click and focus return.
 * `components/ui/Dialog.tsx` builds the imperative confirm/prompt helpers on it.
 */
export const Dialog = P.Root;
export const DialogTrigger = P.Trigger;
export const DialogClose = P.Close;

export function DialogContent({ className, children, ...props }: React.ComponentProps<typeof P.Content>) {
  return (
    <P.Portal>
      {/* content inside the overlay: the scrim centres it (and turns it into a bottom sheet on phones) */}
      <P.Overlay data-slot="dialog-overlay" className="scrim">
        <P.Content data-slot="dialog-content" className={cn('pbox dlg', className)} {...props}>
          {children}
        </P.Content>
      </P.Overlay>
    </P.Portal>
  );
}

export function DialogTitle(props: React.ComponentProps<typeof P.Title>) {
  return <P.Title data-slot="dialog-title" {...props} />;
}

export function DialogDescription(props: React.ComponentProps<typeof P.Description>) {
  return <P.Description data-slot="dialog-description" {...props} />;
}

/** Centered pill actions (`.dacts`): soft Cancel, then one solid primary. */
export function DialogFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return <div data-slot="dialog-footer" className={cn('dacts', className)} {...props} />;
}
