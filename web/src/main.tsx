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
const router = makeRouter();
const el = document.getElementById('root');
if (el) {
  createRoot(el).render(
    <StrictMode>
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
        <Toaster />
      </QueryClientProvider>
    </StrictMode>,
  );
}
