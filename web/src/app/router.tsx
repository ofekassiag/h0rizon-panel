// Route tree (TanStack Router, code-based). Every page is declared here; routes.test.ts checks nothing collides
// with paths Caddy sends to Calagopus or to the classic panel (REBUILD_PLAN §3.5).
import { createRootRoute, createRoute, createRouter, Outlet } from '@tanstack/react-router';
import { lazy, Suspense } from 'react';
import { LoginPage } from '@/features/auth/LoginPage';
import { HomePage } from '@/features/home/HomePage';
import { useT } from '@/i18n';
import { ServerHandoff } from '@/pages/ServerHandoff';
import { NotFound, RouteError } from '@/pages/system';
import { AppShell, RequireAccount } from '@/shell/AppShell';

const DsPage = lazy(() => import('@/pages/DsPage').then((m) => ({ default: m.DsPage })));

function Root() {
  const t = useT();
  return (
    <>
      <a className="skip" href="#main">
        {t('app.skip')}
      </a>
      <Suspense fallback={null}>
        <Outlet />
      </Suspense>
    </>
  );
}

const root = createRootRoute({
  component: Root,
  notFoundComponent: NotFound,
  errorComponent: ({ error, reset }) => <RouteError error={error} reset={reset} />,
});

const login = createRoute({
  getParentRoute: () => root,
  path: '/login',
  validateSearch: (s: Record<string, unknown>): { next?: string; mode?: string } => ({
    next: typeof s.next === 'string' ? s.next : undefined,
    mode: typeof s.mode === 'string' ? s.mode : undefined,
  }),
  component: LoginPage,
});
const ds = createRoute({ getParentRoute: () => root, path: '/ds', component: DsPage });

/** Everything behind sign-in shares the AppShell. */
const app = createRoute({
  getParentRoute: () => root,
  id: 'app',
  component: () => (
    <RequireAccount>
      <AppShell />
    </RequireAccount>
  ),
});
const home = createRoute({ getParentRoute: () => app, path: '/', component: HomePage });
const server = createRoute({ getParentRoute: () => app, path: '/servers/$id', component: ServerHandoff });
const serverAny = createRoute({
  getParentRoute: () => app,
  path: '/servers/$id/$',
  component: ServerHandoff,
});

export const routeTree = root.addChildren([login, ds, app.addChildren([home, server, serverAny])]);

export function makeRouter() {
  return createRouter({ routeTree, defaultPreload: 'intent', scrollRestoration: true });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof makeRouter>;
  }
}
