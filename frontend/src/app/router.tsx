import { createBrowserRouter, Navigate, type RouteObject, useParams } from 'react-router';
import { AppShell, RequireAccount } from '@/components/shell/AppShell';
import { SERVER_SECTIONS } from '@/components/shell/nav';
import { LoginPage } from '@/features/auth/LoginPage';
import { ConsolePage, PopoutConsole } from '@/features/console/ConsolePage';
import { Dashboard } from '@/features/dashboard/Dashboard';
import { ComingSoon, NEEDS_EXTENSION } from '@/features/placeholder/ComingSoon';
import { ServerLayout, ServerSocketProvider } from '@/features/servers/socket';
import { NotFound } from './NotFound';
import { RouteError } from './RouteError';

/**
 * Route-level code splitting: login, dashboard and the server console (the hot paths) ship in the main
 * bundle; every other section is a lazy chunk. react-router keeps the current page visible while a chunk
 * loads, so no extra Suspense fallback is needed.
 */
const RELOAD_KEY = 'h0.chunk-reload';
/** A deploy replaces chunk hashes; an open tab then 404s on lazy import. Reload once to pick up the new build. */
export function isChunkError(e: unknown) {
  return (
    e instanceof Error &&
    /dynamically imported module|Importing a module script failed|Failed to fetch|error loading/i.test(
      e.message,
    )
  );
}
const lazy =
  <M,>(load: () => Promise<M>, pick: (m: M) => React.ComponentType) =>
  async () => {
    try {
      const m = await load();
      try {
        sessionStorage.removeItem(RELOAD_KEY);
      } catch {
        /* storage unavailable */
      }
      return { Component: pick(m) };
    } catch (e) {
      // offline: a reload would only land on the browser's error page; show the route error instead
      if (typeof navigator !== 'undefined' && navigator.onLine === false) throw e;
      let reloaded = true;
      try {
        reloaded = sessionStorage.getItem(RELOAD_KEY) === '1';
        if (!reloaded && isChunkError(e)) sessionStorage.setItem(RELOAD_KEY, '1');
      } catch {
        /* storage unavailable: don't loop */
      }
      if (!reloaded && isChunkError(e)) {
        window.location.reload();
        return new Promise<never>(() => {});
      }
      throw e;
    }
  };

const serverChildren: RouteObject[] = [
  { index: true, element: <ConsolePage /> },
  { path: 'console', element: <Navigate to=".." relative="path" replace /> },
  {
    path: 'files/*',
    lazy: lazy(
      () => import('@/features/files/FileManager'),
      (m) => m.FileManager,
    ),
  },
  {
    path: 'properties',
    lazy: lazy(
      () => import('@/features/properties/PropertiesPage'),
      (m) => m.PropertiesPage,
    ),
  },
  {
    path: 'players',
    lazy: lazy(
      () => import('@/features/players/PlayersPage'),
      (m) => m.PlayersPage,
    ),
  },
  {
    path: 'backups',
    lazy: lazy(
      () => import('@/features/backups/BackupsPage'),
      (m) => m.BackupsPage,
    ),
  },
  {
    path: 'startup',
    lazy: lazy(
      () => import('@/features/startup/StartupPage'),
      (m) => m.StartupPage,
    ),
  },
  {
    path: 'settings',
    lazy: lazy(
      () => import('@/features/settings/SettingsPage'),
      (m) => m.SettingsPage,
    ),
  },
  {
    path: 'network',
    lazy: lazy(
      () => import('@/features/network/NetworkPage'),
      (m) => m.NetworkPage,
    ),
  },
  {
    path: 'users',
    lazy: lazy(
      () => import('@/features/users/UsersPage'),
      (m) => m.UsersPage,
    ),
  },
  {
    path: 'schedules',
    lazy: lazy(
      () => import('@/features/schedules/SchedulesPage'),
      (m) => m.SchedulesPage,
    ),
  },
  {
    path: 'schedules/:scheduleId',
    lazy: lazy(
      () => import('@/features/schedules/SchedulePage'),
      (m) => m.SchedulePage,
    ),
  },
  {
    path: 'databases',
    lazy: lazy(
      () => import('@/features/databases/DatabasesPage'),
      (m) => m.DatabasesPage,
    ),
  },
  {
    path: 'activity',
    lazy: lazy(
      () => import('@/features/activity/ActivityLog'),
      (m) => m.ServerActivityPage,
    ),
  },
  {
    path: 'history',
    lazy: lazy(
      () => import('@/features/console/HistoryPage'),
      (m) => m.HistoryPage,
    ),
  },
  {
    path: 'trash',
    lazy: lazy(
      () => import('@/features/files/TrashPage'),
      (m) => m.TrashPage,
    ),
  },
  {
    path: 'instances',
    lazy: lazy(
      () => import('@/features/instances/InstancesPage'),
      (m) => m.InstancesPage,
    ),
  },
  {
    path: 'addons',
    lazy: lazy(
      () => import('@/features/market/ContentPage'),
      (m) => m.ContentPage,
    ),
  },
];
const built = new Set(serverChildren.map((r) => r.path?.split('/')[0]).filter(Boolean));
serverChildren.push(
  ...SERVER_SECTIONS.filter((s) => s.id && !built.has(s.id)).map((s) => ({
    path: `${s.id}/*`,
    element: (
      <ComingSoon title={s.label} phase={s.phase}>
        {NEEDS_EXTENSION[s.id]}
      </ComingSoon>
    ),
  })),
);

