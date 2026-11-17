// Feedback: Alert, EmptyState, Skeleton, ProgressBar, Tooltip, Tabs, Toast (store + host).
// Markup follows the artifact's Alert, EmptyState, Skeleton, ProgressBar, Tooltip, Tabs and Toast previews.

import { Tabs as TabsPrimitive } from 'radix-ui';
import { type CSSProperties, type ReactNode, useEffect, useId } from 'react';
import { create } from 'zustand';
import { cn } from '../cn';
import { useSlider } from '../motion';
import { Button, Icon, IconButton, type IconName, Spinner } from './basics';
import { Menu } from './overlays';

export type AlertTone = 'neutral' | 'info' | 'ok' | 'warn' | 'error';

/** Status tints only the icon (the `error` title is the one exception). One alert at a time per page. */
export function Alert({
  tone = 'neutral',
  icon,
  title,
  children,
  action,
}: {
  tone?: AlertTone;
  icon?: IconName | null;
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
}) {
  const def: Record<AlertTone, IconName> = {
    neutral: 'bulb',
    info: 'refresh',
    ok: 'check',
    warn: 'gauge',
    error: 'x',
  };
  const ic = icon === null ? null : (icon ?? def[tone]);
  return (
    <div
      className={cn(
        'alert',
        tone === 'info' && 'info',
        tone === 'ok' && 'ok',
        tone === 'warn' && 'warn',
        tone === 'error' && 'err',
        !ic && 'noic',
      )}
      role={tone === 'error' ? 'alert' : undefined}
    >
      {ic ? <Icon name={ic} size={16} /> : null}
      <div className="at">{title}</div>
      {children ? <div className="ad">{children}</div> : null}
      {action ? <div className="aa">{action}</div> : null}
    </div>
  );
}

/** Empty state: what is missing, why it matters, at most one primary action. */
export function EmptyState({
  icon = 'box',
  title,
  children,
  actions,
  accent,
  small,
}: {
  icon?: IconName;
  title: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  accent?: boolean;
  small?: boolean;
}) {
  return (
    <div className={cn('acard t5', small && 'sm')}>
      <span className={cn('ill', accent && 'acc')}>
        <Icon name={icon} size={small ? 20 : 26} />
      </span>
      <b>{title}</b>
      {children ? <p>{children}</p> : null}
      {actions ? <div className="ex">{actions}</div> : null}
    </div>
  );
}

/** Loading placeholder block; compose these into the final layout. */
export function Skeleton({
  w,
  h,
  r = 6,
  style,
}: {
  w: number | string;
  h: number;
  r?: number;
  style?: CSSProperties;
}) {
  return <span className="skel" style={{ width: w, height: h, borderRadius: r, ...style }} />;
}

export function ProgressBar({
  value,
  title,
  detail,
  hint,
  state = 'running',
}: {
  /** 0–100, or undefined for unknown length. */
  value?: number;
  title: ReactNode;
  detail?: ReactNode;
  hint?: ReactNode;
  state?: 'running' | 'done' | 'error';
}) {
  const pct = value === undefined ? undefined : Math.max(0, Math.min(100, value));
  const id = useId();
  return (
    <div
      className={cn(
        'pgb',
        pct === undefined && 'ind',
        state === 'done' && 'done',
        state === 'error' && 'err',
      )}
      style={pct === undefined ? undefined : ({ '--v': `${pct}%` } as CSSProperties)}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-labelledby={id}
    >
      <div className="top">
        <span id={id}>{title}</span>
        {detail ? <small>{detail}</small> : null}
      </div>
      <i />
      {hint ? <span className="hint">{hint}</span> : null}
    </div>
  );
}

/** Hover/focus tooltip (pure CSS `.tw.hov`). Phones have no tooltips: keep labels visible there. */
export function Tooltip({
  text,
  side = 'top',
  children,
}: {
  text: ReactNode;
  side?: 'top' | 'bottom' | 'left' | 'right';
  children: ReactNode;
}) {
  return (
    <span className="tw hov">
      {children}
      <span className="tt" data-side={side} role="tooltip">
        {text}
      </span>
    </span>
  );
}

export interface TabItem<T extends string> {
  value: T;
  label: ReactNode;
  count?: number;
}

