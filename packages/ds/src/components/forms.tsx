// Form pieces: Field (label + control + help/ok/error), Input, Checkbox, Switch, SwitchRow, Segmented, ToggleGroup,
// SearchPill. Markup follows the artifact's Field, Checkbox, Toggles, Segmented, ToggleGroup and SearchPill previews.

import { forwardRef, type InputHTMLAttributes, type ReactNode, useId } from 'react';
import { cn } from '../cn';
import { useSlider } from '../motion';
import { Icon, type IconName } from './basics';

export interface FieldProps {
  label: ReactNode;
  /** Muted help line under the control. Replaced by `error` or `ok` when set. */
  hint?: ReactNode;
  error?: ReactNode;
  ok?: ReactNode;
  /** Right side of the label row (a counter or a link). */
  aside?: ReactNode;
  /** Renders the control; gets the ids to wire up. */
  children: (ids: { id: string; describedBy?: string; invalid: boolean }) => ReactNode;
}

/** A labelled control. Errors say how to fix it and sit under the field, never in a toast. */
export function Field({ label, hint, error, ok, aside, children }: FieldProps) {
  const id = useId();
  const msgId = `${id}-m`;
  const msg = error ?? ok ?? hint;
  return (
    <div className="fl">
      {aside ? (
        <div className="lblrow">
          {/* the preview sets this weight inline: a label beside a link keeps the weight of a plain label */}
          <label htmlFor={id} style={{ fontWeight: 600 }}>
            {label}
          </label>
          <span className="hint">{aside}</span>
        </div>
      ) : (
        <label htmlFor={id}>{label}</label>
      )}
      {children({ id, describedBy: msg ? msgId : undefined, invalid: Boolean(error) })}
      {error ? (
        <span className="ferr" id={msgId}>
          <Icon name="x" size={13} />
          {error}
        </span>
      ) : ok ? (
        <span className="fok" id={msgId}>
          <Icon name="check" size={13} />
          {ok}
        </span>
      ) : hint ? (
        <span className="hint" id={msgId}>
          {hint}
        </span>
      ) : null}
    </div>
  );
}

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  lead?: IconName;
  tail?: ReactNode;
  mono?: boolean;
  invalid?: boolean;
}

/** Recessed 40px input; optional leading icon and trailing buttons. */
export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { lead, tail, mono, invalid, className, ...rest },
  ref,
) {
  const input = (
    <input
      ref={ref}
      className={cn('inp', mono && 'mono', tail ? 'has-tail' : null, className)}
      aria-invalid={invalid || undefined}
      {...rest}
    />
  );
  if (!lead && !tail) return input;
  return (
    <div className={cn('fx', !lead && 'nolead')}>
      {lead ? (
        <span className="lead">
          <Icon name={lead} size={16} />
        </span>
      ) : null}
      {input}
      {tail ? <span className="tail">{tail}</span> : null}
    </div>
  );
});

export function Checkbox({
  checked,
  onChange,
  label,
  disabled,
  invalid,
}: {
  checked: boolean | 'mixed';
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
  invalid?: boolean;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      className={cn('cb', checked === true && 'on', checked === 'mixed' && 'mix')}
      aria-checked={checked}
      aria-label={label}
      aria-invalid={invalid || undefined}
      disabled={disabled}
      onClick={() => onChange(checked !== true)}
    />
  );
}

/** Checkbox with a bold label and a muted line (`.ckf`), optionally as a card. */
export function CheckField({
  checked,
  onChange,
  title,
  description,
  disabled,
  card,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  title: string;
  description?: string;
  disabled?: boolean;
  card?: boolean;
}) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the control is the role=checkbox button inside
    <label className={cn('ckf', card && 'ckcard', disabled && 'dis')}>
      <Checkbox checked={checked} onChange={onChange} label={title} disabled={disabled} />
      <span>
        <b>{title}</b>
        {description ? <small>{description}</small> : null}
      </span>
    </label>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span className={cn('sw', checked && 'on')}>
        <i />
      </span>
    </button>
  );
}

