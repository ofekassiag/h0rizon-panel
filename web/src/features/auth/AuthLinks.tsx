// Pages the Calagopus emails and OAuth callbacks open (`/auth/reset-password`, `/auth/verify-email`,
// `/auth/login/checkpoint`): the sign-in page in the matching mode, so H0rizon answers them instead of the classic panel.
import { useSearch } from '@tanstack/react-router';
import { LoginPage } from './LoginPage';

type Q = { token?: string; data?: string };
const useQ = () => useSearch({ strict: false }) as Q;

export function ResetPasswordPage() {
  return <LoginPage resetToken={useQ().token ?? ''} />;
}
export function VerifyEmailPage() {
  return <LoginPage verifyToken={useQ().token ?? ''} />;
}
export function CheckpointPage() {
  return <LoginPage checkpoint={useQ().data} />;
}
