// Sign-in sections of the account page: two-step sign-in (authenticator app and email codes), passkeys and sessions.
import { api, unwrap } from '@h0/core/api/client';
import { ago } from '@h0/core/time';
import {
  creationOptions,
  passkeysSupported,
  rpMatches,
  rpMismatchText,
  serializeCredential,
  webauthnError,
} from '@h0/core/webauthn';
import { Button, Chip, ConfirmDialog, Field, Icon, IconButton, Input, Menu, RichDialog, toast } from '@h0/ds';
import { useQueryClient } from '@tanstack/react-query';
import qrcode from 'qrcode-generator';
import { useEffect, useMemo, useRef, useState } from 'react';
import { OtpBoxes } from '@/features/auth/Otp';
import { Row, Section } from '@/features/settings/kit';
import { day, fail, type Me, PasswordField } from './AccountPage';
import {
  ak,
  type Passkey,
  passkeyDelete,
  passkeyFinish,
  passkeyRename,
  passkeyStart,
  type Session,
  sessionEnd,
  sessionsEndOthers,
  totpDisable,
  totpEnable,
  totpSetup,
  usePasskeys,
  useRefreshAccount,
  useSessions,
} from './api';

export function TwoStep({ me }: { me: Me }) {
  const refresh = useRefreshAccount();
  const [dlg, setDlg] = useState<'app-on' | 'app-off' | 'email-on' | 'email-off' | null>(null);
  const methods = me.two_factor_methods ?? [];
  return (
    <Section
      id="two-step"
      title="Two-step sign-in"
      sub={
        me.require_two_factor
          ? 'Your role requires a second step when you sign in.'
          : 'A code from your phone or inbox after your password, so a leaked password isn’t enough.'
      }
    >
      <Row
        label="Authenticator app"
        hint={
          me.totp_enabled
            ? `On${me.totp_last_used ? ` · last used ${ago(me.totp_last_used)}` : ''}`
            : '1Password, Google Authenticator, Authy or any app that shows 6-digit codes.'
        }
      >
        <Chip tone={me.totp_enabled ? 'running' : 'idle'}>{me.totp_enabled ? 'On' : 'Off'}</Chip>
        <Button
          variant={me.totp_enabled ? 'danger-outline' : 'outline'}
          size="sm"
          onClick={() => setDlg(me.totp_enabled ? 'app-off' : 'app-on')}
        >
          {me.totp_enabled ? 'Turn off' : 'Set up'}
        </Button>
      </Row>
      <Row
        label="Email codes"
        hint={
          me.email_two_factor_enabled
            ? `On · codes go to ${me.email}`
            : `Codes sent to ${me.email} when you sign in.`
        }
      >
        <Chip tone={me.email_two_factor_enabled ? 'running' : 'idle'}>
          {me.email_two_factor_enabled ? 'On' : 'Off'}
        </Chip>
        <Button
          variant={me.email_two_factor_enabled ? 'danger-outline' : 'outline'}
          size="sm"
          onClick={() => setDlg(me.email_two_factor_enabled ? 'email-off' : 'email-on')}
        >
          {me.email_two_factor_enabled ? 'Turn off' : 'Turn on'}
        </Button>
      </Row>
      {methods.includes('security_key') ? (
        <Row label="Passkeys" hint="Your passkeys also count as a second step.">
          <Chip tone="running">On</Chip>
        </Row>
      ) : null}
      <TotpSetupDialog open={dlg === 'app-on'} onClose={() => setDlg(null)} onDone={refresh} />
      <TotpOffDialog open={dlg === 'app-off'} onClose={() => setDlg(null)} onDone={refresh} />
      <EmailCodesDialog
        mode={dlg === 'email-on' ? 'on' : dlg === 'email-off' ? 'off' : null}
        onClose={() => setDlg(null)}
        onDone={refresh}
      />
    </Section>
  );
}

