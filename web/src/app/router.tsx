// Route tree (TanStack Router, code-based). Every page is declared here; routes.test.ts checks nothing collides
// with paths Caddy sends to Calagopus or to the classic panel (REBUILD_PLAN §3.5).
import { createRootRoute, createRoute, createRouter, Outlet } from '@tanstack/react-router';
import { lazy, Suspense } from 'react';
import { useT } from '@/i18n';
import { HomePlaceholder } from '@/pages/HomePlaceholder';
import { NotFound, RouteError } from '@/pages/system';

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

const home = createRoute({ getParentRoute: () => root, path: '/', component: HomePlaceholder });
const ds = createRoute({ getParentRoute: () => root, path: '/ds', component: DsPage });

export const routeTree = root.addChildren([home, ds]);

export function makeRouter() {
  return createRouter({ routeTree, defaultPreload: 'intent', scrollRestoration: true });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof makeRouter>;
  }
}
