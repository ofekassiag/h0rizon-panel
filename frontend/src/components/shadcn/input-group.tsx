import type * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * shadcn/ui InputGroup: one recessed field (`.igrp`) holding an input plus addons on either side: icons,
 * text, `Kbd` hints and small buttons. The group shows the DS focus ring when its input has keyboard focus, so
 * the input itself drops its outline. `size="lg"` is the console command bar.
 */
export function InputGroup({
  className,
  size = 'md',
  ...props
}: React.ComponentProps<'div'> & { size?: 'md' | 'lg' }) {
  return (
    <div role="group" data-slot="input-group" data-size={size} className={cn('igrp', className)} {...props} />
  );
}

export function InputGroupAddon({
  className,
  align = 'inline-start',
  ...props
}: React.ComponentProps<'div'> & { align?: 'inline-start' | 'inline-end' }) {
  return (
    <div data-slot="input-group-addon" data-align={align} className={cn('igrp-a', className)} {...props} />
  );
}

export function InputGroupInput({ className, ...props }: React.ComponentProps<'input'>) {
  return <input data-slot="input-group-control" className={cn('igrp-i', className)} {...props} />;
}

export function InputGroupText({ className, ...props }: React.ComponentProps<'span'>) {
  return <span data-slot="input-group-text" className={cn('igrp-t', className)} {...props} />;
}

/** A small button inside the group: `icon` is a 30px round icon button, `accent` the blue send button. */
export function InputGroupButton({
  className,
  variant = 'ghost',
  type = 'button',
  ...props
}: React.ComponentProps<'button'> & { variant?: 'ghost' | 'accent' | 'chip' }) {
  return (
    <button
      type={type}
      data-slot="input-group-button"
      data-variant={variant}
      className={cn('igrp-b', className)}
      {...props}
    />
  );
}
