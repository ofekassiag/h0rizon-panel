// Sign in / Create account / Forgot password (design system LoginPage: split page, brand panel + form) and the
// second step (TwoFactorStep). Calagopus auth, as v1 (verified in a real browser 2026-11-11):
//   POST /api/auth/login → completed | two_factor_required(token, methods) → POST /api/auth/login/checkpoint
//   passkeys: GET/POST /api/auth/login/security-key[/discoverable]; email code: POST …/checkpoint/email
//   register: POST /api/auth/register (sets the session cookie); forgot: POST /api/auth/password/forgot
// The reset link in the email opens /auth/reset-password, which Caddy sends to old. with the token.
import { ApiError, api, unwrap } from '@h0/core/api/client';
import {
  passkeysSupported,
  requestOptions,
  rpMatches,
  rpMismatchText,
  serializeCredential,
  webauthnError,
} from '@h0/core/webauthn';
import { Button, Field, HorizonMark, Icon, Input, Segmented } from '@h0/ds';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { type FormEvent, useEffect, useState } from 'react';
import { qk, usePublicSettings } from '@/api/queries';
import { CLASSIC } from '@/app/handoff';
import { type Factor, firstFactor, safeNext, validateRegister } from './next';
import { useCaptchaField } from './Turnstile';

type Mode = 'signin' | 'register' | 'forgot';
type Checkpoint = { token: string; methods: string[]; username: string };

const errText = (e: unknown, fallback: string) =>
  e instanceof ApiError ? e.messages.join(' ') || fallback : e instanceof Error ? e.message : fallback;

function ErrLine({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <span className="ferr" role="alert">
      <Icon name="x" size={13} />
      {text}
    </span>
  );
}

function PasswordInput(p: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete: string;
  describedBy?: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <Input
      id={p.id}
      lead="lock"
      type={show ? 'text' : 'password'}
      autoComplete={p.autoComplete}
      aria-describedby={p.describedBy}
      value={p.value}
      onChange={(e) => p.onChange(e.target.value)}
      tail={
        <button
          className="ib"
          type="button"
          aria-label={show ? 'Hide password' : 'Show password'}
          onClick={() => setShow((s) => !s)}
        >
          <Icon name="eye" size={16} />
        </button>
      }
    />
  );
}

function BrandPanel({ appName }: { appName: string }) {
  return (
    <div className="lg2-art">
      <div>
        <div className="brand">
          <span className="hz">
            <HorizonMark size={30} />
          </span>
          {appName}
        </div>
      </div>
      <div>
        <h1>Your Minecraft servers, in one calm place.</h1>
        <p>
          Start, back up and grow your servers. Install plugins in a click and see who’s playing right now.
        </p>
      </div>
      <div />
    </div>
  );
}

