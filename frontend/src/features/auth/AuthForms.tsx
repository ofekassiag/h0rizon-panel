import { type FormEvent, useState } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/shadcn/button';
import { Input } from '@/components/shadcn/input';
import { Label } from '@/components/shadcn/label';
import { ApiError, api, unwrap } from '@/lib/api/client';
import { CAPTCHA_FIRST, type CaptchaField } from './Turnstile';

/**
 * Forgot-password and sign-up forms (`POST /api/auth/password/forgot`, `POST /api/auth/register`;
 * payloads per release-1.2.9 register.rs / password/forgot.rs). Shown with no captcha or with Turnstile
 * (`captcha` token in the body); for other providers the login page links to old. The reset email links to `/auth/reset-password`, which
 * Caddy sends to old.ofekassiag.com with the token intact. Register sets the session cookie itself.
 */
export const USERNAME_RE = /^[a-zA-Z0-9_]{3,15}$/;
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateRegister(f: { username: string; email: string; password: string; confirm: string }) {
  if (!USERNAME_RE.test(f.username)) return 'Usernames are 3–15 letters, digits or _.';
  if (!EMAIL_RE.test(f.email.trim())) return 'Enter a valid email address.';
  if (f.password.length < 8) return 'Passwords are at least 8 characters.';
  if (f.password.length > 512) return 'Passwords are at most 512 characters.';
  if (f.password !== f.confirm) return 'The passwords do not match.';
  return null;
}

const msg = (e: unknown, fallback: string) =>
  e instanceof ApiError ? e.messages.join(' ') || fallback : fallback;

export function ForgotForm({ captcha }: { captcha: CaptchaField }) {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!EMAIL_RE.test(email.trim())) return setErr('Enter a valid email address.');
    if (captcha.needed && !captcha.token) return setErr(CAPTCHA_FIRST);
    setBusy(true);
    setErr(null);
    try {
      await unwrap(
        api.POST('/api/auth/password/forgot', {
          body: { email: email.trim(), ...(captcha.token ? { captcha: captcha.token } : {}) } as never,
        }),
      );
      setSent(true);
    } catch (e2) {
      setErr(msg(e2, 'Could not send the email.'));
      if (captcha.needed) captcha.reset();
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} noValidate>
      <h2>Reset your password</h2>
      {sent ? (
        <p className="wzsub" role="status">
          If an account uses <b>{email.trim()}</b>, an email with a reset link is on its way. The link opens
          the classic panel to set the new password.
        </p>
      ) : (
        <>
          <p className="wzsub">We'll email you a link to set a new password.</p>
          <div className="f">
            <Label htmlFor="f-email">Email</Label>
            <Input
              id="f-email"
              className="pfld"
              type="email"
              autoComplete="email"
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          {captcha.widget}
          {err ? (
            <span className="bad" role="alert">
              {err}
            </span>
          ) : null}
          <Button type="submit" variant="primary" block disabled={busy}>
            {busy ? 'Sending…' : 'Send reset link'}
          </Button>
        </>
      )}
      <Button asChild variant="outline" block>
        <Link to="/login">Back to sign in</Link>
      </Button>
    </form>
  );
}

export function RegisterForm({ onDone, captcha }: { onDone: () => Promise<void>; captcha: CaptchaField }) {
  const [f, setF] = useState({ username: '', email: '', first: '', last: '', password: '', confirm: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF({ ...f, [k]: e.target.value });
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const bad = validateRegister(f);
    if (bad) return setErr(bad);
    if (captcha.needed && !captcha.token) return setErr(CAPTCHA_FIRST);
    setBusy(true);
    setErr(null);
    try {
      await unwrap(
        api.POST('/api/auth/register', {
          body: {
            username: f.username,
            email: f.email.trim(),
            name_first: f.first.trim() || null,
            name_last: f.last.trim() || null,
            password: f.password,
            ...(captcha.token ? { captcha: captcha.token } : {}),
          } as never,
        }),
      );
      await onDone();
    } catch (e2) {
      setErr(msg(e2, 'Could not create the account.'));
      if (captcha.needed) captcha.reset();
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} noValidate>
      <h2>Create an account</h2>
      <p className="wzsub">You can be invited to servers once you have an account.</p>
      <div className="f">
        <Label htmlFor="r-user">Username</Label>
        <Input
          id="r-user"
          className="pfld"
          autoComplete="username"
          autoFocus
          maxLength={15}
          value={f.username}
          onChange={set('username')}
        />
        <Label htmlFor="r-email">Email</Label>
        <Input
          id="r-email"
          className="pfld"
          type="email"
          autoComplete="email"
          value={f.email}
          onChange={set('email')}
        />
        <Label htmlFor="r-first">First name (optional)</Label>
        <Input
          id="r-first"
          className="pfld"
          autoComplete="given-name"
          maxLength={255}
          value={f.first}
          onChange={set('first')}
        />
        <Label htmlFor="r-last">Last name (optional)</Label>
        <Input
          id="r-last"
          className="pfld"
          autoComplete="family-name"
          maxLength={255}
          value={f.last}
          onChange={set('last')}
        />
        <Label htmlFor="r-pass">Password</Label>
        <Input
          id="r-pass"
          className="pfld"
          type="password"
          autoComplete="new-password"
          value={f.password}
          onChange={set('password')}
        />
        <Label htmlFor="r-confirm">Confirm password</Label>
        <Input
          id="r-confirm"
          className="pfld"
          type="password"
          autoComplete="new-password"
          value={f.confirm}
          onChange={set('confirm')}
        />
      </div>
      {captcha.widget}
      {err ? (
        <span className="bad" role="alert">
          {err}
        </span>
      ) : null}
      <Button type="submit" variant="primary" block disabled={busy}>
        {busy ? 'Creating…' : 'Create account'}
      </Button>
      <Button asChild variant="outline" block>
        <Link to="/login">I already have an account</Link>
      </Button>
    </form>
  );
}