/** In-page tabs: `line` under page headers, `pill` (`.tl`) inside cards, `vertical` for settings indexes. */
export function Tabs<T extends string>({
  label,
  items,
  value,
  onChange,
  variant = 'line',
  full,
  more,
  children,
}: {
  label: string;
  items: TabItem<T>[];
  value: T;
  onChange: (v: T) => void;
  variant?: 'line' | 'pill' | 'vertical';
  full?: boolean;
  /** Overflow tabs behind a `More ▾` menu at the end of a line tab bar (AdminServerDetail `.tline .more`). They stay
   *  real tabs (hidden triggers) so their panels keep their labels; the More button shows the open one's name. */
  more?: TabItem<T>[];
  children?: ReactNode;
}) {
  const inMore = more?.find((t) => t.value === value);
  const cls = variant === 'line' ? 'tline' : variant === 'pill' ? cn('tl', full && 'full') : 'tvert';
  const slide = useSlider<HTMLDivElement>(variant === 'vertical' ? null : value);
  return (
    <TabsPrimitive.Root
      value={value}
      onValueChange={(v) => onChange(v as T)}
      orientation={variant === 'vertical' ? 'vertical' : 'horizontal'}
    >
      <TabsPrimitive.List ref={slide} className={cls} aria-label={label}>
        {items.map((t) => (
          <TabsPrimitive.Trigger key={t.value} value={t.value} className={cn(t.value === value && 'on')}>
            {t.label}
            {t.count !== undefined ? <small> {t.count}</small> : null}
          </TabsPrimitive.Trigger>
        ))}
        {more?.length ? (
          <>
            <span hidden>
              {more.map((t) => (
                <TabsPrimitive.Trigger key={t.value} value={t.value} tabIndex={-1}>
                  {t.label}
                </TabsPrimitive.Trigger>
              ))}
            </span>
            <Menu
              trigger={
                <button
                  type="button"
                  role="tab"
                  aria-selected={!!inMore}
                  className={cn('more', inMore && 'on')}
                  aria-label={inMore ? `${String(inMore.label)}, more tabs` : 'More tabs'}
                >
                  {inMore ? inMore.label : 'More'}
                  <Icon name="chev" size={14} />
                </button>
              }
              items={more.map((t) => ({ label: String(t.label), onSelect: () => onChange(t.value) }))}
            />
          </>
        ) : null}
      </TabsPrimitive.List>
      {children}
    </TabsPrimitive.Root>
  );
}
export const TabPanel = ({ value, children }: { value: string; children: ReactNode }) => (
  <TabsPrimitive.Content value={value} className="tpanel">
    {children}
  </TabsPrimitive.Content>
);

// ---- Toasts -------------------------------------------------------------------------------------------------

export interface ToastInput {
  title: string;
  description?: string;
  tone?: 'ok' | 'error' | 'info' | 'working';
  action?: { label: string; onClick: () => void };
  /** ms; default 4 s, 8 s with an action, errors stay until dismissed. */
  duration?: number;
}
interface ToastItem extends ToastInput {
  id: number;
}
interface ToastState {
  items: ToastItem[];
  push: (t: ToastInput) => number;
  update: (id: number, t: Partial<ToastInput>) => void;
  dismiss: (id: number) => void;
  clear: () => void;
}
let nextId = 1;
export const useToasts = create<ToastState>((set) => ({
  items: [],
  push: (t) => {
    const id = nextId++;
    // at most three, newest on top
    set((s) => ({ items: [{ ...t, id }, ...s.items].slice(0, 3) }));
    return id;
  },
  update: (id, t) => set((s) => ({ items: s.items.map((i) => (i.id === id ? { ...i, ...t } : i)) })),
  dismiss: (id) => set((s) => ({ items: s.items.filter((i) => i.id !== id) })),
  clear: () => set({ items: [] }),
}));

/** Show a toast. Past tense for what happened ("Saved server.properties"). */
export const toast = (t: ToastInput) => useToasts.getState().push(t);

function ToastView({ item }: { item: ToastItem }) {
  const dismiss = useToasts((s) => s.dismiss);
  useEffect(() => {
    const ms =
      item.duration ?? (item.tone === 'error' || item.tone === 'working' ? 0 : item.action ? 8000 : 4000);
    if (!ms) return;
    const t = setTimeout(() => dismiss(item.id), ms);
    return () => clearTimeout(t);
  }, [item.id, item.duration, item.tone, item.action, dismiss]);
  return (
    <div className="toast" role={item.tone === 'error' ? 'alert' : 'status'}>
      <span className={cn('ti', item.tone === 'ok' && 'ok', item.tone === 'error' && 'bad')}>
        {item.tone === 'working' ? (
          <Spinner size={16} label="Working" />
        ) : (
          <Icon name={item.tone === 'error' ? 'x' : item.tone === 'ok' ? 'check' : 'bell'} size={16} />
        )}
      </span>
      <div className="tb2">
        <b>{item.title}</b>
        {item.description ? <small>{item.description}</small> : null}
      </div>
      {item.action ? (
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            item.action?.onClick();
            dismiss(item.id);
          }}
        >
          {item.action.label}
        </Button>
      ) : null}
      <IconButton icon="x" label="Dismiss" size="sm" onClick={() => dismiss(item.id)} />
    </div>
  );
}

/** Mount once near the root. Bottom-right on desktop, bottom-centre above the nav on phones. */
export function Toaster() {
  const items = useToasts((s) => s.items);
  return (
    <div className="h0-toasts" aria-live="polite">
      {items.map((i) => (
        <ToastView key={i.id} item={i} />
      ))}
    </div>
  );
}
