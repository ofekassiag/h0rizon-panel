import { Slot } from 'radix-ui';
import type * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * shadcn/ui Button mapped to the DS `.pbtn` variants (design system rule 4):
 * - `primary`: the one white button per view (`.pbtn.wh`)
 * - `accent`: direct actions such as Start or Install (`.pbtn.pri`)
 * - `outline`: secondary (`.pbtn.ol`)
 * - `soft`: dialog Cancel/Back (`.pbtn`)
 * - `danger`: solid destructive confirm (`.pbtn.dngf`), only inside a confirmation dialog
 * `block` makes it full width (`.submit`, as on the sign-in card). `asChild` renders the child (e.g. a Link).
 */
const VARIANT = {
  primary: 'wh',
  accent: 'pri',
  outline: 'ol',
  soft: '',
  danger: 'dngf',
} as const;

export type ButtonVariant = keyof typeof VARIANT;

export function Button({
  className,
  variant = 'soft',
  block = false,
  asChild = false,
  type,
  ...props
}: React.ComponentProps<'button'> & { variant?: ButtonVariant; block?: boolean; asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : 'button';
  return (
    <Comp
      data-slot="button"
      className={cn('pbtn', VARIANT[variant], block && 'submit', className)}
      type={asChild ? undefined : (type ?? 'button')}
      {...props}
    />
  );
}
