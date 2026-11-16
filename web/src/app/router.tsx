// Route tree (TanStack Router, code-based). Every page is declared here; routes.test.ts checks nothing collides
// with paths Caddy sends to Calagopus or to the classic panel (REBUILD_PLAN §3.5).
import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Outlet,
} from '@tanstack/react-router';
import { lazy, Suspense } from 'react';
import { useT } from '@/i18n';
import { NotFound, RouteError } from '@/pages/system';

const DsPage = lazy(() => import('@/pages/DsPage').then((m) => ({ default: m.DsPage })));
// Every page is its own chunk, so the entry script stays under the 150 KB budget (deploy script).
const LoginPage = lazyRouteComponent(() => import('@/features/auth/LoginPage'), 'LoginPage');
const HomePage = lazyRouteComponent(() => import('@/features/home/HomePage'), 'HomePage');
const ServerOverview = lazyRouteComponent(() => import('@/features/server/ServerOverview'), 'ServerOverview');
const ServerHandoff = lazyRouteComponent(() => import('@/pages/ServerHandoff'), 'ServerHandoff');
const StatusPage = lazyRouteComponent(() => import('@/pages/public/PublicPages'), 'StatusPage');
const TermsPage = lazyRouteComponent(() => import('@/pages/public/PublicPages'), 'TermsPage');
const PrivacyPage = lazyRouteComponent(() => import('@/pages/public/PublicPages'), 'PrivacyPage');
const SignedIn = lazyRouteComponent(() => import('@/shell/AppShell'), 'SignedInShell');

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
/** Public pages from the sign-in footer (no sign-in needed). */
const status = createRoute({ getParentRoute: () => root, path: '/status', component: StatusPage });
const terms = createRoute({ getParentRoute: () => root, path: '/terms', component: TermsPage });
const privacy = createRoute({ getParentRoute: () => root, path: '/privacy', component: PrivacyPage });

/** Everything behind sign-in shares the AppShell. */
const app = createRoute({
  getParentRoute: () => root,
  id: 'app',
  component: SignedIn,
});
const home = createRoute({ getParentRoute: () => app, path: '/', component: HomePage });
const server = createRoute({ getParentRoute: () => app, path: '/servers/$id', component: ServerOverview });
const serverAny = createRoute({
  getParentRoute: () => app,
  path: '/servers/$id/$section/$',
  component: ServerHandoff,
});

export const routeTree = root.addChildren([
  login,
  ds,
  status,
  terms,
  privacy,
  app.addChildren([home, server, serverAny]),
]);

export function makeRouter() {
  return createRouter({ routeTree, defaultPreload: 'intent', scrollRestoration: true });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof makeRouter>;
  }
}
