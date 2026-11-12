import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import QRCode from 'qrcode';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { confirmDialog, promptDialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { ApiError, api, unwrap } from '@/lib/api/client';
import { qk, useAccount, usePublicSettings } from '@/lib/api/queries';
import type { ApiFullUser } from '@/lib/api/types';
import { notificationsSupported, useNotify } from '@/lib/notify';
import { maskAddress, useRedact } from '@/lib/redact';
import { ago } from '@/lib/time';
import { toast, toastError } from '@/stores/toast';
import { ApiKeys } from './ApiKeys';
import { Passkeys } from './Passkeys';
import { Snippets } from './Snippets';

/** Account settings on Calagopus client APIs (1.2.9). Linked OAuth accounts stay on old. for now. */
const errMsg = (e: unknown, f: string) => (e instanceof ApiError ? e.messages.join(' ') || f : f);
const OLD = 'https://old.ofekassiag.com/account';
type Tab = 'profile' | 'security' | 'passkeys' | 'ssh' | 'api' | 'snippets' | 'sessions';
const TABS: { id: Tab; label: string }[] = [
  { id: 'profile', label: 'Profile' },
  { id: 'security', label: 'Security' },
  { id: 'passkeys', label: 'Passkeys' },
  { id: 'ssh', label: 'SSH keys' },
  { id: 'api', label: 'API keys' },
  { id: 'snippets', label: 'Snippets' },
  { id: 'sessions', label: 'Sessions' },
];

export function AccountPage() {
  const account = useAccount();
  const [params, setParams] = useSearchParams();
  // only mention OAuth links when the panel has providers (none configured here)
  const oauth = useQuery({
    queryKey: ['auth', 'oauth-providers'],
    queryFn: () => unwrap(api.GET('/api/auth/oauth')).then((d) => d.oauth_providers as unknown[]),
    staleTime: 10 * 60_000,
    retry: false,
  });
  const tab = (TABS.find((t) => t.id === params.get('tab'))?.id ?? 'profile') as Tab;
  if (account.isPending) return <Skeleton h={240} r={14} />;
  if (account.error) return <ErrorState error={account.error} onRetry={() => account.refetch()} />;
  const u = account.data;
  return (
    <>
      <div className="hdr">
        <div>
          <h2>Account</h2>
          <p className="mute">
            Signed in as <b>{u.username}</b> · {u.email}
          </p>
        </div>
      </div>
      <div className="tabs" role="tablist" aria-label="Account sections">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={tab === t.id ? 'tab on' : 'tab'}
            onClick={() => setParams(t.id === 'profile' ? {} : { tab: t.id }, { replace: true })}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'profile' ? (
        <div style={{ display: 'grid', gap: 12 }}>
          <Avatar u={u} />
          <Profile u={u} />
          <Preferences />
        </div>
      ) : tab === 'security' ? (
        <Security u={u} />
      ) : tab === 'passkeys' ? (
        <Passkeys />
      ) : tab === 'ssh' ? (
        <SshKeys />
      ) : tab === 'api' ? (
        <ApiKeys />
      ) : tab === 'snippets' ? (
        <Snippets />
      ) : (
        <Sessions />
      )}
      {oauth.data?.length ? (
        <p className="cap">
          Linked OAuth accounts are managed in the <a href={OLD}>old panel</a> for now.
        </p>
      ) : null}
    </>
  );
}

function Row({
  label,
  help,
  children,
}: {
  label: string;
  help?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="lr">
      <div className="grow" style={{ minWidth: 0 }}>
        <b>{label}</b>
        {help ? <small style={{ display: 'block' }}>{help}</small> : null}
      </div>
      {children}
    </div>
  );
}

/** Per-browser preferences (stock PreferencesContainer). */
function Preferences() {
  const redact = useRedact();
  const notifyOn = useNotify();
  return (
    <section className="card" aria-label="Preferences">
      <h3 style={{ marginTop: 0 }}>Preferences</h3>
      <button
        type="button"
        role="switch"
        aria-checked={redact.on}
        className="swb"
        onClick={() => redact.set(!redact.on)}
      >
        <span className={redact.on ? 'cb on' : 'cb'} /> Hide IP addresses
      </button>
      <small className="mute" style={{ display: 'block', marginTop: 4 }}>
        Masks IP addresses across the panel and in the console, for streaming or screen sharing. Copy buttons
        still copy the real value. Saved in this browser only.
      </small>
      {notificationsSupported() ? (
        <>
          <button
            type="button"
            role="switch"
            aria-checked={notifyOn.on}
            className="swb"
            style={{ marginTop: 10 }}
            onClick={async () => {
              const ok = await notifyOn.set(!notifyOn.on);
              if (!ok) toastError('Notifications are blocked for this site in your browser settings.');
            }}
          >
            <span className={notifyOn.on ? 'cb on' : 'cb'} /> Desktop notifications
          </button>
          <small className="mute" style={{ display: 'block', marginTop: 4 }}>
            While a server page is open in a background tab: when it stops or comes online, and when an
            install or backup finishes. Saved in this browser only.
          </small>
        </>
      ) : null}
    </section>
  );
}

