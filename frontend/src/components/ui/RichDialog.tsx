import type { ReactNode } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/shadcn/dialog';
import { cn } from '@/lib/utils';
import { Icon, type IconName } from './Icon';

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
  footerStart,
  icon,
  bodyClassName,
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
  /** left-aligned area of the footer (progress hint) */
  footerStart?: ReactNode;
  /** icon in a tinted circle before the title; also turns the header into a bar under a divider */
  icon?: IconName;
  /** extra class on the body, e.g. to make it a padding-free grid */
  bodyClassName?: string;
  onClose: () => void;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  /** blocks closing while something is being saved */
  busy?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent
        className={cn('rdlg', `rdlg-${size}`, className)}
        {...(description ? {} : { 'aria-describedby': undefined })}
      >
        <header className={cn('rdlg-hd', icon && 'rdlg-hd-bar')}>
          {icon ? (
            <span className="rdlg-ic" aria-hidden="true">
              <Icon name={icon} size={18} />
            </span>
          ) : null}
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
        <div className={cn('rdlg-body', bodyClassName)}>{children}</div>
        {footer || footerStart ? (
          <footer className="rdlg-ft">
            {footerStart ? <div className="rdlg-ft-start">{footerStart}</div> : null}
            {footer}
          </footer>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
