import { type ReactNode, useId, useRef, useState } from 'react';
import { create } from 'zustand';
import { Button } from '@/components/shadcn/button';
import { Checkbox } from '@/components/shadcn/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/shadcn/dialog';
import { Label } from '@/components/shadcn/label';
import { Select } from './Select';

/**
 * DS dialog (.pbox.dlg) on shadcn/ui Dialog: solid surface, centered pill actions, Esc/scrim to cancel, focus trapped.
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

  const focusFirst = () => {
    const el = inputRef.current;
    if (el) {
      el.focus();
      const v = el.value;
      const dot = v.lastIndexOf('.');
      if (req.input?.select === 'stem' && dot > 0) el.setSelectionRange(0, dot);
      else el.select();
    } else box.current?.querySelector<HTMLButtonElement>('[data-ok]')?.focus();
  };

  const finish = (ok: boolean) => {
    if (ok && error) {
      setTouched(true);
      return;
    }
    close(null);
    req.resolve(ok ? { value: value.trim(), checked, choice } : null);
  };

  // shadcn/ui Dialog (Radix): focus trap, scroll lock, Esc and outside click, focus returned on close
  return (
    <Dialog open onOpenChange={(o) => !o && finish(false)}>
      <DialogContent
        ref={box}
        aria-modal="true"
        {...(req.message ? {} : { 'aria-describedby': undefined })}
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          focusFirst();
        }}
      >
        <DialogTitle>{req.title}</DialogTitle>
        {req.message ? <DialogDescription>{req.message}</DialogDescription> : null}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            finish(true);
          }}
        >
          {req.input ? (
            <div className="f" style={{ textAlign: 'left', marginBottom: 16 }}>
              <Label htmlFor={`${titleId}-in`}>{req.input.label}</Label>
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
              <Label htmlFor={`${titleId}-ch`}>{req.choice.label}</Label>
              <Select id={`${titleId}-ch`} value={choice} onChange={setChoice} options={req.choice.options} />
            </div>
          ) : null}
          {req.hint ? (
            <p className="mute" style={{ textAlign: 'left', margin: '-8px 0 16px', wordBreak: 'break-all' }}>
              {req.hint(value.trim(), choice)}
            </p>
          ) : null}
          {req.checkbox ? (
            <div className="swb" style={{ marginBottom: 16 }}>
              <Checkbox
                id={`${titleId}-cb`}
                checked={checked}
                onCheckedChange={(c) => setChecked(c === true)}
              />
              <Label htmlFor={`${titleId}-cb`}>{req.checkbox.label}</Label>
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => finish(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              data-ok
              variant={req.danger ? 'danger' : 'primary'}
              disabled={touched && !!error}
            >
              {req.confirmLabel ?? 'OK'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Cancels any open dialog (its promise resolves to null). Used between tests and on sign-out. */
export function closeAllDialogs() {
  const cur = useDialogs.getState().current;
  useDialogs.getState().set(null);
  cur?.resolve(null);
}

export function DialogHost() {
  const current = useDialogs((s) => s.current);
  return current ? <DialogView key={current.title + String(current.input?.value)} req={current} /> : null;
}
