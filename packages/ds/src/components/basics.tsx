// Basic design-system pieces: Icon, Button, IconButton, Kbd, Spinner, Dot, Chip, Tile.
// Markup and class names follow the artifact's component previews (Button, IconButton, Kbd, Spinner, StatusChip).
import { type ButtonHTMLAttributes, forwardRef, type ReactNode } from 'react';
import { cn } from '../cn';
import { ICONS, type IconName } from '../icons';

export type { IconName };

export function Icon({
  name,
  size = 16,
  label,
}: {
  name: IconName;
  size?: 12 | 13 | 14 | 16 | 18 | 20 | 24 | 26 | 30;
  label?: string;
}) {
  return (
    <svg
      className={`i i-${name}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      // biome-ignore lint/security/noDangerouslySetInnerHtml: static, trusted path data from the design system
      dangerouslySetInnerHTML={{ __html: ICONS[name] }}
    />
  );
}

export function Spinner({ size = 16, label = 'Loading' }: { size?: 12 | 16 | 24 | 32; label?: string }) {
  return (
    <svg
      className={`spn s${size}`}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      role="status"
      aria-label={label}
    >
      <path d="M21 12a9 9 0 1 1-6.219-8.56" />
    </svg>
  );
}

/** One key, or a combination when given several. */
export function Kbd({ keys }: { keys: string | string[] }) {
  const list = Array.isArray(keys) ? keys : [keys];
  if (list.length === 1) return <kbd>{list[0]}</kbd>;
  return (
    <span className="kbdg">
      {list.map((k) => (
        <kbd key={k}>{k}</kbd>
      ))}
    </span>
  );
}

export type ButtonVariant =
  | 'primary'
  | 'accent'
  | 'secondary'
  | 'outline'
  | 'ghost'
  | 'danger-outline'
  | 'danger'
  | 'link';
const VARIANT: Record<ButtonVariant, string> = {
  primary: 'wh',
  accent: 'pri',
  secondary: '',
  outline: 'ol',
  ghost: 'gh',
  'danger-outline': 'ol dng',
  danger: 'dfill',
  link: 'lk',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'sm' | 'md' | 'lg';
  icon?: IconName;
  busy?: boolean;
  /** Keyboard shortcut shown after the label. */
  kbd?: string[];
}

/** Buttons: one white `primary` per view, `accent` for Start/Install/Send, `danger` only inside a confirm dialog. */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'secondary',
    size = 'md',
    icon,
    busy,
    kbd,
    className,
    children,
    disabled,
    type = 'button',
    ...rest
  },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(
        'pbtn',
        VARIANT[variant],
        size === 'sm' && 'btn-sm',
        size === 'lg' && 'btn-lg',
        className,
      )}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      {...rest}
    >
      {busy ? <Spinner size={16} label="Working" /> : icon ? <Icon name={icon} size={14} /> : null}
      {children}
      {kbd ? <Kbd keys={kbd} /> : null}
    </button>
  );
});

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: IconName;
  /** Required: icon buttons have no visible text. */
  label: string;
  variant?: 'plain' | 'outline' | 'soft' | 'accent' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  pressed?: boolean;
}
const IB: Record<NonNullable<IconButtonProps['variant']>, string> = {
  plain: '',
  outline: 'ol',
  soft: 'so',
  accent: 'pri',
  danger: 'dng',
};

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { icon, label, variant = 'plain', size = 'md', pressed, className, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn('ib', IB[variant], size === 'sm' && 'ib-sm', size === 'lg' && 'ib-lg', className)}
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      {...rest}
    >
      <Icon name={icon} size={size === 'sm' ? 14 : size === 'lg' ? 18 : 16} />
    </button>
  );
});

export type DotTone = 'running' | 'starting' | 'stopping' | 'error' | 'idle';
/** Status dot; always pair it with words. */
export function Dot({ tone }: { tone: DotTone }) {
  return <span className={cn('dot', tone !== 'idle' && tone)} aria-hidden="true" />;
}

export function Chip({ tone, children }: { tone?: DotTone; children: ReactNode }) {
  return (
    <span className="chip">
      {tone ? <Dot tone={tone} /> : null}
      {children}
    </span>
  );
}

/** Two-letter monogram tile on a hue at .22 alpha (server identity). */
export function Tile({ name, hue, size }: { name: string; hue: number; size?: number }) {
  const letters =
    name
      .replace(/[^A-Za-z0-9]/g, '')
      .slice(0, 2)
      .toUpperCase() || '?';
  return (
    <span
      className="tile"
      aria-hidden="true"
      style={{
        background: `hsl(${hue} 50% 50% / .22)`,
        ...(size ? { width: size, height: size, borderRadius: size <= 28 ? 8 : undefined } : {}),
      }}
    >
      {letters}
    </span>
  );
}

/** The Horizon mark (artifact Menubar `.dk-logo`, LoginPage `.hz`): takes `currentColor`; the logo cell sets `brand`. */
export function HorizonMark({ size = 26 }: { size?: number }) {
  return (
    <svg viewBox="0 0 48 32" width={size} height={(size * 32) / 48} aria-hidden="true">
      <path
        fill="currentColor"
        d="M8 22.5V15.6c0-1.3.7-2.4 1.8-3l12.4-6.9c1.1-.6 2.5-.6 3.6 0l12.4 6.9c1.1.6 1.8 1.7 1.8 3v6.9h-5.4c-.6 0-1.1-.3-1.4-.8l-2.3-3.7c-.6-1-1.4-1.7-2.4-2.3l-3.1-1.7c-1-.6-2.2-.6-3.2 0l-3.1 1.7c-1 .6-1.8 1.3-2.4 2.3l-2.3 3.7c-.3.5-.8.8-1.4.8z"
      />
      <rect x="2" y="25.5" width="44" height="4.5" rx="2.25" fill="currentColor" />
    </svg>
  );
}
