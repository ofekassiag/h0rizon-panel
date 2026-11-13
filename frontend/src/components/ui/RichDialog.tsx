import type { ReactNode } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/shadcn/dialog';
import { cn } from '@/lib/utils';
import { Icon } from './Icon';

export interface RichTab {
  id: string;
  label: string;
  disabled?: boolean;
}

/**
 * Rich dialog (owner reference, 2026-11-13): left-aligned title with a close button, muted description, an optional
 * full-width segmented tab bar, a scrolling body of labelled fields with helper text, and a footer bar under a
 * divider with right-aligned actions (Cancel, then one primary). Built on the shadcn Dialog (focus trap, Esc,
 * scrim click, focus return). Use it for every pick-and-do flow; `confirmDialog` and friends share the same look.
 */
export function RichDialog({
  title,
  description,
  tabs,
  tab,
  onTab,
  footer,
  onClose,
  size = 'md',
  busy = false,
  className,
  children,
}: {
  title: string;
  description?: ReactNode;
  tabs?: RichTab[];
  tab?: string;
  onTab?: (id: string) => void;
  footer?: ReactNode;
  onClose: () => void;
  size?: 'sm' | 'md' | 'lg';
  /** blocks closing while something is being saved */
  busy?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className={cn('rdlg', `rdlg-${size}`, className)}>
        <header className="rdlg-hd">
          <div className="rdlg-ti">
            <DialogTitle>{title}</DialogTitle>
            {description ? <DialogDescription>{description}</DialogDescription> : null}
          </div>
          <button type="button" className="rdlg-x" aria-label="Close" disabled={busy} onClick={onClose}>
            <Icon name="x" size={16} />
          </button>
        </header>
        {tabs?.length ? (
          <div className="rtabs" role="group" aria-label="Sections">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                className={t.id === tab ? 'on' : undefined}
                aria-pressed={t.id === tab}
                disabled={t.disabled}
                onClick={() => onTab?.(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
        ) : null}
        <div className="rdlg-body">{children}</div>
        {footer ? <footer className="rdlg-ft">{footer}</footer> : null}
      </DialogContent>
    </Dialog>
  );
}