/** Client-side guard only; Calagopus transcodes and enforces ≤4096×4096 itself (shared avatar.rs). */
export const AVATAR_MAX_BYTES = 8 * 1024 * 1024;
export function avatarFileError(f: { type: string; size: number }): string | null {
  if (!f.type.startsWith('image/')) return 'Choose an image file (PNG, JPEG, WebP or GIF).';
  if (f.size > AVATAR_MAX_BYTES) return 'Images are limited to 8 MiB here.';
  return null;
}

/** `PUT /api/client/account/avatar` with the raw image bytes, `DELETE` to remove (stock AvatarContainer). */
function Avatar({ u }: { u: ApiFullUser }) {
  const qc = useQueryClient();
  const settings = usePublicSettings();
  const input = useRef<HTMLInputElement>(null);
  const save = useMutation({
    mutationFn: async (f: File | null) => {
      if (!f) return unwrap(api.DELETE('/api/client/account/avatar'));
      const bytes = await f.arrayBuffer();
      return unwrap(
        api.PUT('/api/client/account/avatar', {
          body: bytes as never,
          bodySerializer: (b: unknown) => b as BodyInit,
          headers: { 'Content-Type': f.type },
        }),
      );
    },
    onSuccess: (_r, f) => {
      toast(f ? 'Avatar updated' : 'Avatar removed');
      void qc.invalidateQueries({ queryKey: qk.account });
    },
    onError: (e) => toastError(errMsg(e, 'Changing the avatar failed')),
  });
  if (settings.data?.user?.allow_changing_avatar === false) return null;
  const pick = (f: File | undefined) => {
    if (!f) return;
    const err = avatarFileError(f);
    if (err) return void toastError(err);
    save.mutate(f);
  };
  const initials = (u.name_first?.[0] ?? u.username[0] ?? '?').toUpperCase();
  return (
    <section className="card" aria-label="Avatar">
      <div className="hdr" style={{ margin: 0 }}>
        <span className="avatar" style={{ width: 56, height: 56, fontSize: 20 }} aria-hidden>
          {u.avatar ? <img src={u.avatar} alt="" /> : initials}
        </span>
        <div className="grow">
          <b>Avatar</b>
          <small className="mute" style={{ display: 'block' }}>
            Shown in the panel next to your name. Square images look best.
          </small>
        </div>
        <input
          ref={input}
          type="file"
          accept="image/*"
          hidden
          aria-label="Avatar image"
          onChange={(e) => {
            pick(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          className="pbtn ol"
          disabled={save.isPending}
          onClick={() => input.current?.click()}
        >
          <Icon name="upload" size={14} /> {u.avatar ? 'Change' : 'Upload'}
        </button>
        {u.avatar ? (
          <button
            type="button"
            className="pbtn dng"
            disabled={save.isPending}
            onClick={() => save.mutate(null)}
          >
            Remove
          </button>
        ) : null}
      </div>
    </section>
  );
}

function Profile({ u }: { u: ApiFullUser }) {
  const qc = useQueryClient();
  const [f, setF] = useState({
    username: u.username,
    name_first: u.name_first ?? '',
    name_last: u.name_last ?? '',
  });
  useEffect(
    () => setF({ username: u.username, name_first: u.name_first ?? '', name_last: u.name_last ?? '' }),
    [u],
  );
  const dirty =
    f.username !== u.username || f.name_first !== (u.name_first ?? '') || f.name_last !== (u.name_last ?? '');
  const userErr = !/^[A-Za-z0-9_.-]{3,32}$/.test(f.username)
    ? '3–32 characters: letters, numbers, . _ -'
    : null;
  const save = useMutation({
    mutationFn: () =>
      unwrap(
        api.PATCH('/api/client/account', {
          // Calagopus validates names as 1–255 chars when present, and null means "unchanged", so only send what changed
          body: {
            ...(f.username !== u.username ? { username: f.username } : {}),
            ...(f.name_first.trim() && f.name_first !== (u.name_first ?? '')
              ? { name_first: f.name_first.trim() }
              : {}),
            ...(f.name_last.trim() && f.name_last !== (u.name_last ?? '')
              ? { name_last: f.name_last.trim() }
              : {}),
          },
        }),
      ),
    onSuccess: () => {
      toast('Profile saved');
      void qc.invalidateQueries({ queryKey: qk.account });
    },
    onError: (e) => toastError(errMsg(e, 'Saving the profile failed')),
  });
  return (
    <section aria-label="Profile">
      <div className="lst">
        <Row
          label="Username"
          help={
            <>
              Also your SFTP login prefix ({f.username}.&lt;server id&gt;).
              {dirty && userErr ? <span className="bad"> {userErr}</span> : null}
            </>
          }
        >
          <input
            className="inp prin"
            style={{ width: 240, textAlign: 'left' }}
            aria-label="Username"
            value={f.username}
            maxLength={15}
            onChange={(e) => setF({ ...f, username: e.target.value })}
          />
        </Row>
        <Row label="First name">
          <input
            className="inp prin"
            style={{ width: 240, textAlign: 'left' }}
            aria-label="First name"
            value={f.name_first}
            maxLength={255}
            onChange={(e) => setF({ ...f, name_first: e.target.value })}
          />
        </Row>
        <Row label="Last name">
          <input
            className="inp prin"
            style={{ width: 240, textAlign: 'left' }}
            aria-label="Last name"
            value={f.name_last}
            maxLength={255}
            onChange={(e) => setF({ ...f, name_last: e.target.value })}
          />
        </Row>
      </div>
      <div className="hdr" style={{ justifyContent: 'flex-end', marginTop: 10 }}>
        <button
          type="button"
          className="pbtn ol"
          disabled={!dirty || save.isPending}
          onClick={() =>
            setF({ username: u.username, name_first: u.name_first ?? '', name_last: u.name_last ?? '' })
          }
        >
          Discard
        </button>
        <button
          type="button"
          className="pbtn wh"
          disabled={!dirty || !!userErr || save.isPending}
          onClick={() => save.mutate()}
        >
          Save profile
        </button>
      </div>
    </section>
  );
}

function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete: string;
}) {
  return (
    <div className="f">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="password"
        value={value}
        autoComplete={autoComplete}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

function ChangePassword() {
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const err =
    next && next.length < 8
      ? 'At least 8 characters.'
      : again && next !== again
        ? "Passwords don't match."
        : null;
  const save = useMutation({
    mutationFn: () =>
      unwrap(api.PUT('/api/client/account/password', { body: { password: cur, new_password: next } })),
    onSuccess: () => {
      toast('Password changed');
      setCur('');
      setNext('');
      setAgain('');
    },
    onError: (e) =>
      toastError(
        e instanceof ApiError && e.status === 401
          ? 'Your current password is wrong.'
          : errMsg(e, 'Changing the password failed'),
      ),
  });
  return (
    <form
      className="card"
      aria-label="Change password"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <h3 style={{ marginTop: 0 }}>Password</h3>
      <PasswordField
        id="pw-cur"
        label="Current password"
        value={cur}
        onChange={setCur}
        autoComplete="current-password"
      />
      <PasswordField
        id="pw-new"
        label="New password"
        value={next}
        onChange={setNext}
        autoComplete="new-password"
      />
      <PasswordField
        id="pw-again"
        label="Repeat new password"
        value={again}
        onChange={setAgain}
        autoComplete="new-password"
      />
      {err ? <span className="bad">{err}</span> : null}
      <div className="hdr" style={{ justifyContent: 'flex-end', marginTop: 10 }}>
        <button
          type="submit"
          className="pbtn wh"
          disabled={!cur || !next || next !== again || !!err || save.isPending}
        >
          Change password
        </button>
      </div>
    </form>
  );
}

function ChangeEmail({ u }: { u: ApiFullUser }) {
  const qc = useQueryClient();
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const save = useMutation({
    mutationFn: () =>
      unwrap(api.PUT('/api/client/account/email', { body: { email: email.trim(), password: pw } })),
    onSuccess: (r) => {
      toast(r.pending ? 'Check your new inbox to confirm the change.' : 'Email changed');
      setEmail('');
      setPw('');
      void qc.invalidateQueries({ queryKey: qk.account });
    },
    onError: (e) =>
      toastError(
        e instanceof ApiError && e.status === 409
          ? 'That email is already in use.'
          : errMsg(e, 'Changing the email failed'),
      ),
  });
  const resend = useMutation({
    mutationFn: () => unwrap(api.POST('/api/client/account/email/resend-verification')),
    onSuccess: (r) => toast(`Verification sent to ${r.email}`),
    onError: (e) => toastError(errMsg(e, 'Sending failed')),
  });
  return (
    <form
      className="card"
      aria-label="Change email"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <h3 style={{ marginTop: 0 }}>Email</h3>
      <p className="mute" style={{ marginTop: 0 }}>
        Current: <b>{u.email}</b>{' '}
        {u.email_verified ? (
          <span className="chip">Verified</span>
        ) : (
          <span className="chip">Not verified</span>
        )}
        {!u.email_verified ? (
          <button
            type="button"
            className="pbtn ol"
            style={{ marginLeft: 8 }}
            disabled={resend.isPending}
            onClick={() => resend.mutate()}
          >
            Resend verification
          </button>
        ) : null}
      </p>
      <div className="f">
        <label htmlFor="em-new">New email</label>
        <input
          id="em-new"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>
      <PasswordField
        id="em-pw"
        label="Current password"
        value={pw}
        onChange={setPw}
        autoComplete="current-password"
      />
      <div className="hdr" style={{ justifyContent: 'flex-end', marginTop: 10 }}>
        <button
          type="submit"
          className="pbtn wh"
          disabled={!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || !pw || save.isPending}
        >
          Change email
        </button>
      </div>
    </form>
  );
}

export function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const text = codes.join('\n');
  return (
    <div className="card ck2 wn" role="alert" style={{ display: 'block' }}>
      <b>Save your recovery codes</b>
      <p>Each code signs you in once if you lose your authenticator. They are shown only now.</p>
      <pre className="term mono" style={{ padding: 12 }}>
        {text}
      </pre>
      <div className="hdr">
        <button
          type="button"
          className="pbtn ol"
          onClick={() => navigator.clipboard?.writeText(text).then(() => toast('Recovery codes copied'))}
        >
          <Icon name="copy" size={14} /> Copy
        </button>
        <a
          className="pbtn ol"
          download="h0rizon-recovery-codes.txt"
          href={`data:text/plain;charset=utf-8,${encodeURIComponent(text)}`}
        >
          <Icon name="download" size={14} /> Download
        </a>
        <span className="grow" />
        <button type="button" className="pbtn wh" onClick={onDone}>
          I saved them
        </button>
      </div>
    </div>
  );
}

function TwoFactor({ u }: { u: ApiFullUser }) {
  const qc = useQueryClient();
  const settings = usePublicSettings();
  const [setup, setSetup] = useState<{ otp_url: string; secret: string; qr: string } | null>(null);
  const [code, setCode] = useState('');
  const [pw, setPw] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const start = useMutation({
    mutationFn: async () => {
      const r = await unwrap(api.GET('/api/client/account/two-factor'));
      return { ...r, qr: await QRCode.toDataURL(r.otp_url, { margin: 1, width: 192 }) };
    },
    onSuccess: setSetup,
    onError: (e) => toastError(errMsg(e, 'Could not start two-factor setup')),
  });
  const enable = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST('/api/client/account/two-factor', { body: { code: code.replace(/\s/g, ''), password: pw } }),
      ),
    onSuccess: (r) => {
      setCodes(r.recovery_codes);
      setSetup(null);
      setCode('');
      setPw('');
      void qc.invalidateQueries({ queryKey: qk.account });
    },
    onError: (e) =>
      toastError(
        e instanceof ApiError && e.status === 401
          ? 'Wrong password.'
          : errMsg(e, 'That code did not work. Check your device clock and try again.'),
      ),
  });
  const disable = useMutation({
    mutationFn: (v: { code: string; password: string }) =>
      unwrap(api.DELETE('/api/client/account/two-factor', { body: v })),
    onSuccess: () => {
      toast('Two-factor authentication disabled');
      void qc.invalidateQueries({ queryKey: qk.account });
    },
    onError: (e) => toastError(errMsg(e, 'Disabling two-factor failed')),
  });
  const required = u.require_two_factor;
  const doDisable = async () => {
    const password = await promptDialog({
      title: 'Disable two-factor?',
      message: 'Your account becomes easier to take over.',
      confirmLabel: 'Next',
      danger: true,
      input: { label: 'Current password', validate: (v) => (v ? null : 'Required.') },
    });
    if (!password) return;
    const c = await promptDialog({
      title: 'Confirm with a code',
      confirmLabel: 'Disable',
      danger: true,
      input: {
        label: 'Authenticator or recovery code',
        // 6 = authenticator code, 10 = recovery code (two_factor/mod.rs)
        validate: (v) =>
          [6, 10].includes(v.replace(/\s/g, '').length)
            ? null
            : 'Enter the 6-digit code or a 10-character recovery code.',
      },
    });
    if (c) disable.mutate({ code: c.replace(/\s/g, ''), password });
  };
  const accepts = settings.data?.app?.two_factor_accepted_methods;
  return (
    <section className="card" aria-label="Two-factor authentication">
      <h3 style={{ marginTop: 0 }}>
        Two-factor authentication{' '}
        {u.totp_enabled ? <span className="chip">On</span> : <span className="chip">Off</span>}
      </h3>
      {codes ? <RecoveryCodes codes={codes} onDone={() => setCodes(null)} /> : null}
      {u.totp_enabled ? (
        <div className="hdr">
          <p className="mute grow" style={{ margin: 0 }}>
            Sign-ins ask for a code from your authenticator app.
            {u.totp_last_used ? ` Last used ${ago(u.totp_last_used)}.` : ''}
          </p>
          <button
            type="button"
            className="pbtn dng"
            disabled={required || disable.isPending}
            title={required ? 'Your role requires two-factor authentication' : undefined}
            onClick={() => void doDisable()}
          >
            Disable
          </button>
        </div>
      ) : setup ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            enable.mutate();
          }}
        >
          <p className="mute" style={{ marginTop: 0 }}>
            Scan this with an authenticator app (Aegis, Google Authenticator, 1Password…), then enter the
            6-digit code.
          </p>
          <div className="hdr" style={{ alignItems: 'flex-start' }}>
            <img src={setup.qr} alt="Two-factor QR code" width={192} height={192} className="qr" />
            <div className="grow">
              <small className="mute">Can't scan? Enter this key:</small>
              <div className="mono" style={{ wordBreak: 'break-all' }}>
                {setup.secret}
              </div>
              <div className="f">
                <label htmlFor="tf-code">Code</label>
                <input
                  id="tf-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={10}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              </div>
              <PasswordField
                id="tf-pw"
                label="Current password"
                value={pw}
                onChange={setPw}
                autoComplete="current-password"
              />
            </div>
          </div>
          <div className="hdr" style={{ justifyContent: 'flex-end', marginTop: 10 }}>
            <button type="button" className="pbtn ol" onClick={() => setSetup(null)}>
              Cancel
            </button>
            <button
              type="submit"
              className="pbtn wh"
              disabled={!/^\d{6}$/.test(code.replace(/\s/g, '')) || !pw || enable.isPending}
            >
              Enable
            </button>
          </div>
        </form>
      ) : (
        <div className="hdr">
          <p className="mute grow" style={{ margin: 0 }}>
            {required ? 'Your role requires two-factor authentication. ' : ''}Protect your account with a code
            from an authenticator app.
            {accepts && !accepts.includes('totp' as never)
              ? ' (This panel may not accept authenticator codes.)'
              : ''}
          </p>
          <button type="button" className="pbtn wh" disabled={start.isPending} onClick={() => start.mutate()}>
            Set up
          </button>
        </div>
      )}
    </section>
  );
}

