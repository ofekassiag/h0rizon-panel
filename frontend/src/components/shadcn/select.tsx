import { Select as P } from 'radix-ui';
import type * as React from 'react';
import { Icon } from '@/components/ui/Icon';
import { cn } from '@/lib/utils';

/**
 * shadcn/ui Select (Radix), restyled to the Panel design system: a recessed `.sel` trigger with a chevron, and
 * the shared `.pop` menu with `.r` rows and a check on the selected value (DS rule 5: no native selects).
 * Use it through `components/ui/Select.tsx`.
 */
export const Select = P.Root;
export const SelectGroup = P.Group;
export const SelectValue = P.Value;

export function SelectTrigger({ className, children, ...props }: React.ComponentProps<typeof P.Trigger>) {
  return (
    <P.Trigger data-slot="select-trigger" className={cn('sel dd', className)} {...props}>
      <span className="sv">{children}</span>
      <P.Icon asChild>
        <span className="chv">
          <Icon name="chev" size={14} />
        </span>
      </P.Icon>
    </P.Trigger>
  );
}

export function SelectContent({ className, children, ...props }: React.ComponentProps<typeof P.Content>) {
  return (
    <P.Portal>
      <P.Content
        data-slot="select-content"
        position="popper"
        sideOffset={6}
        collisionPadding={8}
        className={cn('pop selp', className)}
        {...props}
      >
        <P.Viewport>{children}</P.Viewport>
      </P.Content>
    </P.Portal>
  );
}

export function SelectLabel({ className, ...props }: React.ComponentProps<typeof P.Label>) {
  return <P.Label data-slot="select-label" className={cn('ml', className)} {...props} />;
}

export function SelectItem({ className, children, ...props }: React.ComponentProps<typeof P.Item>) {
  return (
    <P.Item data-slot="select-item" className={cn('r', className)} {...props}>
      <P.ItemText>{children}</P.ItemText>
      <P.ItemIndicator asChild>
        <span className="k">
          <Icon name="check" size={14} />
        </span>
      </P.ItemIndicator>
    </P.Item>
  );
}

export function SelectSeparator({ className, ...props }: React.ComponentProps<typeof P.Separator>) {
  return <P.Separator data-slot="select-separator" className={cn('sep', className)} {...props} />;
}
