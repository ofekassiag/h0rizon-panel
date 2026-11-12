import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { clearDrafts, endDrafts } from '@/features/files/drafts';
import { api } from '@/lib/api/client';

export function useLogout() {
  const qc = useQueryClient();
  const nav = useNavigate();
  return async () => {
    try {
      await api.POST('/api/client/account/logout');
    } finally {
      endDrafts(); // unsaved file contents must not outlive the session; blocks writes from unmounting editors
      qc.clear();
      nav('/login', { replace: true });
      setTimeout(clearDrafts, 0); // and once more after the editor (if any) has unmounted
    }
  };
}
