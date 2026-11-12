import type * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * shadcn/ui Alert, on the DS card surface (`.alert`): an outline icon in the status colour, a title, a
 * description and optional actions on the right. Colour means state (DS rule 3): `warning` and `destructive`
 * tint only the icon and a hairline, never the whole box. Put the role on it yourself (`alert` for things that
 * just happened, `status` for standing notices).
 */
export function Alert({
  className,
  variant = 'default',
  ...props
}: React.ComponentProps<'div'> & { variant?: 'default' | 'warning' | 'destructive' | 'success' }) {
  return <div data-slot="alert" data-variant={variant} className={cn('alert', className)} {...props} />;
}

export function AlertTitle({ className, ...props }: React.ComponentProps<'div'>) {
  return <div data-slot="alert-title" className={cn('alert-t', className)} {...props} />;
}

export function AlertDescription({ className, ...props }: React.ComponentProps<'div'>) {
  return <div data-slot="alert-description" className={cn('alert-d', className)} {...props} />;
}

/** Right-hand actions (buttons, a select); wraps under the text on narrow screens. */
export function AlertAction({ className, ...props }: React.ComponentProps<'div'>) {
  return <div data-slot="alert-action" className={cn('alert-a', className)} {...props} />;
}
