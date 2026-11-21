// Sign in / Create account / Forgot password (design system LoginPage: split page, brand panel + form) and the
// second step (TwoFactorStep). Calagopus auth, as v1 (verified in a real browser 2026-11-11):
//   POST /api/auth/login → completed | two_factor_required(token, methods) → POST /api/auth/login/checkpoint
//   passkeys: GET/POST /api/auth/login/security-key[/discoverable]; email code: POST …/checkpoint/email
//   register: POST /api/auth/register (sets the session cookie); forgot: POST /api/auth/password/forgot
// The reset link in the email opens /auth/reset-password?token=… (Calagopus `{app.url}/auth/reset-password`,
// forgot.rs [Verified: panel release-1.2.9]); this page answers it: POST /api/auth/password/reset {token, new_password}.
import { ApiError, api, unwrap } from '@h0/core/api/client';
import { branding } from '@h0/core/branding';
import {
  passkeysSupported,
  requestOptions,
  rpMatches,
  rpMismatchText,
  serializeCredential,
  webauthnError,
} from '@h0/core/webauthn';
import { Button, CheckField, Field, Head, Icon, Input, rng, Segmented, Spark } from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { type FormEvent, useEffect, useState } from 'react';
import { BrandMark, useBranding } from '@/api/branding';
import { useNodesOnline } from '@/api/extras';
import { qk, usePublicSettings } from '@/api/queries';
import { type Factor, firstFactor, safeNext, validateRegister } from './next';
import { OtpBoxes } from './Otp';
import { markSignIn, rememberChoice } from './remember';
import { useCaptchaField } from './Turnstile';

type Mode = 'signin' | 'register' | 'forgot';
type Checkpoint = { token: string; methods: string[]; username: string };

/** Where Calagopus' OAuth callback sends people (`/auth/login?error=…`, _oauth_provider_.rs [Verified: panel 1.2.9]). */
const OAUTH_ERRORS: Record<string, string> = {
  security_key_required: 'This account signs in with a passkey. Use your passkey instead.',
  registration_disabled: 'No account is linked to that sign-in yet, and new accounts are switched off.',
  user_already_exists: 'An account with that email already exists. Sign in with your password, then link it.',
};

/** `/auth/login/checkpoint?data=` after an OAuth sign-in that needs the second step: base64 JSON {user, token, methods}. */
export function parseCheckpoint(data: string | undefined): Checkpoint | null {
  if (!data) return null;
  try {
    const j = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(data), (c) => c.charCodeAt(0))));
    if (typeof j?.token !== 'string' || !Array.isArray(j?.methods)) return null;
    return { token: j.token, methods: j.methods.map(String), username: String(j.user?.username ?? '') };
  } catch {
    return null;
  }
}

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

// the preview's sparkline data (LoginPage preview script: rng(4), 40 points, chart colour 3)
const BRAND_SPARK = (() => {
  const r = rng(4);
  return Array.from({ length: 40 }, (_, i) => 10 + i * 0.3 + Math.sin(i / 4) * 4 + r() * 3);
})();

function BrandPanel({ appName, online }: { appName: string; online: boolean }) {
  // the extension's public count (v1.2 `nodes/online`); left out without it
  const nodes = useNodesOnline().data;
  const b = useBranding();
  // design system LoginPage: brand, headline, and the floating cards as a picture of what the panel does
  // (decorative, hidden from assistive tech, like the preview).
  return (
    <div
      className={b.banner ? 'lg2-art h0-banner' : 'lg2-art'}
      style={
        b.banner
          ? {
              backgroundImage: `linear-gradient(rgb(0 0 0 / .35), rgb(0 0 0 / .55)), url("${encodeURI(b.banner)}")`,
            }
          : undefined
      }
    >
      <div>
        <div className="brand">
          <span className="hz">
            <BrandMark size={30} />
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
      <div className="lg2-fl" aria-hidden="true">
        <div className="lg2-c" style={{ insetInlineStart: 0, top: 10, width: 250 }}>
          <div className="row">
            <span className="tile">SU</span>
            <span className="grow">
              <b>survival-smp</b>
              <br />
              <small>Paper 1.21.4</small>
            </span>
            <span className="dot running" />
          </div>
          <div className="sp">
            <Spark values={BRAND_SPARK} c={3} />
          </div>
          <small>18 of 40 players online</small>
        </div>
        <div className="lg2-c" style={{ insetInlineStart: 200, top: 150, width: 240 }}>
          <div className="row">
            <Icon name="shield" size={16} />
            <span className="grow">
              <b>Backup finished</b>
              <br />
              <small>04:00 · 2.4 GB · 41 s</small>
            </span>
          </div>
        </div>
        <div className="lg2-c" style={{ insetInlineStart: 30, top: 226 }}>
          <div className="row">
            <span className="heads">
              <Head name="Steve" size={22} />
              <Head name="Alex" size={22} />
              <Head name="Mia" size={22} />
            </span>
            <small>Steve, Alex and 16 more are playing</small>
          </div>
        </div>
      </div>
      {/* the panel answered its settings request, so it is up; the node count is the extension's public one */}
      {online ? (
        <div className="lg2-st">
          <span className="dot" />
          All systems normal
          {nodes != null && nodes > 0 ? ` · ${nodes} ${nodes === 1 ? 'node' : 'nodes'} online` : ''}
        </div>
      ) : null}
    </div>
  );
}