function PopoutRoute() {
  const { id = '' } = useParams();
  return (
    <RequireAccount>
      <ServerSocketProvider key={id} id={id}>
        <PopoutConsole />
      </ServerSocketProvider>
    </RequireAccount>
  );
}

export const routes: RouteObject[] = [
  { path: '/login', element: <LoginPage />, errorElement: <RouteError /> },
  {
    path: '/popout/:id',
    errorElement: <RouteError />,
    element: <PopoutRoute />,
  },
  ...(import.meta.env.DEV
    ? [
        {
          path: '/__ds',
          lazy: lazy(
            () => import('@/features/ds/DsGallery'),
            (m) => m.DsGallery,
          ),
        },
      ]
    : []),
  {
    element: <AppShell />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <Dashboard />, errorElement: <RouteError /> },
      {
        path: 'activity',
        lazy: lazy(
          () => import('@/features/activity/ActivityLog'),
          (m) => m.AccountActivityPage,
        ),
        errorElement: <RouteError />,
      },
      {
        path: 'me',
        lazy: lazy(
          () => import('@/features/account/AccountPage'),
          (m) => m.AccountPage,
        ),
        errorElement: <RouteError />,
      },
      {
        path: 'manage/selfserve',
        lazy: lazy(
          () => import('@/features/manage/SelfServePage'),
          (m) => m.SelfServePage,
        ),
        errorElement: <RouteError />,
      },
      {
        path: 'manage/market',
        lazy: lazy(
          () => import('@/features/manage/MarketModerationPage'),
          (m) => m.MarketModerationPage,
        ),
        errorElement: <RouteError />,
      },
      {
        path: 'market',
        lazy: lazy(
          () => import('@/features/market/MarketLayout'),
          (m) => m.MarketLayout,
        ),
        errorElement: <RouteError />,
        children: [
          {
            index: true,
            lazy: lazy(
              () => import('@/features/market/MarketHome'),
              (m) => m.MarketHome,
            ),
          },
          {
            path: 'presets/compare',
            lazy: lazy(
              () => import('@/features/market/community/Pages'),
              (m) => m.ComparePage,
            ),
          },
          {
            path: 'presets/:slug',
            lazy: lazy(
              () => import('@/features/market/presets/PresetPage'),
              (m) => m.PresetPage,
            ),
          },
          {
            path: 'publish',
            lazy: lazy(
              () => import('@/features/market/presets/PublishPage'),
              (m) => m.PublishPage,
            ),
          },
          {
            path: 'publishers/:uuid',
            lazy: lazy(
              () => import('@/features/market/community/Pages'),
              (m) => m.PublisherPage,
            ),
          },
          {
            path: 'collections',
            lazy: lazy(
              () => import('@/features/market/community/Pages'),
              (m) => m.CollectionsPage,
            ),
          },
          {
            path: 'collections/:cid',
            lazy: lazy(
              () => import('@/features/market/community/Pages'),
              (m) => m.CollectionPage,
            ),
          },
          {
            path: 'library',
            lazy: lazy(
              () => import('@/features/market/LibraryPage'),
              (m) => m.LibraryPage,
            ),
          },
          {
            path: 'c/:category',
            lazy: lazy(
              () => import('@/features/market/CategoryPage'),
              (m) => m.CategoryPage,
            ),
          },
          {
            path: 'p/:provider/:project',
            lazy: lazy(
              () => import('@/features/market/ItemPage'),
              (m) => m.ItemPage,
            ),
          },
          {
            path: 'creators/:provider/:author',
            lazy: lazy(
              () => import('@/features/market/CreatorPage'),
              (m) => m.CreatorPage,
            ),
          },
        ],
      },
      {
        path: 'servers/:id',
        element: <ServerLayout />,
        children: [{ errorElement: <RouteError />, children: serverChildren }],
      },
      { path: '*', element: <NotFound /> },
    ],
  },
];

export const router = createBrowserRouter(routes);
