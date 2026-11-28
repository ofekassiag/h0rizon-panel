// Your account (`/me`): profile, email, password, two-step sign-in, passkeys, sessions, SSH and API keys, connected
// accounts, command snippets and your account's activity (moved here from /activity by the owner, 2026-11-28). No design-system preview exists for it: it is composed like Settings
// (ServerSettings: `.fm2-h` header, `.sst` sticky `.tvert` index, `.acard` sections of `.frow` rows and `.sst-us`
// lists), with every pick-and-do flow in a RichDialog (docs/DESIGN_GAPS.md, "Pages without a preview").
import { api, unwrap } from '@h0/core/api/client';
import { Button, Chip, Field, Icon, type IconName, Input, RichDialog, Switch, toast } from '@h0/ds';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useAccount } from '@/api/queries';
import { ActivityLog, type ActivityPage } from '@/features/activity/ActivityLog';
import { Row, Section } from '@/features/settings/kit';
import {
  changeEmail,
  changePassword,
  removeAvatar,
  resendVerification,
  setPasswordLogin,
  updateProfile,
  uploadAvatar,
  useRefreshAccount,
} from './api';
import { ApiKeys, Connected, SshKeys } from './Keys';
import { Passkeys, Sessions, TwoStep } from './Security';
import { Snippets } from './Snippets';

type Entry = { id: string; label: string; icon: IconName } | { group: string };
const ENTRIES: Entry[] = [
  { group: 'You' },
  { id: 'profile', label: 'Profile', icon: 'users' },
  { id: 'email', label: 'Email & password', icon: 'mail' },
  { group: 'Sign-in' },
  { id: 'two-step', label: 'Two-step sign-in', icon: 'shield' },
  { id: 'passkeys', label: 'Passkeys', icon: 'key' },
  { id: 'sessions', label: 'Sessions', icon: 'globe' },
  { id: 'connected', label: 'Connected accounts', icon: 'plug' },
  { group: 'Access' },
  { id: 'ssh', label: 'SSH keys', icon: 'lock' },
  { id: 'api', label: 'API keys', icon: 'bolt' },
  { group: 'Console' },
  { id: 'snippets', label: 'Command snippets', icon: 'list' },
  { group: 'History' },
  { id: 'activity', label: 'Activity', icon: 'clock' },
];

export type Me = NonNullable<ReturnType<typeof useAccount>['data']>;
export const fail = (title: string) => (e: unknown) =>
  toast({ title, description: (e as Error).message, tone: 'error' });
/** "Jun 1", or "Jun 1, 2025" when it isn't this year. */
export const day = (iso: string) => {
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }),
  });
};
export const ini = (n: string) =>
  n
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(0, 2)
    .toUpperCase() || '?';