/** Choose a new password from the emailed link (same frame as the sign-in box). */
function ResetBox({ token, footer }: { token: string; footer: React.ReactNode }) {
  const nav = useNavigate();
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const valid = /^[A-Za-z0-9]{96}$/.test(token);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (password.length < 8) return setErr('Use at least 8 characters.');
    if (password !== again) return setErr('The two passwords don’t match.');
    setBusy(true);
    try {
      await unwrap(api.POST('/api/auth/password/reset', { body: { token, new_password: password } }));
      setOk(true);
    } catch (e2) {
      setErr(errText(e2, 'That link has expired or was already used. Ask for a new one.'));
    } finally {
      setBusy(false);
    }
  };
  const toLogin = (mode?: 'forgot') => nav({ to: '/login', search: mode ? { mode } : {}, replace: true });
  if (!valid || ok)
    return (
      <div className="lg2-box">
        <div className="hd">
          <h2>{ok ? 'Password changed' : 'This link doesn’t work'}</h2>
          <p>
            {ok
              ? 'You can sign in with your new password now.'
              : 'It may be cut off or already used. Ask for a new reset link.'}
          </p>
        </div>
        <Button variant="primary" className="wfull" onClick={() => toLogin(ok ? undefined : 'forgot')}>
          {ok ? 'Sign in' : 'Send a new link'}
        </Button>
        {footer}
      </div>
    );
  return (
    <form className="lg2-box" onSubmit={submit} noValidate>
      <div className="hd">
        <h2>Choose a new password</h2>
        <p>Pick something you don’t use anywhere else.</p>
      </div>
      <Field label="New password" hint="At least 8 characters">
        {({ id, describedBy }) => (
          <PasswordInput
            id={id}
            describedBy={describedBy}
            value={password}
            onChange={setPassword}
            autoComplete="new-password"
          />
        )}
      </Field>
      <Field label="Type it again">
        {({ id }) => <PasswordInput id={id} value={again} onChange={setAgain} autoComplete="new-password" />}
      </Field>
      <ErrLine text={err} />
      <Button type="submit" variant="primary" className="wfull" busy={busy}>
        {busy ? 'Saving…' : 'Save new password'}
      </Button>
      <div className="fine">
        <button type="button" className="lnk" onClick={() => toLogin()}>
          Back to sign in
        </button>
      </div>
      {footer}
    </form>
  );
}

/** `/auth/verify-email?token=` from the verification email (POST /api/auth/email/verify). */
function VerifyBox({ token, footer }: { token: string; footer: React.ReactNode }) {
  const nav = useNavigate();
  const q = useQuery({
    queryKey: ['auth', 'verify-email', token],
    queryFn: () => unwrap(api.POST('/api/auth/email/verify', { body: { token } })),
    retry: false,
    staleTime: Number.POSITIVE_INFINITY,
    enabled: token.length === 96,
  });
  const ok = q.isSuccess;
  return (
    <div className="lg2-box" aria-busy={q.isFetching}>
      <div className="hd">
        <h2>{q.isFetching ? 'Checking your link…' : ok ? 'Email confirmed' : 'This link doesn’t work'}</h2>
        <p>
          {q.isFetching
            ? 'One moment.'
            : ok
              ? `${q.data.email} is confirmed. Thanks!`
              : 'It may have expired or been used already. Sign in to send a new one.'}
        </p>
      </div>
      {q.isFetching ? null : (
        <Button variant="primary" className="wfull" onClick={() => nav({ to: '/', replace: true })}>
          Continue
        </Button>
      )}
      {footer}
    </div>
  );
}

