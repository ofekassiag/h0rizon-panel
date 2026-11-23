// Test helpers for the All servers parts: realistic rows and a router to render a part inside.
import type { AdminServer } from '@h0/core/api/types';
import { Toaster } from '@h0/ds';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import type { Row } from '../serverFleet';

let n = 0;
export function server(name: string, over: Record<string, unknown> = {}): AdminServer {
  n += 1;
  const { node: nodeName, ...rest } = over;
  const node = (nodeName as string | undefined) ?? 'node1';
  return {
    uuid: `${name}-uuid`,
    uuid_short: `${name}-s`,
    name,
    status: null,
    is_suspended: false,
    is_transferring: false,
    startup: 'java -jar server.jar',
    node: { uuid: `id-${node}`, name: node, location: { uuid: 'l1', name: 'Frankfurt' } },
    owner: { uuid: 'u-steve', username: 'steve', email: 'steve@example.com' },
    egg: { uuid: 'e1', name: 'Paper' },
    allocation: { ip: '10.0.1.4', ip_alias: null, port: 25564 + n },
    limits: { memory: 4096, disk: 20480, cpu: 200 },
    external_id: null,
    ...rest,
  } as unknown as AdminServer;
}

export function row(s: AdminServer, key = 'running', used = 2 * 1024 ** 3): Row {
  const live = key === 'running' || key === 'starting';
  const limit = 4096 * 1048576;
  return {
    s,
    st: { key, label: key[0]?.toUpperCase() + key.slice(1).replace('_', ' '), dot: '' },
    used: live ? used : undefined,
    limit,
    pct: live ? Math.round((used / limit) * 100) : 0,
    live,
  };
}

export function demoRows(): Row[] {
  return [
    row(server('survival'), 'running'),
    row(
      server('skyblock', { owner: { uuid: 'u-alex', username: 'alex', email: 'alex@example.com' } }),
      'running',
    ),
    row(server('creative', { node: 'node2' }), 'offline'),
    row(server('lobby', { node: 'node2', status: 'install_failed' }), 'install_failed'),
  ];
}

/** Render `ui` as the root route of a memory router (so useNavigate works), with a query client and toasts. */
export function renderInRouter(ui: () => ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const root = createRootRoute({ component: () => <Outlet /> });
  const index = createRoute({ getParentRoute: () => root, path: '/', component: () => <>{ui()}</> });
  const catchAll = createRoute({ getParentRoute: () => root, path: '$', component: () => <p>elsewhere</p> });
  const router = createRouter({
    routeTree: root.addChildren([index, catchAll]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  const utils = render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router as never} />
      <Toaster />
    </QueryClientProvider>,
  );
  return { ...utils, router, client };
}
