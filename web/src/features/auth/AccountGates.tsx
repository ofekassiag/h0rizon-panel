// Calagopus 403s nearly every client route while an account must verify its email or set up required 2FA
// (client/mod.rs IGNORED_REMEDIABLE_PATHS, release-1.2.9), so these screens replace the app until it's done.
import { api, unwrap } from '@h0/core/api/client';
import { Button, EmptyState, toast } from '@h0/ds';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { qk } from '@/api/queries';
import { classicUrl } from '@/app/handoff';
import { useLogout } from './session';

export function VerifyEmailGate({ email }: { email: string }) {
  const qc = useQueryClient();
  const logout = useLogout();
  const resend = useMutation({
    mutationFn: () => unwrap(api.POST('/api/client/account/email/resend-verification')),
    onSuccess: () => toast({ title: 'Verification email sent', tone: 'ok' }),
    onError: () => toast({ title: 'Couldn’t send the email', tone: 'error' }),
  });
  return (
    <main id="main" className="h0-page" tabIndex={-1}>
      <EmptyState
        icon="mail"
        accent
        title="Verify your email"
        actions={
          <>
            <Button variant="primary" onClick={() => qc.invalidateQueries({ queryKey: qk.account })}>
              I’ve verified it
            </Button>
            <Button variant="outline" busy={resend.isPending} onClick={() => resend.mutate()}>
              Resend email
            </Button>
            <Button variant="ghost" onClick={() => void logout()}>
              Log out
            </Button>
          </>
        }
      >
        We sent a link to {email}. Open it, then come back here.
      </EmptyState>
    </main>
  );
}

export function TwoFactorGate() {
  const logout = useLogout();
  return (
    <main id="main" className="h0-page" tabIndex={-1}>
      <EmptyState
        icon="shield"
        accent
        title="Set up two-step sign-in"
        actions={
          <>
            <a className="pbtn wh" href={classicUrl('account')}>
              Set it up
            </a>
            <Button variant="ghost" onClick={() => void logout()}>
              Log out
            </Button>
          </>
        }
      >
        Your role requires an authenticator app or a passkey before you can use the panel. Set it up in your
        account settings on the classic panel, then come back.
      </EmptyState>
    </main>
  );
}
