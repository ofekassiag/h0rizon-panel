import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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

/** DS "one menu design everywhere": glass .pop, roles menu/menuitem, arrows/Home/End/Enter/Esc. */
export function Menu({ entries, trigger, placement = 'bottom-start', label }: MenuProps) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);

  const close = useCallback((focus = true) => {
    setOpen(false);
    if (focus) btn.current?.focus();
  }, []);

  useLayoutEffect(() => {
    if (!open || !btn.current || !pop.current) return;
    const a = btn.current.getBoundingClientRect();
    const p = pop.current.getBoundingClientRect();
    let top = a.bottom + 6;
    let left = placement === 'bottom-end' ? a.right - p.width : a.left;
    if (placement === 'right-end') {
      top = a.bottom - p.height;
      left = a.right + 8;
    }
    top = Math.max(8, Math.min(top, window.innerHeight - p.height - 8));
    left = Math.max(8, Math.min(left, window.innerWidth - p.width - 8));
    setPos({ top, left });
    pop.current.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')?.focus();
  }, [open, placement]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!pop.current?.contains(t) && !btn.current?.contains(t)) close(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open, close]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const items = [
      ...(pop.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? []),
    ];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    const go = (n: number) => items[(n + items.length) % items.length]?.focus();
    if (e.key === 'ArrowDown') go(i + 1);
    else if (e.key === 'ArrowUp') go(i - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(items.length - 1);
    else if (e.key === 'Escape' || e.key === 'Tab') close(e.key === 'Escape');
    else return;
    e.preventDefault();
  };

  const mobile = typeof window !== 'undefined' && window.matchMedia?.('(max-width: 860px)').matches;

  return (
    <>
      {trigger({
        ref: btn,
        onClick: () => setOpen((v) => !v),
        'aria-haspopup': 'menu',
        'aria-expanded': open,
      })}
      {open
        ? createPortal(
            <div
              ref={pop}
              className={mobile ? 'pop sheet' : 'pop'}
              role="menu"
              aria-label={label}
              tabIndex={-1}
              onKeyDown={onKeyDown}
              style={{ position: 'fixed', top: pos?.top ?? -9999, left: pos?.left ?? -9999 }}
            >
              {entries.map((e, idx) => {
                const key = `${e.type}-${idx}`;
                if (e.type === 'sep') return <hr key={key} />;
                if (e.type === 'label')
                  return (
                    <div key={key} className="ml">
                      {e.label}
                    </div>
                  );
                if (e.type === 'header')
                  return (
                    <div key={key} className="r me">
                      {e.content}
                    </div>
                  );
                return (
                  <button
                    key={key}
                    type="button"
                    role="menuitem"
                    className={e.danger ? 'r dgr' : 'r'}
                    disabled={e.disabled}
                    onClick={() => {
                      close();
                      e.onSelect();
                    }}
                  >
                    {e.icon ? <Icon name={e.icon} /> : null}
                    {e.label}
                    {e.hint ? <span className="k">{e.hint}</span> : null}
                  </button>
                );
              })}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
