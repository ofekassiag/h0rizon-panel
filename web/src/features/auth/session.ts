import { api } from '@h0/core/api/client';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';

/** Log out: ends the Calagopus session, drops every cached query, back to sign-in. */
export function useLogout() {
  const qc = useQueryClient();
  const nav = useNavigate();
  return async () => {
    try {
      await api.POST('/api/client/account/logout');
    } finally {
      qc.clear();
      await nav({ to: '/login', replace: true });
    }
  };
}
