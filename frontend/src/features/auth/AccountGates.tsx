import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { ApiError, api, unwrap } from '@/lib/api/client';
import { qk } from '@/lib/api/queries';
import { useLogout } from './session';

/**
 * Account states in which Calagopus refuses every client route except a few account ones with 403
 * (`IGNORED_REMEDIABLE_PATHS` in backend/src/routes/api/client/mod.rs @ release-1.2.9): an unverified email
 * while verification is required, and a role that requires two-factor without it set up. Instead of a
 * panel full of errors, the shell shows what to do.
 */
const msg = (e: unknown) =>
  (e instanceof ApiError ? e.messages.join(' ') : '') || 'Could not send the email.';

export function VerifyEmailGate({ email }: { email: string }) {
  const qc = useQueryClient();
  const logout = useLogout();
  const resend = useMutation({
    mutationFn: () => unwrap(api.POST('/api/client/account/email/resend-verification')),
  });
  const check = useMutation({ mutationFn: () => qc.invalidateQueries({ queryKey: qk.account }) });
  return (
    <main className="loginpg">
      <div className="loginbox">
        <h1 className="brand">
          <img src="/favicon.svg" alt="" width={28} height={28} />
          Verify your email
        </h1>
        <p className="wzsub">
          We sent a link to <b>{email}</b>. Open it to finish setting up your account; the panel unlocks right
          after. Check your spam folder if it isn't there.
        </p>
        {resend.isSuccess ? (
          <p className="mute" role="status">
            A new link is on its way.
          </p>
        ) : null}
        {resend.error ? (
          <span className="bad" role="alert">
            {msg(resend.error)}
          </span>
        ) : null}
        <button
          type="button"
          className="pbtn wh submit"
          disabled={check.isPending}
          onClick={() => check.mutate()}
        >
          {check.isPending ? 'Checking…' : "I've verified it"}
        </button>
        <button
          type="button"
          className="pbtn ol submit"
          disabled={resend.isPending || resend.isSuccess}
          onClick={() => resend.mutate()}
        >
          {resend.isPending ? 'Sending…' : 'Send the link again'}
        </button>
        <p className="loginfoot">
          Wrong address or another account?{' '}
          <button type="button" className="lnk" onClick={() => void logout()}>
            Sign out
          </button>
        </p>
      </div>
    </main>
  );
}

export function TwoFactorGate() {
  const logout = useLogout();
  return (
    <main className="loginpg">
      <div className="loginbox">
        <h1 className="brand">
          <img src="/favicon.svg" alt="" width={28} height={28} />
          Set up two-factor
        </h1>
        <p className="wzsub">
          Your account must use two-factor sign-in before you can use the panel. Add an authenticator app (or
          email codes, if offered) in your account's security settings.
        </p>
        <Link to="/me?tab=security" className="pbtn wh submit">
          Open security settings
        </Link>
        <p className="loginfoot">
          <button type="button" className="lnk" onClick={() => void logout()}>
            Sign out
          </button>
        </p>
      </div>
    </main>
  );
}