export function LoginPage() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const search = useSearch({ strict: false }) as { next?: string; mode?: string };
  const settings = usePublicSettings();
  const [mode, setMode] = useState<Mode>(
    search.mode === 'register' ? 'register' : search.mode === 'forgot' ? 'forgot' : 'signin',
  );
  const [cp, setCp] = useState<Checkpoint | null>(null);
  const [user, setUser] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sentReset, setSentReset] = useState(false);
  const target = safeNext(search.next ?? null);
  const s = settings.data;
  const appName = s?.app?.name ?? 'H0rizon';
  const captcha = useCaptchaField(s?.captcha_provider, mode === 'signin');
  const native = s != null && !captcha.unavailable && s.app?.password_login_enabled !== false;
  const canRegister = native && !!s?.app?.registration_enabled;
  const passkeyOn = s?.webauthn?.enabled !== false && passkeysSupported();
  const discoverable = s?.webauthn?.allow_discoverable !== false;

  const done = async () => {
    await qc.invalidateQueries({ queryKey: qk.account });
    await nav({ to: target, replace: true });
  };
  const switchMode = (m: Mode) => {
    setMode(m);
    setErr(null);
    setSentReset(false);
  };
  const needCaptcha = () => captcha.needed && !captcha.token;

  const signInWithPasskey = async () => {
    if (!discoverable && !user.trim())
      return setErr('Enter your username or email first, then use your passkey.');
    setBusy(true);
    setErr(null);
    try {
      const useDisc = discoverable && !user.trim();
      const ch = useDisc
        ? await unwrap(api.GET('/api/auth/login/security-key/discoverable'))
        : await unwrap(api.GET('/api/auth/login/security-key', { params: { query: { user: user.trim() } } }));
      const opts = requestOptions(ch.options);
      const rp = opts.publicKey?.rpId;
      if (rp && !rpMatches(rp, location.hostname)) throw new Error(rpMismatchText(rp, location.hostname));
      const cred = (await navigator.credentials.get(opts)) as PublicKeyCredential | null;
      if (!cred) throw new Error('No passkey was used.');
      const body = { uuid: ch.uuid, public_key_credential: serializeCredential(cred) as never };
      if (useDisc) await unwrap(api.POST('/api/auth/login/security-key/discoverable', { body }));
      else await unwrap(api.POST('/api/auth/login/security-key', { body }));
      await done();
    } catch (e) {
      setErr(e instanceof ApiError ? errText(e, 'Sign-in failed.') : webauthnError(e));
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (mode === 'signin') {
      if (!user || !password) return setErr('Enter your username or email and password.');
      if (needCaptcha()) return setErr('Checking you’re human… try again in a moment.');
      setBusy(true);
      try {
        const r = await unwrap(
          api.POST('/api/auth/login', {
            body: { user, password, ...(captcha.token ? { captcha: captcha.token } : {}) },
          }),
        );
        if (r.type === 'completed') return await done();
        setCp({ token: r.token, methods: r.methods, username: r.user.username });
      } catch (e2) {
        setErr(errText(e2, 'Sign-in failed.'));
        if (captcha.needed) captcha.reset(); // the token was spent
      } finally {
        setBusy(false);
      }
    } else if (mode === 'register') {
      const bad = validateRegister({ username: user, email, password });
      if (bad) return setErr(bad);
      if (needCaptcha()) return setErr('Complete the check above first.');
      setBusy(true);
      try {
        await unwrap(
          api.POST('/api/auth/register', {
            body: {
              username: user,
              email: email.trim(),
              password,
              ...(captcha.token ? { captcha: captcha.token } : {}),
            } as never,
          }),
        );
        await done();
      } catch (e2) {
        setErr(errText(e2, 'Could not create the account.'));
        if (captcha.needed) captcha.reset();
      } finally {
        setBusy(false);
      }
    } else {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setErr('Enter a valid email address.');
      if (needCaptcha()) return setErr('Complete the check above first.');
      setBusy(true);
      try {
        await unwrap(
          api.POST('/api/auth/password/forgot', {
            body: { email: email.trim(), ...(captcha.token ? { captcha: captcha.token } : {}) } as never,
          }),
        );
        setSentReset(true);
      } catch (e2) {
        setErr(errText(e2, 'Could not send the email.'));
        if (captcha.needed) captcha.reset();
      } finally {
        setBusy(false);
      }
    }
  };

  const footer = (
    <div className="lg2-ft">
      <a className="lnk hint" href={CLASSIC}>
        Classic panel
      </a>
    </div>
  );

  let body: React.ReactNode;
  if (cp) {
    body = <TwoFactorStep cp={cp} onBack={() => setCp(null)} onDone={done} />;
  } else if (settings.isPending) {
    body = <div className="lg2-box" aria-busy="true" />;
  } else if (!native) {
    body = (
      <div className="lg2-box">
        <div className="hd">
          <h2>Sign in on the classic panel</h2>
          <p>This panel’s sign-in options aren’t available here yet.</p>
        </div>
        <a className="pbtn wh wfull" href={`${CLASSIC}/login`}>
          Open classic sign-in
        </a>
      </div>
    );
  } else {
    body = (
      <form className="lg2-box" onSubmit={submit} noValidate>
        {mode !== 'forgot' && canRegister ? (
          <Segmented
            label="Account"
            value={mode}
            onChange={(m) => switchMode(m as Mode)}
            options={[
              { value: 'signin', label: 'Sign in' },
              { value: 'register', label: 'Create account' },
            ]}
          />
        ) : null}
        <div className="hd">
          <h2>
            {mode === 'signin'
              ? 'Welcome back'
              : mode === 'register'
                ? 'Create your account'
                : 'Reset your password'}
          </h2>
          <p>
            {mode === 'signin'
              ? 'Sign in to manage your servers.'
              : mode === 'register'
                ? 'It takes a minute.'
                : 'We’ll email you a link to choose a new one.'}
          </p>
        </div>
        {mode === 'signin' && passkeyOn ? (
          <>
            <button className="lg2-pk" type="button" onClick={signInWithPasskey} disabled={busy}>
              <span className="ti">
                <Icon name="key" size={18} />
              </span>
              <span>
                <b>Sign in with a passkey</b>
                <small>Face, fingerprint or security key</small>
              </span>
              <Icon name="chevr" size={16} />
            </button>
            <div className="or">or use your password</div>
          </>
        ) : null}
        {mode === 'forgot' && sentReset ? (
          <p className="mute" role="status">
            If an account uses that address, a reset link is on its way. Check your inbox.
          </p>
        ) : null}
        {mode !== 'forgot' ? (
          <Field
            label={mode === 'signin' ? 'Username or email' : 'Username'}
            hint={mode === 'register' ? '3–15 letters, numbers or _' : undefined}
          >
            {({ id, describedBy }) => (
              <Input
                id={id}
                lead="at"
                autoComplete="username"
                aria-describedby={describedBy}
                value={user}
                onChange={(e) => setUser(e.target.value)}
                autoFocus
              />
            )}
          </Field>
        ) : null}
        {mode !== 'signin' ? (
          <Field label="Email">
            {({ id }) => (
              <Input
                id={id}
                lead="mail"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            )}
          </Field>
        ) : null}
        {mode !== 'forgot' ? (
          <Field
            label="Password"
            aside={
              mode === 'signin' ? (
                <button type="button" className="lnk" onClick={() => switchMode('forgot')}>
                  Forgot password?
                </button>
              ) : undefined
            }
            hint={mode === 'register' ? 'At least 8 characters' : undefined}
          >
            {({ id, describedBy }) => (
              <PasswordInput
                id={id}
                describedBy={describedBy}
                value={password}
                onChange={setPassword}
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              />
            )}
          </Field>
        ) : null}
        {captcha.widget}
        <ErrLine text={err} />
        <Button type="submit" variant="primary" className="wfull" busy={busy}>
          {busy
            ? mode === 'signin'
              ? 'Signing in…'
              : mode === 'register'
                ? 'Creating account…'
                : 'Sending…'
            : mode === 'signin'
              ? 'Sign in'
              : mode === 'register'
                ? 'Create account'
                : 'Send reset link'}
        </Button>
        {mode === 'forgot' ? (
          <div className="fine">
            <button type="button" className="lnk" onClick={() => switchMode('signin')}>
              Back to sign in
            </button>
          </div>
        ) : null}
        {footer}
      </form>
    );
  }

  return (
    <main id="main" className="h0-auth" tabIndex={-1}>
      <div className="lg2">
        <BrandPanel appName={appName} />
        <div className="lg2-f">{body}</div>
      </div>
    </main>
  );
}

