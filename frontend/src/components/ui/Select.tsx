import type { ReactNode } from 'react';
import {
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  Select as SelectRoot,
  SelectTrigger,
  SelectValue,
} from '@/components/shadcn/select';
import { cn } from '@/lib/utils';

export interface SelectOption {
  value: string;
  label: ReactNode;
  disabled?: boolean;
}
export interface SelectOptionGroup {
  group: string;
  options: SelectOption[];
}

/** Radix forbids "" as an item value; options with value "" (e.g. "Choose…", "Custom") use this instead. */
const EMPTY = '__h0_empty__';
const enc = (v: string) => (v === '' ? EMPTY : v);
const dec = (v: string) => (v === EMPTY ? '' : v);

/**
 * The DS dropdown (rule 5: never a native `<select>`), built on shadcn/ui Select. Same shape as a controlled
 * native select: `value` plus `onChange(value)`, with flat options or labelled groups (optgroup).
 * The trigger is a `combobox` named by `aria-label` or by a `<label htmlFor={id}>`.
 */
export function Select({
  value,
  onChange,
  options,
  id,
  className,
  disabled,
  placeholder,
  'aria-label': ariaLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  options: (SelectOption | SelectOptionGroup)[];
  id?: string;
  className?: string;
  disabled?: boolean;
  placeholder?: ReactNode;
  'aria-label'?: string;
}) {
  const item = (o: SelectOption) => (
    <SelectItem key={o.value} value={enc(o.value)} disabled={o.disabled}>
      {o.label}
    </SelectItem>
  );
  return (
    <SelectRoot value={enc(value)} onValueChange={(v) => onChange(dec(v))} disabled={disabled}>
      <SelectTrigger id={id} aria-label={ariaLabel} className={cn(className)}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) =>
          'group' in o ? (
            <SelectGroup key={`g-${o.group}`}>
              <SelectLabel>{o.group}</SelectLabel>
              {o.options.map(item)}
            </SelectGroup>
          ) : (
            item(o)
          ),
        )}
      </SelectContent>
    </SelectRoot>
  );
}
