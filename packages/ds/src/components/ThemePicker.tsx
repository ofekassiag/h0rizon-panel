// ThemePicker (artifact ThemePicker): a radio group of cards with a small picture of each theme.
// Thumbnails are the one place swatch colours are written by hand (artifact rule); everything else reads tokens.
import { type CSSProperties, useRef } from 'react';
import { cn } from '../cn';
import { type ThemeChoice, useTheme } from '../theme';

const SW: Record<
  'dark' | 'light' | 'charcoal',
  { bg: string; c: string; t: string; m: string; s: string; a: string }
> = {
  dark: { bg: '#000', c: '#000', t: '#f2f3f5', m: '#8b9099', s: '#0d0f12', a: '#2f6df0' },
  light: { bg: '#edf1f9', c: '#fff', t: '#1b1f27', m: '#6b7280', s: '#f6f7f9', a: '#2563eb' },
  charcoal: { bg: '#1a1c1e', c: '#151515', t: '#ececec', m: '#afafaf', s: '#1e1f20', a: '#0a74da' },
};

function Thumb({ t }: { t: keyof typeof SW }) {
  const s = SW[t];
  const b = (bg: string): CSSProperties => ({ background: bg });
  return (
    <span className="thm" aria-hidden="true" style={b(s.bg)}>
      <i />
      <i className="tb">
        <b style={b(s.t)} />
        <b style={b(s.m)} />
        <b style={b(s.m)} />
      </i>
      <span className="c" style={b(s.c)}>
        <u style={{ width: '60%', background: s.t }} />
        <u style={{ width: '40%', background: s.m }} />
        <s style={b(s.s)} />
        <em style={b(s.a)} />
      </span>
    </span>
  );
}

const OPTIONS: { value: Exclude<ThemeChoice, 'system'>; label: string; note?: string }[] = [
  { value: 'dark', label: 'Dark', note: 'OLED' },
  { value: 'light', label: 'Light' },
  { value: 'charcoal', label: 'Charcoal' },
];

export function ThemePicker() {
  const { choice, setChoice } = useTheme();
  const ref = useRef<HTMLDivElement>(null);
  const current = choice === 'system' ? 'dark' : choice;
  const onKey = (e: React.KeyboardEvent) => {
    const step =
      e.key === 'ArrowRight' || e.key === 'ArrowDown'
        ? 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
          ? -1
          : 0;
    if (!step) return;
    e.preventDefault();
    const i = OPTIONS.findIndex((o) => o.value === current);
    const next = OPTIONS[(i + step + OPTIONS.length) % OPTIONS.length];
    if (!next) return;
    setChoice(next.value);
    ref.current?.querySelector<HTMLElement>(`[data-v="${next.value}"]`)?.focus();
  };
  return (
    <div className="thp" role="radiogroup" aria-label="Theme" ref={ref} onKeyDown={onKey}>
      {OPTIONS.map((o) => (
        <div
          key={o.value}
          data-v={o.value}
          className={cn('ckcard', o.value === choice && 'on')}
          role="radio"
          aria-checked={o.value === choice}
          tabIndex={o.value === current ? 0 : -1}
          onClick={() => setChoice(o.value)}
          onKeyDown={(e) => {
            if (e.key === ' ' || e.key === 'Enter') {
              e.preventDefault();
              setChoice(o.value);
            }
          }}
        >
          <Thumb t={o.value} />
          <span className="lbl">
            {o.label}
            {o.note ? <small>{o.note}</small> : null}
          </span>
        </div>
      ))}
    </div>
  );
}