/** Email one-time codes as a second factor (`account/two-factor/email`; only when the panel enables it). */
function EmailTwoFactor({ u }: { u: ApiFullUser }) {
  const qc = useQueryClient();
  const settings = usePublicSettings();
  const [codes, setCodes] = useState<string[] | null>(null);
  const allowed = settings.data?.app?.email_two_factor_enabled ?? false;
  const toggle = useMutation({
    mutationFn: async (on: boolean) => {
      const password = await promptDialog({
        title: on ? 'Turn on email codes?' : 'Turn off email codes?',
        message: on
          ? `Sign-ins can then be confirmed with a code sent to ${u.email}.`
          : 'Sign-ins will no longer accept emailed codes.',
        confirmLabel: on ? 'Turn on' : 'Turn off',
        danger: !on,
        input: { label: 'Current password', validate: (v) => (v ? null : 'Required.') },
      });
      if (!password) return null;
      if (on)
        return unwrap(api.POST('/api/client/account/two-factor/email', { body: { password } })).then(
          (r) => r.recovery_codes,
        );
      await unwrap(api.DELETE('/api/client/account/two-factor/email', { body: { password } }));
      return [];
    },
    onSuccess: (r, on) => {
      if (r === null) return;
      if (r.length) setCodes(r);
      toast(on ? 'Email codes turned on' : 'Email codes turned off');
      void qc.invalidateQueries({ queryKey: qk.account });
    },
    onError: (e) => toastError(errMsg(e, 'Changing email codes failed')),
  });
  if (!allowed && !u.email_two_factor_enabled) return null;
  const onlyFactor = u.email_two_factor_enabled && !u.totp_enabled;
  return (
    <section className="card" aria-label="Email codes">
      <h3 style={{ marginTop: 0 }}>
        Email codes <span className="chip">{u.email_two_factor_enabled ? 'On' : 'Off'}</span>
      </h3>
      {codes ? <RecoveryCodes codes={codes} onDone={() => setCodes(null)} /> : null}
      <div className="hdr">
        <p className="mute grow" style={{ margin: 0 }}>
          {u.email_two_factor_enabled
            ? `Sign-ins can be confirmed with a one-time code sent to ${u.email}.`
            : 'Get a one-time sign-in code by email instead of (or as well as) an authenticator app.'}
          {!u.email_verified ? ' Verify your email address first so the codes reach you.' : ''}
          {settings.data?.app?.two_factor_accepted_methods &&
          !settings.data.app.two_factor_accepted_methods.includes('email' as never)
            ? ' This panel does not count email codes towards a required two-factor setup.'
            : ''}
        </p>
        <button
          type="button"
          className={u.email_two_factor_enabled ? 'pbtn dng' : 'pbtn wh'}
          disabled={
            toggle.isPending ||
            (!u.email_two_factor_enabled && (!allowed || !u.email_verified)) ||
            (onlyFactor && u.require_two_factor)
          }
          title={
            onlyFactor && u.require_two_factor ? 'Your role requires two-factor authentication' : undefined
          }
          onClick={() => toggle.mutate(!u.email_two_factor_enabled)}
        >
          {u.email_two_factor_enabled ? 'Turn off' : 'Turn on'}
        </button>
      </div>
    </section>
  );
}

