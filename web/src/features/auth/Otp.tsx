// The six-box code input (design system TwoFactorStep `.otp`), shared by sign-in and two-step setup.
import { Fragment, useState } from 'react';

/** Six boxes (design system TwoFactorStep `.otp`) over one real input, so paste, autofill and screen readers work. */
export function OtpBoxes({
  value,
  bad,
  onChange,
}: {
  value: string;
  bad: boolean;
  onChange: (v: string) => void;
}) {
  const [focused, setFocused] = useState(true);
  const cells = Array.from({ length: 6 }, (_, i) => value[i] ?? '');
  const caret = Math.min(value.length, 5);
  return (
    <div className={`otp h0-otp${bad ? ' bad' : ''}`}>
      {cells.map((c, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: fixed six positions
        <Fragment key={i}>
          {i === 3 ? <i aria-hidden="true" /> : null}
          <span aria-hidden="true" className={focused && i === caret && !bad ? 'on' : undefined}>
            {c}
          </span>
        </Fragment>
      ))}
      <input
        aria-label="6-digit code"
        aria-invalid={bad || undefined}
        inputMode="numeric"
        autoComplete="one-time-code"
        autoFocus
        maxLength={6}
        value={value}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}