export function AccountPage() {
  const me = useAccount().data;
  const [on, setOn] = useState('profile');
  const content = useRef<HTMLDivElement>(null);
  const jumping = useRef(0);
  // the index follows the section at the top of the view (as on Settings)
  useEffect(() => {
    const box = content.current;
    if (!box || typeof IntersectionObserver === 'undefined') return;
    const seen = new Map<string, number>();
    const io = new IntersectionObserver(
      (es) => {
        for (const e of es)
          seen.set(
            e.target.id.replace(/^set-/, ''),
            e.isIntersecting ? e.boundingClientRect.top : Number.POSITIVE_INFINITY,
          );
        if (Date.now() < jumping.current) return;
        const top = [...seen.entries()]
          .filter(([, t]) => t !== Number.POSITIVE_INFINITY)
          .sort((a, b) => a[1] - b[1])[0];
        if (top) setOn(top[0]);
      },
      { rootMargin: '-10% 0px -60% 0px' },
    );
    for (const sec of box.querySelectorAll('section[id^="set-"]')) io.observe(sec);
    return () => io.disconnect();
  }, []);
  // a link like /me#set-sessions opens at that section
  useEffect(() => {
    const h = location.hash.replace(/^#set-/, '');
    if (h && ENTRIES.some((e) => 'id' in e && e.id === h)) {
      setOn(h);
      document.getElementById(`set-${h}`)?.scrollIntoView({ block: 'start' });
    }
  }, []);
  const jump = (sid: string) => {
    setOn(sid);
    jumping.current = Date.now() + 800;
    const el = document.getElementById(`set-${sid}`);
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    el?.querySelector<HTMLElement>('h3')?.focus({ preventScroll: true });
  };
  if (!me) return <div className="fm2" aria-busy="true" />;
  const full = [me.name_first, me.name_last].filter(Boolean).join(' ');
  return (
    <div className="fm2">
      <div className="fm2-h">
        <div className="grow">
          <h2>Account</h2>
          <div className="meta">
            <span>
              <Icon name="users" size={13} />
              {full || me.username}
            </span>
            <span>·</span>
            <span>{me.email}</span>
            {me.role?.name || me.admin ? (
              <>
                <span>·</span>
                <span>{me.role?.name ?? 'Administrator'}</span>
              </>
            ) : null}
            <span>·</span>
            <span>Since {day(me.created)}</span>
          </div>
        </div>
      </div>
      <div className="sst">
        <div className="tvert" role="tablist" aria-orientation="vertical" aria-label="Account sections">
          {ENTRIES.map((e, i) =>
            'group' in e ? (
              // biome-ignore lint/suspicious/noArrayIndexKey: fixed list; the last group has no name
              <div key={`g${i}`} className="tv-lb">
                {e.group}
              </div>
            ) : (
              <button
                key={e.id}
                type="button"
                role="tab"
                aria-selected={on === e.id}
                aria-controls={`set-${e.id}`}
                className={on === e.id ? 'on' : undefined}
                onClick={() => jump(e.id)}
              >
                <Icon name={e.icon} size={16} />
                {e.label}
              </button>
            ),
          )}
        </div>
        <div className="sst-c" ref={content}>
          <Profile me={me} />
          <EmailPassword me={me} />
          <TwoStep me={me} />
          <Passkeys />
          <Sessions />
          <Connected />
          <SshKeys />
          <ApiKeys />
          <Snippets />
          <Section
            id="activity"
            title="Activity"
            sub={`Sign-ins and changes to ${me.username}’s account. Server events are on each server’s Activity page.`}
          >
            <ActivityLog
              fileName="account"
              queryKey={['account', 'activity']}
              fetch={(query) =>
                unwrap(api.GET('/api/client/account/activity', { params: { query } })).then(
                  (d) => d.activities as unknown as ActivityPage,
                )
              }
            />
          </Section>
        </div>
      </div>
    </div>
  );
}

function Profile({ me }: { me: Me }) {
  const refresh = useRefreshAccount();
  const [username, setUsername] = useState(me.username);
  const [first, setFirst] = useState(me.name_first ?? '');
  const [last, setLast] = useState(me.name_last ?? '');
  const [busy, setBusy] = useState<'save' | 'avatar' | null>(null);
  const pick = useRef<HTMLInputElement>(null);
  const dirty = username !== me.username || first !== (me.name_first ?? '') || last !== (me.name_last ?? '');
  const save = async () => {
    setBusy('save');
    try {
      await updateProfile({
        ...(username !== me.username ? { username } : {}),
        name_first: first.trim() || null,
        name_last: last.trim() || null,
      });
      await refresh();
      toast({ title: 'Profile saved', tone: 'ok' });
    } catch (e) {
      fail('Couldn’t save your profile')(e);
    } finally {
      setBusy(null);
    }
  };
  const avatar = async (f: File) => {
    if (f.size > 2 * 1024 * 1024) return toast({ title: 'Pick an image under 2 MB', tone: 'error' });
    setBusy('avatar');
    try {
      await uploadAvatar(f);
      await refresh();
    } catch (e) {
      fail('Couldn’t change your picture')(e);
    } finally {
      setBusy(null);
    }
  };
  return (
    <Section
      id="profile"
      title="Profile"
      sub="How you appear to people you share servers with."
      action={
        dirty ? (
          <span className="h0-row-act">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setUsername(me.username);
                setFirst(me.name_first ?? '');
                setLast(me.name_last ?? '');
              }}
            >
              Discard
            </Button>
            <Button variant="primary" size="sm" busy={busy === 'save'} onClick={() => void save()}>
              Save
            </Button>
          </span>
        ) : undefined
      }
    >
      <Row label="Picture" hint="PNG, JPEG or WebP, up to 2 MB.">
        <span className="h0-av">
          {me.avatar ? <img src={me.avatar} alt="" width={40} height={40} /> : ini(me.username)}
        </span>
        <Button
          variant="outline"
          size="sm"
          icon="upload"
          busy={busy === 'avatar'}
          onClick={() => pick.current?.click()}
        >
          Upload
        </Button>
        {me.avatar ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => removeAvatar().then(refresh).catch(fail('Couldn’t remove your picture'))}
          >
            Remove
          </Button>
        ) : null}
        <input
          ref={pick}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void avatar(f);
          }}
        />
      </Row>
      <Row label="Username" hint="Used to sign in and shown in activity logs.">
        <Input
          aria-label="Username"
          value={username}
          autoComplete="username"
          spellCheck={false}
          onChange={(e) => setUsername(e.target.value)}
        />
      </Row>
      <Row label="Name" hint="Optional.">
        <Input
          aria-label="First name"
          placeholder="First"
          value={first}
          onChange={(e) => setFirst(e.target.value)}
        />
        <Input
          aria-label="Last name"
          placeholder="Last"
          value={last}
          onChange={(e) => setLast(e.target.value)}
        />
      </Row>
    </Section>
  );
}