const FACTOR_LABEL: Record<Factor, { label: string; icon: 'key' | 'mail' | 'list' }> = {
  totp: { label: 'App', icon: 'key' },
  email: { label: 'Email', icon: 'mail' },
  recovery: { label: 'Recovery', icon: 'list' },
};

/** Second step (design system TwoFactorStep): who is signing in, one tab per method, a 6-digit code or a recovery code. */
function TwoFactorStep({
  cp,
  onBack,
  onDone,
}: {
  cp: Checkpoint;
  onBack: () => void;
  onDone: () => Promise<void>;
}) {
  const [factor, setFactor] = useState<Factor>(firstFactor(cp.methods));
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);
  const factors = (['totp', 'email', 'recovery'] as Factor[]).filter(
    (f) => f === 'recovery' || cp.methods.includes(f),
  );

  const sendEmail = async () => {
    setBusy(true);
    setErr(null);
    try {
      await unwrap(api.POST('/api/auth/login/checkpoint/email', { body: { confirmation_token: cp.token } }));
      setSent(true);
      setCooldown(60);
    } catch (e) {
      setErr(errText(e, 'Could not send the code.'));
    } finally {
      setBusy(false);
    }
  };
  const verify = async (value = code) => {
    if (factor === 'recovery' ? value.length !== 10 : value.length !== 6)
      return setErr(factor === 'recovery' ? 'Recovery codes are 10 characters.' : 'Enter the 6-digit code.');
    setBusy(true);
    setErr(null);
    try {
      await unwrap(
        api.POST('/api/auth/login/checkpoint', {
          body: { code: value, confirmation_token: cp.token, method: factor === 'recovery' ? null : factor },
        }),
      );
      await onDone();
    } catch (e) {
      setErr(errText(e, 'That code didn’t work.'));
      setCode('');
    } finally {
      setBusy(false);
    }
  };
  const onCode = (v: string) => {
    const clean =
      factor === 'recovery' ? v.replace(/\s/g, '').slice(0, 10) : v.replace(/\D/g, '').slice(0, 6);
    setCode(clean);
    if (factor !== 'recovery' && clean.length === 6 && !busy) void verify(clean); // auto-submit at six digits
  };

  return (
    <form
      className="tf h0-tf"
      onSubmit={(e) => {
        e.preventDefault();
        if (factor === 'email' && !sent) void sendEmail();
        else void verify();
      }}
      noValidate
    >
      <div className="tf-who">
        <span className="av">{cp.username.slice(0, 2).toUpperCase()}</span>
        <b>{cp.username}</b>
        <button type="button" className="lnk" onClick={onBack}>
          Not you?
        </button>
      </div>
      <span className="tf-ic">
        <Icon name={factor === 'email' ? 'mail' : 'shield'} size={24} />
      </span>
      <div className="hd">
        <h2>{factor === 'email' ? 'Check your email' : 'Two-step check'}</h2>
        <p>
          {factor === 'totp'
            ? 'Enter the 6-digit code from your authenticator app.'
            : factor === 'email'
              ? sent
                ? 'We sent a 6-digit code to your email.'
                : 'We’ll email you a 6-digit code.'
              : 'Enter one of your 10-character recovery codes.'}
        </p>
      </div>
      {factors.length > 1 ? (
        <div className="tf-m" role="tablist" aria-label="Method">
          {factors.map((f) => (
            <button
              key={f}
              type="button"
              role="tab"
              aria-selected={f === factor}
              onClick={() => {
                setFactor(f);
                setCode('');
                setErr(null);
              }}
            >
              <Icon name={FACTOR_LABEL[f].icon} size={16} />
              {FACTOR_LABEL[f].label}
            </button>
          ))}
        </div>
      ) : null}
      {factor === 'email' && !sent ? null : (
        <Field label={factor === 'recovery' ? 'Recovery code' : 'Code'}>
          {({ id }) => (
            <Input
              id={id}
              className="h0-code"
              mono
              inputMode={factor === 'recovery' ? 'text' : 'numeric'}
              autoComplete="one-time-code"
              autoFocus
              value={code}
              invalid={Boolean(err)}
              onChange={(e) => onCode(e.target.value)}
              placeholder={factor === 'recovery' ? 'xxxxxxxxxx' : '••••••'}
            />
          )}
        </Field>
      )}
      <ErrLine text={err} />
      <Button type="submit" variant="primary" className="wfull" busy={busy}>
        {factor === 'email' && !sent ? 'Send code' : busy ? 'Verifying…' : 'Verify'}
      </Button>
      <div className="fine">
        {factor === 'email' && sent ? (
          cooldown > 0 ? (
            `Nothing yet? Resend in ${cooldown} s`
          ) : (
            <button type="button" className="lnk" onClick={() => void sendEmail()}>
              Resend code
            </button>
          )
        ) : factor === 'totp' ? (
          'Codes change every 30 seconds. Check your phone’s clock is right.'
        ) : null}
      </div>
    </form>
  );
}
