import { useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { Icon } from '@/components/ui/Icon';
import { ApiError, api, unwrap } from '@/lib/api/client';
import { qk, usePublicSettings } from '@/lib/api/queries';
import {
  passkeysSupported,
  requestOptions,
  rpMatches,
  rpMismatchText,
  serializeCredential,
  webauthnError,
} from '@/lib/webauthn';
import { ForgotForm, RegisterForm } from './AuthForms';
import { CAPTCHA_FIRST, useCaptchaField } from './Turnstile';

type Step = { kind: 'password' } | { kind: 'totp'; token: string; methods: string[]; username: string };
/** Which second factor the user is entering. Calagopus accepts totp and email here (security keys stay on old.). */
export type Factor = 'totp' | 'email' | 'recovery';
export const firstFactor = (methods: string[]): Factor =>
  methods.includes('totp') ? 'totp' : methods.includes('email') ? 'email' : 'recovery';

/**
 * Login with Calagopus auth (POST /api/auth/login → optional /login/checkpoint).
 * Captcha providers other than "none" are not wired yet (plan.md §41 Q14) — we tell the user instead of failing silently.
 */
/**
 * Where to go after sign-in: a same-origin path only. Parsed with URL (not prefix checks) because
 * `/\\evil.com` and `/\t/evil.com` resolve to another origin.
 */
export function safeNext(next: string | null, origin = window.location.origin): string {
  const bad = (c: string) => c === '\\' || c.charCodeAt(0) < 0x20 || c.charCodeAt(0) === 0x7f;
  if (!next?.startsWith('/') || [...next].some(bad)) return '/';
  try {
    const u = new URL(next, origin);
    return u.origin === origin ? u.pathname + u.search + u.hash : '/';
  } catch {
    return '/';
  }
}

export function LoginPage() {
  const nav = useNavigate();
  const loc = useLocation();
  const qc = useQueryClient();
  const settings = usePublicSettings();
  const [step, setStep] = useState<Step>({ kind: 'password' });
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [factor, setFactor] = useState<Factor>('totp');
  const [sent, setSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const search = new URLSearchParams(loc.search);
  const next = search.get('next');
  const target = safeNext(next);
  const appName = settings.data?.app?.name ?? 'H0rizon';
  const captchaType = settings.data?.captcha_provider?.type;
  const captcha = useCaptchaField(settings.data?.captcha_provider);
  const captchaUnsupported = captcha.unavailable;
  // native forms with no captcha or Turnstile (rendered here); any other provider, or a Turnstile script
  // that can't load, sends people to old.
  const nativeForms =
    settings.data != null && !captcha.unavailable && settings.data.app?.password_login_enabled !== false;
  const canRegister = nativeForms && !!settings.data?.app?.registration_enabled;
  const mode = search.get('mode');
  /** on the native forgot/register forms, the footer shows only the classic-panel link */
  const inForm = nativeForms && (mode === 'forgot' || (mode === 'register' && canRegister));
  const keepNext = next ? `&next=${encodeURIComponent(next)}` : '';

  const done = async () => {
    await qc.invalidateQueries({ queryKey: qk.account });
    nav(target, { replace: true });
  };

  const fail = (e: unknown) =>
    setErr(e instanceof ApiError ? e.messages.join(' ') || 'Sign-in failed.' : 'Sign-in failed.');

  const passkeyOn = settings.data?.webauthn?.enabled !== false && passkeysSupported();
  const discoverable = settings.data?.webauthn?.allow_discoverable !== false;
  /** Passwordless sign-in with a passkey (`/auth/login/security-key[/discoverable]`). */
  const signInWithPasskey = async () => {
    if (!discoverable && !user.trim())
      return setErr('Enter your username or email first, then use your passkey.');
    setBusy(true);
    setErr(null);
    try {
      const useDiscoverable = discoverable && !user.trim();
      const ch = useDiscoverable
        ? await unwrap(api.GET('/api/auth/login/security-key/discoverable'))
        : await unwrap(api.GET('/api/auth/login/security-key', { params: { query: { user: user.trim() } } }));
      const opts = requestOptions(ch.options);
      const rp = opts.publicKey?.rpId;
      if (rp && !rpMatches(rp, location.hostname)) throw new Error(rpMismatchText(rp, location.hostname));
      const cred = (await navigator.credentials.get(opts)) as PublicKeyCredential | null;
      if (!cred) throw new Error('No passkey was used.');
      const body = { uuid: ch.uuid, public_key_credential: serializeCredential(cred) as never };
      if (useDiscoverable) await unwrap(api.POST('/api/auth/login/security-key/discoverable', { body }));
      else await unwrap(api.POST('/api/auth/login/security-key', { body }));
      await done();
    } catch (e2) {
      if (e2 instanceof ApiError) fail(e2);
      else setErr(webauthnError(e2));
    } finally {
      setBusy(false);
    }
  };

  const submitPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !password) return setErr('Enter your username or email and password.');
    if (captcha.needed && !captcha.token) return setErr(CAPTCHA_FIRST);
    setBusy(true);
    setErr(null);
    try {
      const r = await unwrap(
        api.POST('/api/auth/login', {
          body: { user, password, ...(captcha.token ? { captcha: captcha.token } : {}) },
        }),
      );
      if (r.type === 'completed') return await done();
      setStep({ kind: 'totp', token: r.token, methods: r.methods, username: r.user.username });
      setFactor(firstFactor(r.methods));
      setSent(false);
    } catch (e2) {
      fail(e2);
      if (captcha.needed) captcha.reset(); // the token was spent
    } finally {
      setBusy(false);
    }
  };

  const sendEmail = async () => {
    if (step.kind !== 'totp') return;
    setBusy(true);
    setErr(null);
    try {
      await unwrap(
        api.POST('/api/auth/login/checkpoint/email', { body: { confirmation_token: step.token } }),
      );
      setSent(true);
      setCooldown(60);
    } catch (e2) {
      fail(e2);
    } finally {
      setBusy(false);
    }
  };
  const switchTo = (f: Factor) => {
    setFactor(f);
    setCode('');
    setErr(null);
  };

  const submitCode = async (e: FormEvent) => {
    e.preventDefault();
    if (step.kind !== 'totp') return;
    if (factor === 'email' && !sent) return void sendEmail();
    if (factor === 'recovery' ? code.length !== 10 : code.length !== 6)
      return setErr(factor === 'recovery' ? 'Recovery codes are 10 characters.' : 'Enter the 6-digit code.');
    setBusy(true);
    setErr(null);
    try {
      await unwrap(
        api.POST('/api/auth/login/checkpoint', {
          body: {
            code,
            confirmation_token: step.token,
            method: factor === 'recovery' ? null : factor,
          },
        }),
      );
      await done();
    } catch (e2) {
      fail(e2);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="loginpg">
      <div className="loginbox">
        <h1 className="brand">
          <img src="/favicon.svg" alt="" width={28} height={28} />
          {appName}
        </h1>
        {mode === 'forgot' && nativeForms ? (
          <ForgotForm captcha={captcha} />
        ) : mode === 'register' && canRegister ? (
          <RegisterForm onDone={done} captcha={captcha} />
        ) : step.kind === 'password' ? (
          <form onSubmit={submitPassword} noValidate>
            <h2>Sign in</h2>
            <p className="wzsub">Manage your servers.</p>
            <div className="f">
              <label htmlFor="l-user">Username or email</label>
              <input
                id="l-user"
                className="pfld"
                autoComplete="username"
                autoFocus
                value={user}
                onChange={(e) => setUser(e.target.value)}
              />
              <label htmlFor="l-pass">Password</label>
              <input
                id="l-pass"
                className="pfld"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            {captcha.widget}
            {captchaUnsupported ? (
              <span className="bad">
                {captchaType === 'turnstile'
                  ? "The human check couldn't load here. "
                  : `This panel requires a captcha (${captchaType}) that H0rizon doesn't support yet. `}
                Sign in at <a href="https://old.ofekassiag.com">old.ofekassiag.com</a>.
              </span>
            ) : null}
            {err ? (
              <span className="bad" role="alert">
                {err}
              </span>
            ) : null}
            <button type="submit" className="pbtn wh submit" disabled={busy}>
              {busy ? 'Signing in…' : 'Sign in'}
            </button>
            {passkeyOn ? (
              <button
                type="button"
                className="pbtn ol submit"
                disabled={busy}
                onClick={() => void signInWithPasskey()}
                title={discoverable ? undefined : 'Enter your username first'}
              >
                <Icon name="lock" size={14} /> Sign in with a passkey
              </button>
            ) : null}
          </form>
        ) : (
          <form onSubmit={submitCode} noValidate>
            <h2>Two-factor check</h2>
            <p className="wzsub">
              {factor === 'totp' ? (
                <>
                  Enter the code from your authenticator app for <b>{step.username}</b>.
                </>
              ) : factor === 'email' ? (
                sent ? (
                  <>
                    We emailed a 6-digit code to the address on <b>{step.username}</b>. It expires soon.
                  </>
                ) : (
                  <>
                    We'll email a one-time code to the address on <b>{step.username}</b>.
                  </>
                )
              ) : (
                <>
                  Enter one of the 10-character recovery codes you saved for <b>{step.username}</b>. Each
                  works once.
                </>
              )}
            </p>
            {!step.methods.some((m) => m === 'totp' || m === 'email') ? (
              <span className="bad">
                Your account uses {step.methods.join(', ')}, which isn't supported here yet. Use{' '}
                <a href="https://old.ofekassiag.com">old.ofekassiag.com</a>, or a recovery code.
              </span>
            ) : null}
            {factor !== 'email' || sent ? (
              <div className="f">
                <label htmlFor="l-code">{factor === 'recovery' ? 'Recovery code' : 'Code'}</label>
                <input
                  id="l-code"
                  className="pfld mono"
                  inputMode={factor === 'recovery' ? 'text' : 'numeric'}
                  autoComplete="one-time-code"
                  autoFocus
                  maxLength={factor === 'recovery' ? 10 : 6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.trim())}
                />
              </div>
            ) : null}
            {err ? (
              <span className="bad" role="alert">
                {err}
              </span>
            ) : null}
            <button type="submit" className="pbtn wh submit" disabled={busy}>
              {factor === 'email' && !sent
                ? busy
                  ? 'Sending…'
                  : 'Email me a code'
                : busy
                  ? 'Checking…'
                  : 'Verify'}
            </button>
            <div className="loginfoot" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {factor === 'email' && sent ? (
                <button
                  type="button"
                  className="pbtn ol"
                  disabled={busy || cooldown > 0}
                  onClick={() => void sendEmail()}
                >
                  {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
                </button>
              ) : null}
              {factor !== 'totp' && step.methods.includes('totp') ? (
                <button type="button" className="pbtn ol" onClick={() => switchTo('totp')}>
                  Use authenticator app
                </button>
              ) : null}
              {factor !== 'email' && step.methods.includes('email') ? (
                <button type="button" className="pbtn ol" onClick={() => switchTo('email')}>
                  Email me a code instead
                </button>
              ) : null}
              {factor !== 'recovery' ? (
                <button type="button" className="pbtn ol" onClick={() => switchTo('recovery')}>
                  Use a recovery code
                </button>
              ) : null}
              <button
                type="button"
                className="pbtn ol"
                onClick={() => {
                  setStep({ kind: 'password' });
                  setCode('');
                  setErr(null);
                }}
              >
                <Icon name="back" size={14} /> Back
              </button>
            </div>
          </form>
        )}
        <p className="loginfoot">
          {inForm ? null : nativeForms ? (
            <Link to={`/login?mode=forgot${keepNext}`}>Forgot password?</Link>
          ) : (
            <a href="https://old.ofekassiag.com/auth/forgot-password">Forgot password?</a>
          )}
          {inForm ? null : canRegister ? (
            <>
              {' · '}
              <Link to={`/login?mode=register${keepNext}`}>Create an account</Link>
            </>
          ) : settings.data?.app?.registration_enabled ? (
            <>
              {' · '}
              <a href="https://old.ofekassiag.com/auth/register">Create an account</a>
            </>
          ) : null}
          {inForm ? '' : ' · '}Classic panel: <a href="https://old.ofekassiag.com">old.ofekassiag.com</a>
        </p>
      </div>
    </main>
  );
}