function EmailPassword({ me }: { me: Me }) {
  const [dlg, setDlg] = useState<'email' | 'password' | 'login' | null>(null);
  const refresh = useRefreshAccount();
  return (
    <Section
      id="email"
      title="Email & password"
      sub="Where we send sign-in codes and notices, and how you sign in."
    >
      <Row
        label="Email"
        hint={
          <>
            {me.email}{' '}
            {me.email_verified ? null : (
              <button
                type="button"
                className="lnk"
                onClick={() =>
                  resendVerification()
                    .then(() => toast({ title: 'Verification email sent', tone: 'ok' }))
                    .catch(fail('Couldn’t send the email'))
                }
              >
                Resend verification
              </button>
            )}
          </>
        }
      >
        <Chip tone={me.email_verified ? 'running' : 'starting'}>
          {me.email_verified ? 'Verified' : 'Not verified'}
        </Chip>
        <Button variant="outline" size="sm" onClick={() => setDlg('email')}>
          Change email
        </Button>
      </Row>
      <Row
        label="Password"
        hint={
          me.has_password
            ? 'Use at least 8 characters you don’t use anywhere else.'
            : 'You sign in without one.'
        }
      >
        <Button variant="outline" size="sm" onClick={() => setDlg('password')}>
          {me.has_password ? 'Change password' : 'Set a password'}
        </Button>
      </Row>
      {me.has_password ? (
        <Row
          label="Sign in with a password"
          hint={
            me.password_login_disabled
              ? 'Off: you sign in with a passkey or a connected account.'
              : 'Turn it off to sign in only with a passkey or a connected account.'
          }
        >
          <Switch
            label="Sign in with a password"
            checked={!me.password_login_disabled}
            onChange={() => setDlg('login')}
          />
        </Row>
      ) : null}
      <EmailDialog open={dlg === 'email'} me={me} onClose={() => setDlg(null)} onDone={refresh} />
      <PasswordLoginDialog
        open={dlg === 'login'}
        turnOff={!me.password_login_disabled}
        onClose={() => setDlg(null)}
        onDone={refresh}
      />
      <PasswordDialog open={dlg === 'password'} onClose={() => setDlg(null)} />
    </Section>
  );
}

