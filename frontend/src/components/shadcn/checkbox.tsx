import { Checkbox as P } from 'radix-ui';
import type * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * shadcn/ui Checkbox (Radix) drawn as the DS `.cb` box. The tick comes from panel.css on
 * `[data-state="checked"]` (same look as `.cb.on`), so no indicator element is needed.
 */
export function Checkbox({ className, ...props }: React.ComponentProps<typeof P.Root>) {
  return <P.Root data-slot="checkbox" className={cn('cb', className)} {...props} />;
}
