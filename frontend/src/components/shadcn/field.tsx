import type * as React from 'react';
import { cn } from '@/lib/utils';
import { Label } from './label';

/**
 * shadcn/ui Field: a labelled form row (DS rule 12: muted label above a recessed field, description and error
 * below). Built on the DS `.f` block so existing inputs (`Input`, `.inp`, `Select`) get the right look.
 * `orientation="horizontal"` puts a checkbox or switch beside its label.
 */
export function Field({
  className,
  orientation = 'vertical',
  ...props
}: React.ComponentProps<'div'> & { orientation?: 'vertical' | 'horizontal' }) {
  return (
    <div
      role="group"
      data-slot="field"
      data-orientation={orientation}
      className={cn('f fld', className)}
      {...props}
    />
  );
}

export function FieldGroup({ className, ...props }: React.ComponentProps<'div'>) {
  return <div data-slot="field-group" className={cn('fldg', className)} {...props} />;
}

export function FieldLabel(props: React.ComponentProps<typeof Label>) {
  return <Label data-slot="field-label" {...props} />;
}

export function FieldDescription({ className, ...props }: React.ComponentProps<'p'>) {
  return <p data-slot="field-description" className={cn('fld-d', className)} {...props} />;
}

export function FieldError({ className, children, ...props }: React.ComponentProps<'p'>) {
  if (!children) return null;
  return (
    <p data-slot="field-error" role="alert" className={cn('bad', className)} {...props}>
      {children}
    </p>
  );
}