/** The "confirm with your password" field every sensitive change needs. */
export function PasswordField({
  value,
  onChange,
  error,
  label = 'Current password',
}: {
  value: string;
  onChange: (v: string) => void;
  error?: ReactNode;
  label?: string;
}) {
  return (
    <Field label={label} error={error}>
      {({ id, describedBy, invalid }) => (
        <Input
          id={id}
          type="password"
          autoComplete="current-password"
          aria-describedby={describedBy}
          invalid={invalid}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </Field>
  );
}

function EmailDialog({
  open,
  me,
  onClose,
  onDone,
}: {
  open: boolean;
  me: Me;
  onClose: () => void;
  onDone: () => void;
}) {
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email !== me.email;
  const close = () => {
    setEmail('');
    setPw('');
    setErr(null);
    onClose();
  };
  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = (await changeEmail(email, pw)) as { pending?: boolean };
      toast({
        title: r.pending ? 'Check your new inbox' : 'Email changed',
        description: r.pending
          ? `We sent a link to ${email}. Your email changes once you open it.`
          : undefined,
        tone: 'ok',
      });
      onDone();
      close();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => !o && close()}
      size="sm"
      icon="mail"
      title="Change email"
      description={`Now ${me.email}.`}
      footer={
        <>
          <Button variant="outline" size="lg" onClick={close}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="lg"
            disabled={!valid || !pw}
            busy={busy}
            onClick={() => void submit()}
          >
            Change email
          </Button>
        </>
      }
    >
      <form
        className="h0-stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid && pw) void submit();
        }}
      >
        <Field label="New email">
          {({ id }) => (
            <Input
              id={id}
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          )}
        </Field>
        <PasswordField value={pw} onChange={setPw} error={err} />
        <button type="submit" hidden />
      </form>
    </RichDialog>
  );
}

/** PUT /api/client/account/password-login {disabled, password} [Verified: openapi 1.2.9]. */
function PasswordLoginDialog({
  open,
  turnOff,
  onClose,
  onDone,
}: {
  open: boolean;
  turnOff: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const [pw, setPw] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const close = () => {
    setPw('');
    setErr(null);
    onClose();
  };
  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      await setPasswordLogin(turnOff, pw);
      toast({ title: turnOff ? 'Password sign-in is off' : 'Password sign-in is on', tone: 'ok' });
      onDone();
      close();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => !o && close()}
      size="sm"
      icon="lock"
      title={turnOff ? 'Turn off password sign-in?' : 'Turn on password sign-in?'}
      description={
        turnOff
          ? 'You’ll sign in with a passkey or a connected account. Make sure one of them works first.'
          : 'You’ll be able to sign in with your username and password again.'
      }
      footer={
        <>
          <Button variant="outline" size="lg" onClick={close}>
            Cancel
          </Button>
          <Button variant="primary" size="lg" disabled={!pw} busy={busy} onClick={() => void submit()}>
            {turnOff ? 'Turn off' : 'Turn on'}
          </Button>
        </>
      }
    >
      <form
        className="h0-stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (pw) void submit();
        }}
      >
        <PasswordField value={pw} onChange={setPw} error={err} />
        <button type="submit" hidden />
      </form>
    </RichDialog>
  );
}

function PasswordDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const short = next.length > 0 && next.length < 8;
  const mismatch = again.length > 0 && again !== next;
  const ok = next.length >= 8 && again === next && cur.length > 0;
  const close = () => {
    setCur('');
    setNext('');
    setAgain('');
    setErr(null);
    onClose();
  };
  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      await changePassword(cur, next);
      toast({
        title: 'Password changed',
        description: 'Other sessions stay signed in until you end them.',
        tone: 'ok',
      });
      close();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => !o && close()}
      size="sm"
      icon="lock"
      title="Change password"
      footer={
        <>
          <Button variant="outline" size="lg" onClick={close}>
            Cancel
          </Button>
          <Button variant="primary" size="lg" disabled={!ok} busy={busy} onClick={() => void submit()}>
            Change password
          </Button>
        </>
      }
    >
      <form
        className="h0-stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (ok) void submit();
        }}
      >
        <PasswordField value={cur} onChange={setCur} error={err} />
        <Field label="New password" error={short ? 'Use at least 8 characters.' : undefined}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="password"
              autoComplete="new-password"
              aria-describedby={describedBy}
              invalid={invalid}
              value={next}
              onChange={(e) => setNext(e.target.value)}
            />
          )}
        </Field>
        <Field label="New password again" error={mismatch ? 'The two passwords don’t match.' : undefined}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="password"
              autoComplete="new-password"
              aria-describedby={describedBy}
              invalid={invalid}
              value={again}
              onChange={(e) => setAgain(e.target.value)}
            />
          )}
        </Field>
        <button type="submit" hidden />
      </form>
    </RichDialog>
  );
}