/** The otpauth:// link as a QR code (dark modules on a white plate, so it scans in every theme). */
function Qr({ text }: { text: string }) {
  const { n, d } = useMemo(() => {
    const q = qrcode(0, 'M');
    q.addData(text);
    q.make();
    const n = q.getModuleCount();
    let d = '';
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`;
    return { n, d };
  }, [text]);
  return (
    <svg
      className="h0-qr"
      viewBox={`0 0 ${n + 8} ${n + 8}`}
      role="img"
      aria-label="QR code for your authenticator app"
    >
      <rect width={n + 8} height={n + 8} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  );
}

export function TotpSetupDialog({
  open,
  onClose,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const [setup, setSetup] = useState<{ otp_url: string; secret: string } | null>(null);
  const [code, setCode] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [codes, setCodes] = useState<string[] | null>(null);
  // a fresh secret each time the dialog opens
  useEffect(() => {
    if (!open) return;
    let live = true;
    totpSetup()
      .then((r) => live && setSetup(r))
      .catch((e) => live && setErr((e as Error).message));
    return () => {
      live = false;
    };
  }, [open]);
  const close = () => {
    setSetup(null);
    setCode('');
    setPw('');
    setErr(null);
    setCodes(null);
    onClose();
  };
  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await totpEnable(code, pw);
      setCodes(r.recovery_codes);
      onDone();
    } catch (e) {
      setErr((e as Error).message);
      setCode('');
    } finally {
      setBusy(false);
    }
  };
  const saveCodes = () => {
    const url = URL.createObjectURL(new Blob([`${codes?.join('\n')}\n`], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'recovery-codes.txt';
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => !o && close()}
      size="md"
      icon="shield"
      iconTone="acc"
      title={codes ? 'Save your recovery codes' : 'Set up an authenticator app'}
      description={
        codes
          ? 'Each code signs you in once if you lose your phone. They won’t be shown again.'
          : 'Scan the code with your app, then type the 6 digits it shows.'
      }
      footer={
        codes ? (
          <>
            <Button variant="outline" size="lg" icon="download" onClick={saveCodes}>
              Download
            </Button>
            <Button variant="primary" size="lg" onClick={close}>
              Done
            </Button>
          </>
        ) : (
          <>
            <Button variant="outline" size="lg" onClick={close}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="lg"
              disabled={code.length !== 6 || !pw}
              busy={busy}
              onClick={() => void submit()}
            >
              Turn on
            </Button>
          </>
        )
      }
    >
      {codes ? (
        <div className="h0-codes">
          {codes.map((c) => (
            <code key={c} className="mono">
              {c}
            </code>
          ))}
          <Button
            variant="ghost"
            size="sm"
            icon="copy"
            onClick={() =>
              navigator.clipboard
                ?.writeText(codes.join('\n'))
                .then(() => toast({ title: 'Recovery codes copied', tone: 'ok' }))
            }
          >
            Copy all
          </Button>
        </div>
      ) : (
        <div className="h0-totp">
          <div className="h0-totp-qr">
            {setup ? <Qr text={setup.otp_url} /> : <div className="h0-qr" aria-busy="true" />}
            {setup ? (
              <small>
                Can’t scan? Enter <code className="mono">{setup.secret}</code>
              </small>
            ) : null}
          </div>
          <form
            className="h0-stack"
            onSubmit={(e) => {
              e.preventDefault();
              if (code.length === 6 && pw) void submit();
            }}
          >
            <div className="fl">
              <span className="h0-lbl">Code from the app</span>
              <OtpBoxes
                value={code}
                bad={!!err}
                onChange={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))}
              />
            </div>
            <PasswordField value={pw} onChange={setPw} error={err} />
            <button type="submit" hidden />
          </form>
        </div>
      )}
    </RichDialog>
  );
}

function TotpOffDialog({
  open,
  onClose,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const [code, setCode] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const close = () => {
    setCode('');
    setPw('');
    setErr(null);
    onClose();
  };
  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => !o && close()}
      size="sm"
      icon="shield"
      iconTone="bad"
      title="Turn off the authenticator app"
      description="Signing in will only need your password (and any other step you have on)."
      footer={
        <>
          <Button variant="outline" size="lg" onClick={close} autoFocus>
            Cancel
          </Button>
          <Button
            variant="danger"
            size="lg"
            disabled={code.length < 6 || !pw}
            busy={busy}
            onClick={async () => {
              setBusy(true);
              setErr(null);
              try {
                await totpDisable(code.trim(), pw);
                toast({ title: 'Authenticator app turned off', tone: 'ok' });
                onDone();
                close();
              } catch (e) {
                setErr((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            Turn off
          </Button>
        </>
      }
    >
      <div className="h0-stack">
        <Field label="Code from the app, or a recovery code">
          {({ id }) => (
            <Input
              id={id}
              mono
              inputMode="text"
              autoComplete="one-time-code"
              maxLength={10}
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          )}
        </Field>
        <PasswordField value={pw} onChange={setPw} error={err} />
      </div>
    </RichDialog>
  );
}

export function EmailCodesDialog({
  mode,
  onClose,
  onDone,
}: {
  mode: 'on' | 'off' | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [pw, setPw] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [codes, setCodes] = useState<string[] | null>(null);
  const close = () => {
    setPw('');
    setErr(null);
    setCodes(null);
    onClose();
  };
  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      if (mode === 'on') {
        const r = (await unwrap(
          api.POST('/api/client/account/two-factor/email', { body: { password: pw } }),
        )) as { recovery_codes?: string[] };
        onDone();
        if (r.recovery_codes?.length) setCodes(r.recovery_codes);
        else close();
      } else {
        await unwrap(api.DELETE('/api/client/account/two-factor/email', { body: { password: pw } }));
        onDone();
        close();
      }
      toast({ title: mode === 'on' ? 'Email codes turned on' : 'Email codes turned off', tone: 'ok' });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <RichDialog
      open={!!mode}
      onOpenChange={(o) => !o && close()}
      size="sm"
      icon="mail"
      iconTone={mode === 'off' ? 'bad' : 'acc'}
      title={
        codes ? 'Save your recovery codes' : mode === 'on' ? 'Turn on email codes' : 'Turn off email codes'
      }
      description={
        codes
          ? 'Each code signs you in once if you can’t reach your inbox. They won’t be shown again.'
          : mode === 'on'
            ? 'After your password, we email you a code to finish signing in.'
            : 'You won’t get a code by email when you sign in.'
      }
      footer={
        codes ? (
          <Button variant="primary" size="lg" onClick={close}>
            Done
          </Button>
        ) : (
          <>
            <Button variant="outline" size="lg" onClick={close}>
              Cancel
            </Button>
            <Button
              variant={mode === 'off' ? 'danger' : 'primary'}
              size="lg"
              disabled={!pw}
              busy={busy}
              onClick={() => void submit()}
            >
              {mode === 'on' ? 'Turn on' : 'Turn off'}
            </Button>
          </>
        )
      }
    >
      {codes ? (
        <div className="h0-codes">
          {codes.map((c) => (
            <code key={c} className="mono">
              {c}
            </code>
          ))}
        </div>
      ) : (
        <PasswordField value={pw} onChange={setPw} error={err} />
      )}
    </RichDialog>
  );
}

export function Passkeys() {
  const qc = useQueryClient();
  const refreshMe = useRefreshAccount();
  const list = usePasskeys();
  const [adding, setAdding] = useState(false);
  const [rename, setRename] = useState<Passkey | null>(null);
  const [del, setDel] = useState<Passkey | null>(null);
  const refresh = () => {
    void refreshMe();
    return qc.invalidateQueries({ queryKey: ak.passkeys });
  };
  const keys = list.data ?? [];
  return (
    <Section
      id="passkeys"
      title="Passkeys"
      sub="Sign in with your fingerprint, face or a security key instead of typing a password."
      action={
        passkeysSupported() ? (
          <Button variant="outline" size="sm" icon="plus" onClick={() => setAdding(true)}>
            Add passkey
          </Button>
        ) : undefined
      }
    >
      {keys.length ? (
        <div className="sst-us">
          {keys.map((k) => (
            <div key={k.uuid}>
              <span className="av">
                <Icon name="key" size={16} />
              </span>
              <span>
                <b>{k.name}</b>
                <small>{k.last_used ? `Last used ${ago(k.last_used)}` : 'Not used yet'}</small>
              </span>
              <span />
              <span className="mute">Added {day(k.created)}</span>
              <Menu
                trigger={<IconButton icon="dots" label={`Actions for ${k.name}`} />}
                items={[
                  { label: 'Rename', icon: 'edit', onSelect: () => setRename(k) },
                  { kind: 'separator' },
                  { label: 'Remove', icon: 'trash', danger: true, onSelect: () => setDel(k) },
                ]}
              />
            </div>
          ))}
        </div>
      ) : (
        <Row
          label={list.isPending ? 'Loading…' : 'No passkeys yet'}
          hint={passkeysSupported() ? 'Add one from this device.' : 'This browser can’t create passkeys.'}
        >
          <span />
        </Row>
      )}
      <AddPasskeyDialog open={adding} onClose={() => setAdding(false)} onDone={refresh} />
      <NameDialog
        open={!!rename}
        title="Rename passkey"
        initial={rename?.name ?? ''}
        onClose={() => setRename(null)}
        onSave={async (name) => {
          if (rename) await passkeyRename(rename.uuid, name);
          await refresh();
        }}
      />
      <RemoveWithPassword
        open={!!del}
        title={`Remove ${del?.name ?? 'passkey'}?`}
        description="You won’t be able to sign in with it any more."
        onClose={() => setDel(null)}
        onConfirm={async (pw) => {
          if (del) await passkeyDelete(del.uuid, pw);
          await refresh();
        }}
      />
    </Section>
  );
}

export function AddPasskeyDialog({
  open,
  onClose,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const [name, setName] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const close = () => {
    setName('');
    setPw('');
    setErr(null);
    onClose();
  };
  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      const start = await passkeyStart(name.trim(), pw);
      const opts = creationOptions(start.options);
      const rp = opts.publicKey?.rp?.id;
      if (rp && !rpMatches(rp, location.hostname)) throw new Error(rpMismatchText(rp, location.hostname));
      const cred = (await navigator.credentials.create(opts)) as PublicKeyCredential | null;
      if (!cred) throw new Error('No passkey was created.');
      await passkeyFinish(start.security_key.uuid, serializeCredential(cred));
      toast({ title: 'Passkey added', tone: 'ok' });
      onDone();
      close();
    } catch (e) {
      setErr(
        e instanceof Error && !(e as { name?: string }).name?.endsWith('Error')
          ? e.message
          : webauthnError(e),
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => !o && close()}
      size="sm"
      icon="key"
      iconTone="acc"
      title="Add a passkey"
      description="Your browser will ask you to confirm with your fingerprint, face, PIN or security key."
      footer={
        <>
          <Button variant="outline" size="lg" onClick={close}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="lg"
            disabled={!name.trim() || !pw}
            busy={busy}
            onClick={() => void submit()}
          >
            Continue
          </Button>
        </>
      }
    >
      <div className="h0-stack">
        <Field label="Name" hint="So you can tell your passkeys apart, like “Work laptop”.">
          {({ id, describedBy }) => (
            <Input
              id={id}
              aria-describedby={describedBy}
              value={name}
              maxLength={31}
              onChange={(e) => setName(e.target.value)}
            />
          )}
        </Field>
        <PasswordField value={pw} onChange={setPw} error={err} />
      </div>
    </RichDialog>
  );
}

/** One text field and Save (renaming a key). */
export function NameDialog({
  open,
  title,
  initial,
  onClose,
  onSave,
}: {
  open: boolean;
  title: string;
  initial: string;
  onClose: () => void;
  onSave: (name: string) => Promise<void>;
}) {
  const [name, setName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const v = name ?? initial;
  const close = () => {
    setName(null);
    onClose();
  };
  const save = async () => {
    setBusy(true);
    try {
      await onSave(v.trim());
      close();
    } catch (e) {
      fail('Couldn’t rename it')(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => !o && close()}
      size="sm"
      icon="edit"
      title={title}
      footer={
        <>
          <Button variant="outline" size="lg" onClick={close}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="lg"
            disabled={!v.trim() || v === initial}
            busy={busy}
            onClick={() => void save()}
          >
            Save
          </Button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (v.trim() && v !== initial) void save();
        }}
      >
        <Field label="Name">
          {({ id }) => <Input id={id} value={v} maxLength={31} onChange={(e) => setName(e.target.value)} />}
        </Field>
      </form>
    </RichDialog>
  );
}

function RemoveWithPassword({
  open,
  title,
  description,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description: string;
  onClose: () => void;
  onConfirm: (password: string) => Promise<void>;
}) {
  const [pw, setPw] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const close = () => {
    setPw('');
    setErr(null);
    onClose();
  };
  return (
    <RichDialog
      open={open}
      onOpenChange={(o) => !o && close()}
      size="sm"
      icon="trash"
      iconTone="bad"
      title={title}
      description={description}
      footer={
        <>
          <Button variant="outline" size="lg" onClick={close} autoFocus>
            Cancel
          </Button>
          <Button
            variant="danger"
            size="lg"
            disabled={!pw}
            busy={busy}
            onClick={async () => {
              setBusy(true);
              setErr(null);
              try {
                await onConfirm(pw);
                close();
              } catch (e) {
                setErr((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            Remove
          </Button>
        </>
      }
    >
      <PasswordField value={pw} onChange={setPw} error={err} />
    </RichDialog>
  );
}

/** "Chrome on Windows" from a user agent; enough to tell sessions apart. */
export function deviceName(ua: string): string {
  const b = /Edg\//.test(ua)
    ? 'Edge'
    : /OPR\//.test(ua)
      ? 'Opera'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Chrome\//.test(ua)
          ? 'Chrome'
          : /Safari\//.test(ua)
            ? 'Safari'
            : /curl|python|okhttp|Go-http/i.test(ua)
              ? 'Script'
              : 'Browser';
  const o = /Windows/.test(ua)
    ? 'Windows'
    : /Android/.test(ua)
      ? 'Android'
      : /iPhone|iPad/.test(ua)
        ? 'iOS'
        : /Mac OS X|Macintosh/.test(ua)
          ? 'macOS'
          : /Linux/.test(ua)
            ? 'Linux'
            : '';
  return o ? `${b} on ${o}` : b;
}

export function Sessions() {
  const qc = useQueryClient();
  const list = useSessions();
  const [end, setEnd] = useState<Session | 'others' | null>(null);
  const [busy, setBusy] = useState(false);
  const rows = [...(list.data ?? [])].sort(
    (a, b) => Number(b.is_using) - Number(a.is_using) || b.last_used.localeCompare(a.last_used),
  );
  const others = rows.filter((r) => !r.is_using).length;
  return (
    <Section
      id="sessions"
      title="Sessions"
      sub="Browsers and devices signed in to your account."
      action={
        others ? (
          <Button variant="danger-outline" size="sm" onClick={() => setEnd('others')}>
            Sign out other sessions
          </Button>
        ) : undefined
      }
    >
      {rows.length ? (
        <div className="sst-us">
          {rows.map((r) => (
            <div key={r.uuid}>
              <span className="av">
                <Icon name="globe" size={16} />
              </span>
              <span>
                <b>{deviceName(r.user_agent)}</b>
                <small className="mono">{r.ip}</small>
              </span>
              <span>{r.is_using ? <Chip tone="running">This device</Chip> : null}</span>
              <span className="mute">{r.is_using ? 'Now' : ago(r.last_used)}</span>
              {r.is_using ? (
                <span />
              ) : (
                <IconButton
                  icon="out"
                  label={`Sign out ${deviceName(r.user_agent)}`}
                  onClick={() => setEnd(r)}
                />
              )}
            </div>
          ))}
        </div>
      ) : (
        <Row label={list.isPending ? 'Loading…' : 'No sessions'}>
          <span />
        </Row>
      )}
      <ConfirmDialog
        open={!!end}
        onOpenChange={(o) => !o && setEnd(null)}
        tone="warn"
        icon="out"
        title={
          end === 'others'
            ? `Sign out ${others} other ${others === 1 ? 'session' : 'sessions'}?`
            : 'Sign out this session?'
        }
        description={
          end === 'others'
            ? 'Every browser except this one has to sign in again.'
            : end
              ? `${deviceName(end.user_agent)} at ${end.ip} has to sign in again.`
              : ''
        }
        confirmLabel="Sign out"
        busy={busy}
        onConfirm={async () => {
          setBusy(true);
          try {
            if (end === 'others') await sessionsEndOthers();
            else if (end) await sessionEnd(end.uuid);
            await qc.invalidateQueries({ queryKey: ak.sessions });
            setEnd(null);
          } catch (e) {
            fail('Couldn’t sign it out')(e);
          } finally {
            setBusy(false);
          }
        }}
      />
    </Section>
  );
}

/** The three ways to meet a required second step, for the sign-in gate (Calagopus allows these routes then). */
export function GateSetup({ onDone }: { onDone: () => void }) {
  const [dlg, setDlg] = useState<'app' | 'email' | 'passkey' | null>(null);
  const done = useRef(false);
  // refresh only once the dialog closes: the gate goes away then, and the recovery codes must be seen first
  const close = () => {
    setDlg(null);
    if (done.current) onDone();
  };
  const finished = () => {
    done.current = true;
  };
  return (
    <>
      <Button variant="primary" icon="shield" onClick={() => setDlg('app')}>
        Use an authenticator app
      </Button>
      {passkeysSupported() ? (
        <Button variant="outline" icon="key" onClick={() => setDlg('passkey')}>
          Add a passkey
        </Button>
      ) : null}
      <Button variant="outline" icon="mail" onClick={() => setDlg('email')}>
        Get codes by email
      </Button>
      <TotpSetupDialog open={dlg === 'app'} onClose={close} onDone={finished} />
      <AddPasskeyDialog open={dlg === 'passkey'} onClose={close} onDone={finished} />
      <EmailCodesDialog mode={dlg === 'email' ? 'on' : null} onClose={close} onDone={finished} />
    </>
  );
}
