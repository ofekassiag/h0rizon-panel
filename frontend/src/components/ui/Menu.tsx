import { type ReactNode, useRef, useState } from 'react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@/components/shadcn/dropdown-menu';
import { Icon, type IconName } from './Icon';

export type MenuEntry =
  | {
      type: 'item';
      label: string;
      icon?: IconName;
      hint?: ReactNode;
      danger?: boolean;
      disabled?: boolean;
      onSelect: () => void;
    }
  | { type: 'label'; label: string }
  | { type: 'header'; content: ReactNode }
  | { type: 'sep' };

interface MenuProps {
  entries: MenuEntry[];
  /** Renders the trigger; spread `props` onto a <button>. */
  trigger: (props: {
    ref: React.Ref<HTMLButtonElement>;
    onClick: () => void;
    'aria-haspopup': 'menu';
    'aria-expanded': boolean;
  }) => ReactNode;
  placement?: 'bottom-start' | 'bottom-end' | 'right-end';
  label: string;
}

const PLACE = {
  'bottom-start': { side: 'bottom', align: 'start', sideOffset: 6 },
  'bottom-end': { side: 'bottom', align: 'end', sideOffset: 6 },
  'right-end': { side: 'right', align: 'end', sideOffset: 8 },
} as const;

/** A modal dialog opened from a menu item keeps focus: the menu must not pull it back to its trigger. */
const dialogOpen = () => !!document.querySelector('[role="dialog"][aria-modal="true"], [role="alertdialog"]');

/**
 * DS "one menu design everywhere": the shadcn/ui DropdownMenu (Radix) on the glass `.pop` surface with `.r` rows.
 * Radix gives roving focus, typeahead, arrows/Home/End/Enter/Esc and collision-aware placement; on phones
 * the menu becomes a bottom sheet (`.pop.sheet`).
 */
export function Menu({ entries, trigger, placement = 'bottom-start', label }: MenuProps) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const mobile = typeof window !== 'undefined' && window.matchMedia?.('(max-width: 860px)').matches;
  // Radix opens on pointerdown, so a menu that appears under the finger (the phone bottom sheet) would select
  // the item there on pointerup. Touch, pen and the sheet open on click instead, after the finger lifts.
  const onClickOpen = useRef(false);

  return (
    // non-modal like the old menu: no scroll lock or aria-hidden page; outside clicks still close it
    <DropdownMenu open={open} onOpenChange={setOpen} modal={false}>
      <DropdownMenuTrigger
        asChild
        onPointerDown={(e) => {
          onClickOpen.current = mobile || e.pointerType !== 'mouse';
          if (onClickOpen.current) e.preventDefault(); // skips Radix's pointerdown toggle
        }}
      >
        {trigger({
          ref: btn,
          onClick: () => {
            if (onClickOpen.current) setOpen((o) => !o);
            onClickOpen.current = false;
          },
          'aria-haspopup': 'menu',
          'aria-expanded': open,
        })}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        {...PLACE[placement]}
        aria-label={label}
        aria-labelledby={undefined}
        className={mobile ? 'sheet' : undefined}
        onCloseAutoFocus={(e) => {
          if (dialogOpen()) e.preventDefault();
        }}
      >
        {entries.map((e, idx) => {
          const key = `${e.type}-${idx}`;
          if (e.type === 'sep') return <DropdownMenuSeparator key={key} />;
          if (e.type === 'label') return <DropdownMenuLabel key={key}>{e.label}</DropdownMenuLabel>;
          if (e.type === 'header')
            return (
              <div key={key} className="r me">
                {e.content}
              </div>
            );
          return (
            <DropdownMenuItem
              key={key}
              variant={e.danger ? 'destructive' : 'default'}
              disabled={e.disabled}
              // after the menu has closed and returned focus to its trigger, so a dialog opened here
              // records the trigger (not a vanished menu item) as the place to return focus to
              onSelect={() => setTimeout(e.onSelect, 0)}
            >
              {e.icon ? <Icon name={e.icon} /> : null}
              {e.label}
              {e.hint ? <DropdownMenuShortcut>{e.hint}</DropdownMenuShortcut> : null}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