function Security({ u }: { u: ApiFullUser }) {
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <TwoFactor u={u} />
      <EmailTwoFactor u={u} />
      <div className="cols">
        <ChangePassword />
        <ChangeEmail u={u} />
      </div>
    </div>
  );
}

const SSH_KEY =
  /^(ssh-(rsa|ed25519|dss)|ecdsa-sha2-nistp(256|384|521)|sk-(ssh-ed25519|ecdsa-sha2-nistp256)@openssh\.com) [A-Za-z0-9+/=]+( .*)?$/;
export const validSshKey = (k: string) => SSH_KEY.test(k.trim());

function SshKeys() {
  const qc = useQueryClient();
  const key = ['account', 'ssh-keys'];
  const list = useQuery({
    queryKey: key,
    queryFn: () =>
      unwrap(api.GET('/api/client/account/ssh-keys', { params: { query: { page: 1, per_page: 100 } } })).then(
        (d) => d.ssh_keys,
      ),
  });
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [pub, setPub] = useState('');
  const refresh = () => qc.invalidateQueries({ queryKey: key });
  const add = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST('/api/client/account/ssh-keys', { body: { name: name.trim(), public_key: pub.trim() } }),
      ),
    onSuccess: () => {
      toast('SSH key added');
      setAdding(false);
      setName('');
      setPub('');
      void refresh();
    },
    onError: (e) =>
      toastError(
        e instanceof ApiError && e.status === 409
          ? 'That key is already on your account.'
          : errMsg(e, 'Adding the key failed'),
      ),
  });
  const imp = useMutation({
    mutationFn: (v: { provider: 'github' | 'gitlab' | 'launchpad'; username: string }) =>
      unwrap(api.POST('/api/client/account/ssh-keys/import', { body: v })),
    onSuccess: (r) => {
      toast(`Imported ${r.ssh_keys.length} key${r.ssh_keys.length === 1 ? '' : 's'}`);
      void refresh();
    },
    onError: (e) => toastError(errMsg(e, 'Import failed')),
  });
  const rename = useMutation({
    mutationFn: (v: { uuid: string; name: string }) =>
      unwrap(
        api.PATCH('/api/client/account/ssh-keys/{ssh_key}', {
          params: { path: { ssh_key: v.uuid } },
          body: { name: v.name },
        }),
      ),
    onSuccess: () => void refresh(),
    onError: (e) => toastError(errMsg(e, 'Renaming failed')),
  });
  const remove = useMutation({
    mutationFn: (uuid: string) =>
      unwrap(api.DELETE('/api/client/account/ssh-keys/{ssh_key}', { params: { path: { ssh_key: uuid } } })),
    onSuccess: () => {
      toast('SSH key removed');
      void refresh();
    },
    onError: (e) => toastError(errMsg(e, 'Removing failed')),
  });
  const doImport = async (provider: 'github' | 'gitlab' | 'launchpad') => {
    const username = await promptDialog({
      title: `Import keys from ${provider === 'github' ? 'GitHub' : provider === 'gitlab' ? 'GitLab' : 'Launchpad'}`,
      confirmLabel: 'Import',
      input: {
        label: 'Username',
        validate: (v) => (/^[A-Za-z0-9_.-]+$/.test(v.trim()) ? null : 'Enter a valid username.'),
      },
    });
    if (username) imp.mutate({ provider, username: username.trim() });
  };
  return (
    <section aria-label="SSH keys">
      <div className="hdr">
        <p className="mute grow" style={{ margin: 0 }}>
          Sign in to SFTP with a key instead of your password.
        </p>
        <button type="button" className="pbtn ol" onClick={() => void doImport('github')}>
          Import from GitHub
        </button>
        <button type="button" className="pbtn ol" onClick={() => void doImport('gitlab')}>
          GitLab
        </button>
        <button type="button" className="pbtn wh" disabled={adding} onClick={() => setAdding(true)}>
          <Icon name="plus" size={14} /> Add key
        </button>
      </div>
      {adding ? (
        <form
          className="card"
          aria-label="Add SSH key"
          onSubmit={(e) => {
            e.preventDefault();
            add.mutate();
          }}
        >
          <div className="f">
            <label htmlFor="ssh-name">Name</label>
            <input
              id="ssh-name"
              value={name}
              maxLength={31}
              placeholder="Laptop"
              onChange={(e) => setName(e.target.value)}
            />
            <label htmlFor="ssh-pub">Public key</label>
            <textarea
              id="ssh-pub"
              className="inp mono"
              rows={4}
              value={pub}
              placeholder="ssh-ed25519 AAAA… you@laptop"
              spellCheck={false}
              onChange={(e) => setPub(e.target.value)}
            />
            {pub && !validSshKey(pub) ? (
              <span className="bad">
                That doesn't look like an OpenSSH public key (paste the .pub file, never the private key).
              </span>
            ) : null}
            {/PRIVATE KEY/.test(pub) ? (
              <span className="bad">This is a private key. Never paste it anywhere; use the .pub file.</span>
            ) : null}
          </div>
          <div className="hdr" style={{ justifyContent: 'flex-end', marginTop: 10 }}>
            <button type="button" className="pbtn ol" onClick={() => setAdding(false)}>
              Cancel
            </button>
            <button
              type="submit"
              className="pbtn wh"
              disabled={name.trim().length < 3 || !validSshKey(pub) || add.isPending}
            >
              Add key
            </button>
          </div>
        </form>
      ) : null}
      {list.isPending ? (
        <Skeleton h={100} r={14} />
      ) : list.error ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : !list.data.data.length ? (
        <EmptyState>No SSH keys yet.</EmptyState>
      ) : (
        <div className="lst">
          {list.data.data.map((k) => (
            <div key={k.uuid} className="lr">
              <Icon name="lock" />
              <div className="grow" style={{ minWidth: 0 }}>
                <b>{k.name}</b>
                <small className="mono">{k.fingerprint}</small>
                <small className="mute">Added {ago(k.created)}</small>
              </div>
              <button
                type="button"
                className="ib"
                aria-label={`Rename ${k.name}`}
                onClick={async () => {
                  const n = await promptDialog({
                    title: 'Rename key',
                    confirmLabel: 'Save',
                    input: {
                      label: 'Name',
                      value: k.name,
                      validate: (v) =>
                        v.trim().length >= 3 && v.trim().length <= 31 ? null : '3–31 characters.',
                    },
                  });
                  if (n) rename.mutate({ uuid: k.uuid, name: n.trim() });
                }}
              >
                <Icon name="edit" size={14} />
              </button>
              <button
                type="button"
                className="ib"
                aria-label={`Remove ${k.name}`}
                onClick={async () => {
                  if (
                    await confirmDialog({
                      title: `Remove ${k.name}?`,
                      message: 'SFTP sign-ins with this key stop working.',
                      confirmLabel: 'Remove',
                      danger: true,
                    })
                  )
                    remove.mutate(k.uuid);
                }}
              >
                <Icon name="trash" size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export function describeAgent(ua: string): string {
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Firefox\//.test(ua)
      ? 'Firefox'
      : /Chrome\//.test(ua)
        ? 'Chrome'
        : /Safari\//.test(ua)
          ? 'Safari'
          : /curl|python|okhttp|Go-http/i.test(ua)
            ? 'Script'
            : 'Browser';
  const os = /Windows/.test(ua)
    ? 'Windows'
    : /Android/.test(ua)
      ? 'Android'
      : /iPhone|iPad/.test(ua)
        ? 'iOS'
        : /Mac OS X/.test(ua)
          ? 'macOS'
          : /Linux/.test(ua)
            ? 'Linux'
            : '';
  return os ? `${browser} on ${os}` : browser;
}

function Sessions() {
  const redact = useRedact((x) => x.on);
  const qc = useQueryClient();
  const key = ['account', 'sessions'];
  const list = useQuery({
    queryKey: key,
    queryFn: () =>
      unwrap(api.GET('/api/client/account/sessions', { params: { query: { page: 1, per_page: 100 } } })).then(
        (d) => d.sessions,
      ),
  });
  const revoke = useMutation({
    mutationFn: (uuid: string) =>
      unwrap(api.DELETE('/api/client/account/sessions/{session}', { params: { path: { session: uuid } } })),
    onSuccess: () => {
      toast('Session signed out');
      void qc.invalidateQueries({ queryKey: key });
    },
    onError: (e) => toastError(errMsg(e, 'Signing out the session failed')),
  });
  const revokeOthers = useMutation({
    // one call: Calagopus deletes every session except the one making the request (sessions/mod.rs)
    mutationFn: async (ids: string[]) => {
      await unwrap(api.DELETE('/api/client/account/sessions'));
      return ids.length;
    },
    onSuccess: (n) => toast(`Signed out ${n} other session${n === 1 ? '' : 's'}`),
    onError: (e) => toastError(errMsg(e, 'Signing out failed')),
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });
  if (list.isPending) return <Skeleton h={120} r={14} />;
  if (list.error) return <ErrorState error={list.error} onRetry={() => list.refetch()} />;
  const rows = [...list.data.data].sort(
    (a, b) => Number(b.is_using) - Number(a.is_using) || b.last_used.localeCompare(a.last_used),
  );
  const others = rows.filter((r) => !r.is_using);
  return (
    <section aria-label="Sessions">
      <div className="hdr">
        <p className="mute grow" style={{ margin: 0 }}>
          Browsers signed in to your account. Sign out any you don't recognise, then change your password.
        </p>
        <button
          type="button"
          className="pbtn dng"
          disabled={!others.length || revokeOthers.isPending}
          onClick={async () => {
            if (
              await confirmDialog({
                title: `Sign out ${others.length} other session${others.length === 1 ? '' : 's'}?`,
                message: 'This browser stays signed in.',
                confirmLabel: 'Sign out',
                danger: true,
              })
            )
              revokeOthers.mutate(others.map((o) => o.uuid));
          }}
        >
          Sign out other sessions
        </button>
      </div>
      <div className="lst">
        {rows.map((s) => (
          <div key={s.uuid} className="lr">
            <Icon name="globe" />
            <div className="grow" style={{ minWidth: 0 }}>
              <b>
                {describeAgent(s.user_agent)} {s.is_using ? <span className="chip">This browser</span> : null}
              </b>
              <small className="mono">{redact ? maskAddress(s.ip) : s.ip}</small>
              <small className="mute">
                Last active {ago(s.last_used)} · signed in {ago(s.created)}
              </small>
            </div>
            {!s.is_using ? (
              <button
                type="button"
                className="pbtn ol"
                disabled={revoke.isPending}
                onClick={() => revoke.mutate(s.uuid)}
              >
                Sign out
              </button>
            ) : null}
          </div>
        ))}
      </div>
    </section>
  );
}
