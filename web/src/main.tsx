import { setUnauthorizedHandler } from '@h0/core/api/client';
import { initTheme, Toaster } from '@h0/ds';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { makeQueryClient } from '@/app/queryClient';
import { makeRouter } from '@/app/router';
import { applyLang, useLang } from '@/i18n';
import './index.css';

initTheme();
applyLang(useLang.getState().lang);

const client = makeQueryClient();
// A 401 on any client route means the session ended: drop the account so RequireAccount sends to sign-in.
setUnauthorizedHandler(() => void client.invalidateQueries({ queryKey: ['account'] }));
const router = makeRouter();
const el = document.getElementById('root');
if (el) {
  // pointer or keyboard: focus rings that libraries trigger by focusing in code (Radix tabs) show for keys only
  const root = document.documentElement;
  window.addEventListener('pointerdown', () => root.setAttribute('data-pointer', ''), true);
  window.addEventListener('keydown', () => root.removeAttribute('data-pointer'), true);
  createRoot(el).render(
    <StrictMode>
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
        <Toaster />
      </QueryClientProvider>
    </StrictMode>,
  );
}
