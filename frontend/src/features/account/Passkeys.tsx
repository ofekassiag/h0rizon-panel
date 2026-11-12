import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { confirmDialog, formDialog, promptDialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { ApiError, api, unwrap } from '@/lib/api/client';
import { qk, useAccount, usePublicSettings } from '@/lib/api/queries';
import { ago } from '@/lib/time';
import {
  creationOptions,
  passkeysSupported,
  rpMatches,
  rpMismatchText,
  serializeCredential,
  webauthnError,
} from '@/lib/webauthn';
import { toast, toastError } from '@/stores/toast';

/**
 * Passkeys / security keys (`account/security-keys`, 1.2.9): create (name 3–31 + password) → browser
 * `navigator.credentials.create` → `…/{key}/challenge`. Rename, delete (password). A key whose browser step
 * failed is removed again so no half-registered entry is left behind.
 */
const KEY = ['account', 'security-keys'];
const errMsg = (e: unknown, f: string) => (e instanceof ApiError ? e.messages.join(' ') || f : f);
export const passkeyNameError = (v: string) =>
  v.trim().length < 3 || v.trim().length > 31 ? 'Use 3–31 characters.' : null;

export function Passkeys() {
  const qc = useQueryClient();
  const settings = usePublicSettings();
  const [busy, setBusy] = useState(false);
  const list = useQuery({
    queryKey: KEY,
    queryFn: () =>
      unwrap(
        api.GET('/api/client/account/security-keys', { params: { query: { page: 1, per_page: 100 } } }),
      ).then((d) => d.security_keys),
  });
  const enabled = settings.data?.webauthn?.enabled !== false;
  const discoverable = settings.data?.webauthn?.allow_discoverable !== false;
  const max = settings.data?.user?.max_security_key_count;
  const keys = list.data?.data ?? [];
  const refresh = () => qc.invalidateQueries({ queryKey: KEY });

  const add = async () => {
    const res = await formDialog({
      title: 'Add a passkey',
      message:
        'Your browser will ask you to confirm with your device (fingerprint, face, PIN or a security key).',
      confirmLabel: 'Continue',
      input: { label: 'Name', placeholder: 'e.g. Laptop', validate: passkeyNameError },
      ...(discoverable
        ? { checkbox: { label: 'Allow signing in without typing a username', value: true } }
        : {}),
    });
    if (!res) return;
    const password = await promptDialog({
      title: 'Confirm your password',
      confirmLabel: 'Continue',
      input: { label: 'Current password', validate: (v) => (v ? null : 'Required.') },
    });
    if (!password) return;
    setBusy(true);
    let created: string | null = null;
    try {
      const r = await unwrap(
        api.POST('/api/client/account/security-keys', {
          body: { name: res.value.trim(), password, allow_usernameless_login: discoverable && res.checked },
        }),
      );
      created = r.security_key.uuid;
      const opts = creationOptions(r.options);
      const rp = opts.publicKey?.rp.id;
      if (rp && !rpMatches(rp, location.hostname)) throw new Error(rpMismatchText(rp, location.hostname));
      const cred = (await navigator.credentials.create(opts)) as PublicKeyCredential | null;
      if (!cred) throw new Error('No passkey was created.');
      await unwrap(
        api.POST('/api/client/account/security-keys/{security_key}/challenge', {
          // the 1.2.9 spec omits this path param (spec gap, like schedules steps/order)
          params: { path: { security_key: created } } as never,
          body: { public_key_credential: serializeCredential(cred) as never },
        }),
      );
      created = null;
      toast('Passkey added');
    } catch (e) {
      toastError(e instanceof ApiError ? errMsg(e, 'Adding the passkey failed') : webauthnError(e));
      if (created) {
        // remove the unfinished key so it doesn't linger (best effort)
        await api
          .DELETE('/api/client/account/security-keys/{security_key}', {
            params: { path: { security_key: created } },
            body: { password },
          })
          .catch(() => undefined);
      }
    } finally {
      setBusy(false);
      void refresh();
    }
  };

  const rename = useMutation({
    mutationFn: (a: { uuid: string; name: string }) =>
      unwrap(
        api.PATCH('/api/client/account/security-keys/{security_key}', {
          params: { path: { security_key: a.uuid } },
          body: { name: a.name },
        }),
      ),
    onSuccess: () => {
      toast('Passkey renamed');
      void refresh();
    },
    onError: (e) => toastError(errMsg(e, 'Renaming failed')),
  });
  const remove = useMutation({
    mutationFn: (a: { uuid: string; password: string }) =>
      unwrap(
        api.DELETE('/api/client/account/security-keys/{security_key}', {
          params: { path: { security_key: a.uuid } },
          body: { password: a.password },
        }),
      ),
    onSuccess: () => {
      toast('Passkey removed');
      void refresh();
    },
    onError: (e) => toastError(errMsg(e, 'Removing failed')),
  });

  const account = useAccount();
  const pwOff = account.data?.password_login_disabled ?? false;
  const togglePw = async () => {
    const off = !pwOff;
    const password = await promptDialog({
      title: off ? 'Turn off password sign-in?' : 'Turn password sign-in back on?',
      message: off
        ? 'You will sign in with a passkey only, which protects against phishing and password guessing. Keep a second passkey or recovery option: losing your only passkey locks you out. SFTP with your password stops working too (use an SSH key).'
        : 'Your password will work for signing in again.',
      confirmLabel: off ? 'Turn off' : 'Turn on',
      danger: off,
      input: { label: 'Current password', validate: (v) => (v ? null : 'Required.') },
    });
    if (!password) return;
    try {
      await unwrap(api.PUT('/api/client/account/password-login', { body: { disabled: off, password } }));
      toast(off ? 'Password sign-in turned off' : 'Password sign-in turned on');
      void qc.invalidateQueries({ queryKey: qk.account });
    } catch (e) {
      toastError(errMsg(e, 'Changing password sign-in failed'));
    }
  };

  if (list.error) return <ErrorState error={list.error} onRetry={() => list.refetch()} />;
  const atMax = max != null && keys.length >= max;
  return (
    <section className="card" aria-label="Passkeys">
      <div className="hdr" style={{ marginTop: 0 }}>
        <div className="grow">
          <h3 style={{ margin: 0 }}>Passkeys</h3>
          <small className="mute">
            Sign in with your device instead of a password. Phishing-resistant: a passkey only works on this
            panel's address.
          </small>
        </div>
        <button
          type="button"
          className="pbtn wh"
          disabled={!enabled || !passkeysSupported() || busy || atMax}
          title={
            !enabled
              ? 'Passkeys are turned off on this panel'
              : !passkeysSupported()
                ? "This browser doesn't support passkeys"
                : atMax
                  ? `You can have up to ${max} passkeys`
                  : undefined
          }
          onClick={() => void add()}
        >
          <Icon name="plus" size={14} /> {busy ? 'Waiting for your device…' : 'Add passkey'}
        </button>
      </div>
      {!enabled ? <p className="mute">Passkeys are turned off on this panel.</p> : null}
      {list.isPending ? (
        <p className="mute">Loading…</p>
      ) : !keys.length ? (
        <EmptyState>No passkeys yet.</EmptyState>
      ) : (
        <div className="lst">
          {keys.map((k) => (
            <div key={k.uuid} className="lr">
              <Icon name="lock" />
              <div className="grow" style={{ minWidth: 0 }}>
                <b>{k.name}</b>
                <small className="mute">
                  Added {ago(k.created)} · {k.last_used ? `last used ${ago(k.last_used)}` : 'never used'}
                </small>
              </div>
              <button
                type="button"
                className="pbtn ol"
                onClick={async () => {
                  const name = await promptDialog({
                    title: 'Rename passkey',
                    confirmLabel: 'Save',
                    input: { label: 'Name', value: k.name, validate: passkeyNameError },
                  });
                  if (name && name !== k.name) rename.mutate({ uuid: k.uuid, name });
                }}
              >
                Rename
              </button>
              <button
                type="button"
                className="pbtn dng"
                onClick={async () => {
                  const ok = await confirmDialog({
                    title: `Remove ${k.name}?`,
                    message: 'You will no longer be able to sign in with it.',
                    confirmLabel: 'Next',
                    danger: true,
                  });
                  if (!ok) return;
                  const password = await promptDialog({
                    title: 'Confirm your password',
                    confirmLabel: 'Remove',
                    danger: true,
                    input: { label: 'Current password', validate: (v) => (v ? null : 'Required.') },
                  });
                  if (password) remove.mutate({ uuid: k.uuid, password });
                }}
              >
                Remove
              </button>
            </div>
          ))}
        </div>
      )}
      {account.data?.has_password ? (
        <div className="hdr" style={{ marginBottom: 0 }}>
          <div className="grow">
            <b>Password sign-in</b> <span className="chip">{pwOff ? 'Off' : 'On'}</span>
            <small className="mute" style={{ display: 'block' }}>
              {pwOff
                ? 'Only passkeys can sign in to this account.'
                : 'Turn this off to sign in with passkeys only. Needs at least one passkey.'}
            </small>
          </div>
          <button
            type="button"
            className={pwOff ? 'pbtn ol' : 'pbtn dng'}
            disabled={!pwOff && (!enabled || keys.length === 0)}
            title={!pwOff && keys.length === 0 ? 'Add a passkey first' : undefined}
            onClick={() => void togglePw()}
          >
            {pwOff ? 'Turn on' : 'Turn off'}
          </button>
        </div>
      ) : null}
    </section>
  );
}
