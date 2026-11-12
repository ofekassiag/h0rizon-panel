import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';

/**
 * DS dialog (.pbox.dlg): solid surface, centered pill actions, Esc/scrim to cancel, focus trapped.
 * Imperative helpers: `await confirmDialog({...})` and `await promptDialog({...})`.
 */
interface DialogReq {
  title: string;
  message?: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  input?: {
    label: string;
    value?: string;
    placeholder?: string;
    validate?: (v: string) => string | null;
    select?: 'all' | 'stem';
  };
  checkbox?: { label: string; value?: boolean };
  /** Optional dropdown (e.g. archive format); its value is returned as `choice`. */
  choice?: { label: string; value: string; options: { value: string; label: string }[] };
  /** Live hint under the fields, from the current input and choice. */
  hint?: (value: string, choice: string) => ReactNode;
  resolve: (v: { value: string; checked: boolean; choice: string } | null) => void;
}

const useDialogs = create<{ current: DialogReq | null; set: (d: DialogReq | null) => void }>((set) => ({
  current: null,
  set: (current) => set({ current }),
}));

export function confirmDialog(
  opts: Omit<DialogReq, 'resolve' | 'input'>,
): Promise<{ checked: boolean } | null> {
  return new Promise((resolve) =>
    useDialogs.getState().set({ ...opts, resolve: (v) => resolve(v && { checked: v.checked }) }),
  );
}

export function promptDialog(
  opts: Omit<DialogReq, 'resolve' | 'input'> & { input: NonNullable<DialogReq['input']> },
): Promise<string | null> {
  return new Promise((resolve) =>
    useDialogs.getState().set({ ...opts, resolve: (v) => resolve(v ? v.value : null) }),
  );
}

/** Text input plus optional dropdown/checkbox; resolves with all three. */
export function formDialog(
  opts: Omit<DialogReq, 'resolve'>,
): Promise<{ value: string; checked: boolean; choice: string } | null> {
  return new Promise((resolve) => useDialogs.getState().set({ ...opts, resolve }));
}

function DialogView({ req }: { req: DialogReq }) {
  const [value, setValue] = useState(req.input?.value ?? '');
  const [checked, setChecked] = useState(req.checkbox?.value ?? false);
  const [choice, setChoice] = useState(req.choice?.value ?? '');
  const [touched, setTouched] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const close = useDialogs((s) => s.set);
  const error = req.input?.validate ? req.input.validate(value) : null;

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const el = inputRef.current;
    if (el) {
      el.focus();
      const v = el.value;
      const dot = v.lastIndexOf('.');
      if (req.input?.select === 'stem' && dot > 0) el.setSelectionRange(0, dot);
      else el.select();
    } else box.current?.querySelector<HTMLButtonElement>('[data-ok]')?.focus();
    return () => prev?.focus?.();
  }, [req]);

  const finish = (ok: boolean) => {
    if (ok && error) {
      setTouched(true);
      return;
    }
    close(null);
    req.resolve(ok ? { value: value.trim(), checked, choice } : null);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      finish(false);
    } else if (e.key === 'Tab') {
      const f = [...(box.current?.querySelectorAll<HTMLElement>('button, input, select') ?? [])].filter(
        (x) => !x.hasAttribute('disabled'),
      );
      const first = f[0];
      const last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    }
  };

  return createPortal(
    <div className="scrim" onPointerDown={(e) => e.target === e.currentTarget && finish(false)}>
      <div
        ref={box}
        className="pbox dlg"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={onKeyDown}
      >
        <h2 id={titleId}>{req.title}</h2>
        {req.message ? <p>{req.message}</p> : null}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            finish(true);
          }}
        >
          {req.input ? (
            <div className="f" style={{ textAlign: 'left', marginBottom: 16 }}>
              <label htmlFor={`${titleId}-in`}>{req.input.label}</label>
              <input
                id={`${titleId}-in`}
                ref={inputRef}
                className="mono"
                value={value}
                placeholder={req.input.placeholder}
                onChange={(e) => {
                  setValue(e.target.value);
                  setTouched(true);
                }}
                aria-invalid={touched && !!error}
                autoComplete="off"
                spellCheck={false}
              />
              {touched && error ? <span className="bad">{error}</span> : null}
            </div>
          ) : null}
          {req.choice ? (
            <div className="f" style={{ textAlign: 'left', marginBottom: 16 }}>
              <label htmlFor={`${titleId}-ch`}>{req.choice.label}</label>
              <select
                id={`${titleId}-ch`}
                className="sel"
                value={choice}
                onChange={(e) => setChoice(e.target.value)}
              >
                {req.choice.options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          {req.hint ? (
            <p className="mute" style={{ textAlign: 'left', margin: '-8px 0 16px', wordBreak: 'break-all' }}>
              {req.hint(value.trim(), choice)}
            </p>
          ) : null}
          {req.checkbox ? (
            <button
              type="button"
              role="checkbox"
              aria-checked={checked}
              className="swb"
              style={{ marginBottom: 16 }}
              onClick={() => setChecked(!checked)}
            >
              <span className={checked ? 'cb on' : 'cb'} /> {req.checkbox.label}
            </button>
          ) : null}
          <div className="dacts">
            <button type="button" className="pbtn" onClick={() => finish(false)}>
              Cancel
            </button>
            <button
              type="submit"
              data-ok
              className={req.danger ? 'pbtn dngf' : 'pbtn wh'}
              disabled={touched && !!error}
            >
              {req.confirmLabel ?? 'OK'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}

export function DialogHost() {
  const current = useDialogs((s) => s.current);
  return current ? <DialogView key={current.title + String(current.input?.value)} req={current} /> : null;
}
