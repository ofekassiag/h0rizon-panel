import { DropdownMenu as P } from 'radix-ui';
import type * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * shadcn/ui DropdownMenu (Radix), restyled to the Panel design system: the glass `.pop` surface and
 * 29px `.r` rows from panel.css. Use it through `components/ui/Menu.tsx` unless you need the primitives.
 */
export const DropdownMenu = P.Root;
export const DropdownMenuTrigger = P.Trigger;
export const DropdownMenuGroup = P.Group;
export const DropdownMenuSub = P.Sub;

export function DropdownMenuContent({
  className,
  sideOffset = 6,
  collisionPadding = 8,
  ...props
}: React.ComponentProps<typeof P.Content>) {
  return (
    <P.Portal>
      <P.Content
        data-slot="dropdown-menu-content"
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
        className={cn('pop', className)}
        {...props}
      />
    </P.Portal>
  );
}

export function DropdownMenuItem({
  className,
  variant = 'default',
  ...props
}: React.ComponentProps<typeof P.Item> & { variant?: 'default' | 'destructive' }) {
  return (
    <P.Item
      data-slot="dropdown-menu-item"
      className={cn('r', variant === 'destructive' && 'dgr', className)}
      {...props}
    />
  );
}

export function DropdownMenuLabel({ className, ...props }: React.ComponentProps<typeof P.Label>) {
  return <P.Label data-slot="dropdown-menu-label" className={cn('ml', className)} {...props} />;
}

export function DropdownMenuSeparator({ className, ...props }: React.ComponentProps<typeof P.Separator>) {
  return <P.Separator data-slot="dropdown-menu-separator" className={cn('sep', className)} {...props} />;
}

/** Right-aligned shortcut hint (`.k`). */
export function DropdownMenuShortcut({ className, ...props }: React.ComponentProps<'span'>) {
  return <span data-slot="dropdown-menu-shortcut" className={cn('k', className)} {...props} />;
}