export function LoginPage({
  resetToken,
  verifyToken,
  checkpoint,
}: {
  resetToken?: string;
  verifyToken?: string;
  checkpoint?: string;
} = {}) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const search = useSearch({ strict: false }) as { next?: string; mode?: string; error?: string };
  const settings = usePublicSettings();
  const [modeAsked, setMode] = useState<Mode>(
    search.mode === 'register' ? 'register' : search.mode === 'forgot' ? 'forgot' : 'signin',
  );
  const [cp, setCp] = useState<Checkpoint | null>(() => parseCheckpoint(checkpoint));
  const [user, setUser] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [err, setErr] = useState<string | null>(() =>
    search.error ? (OAUTH_ERRORS[search.error] ?? 'That sign-in didn’t work. Try again.') : null,
  );
  const [sentReset, setSentReset] = useState(false);
  const providers = useQuery({
    queryKey: ['auth', 'oauth-providers'],
    queryFn: () => unwrap(api.GET('/api/auth/oauth')).then((d) => d.oauth_providers),
    staleTime: 5 * 60_000,
  });
  const target = safeNext(search.next ?? null);
  const s = settings.data;
  const appName = branding(s?.app).name;
  const native = s != null && s.app?.password_login_enabled !== false;
  // Create account and Forgot password need password sign-in (stock authenticationRoutes hides them without it)
  const mode: Mode = native || !s ? modeAsked : 'signin';
  const captcha = useCaptchaField(s?.captcha_provider, mode === 'signin');
  const canRegister = native && !!s?.app?.registration_enabled;
  const passkeyOn = s?.webauthn?.enabled !== false && passkeysSupported();
  const discoverable = s?.webauthn?.allow_discoverable !== false;

  const [remember, setRemember] = useState(rememberChoice);
  const done = async () => {
    markSignIn(remember);
    await qc.invalidateQueries({ queryKey: qk.account });
    await nav({ to: target, replace: true });
  };
  const [slideIn, setSlideIn] = useState('');
  const switchMode = (m: Mode) => {
    const order: Record<Mode, number> = { signin: 0, register: 1, forgot: 1 };
    setSlideIn(order[m] >= order[mode] ? 'h0-in-r' : 'h0-in-l');
    setMode(m);
    setErr(null);
    setSentReset(false);
  };
  /** The primary stays enabled; without a token yet it waits for the captcha ("Checking…"), as the Captcha spec says. */
  const captchaToken = async (): Promise<string | null | false> => {
    if (!captcha.needed) return null;
    if (captcha.token) return captcha.token;
    setChecking(true);
    try {
      return (await captcha.waitToken()) ?? false;
    } finally {
      setChecking(false);
    }
  };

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
    if (!native) {
      if (passkeyOn) void signInWithPasskey(); // Enter in the username field with password sign-in off
      return;
    }
    if (mode === 'signin') {
      if (!user || !password) return setErr('Enter your username or email and password.');
      const tok = await captchaToken();
      if (tok === false) return setErr('We couldn’t check you’re human. Try again.');
      setBusy(true);
      try {
        const r = await unwrap(
          api.POST('/api/auth/login', {
            body: { user, password, ...(tok ? { captcha: tok } : {}) },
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
      const tok = await captchaToken();
      if (tok === false) return setErr('We couldn’t check you’re human. Try again.');
      setBusy(true);
      try {
        await unwrap(
          api.POST('/api/auth/register', {
            body: {
              username: user,
              email: email.trim(),
              password,
              ...(tok ? { captcha: tok } : {}),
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
      const tok = await captchaToken();
      if (tok === false) return setErr('We couldn’t check you’re human. Try again.');
      setBusy(true);
      try {
        await unwrap(
          api.POST('/api/auth/password/forgot', {
            body: { email: email.trim(), ...(tok ? { captcha: tok } : {}) } as never,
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
      <Link className="lnk hint" to="/terms">
        Terms
      </Link>
      <Link className="lnk hint" to="/privacy">
        Privacy
      </Link>
      <Link className="lnk hint" to="/status">
        Status
      </Link>
    </div>
  );

  let body: React.ReactNode;
  if (resetToken !== undefined) {
    body = <ResetBox token={resetToken} footer={footer} />;
  } else if (verifyToken !== undefined) {
    body = <VerifyBox token={verifyToken} footer={footer} />;
  } else if (cp) {
    body = <TwoFactorStep cp={cp} onBack={() => setCp(null)} onDone={done} />;
  } else if (settings.isPending) {
    body = <div className="lg2-box" aria-busy="true" />;
  } else if (!s) {
    // without the panel's settings we can't tell which ways to sign in are on
    body = (
      <div className="lg2-box">
        <div className="hd">
          <h2>The panel isn’t answering</h2>
          <p>We couldn’t load how to sign in. Try again in a moment.</p>
        </div>
        <Button variant="primary" className="wfull" onClick={() => void settings.refetch()}>
          Try again
        </Button>
        {footer}
      </div>
    );
  } else {
    // Password sign-in off (password_login_enabled false): like the stock Login, only a passkey (with the username
    // it needs) and the sign-in providers are offered; no password, Forgot password or Create account.
    const other = passkeyOn || !!providers.data?.length;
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
        {/* the view slides in from the side of the tab you moved to (Sign in ← → Create account) */}
        <div key={mode} className={`lg2-box ${slideIn}`} style={{ maxWidth: 'none' }}>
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
                ? native
                  ? 'Sign in to manage your servers.'
                  : other
                    ? 'Password sign-in is off here. Use one of these instead.'
                    : 'No way to sign in is turned on here. Ask the panel’s admin.'
                : mode === 'register'
                  ? 'It takes a minute.'
                  : 'We’ll email you a link to choose a new one.'}
            </p>
          </div>
          {mode === 'signin' && passkeyOn ? (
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
          ) : null}
          {/* OAuth providers reuse the passkey method row (the preview lists OAuth as a method but draws no button) */}
          {mode === 'signin'
            ? (providers.data ?? []).map((p) => (
                <button
                  key={p.uuid}
                  className="lg2-pk"
                  type="button"
                  disabled={busy}
                  onClick={() => location.assign(`/api/auth/oauth/redirect/${p.uuid}`)}
                >
                  <span className="ti">
                    {p.icon ? (
                      <img src={p.icon} alt="" width={18} height={18} />
                    ) : (
                      <Icon name="globe" size={18} />
                    )}
                  </span>
                  <span>
                    <b>Continue with {p.name}</b>
                    <small>Use your {p.name} account</small>
                  </span>
                  <Icon name="chevr" size={16} />
                </button>
              ))
            : null}
          {mode === 'signin' && native && other ? <div className="or">or use your password</div> : null}
          {mode === 'forgot' && sentReset ? (
            <p className="mute" role="status">
              If an account uses that address, a reset link is on its way. Check your inbox.
            </p>
          ) : null}
          {mode !== 'forgot' && (native || passkeyOn) ? (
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
          {mode !== 'forgot' && native ? (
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
          {mode === 'signin' && (native || passkeyOn) ? (
            <CheckField checked={remember} onChange={setRemember} title="Remember me" />
          ) : null}
          {native || passkeyOn ? captcha.widget : null}
          <ErrLine text={err} />
          {native ? (
            <Button type="submit" variant="primary" className="wfull" busy={busy || checking}>
              {checking
                ? 'Checking…'
                : busy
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
          ) : null}
          {mode === 'forgot' ? (
            <div className="fine">
              <button type="button" className="lnk" onClick={() => switchMode('signin')}>
                Back to sign in
              </button>
            </div>
          ) : mode === 'signin' && canRegister ? (
            <div className="fine">
              New here?{' '}
              <button type="button" className="lnk" onClick={() => switchMode('register')}>
                Create an account
              </button>{' '}
              · it takes a minute
            </div>
          ) : null}
          {footer}
        </div>
      </form>
    );
  }

  return (
    <main id="main" className="h0-auth" tabIndex={-1}>
      <div className="lg2">
        <BrandPanel appName={appName} online={settings.isSuccess} />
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
      {factor === 'email' && sent ? (
        <div className="tf-sent">
          <Icon name="check" size={16} />
          <span className="grow">Sent to the email on your account</span>
          <span className="chip">Just now</span>
        </div>
      ) : null}
      {factor === 'email' && !sent ? null : factor === 'recovery' ? (
        <Field label="Recovery code">
          {({ id }) => (
            <Input
              id={id}
              className="h0-code"
              mono
              autoComplete="one-time-code"
              autoFocus
              value={code}
              invalid={Boolean(err)}
              onChange={(e) => onCode(e.target.value)}
              placeholder="xxxxxxxxxx"
            />
          )}
        </Field>
      ) : (
        <OtpBoxes value={code} bad={Boolean(err)} onChange={onCode} />
      )}
      {factor === 'totp' ? <TotpCountdown /> : null}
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
        ) : factor === 'totp' && err ? (
          'Codes change every 30 seconds. Check your phone’s clock is right.'
        ) : factor === 'totp' && factors.includes('recovery') ? (
          <>
            Lost your phone?{' '}
            <button
              type="button"
              className="lnk"
              onClick={() => {
                setFactor('recovery');
                setCode('');
                setErr(null);
              }}
            >
              Use a recovery code
            </button>
          </>
        ) : null}
      </div>
    </form>
  );
}

/** "Code changes in 18 s": authenticator codes roll every 30 seconds of wall-clock time. */
const totpLeft = () => 30 - (Math.floor(Date.now() / 1000) % 30);
function TotpCountdown() {
  const [n, setN] = useState(totpLeft);
  useEffect(() => {
    const t = setInterval(() => setN(totpLeft()), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="tf-cd">
      <Icon name="clock" size={14} />
      Code changes in {n} s
    </div>
  );
}
