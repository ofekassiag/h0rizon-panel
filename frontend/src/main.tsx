import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { makeQueryClient, Providers } from '@/app/providers';
import { router } from '@/app/router';
import { setUnauthorizedHandler } from '@/lib/api/client';
import { qk } from '@/lib/api/queries';
import '@/styles/index.css';

const client = makeQueryClient();

// Session expired anywhere → drop cached account so the shell redirects to /login.
setUnauthorizedHandler(() => {
  client.removeQueries({ queryKey: qk.account });
  if (!location.pathname.startsWith('/login')) {
    router.navigate(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
  }
});

const root = document.getElementById('root');
if (!root) throw new Error('#root missing');
createRoot(root).render(
  <StrictMode>
    <Providers client={client}>
      <RouterProvider router={router} />
    </Providers>
  </StrictMode>,
);