/** A switch row for a `.lst` group: title and muted line on the left, the switch on the right. */
export function SwitchRow(props: {
  title: string;
  description?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="swr">
      <div className="grow">
        <b>{props.title}</b>
        {props.description ? (
          <small className="hint" style={{ display: 'block' }}>
            {props.description}
          </small>
        ) : null}
      </div>
      <Switch
        checked={props.checked}
        onChange={props.onChange}
        label={props.title}
        disabled={props.disabled}
      />
    </div>
  );
}

export interface Choice<T extends string> {
  value: T;
  label: ReactNode;
  /** Accessible name when the label is an icon. */
  aria?: string;
  disabled?: boolean;
}

function moveFocus<T extends string>(
  e: React.KeyboardEvent,
  options: Choice<T>[],
  value: T,
  set: (v: T) => void,
) {
  const enabled = options.filter((o) => !o.disabled);
  const i = enabled.findIndex((o) => o.value === value);
  const step =
    e.key === 'ArrowRight' || e.key === 'ArrowDown'
      ? 1
      : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
        ? -1
        : 0;
  if (!step || !enabled.length) return;
  e.preventDefault();
  const dir =
    (e.currentTarget as HTMLElement).closest('[dir=rtl]') && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
      ? -step
      : step;
  const next = enabled[(i + dir + enabled.length) % enabled.length];
  if (next) {
    set(next.value);
    const btn = (e.currentTarget as HTMLElement).querySelector<HTMLButtonElement>(
      `[data-v="${CSS.escape(next.value)}"]`,
    );
    btn?.focus();
  }
}

/** Form choice between a few options (`.seg`). For view and range filters use ToggleGroup. */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Choice<T>[];
  value: T;
  onChange: (v: T) => void;
}) {
  const ref = useSlider<HTMLDivElement>(value);
  return (
    <div
      ref={ref}
      className="seg"
      role="radiogroup"
      aria-label={label}
      onKeyDown={(e) => moveFocus(e, options, value, onChange)}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          data-v={o.value}
          className={cn(o.value === value && 'on')}
          aria-checked={o.value === value}
          aria-label={o.aria}
          tabIndex={o.value === value ? 0 : -1}
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A dialog's mode switch under its header (AdminDialogs "Import egg": `.rtabs`), e.g. Upload / Paste JSON. Pass it
 *  as RichDialog `tabs`. Same keyboard and radio semantics as Segmented, with the sliding indicator. */
export function DialogTabs<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Choice<T>[];
  value: T;
  onChange: (v: T) => void;
}) {
  const ref = useSlider<HTMLDivElement>(value);
  return (
    <div
      ref={ref}
      className="rtabs"
      role="radiogroup"
      aria-label={label}
      onKeyDown={(e) => moveFocus(e, options, value, onChange)}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          data-v={o.value}
          className={cn(o.value === value && 'on')}
          aria-checked={o.value === value}
          tabIndex={o.value === value ? 0 : -1}
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Range and view filters (`.tg`). */
export function ToggleGroup<T extends string>({
  label,
  options,
  value,
  onChange,
  outline,
  small,
}: {
  label: string;
  options: Choice<T>[];
  value: T;
  onChange: (v: T) => void;
  outline?: boolean;
  small?: boolean;
}) {
  return (
    <div
      className={cn('tg', outline && 'ol', small && 'tg-sm')}
      role="radiogroup"
      aria-label={label}
      onKeyDown={(e) => moveFocus(e, options, value, onChange)}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          data-v={o.value}
          aria-checked={o.value === value}
          aria-label={o.aria}
          tabIndex={o.value === value ? 0 : -1}
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Search field (`.spill`) with an optional key hint. */
export const SearchPill = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement> & { label: string; hotkey?: string }
>(function SearchPill({ label, hotkey, className, ...rest }, ref) {
  return (
    <div className={cn('spill', className)}>
      <Icon name="search" size={16} />
      <input ref={ref} aria-label={label} placeholder={label} {...rest} />
      {hotkey ? <kbd>{hotkey}</kbd> : null}
    </div>
  );
});
