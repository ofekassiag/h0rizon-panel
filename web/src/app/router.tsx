// Route tree (TanStack Router, code-based). Every page is declared here; routes.test.ts checks nothing collides
// with paths Caddy sends to Calagopus (REBUILD_PLAN §3.5). Nothing hands off to the classic panel any more (plan
// Phase A10): an unknown path gets the 404 page.

import { classicToH0 } from '@h0/core/classicRoutes';
import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  notFound,
  Outlet,
  redirect,
} from '@tanstack/react-router';
import { lazy, Suspense } from 'react';
import { useBrandHead } from '@/api/branding';
import { useT } from '@/i18n';
import { NotFound, RouteError } from '@/pages/system';

// Admin pages load on first visit (entry budget 150 KB gzip).
const AnnouncementDetail = lazyRouteComponent(
  () => import('@/features/admin/AdminAnnouncements'),
  'AnnouncementDetail',
);
const AnnouncementList = lazyRouteComponent(
  () => import('@/features/admin/AdminAnnouncements'),
  'AnnouncementList',
);
const Assets = lazyRouteComponent(() => import('@/features/admin/Assets'), 'Assets');
const BackupTargetDetail = lazyRouteComponent(
  () => import('@/features/admin/BackupTargets'),
  'BackupTargetDetail',
);
const BackupTargets = lazyRouteComponent(() => import('@/features/admin/BackupTargets'), 'BackupTargets');
const DeviceList = lazyRouteComponent(() => import('@/features/admin/Devices'), 'DeviceList');
const Networking = lazyRouteComponent(() => import('@/features/admin/Networking'), 'Networking');
const EggConfigList = lazyRouteComponent(() => import('@/features/admin/EggConfigs'), 'EggConfigList');
const EggRepoList = lazyRouteComponent(() => import('@/features/admin/EggRepos'), 'EggRepoList');
const EggDetail = lazyRouteComponent(() => import('@/features/admin/Eggs'), 'EggDetail');
const EggList = lazyRouteComponent(() => import('@/features/admin/Eggs'), 'EggList');
const Extensions = lazyRouteComponent(() => import('@/features/admin/Extensions'), 'Extensions');
const DatabaseAgents = lazyRouteComponent(() => import('@/features/admin/DatabaseAgents'), 'DatabaseAgents');
const BackupPolicies = lazyRouteComponent(() => import('@/features/admin/BackupPolicies'), 'BackupPolicies');
const SystemHealth = lazyRouteComponent(() => import('@/features/admin/System'), 'SystemHealth');
const LocationList = lazyRouteComponent(() => import('@/features/admin/Locations'), 'LocationList');
const MarketSources = lazyRouteComponent(() => import('@/features/admin/MarketCuration'), 'MarketSources');
const OfficialPresets = lazyRouteComponent(
  () => import('@/features/admin/OfficialPresets'),
  'OfficialPresets',
);
const AdminModeration = lazyRouteComponent(() => import('@/features/admin/Moderation'), 'AdminModeration');
const DatabaseHosts = lazyRouteComponent(() => import('@/features/admin/Mounts'), 'DatabaseHosts');
const MountList = lazyRouteComponent(() => import('@/features/admin/Mounts'), 'MountList');
const NodeDetail = lazyRouteComponent(() => import('@/features/admin/Nodes'), 'NodeDetail');
const NodeList = lazyRouteComponent(() => import('@/features/admin/Nodes'), 'NodeList');
const RoleDetail = lazyRouteComponent(() => import('@/features/admin/Roles'), 'RoleDetail');
const RoleList = lazyRouteComponent(() => import('@/features/admin/Roles'), 'RoleList');
const SelfServe = lazyRouteComponent(() => import('@/features/admin/SelfServe'), 'SelfServe');
const AdminSettings = lazyRouteComponent(() => import('@/features/admin/Settings'), 'AdminSettings');
const SignInProviderDetail = lazyRouteComponent(
  () => import('@/features/admin/SignInProviderEdit'),
  'SignInProviderDetail',
);
const SignInProviders = lazyRouteComponent(
  () => import('@/features/admin/SignInProviders'),
  'SignInProviders',
);
const DsPage = lazy(() => import('@/pages/DsPage').then((m) => ({ default: m.DsPage })));
// Every page is its own chunk, so the entry script stays under the 150 KB budget (deploy script).
const LoginPage = lazyRouteComponent(() => import('@/features/auth/LoginPage'), 'LoginPage');
const HomePage = lazyRouteComponent(() => import('@/features/home/HomePage'), 'HomePage');
const ServerOverview = lazyRouteComponent(() => import('@/features/server/ServerOverview'), 'ServerOverview');
const ServerLayout = lazyRouteComponent(() => import('@/features/server/ServerLayout'), 'ServerLayout');
const PopoutConsole = lazyRouteComponent(
  () => import('@/features/server/console/PopoutConsole'),
  'PopoutConsole',
);
const Popout = lazyRouteComponent(() => import('@/shell/AppShell'), 'SignedInBare');
const FilesPage = lazyRouteComponent(() => import('@/features/files/FilesPage'), 'FilesPage');
const PlayersPage = lazyRouteComponent(() => import('@/features/players/PlayersPage'), 'PlayersPage');
const WorldsPage = lazyRouteComponent(() => import('@/features/worlds/WorldsPage'), 'WorldsPage');
const MarketPage = lazyRouteComponent(() => import('@/features/market/MarketPage'), 'MarketPage');
const PresetPage = lazyRouteComponent(() => import('@/features/market/PresetPage'), 'PresetPage');
const LibraryPage = lazyRouteComponent(() => import('@/features/market/Library'), 'LibraryPage');
const ItemPage = lazyRouteComponent(() => import('@/features/market/ItemPage'), 'ItemPage');
const MarketShell = lazyRouteComponent(() => import('@/features/market/MarketShell'), 'MarketShell');
const CreatorPage = lazyRouteComponent(() => import('@/features/market/CreatorPage'), 'CreatorPage');
const MarketProfile = lazyRouteComponent(
  () => import('@/features/market/MarketProfile'),
  'MarketProfilePage',
);
const MarketCollections = lazyRouteComponent(
  () => import('@/features/market/Collections'),
  'CollectionsPage',
);
const MarketCollection = lazyRouteComponent(() => import('@/features/market/Collections'), 'CollectionPage');
const SchedulesPage = lazyRouteComponent(() => import('@/features/schedules/SchedulesPage'), 'SchedulesPage');
const ContentPage = lazyRouteComponent(() => import('@/features/content/ContentPage'), 'ContentPage');
const InstancesPage = lazyRouteComponent(() => import('@/features/instances/InstancesPage'), 'InstancesPage');
const ActivityPage = lazyRouteComponent(() => import('@/features/activity/ActivityPage'), 'ActivityPage');
const AccountPage = lazyRouteComponent(() => import('@/features/account/AccountPage'), 'AccountPage');
const AdminOverview = lazyRouteComponent(() => import('@/features/admin/Overview'), 'AdminOverview');
const AdminAlerts = lazyRouteComponent(() => import('@/features/admin/Alerts'), 'AlertsPage');
const AdminActivity = lazyRouteComponent(() => import('@/features/admin/AdminActivity'), 'AdminActivity');
const AdminServers = lazyRouteComponent(() => import('@/features/admin/ServerList'), 'ServerList');
const AdminServer = lazyRouteComponent(() => import('@/features/admin/ServerDetail'), 'ServerDetail');
const AdminUsers = lazyRouteComponent(() => import('@/features/admin/Users'), 'UserList');
const AdminUser = lazyRouteComponent(() => import('@/features/admin/Users'), 'UserDetail');
const SettingsPage = lazyRouteComponent(() => import('@/features/settings/SettingsPage'), 'SettingsPage');
const StatusPage = lazyRouteComponent(() => import('@/pages/public/PublicPages'), 'StatusPage');
const TermsPage = lazyRouteComponent(() => import('@/pages/public/PublicPages'), 'TermsPage');
const PrivacyPage = lazyRouteComponent(() => import('@/pages/public/PublicPages'), 'PrivacyPage');
const SignedIn = lazyRouteComponent(() => import('@/shell/AppShell'), 'SignedInShell');

function Root() {
  const t = useT();
  useBrandHead();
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

/** Links Calagopus emails and OAuth callbacks produce (CLAUDE.md: H0rizon replaces the classic UI). */
const tokenSearch = (s: Record<string, unknown>): { token?: string; data?: string; next?: string } => ({
  token: typeof s.token === 'string' ? s.token : undefined,
  data: typeof s.data === 'string' ? s.data : undefined,
  next: typeof s.next === 'string' ? s.next : undefined,
});
const resetPassword = createRoute({
  getParentRoute: () => root,
  path: '/auth/reset-password',
  validateSearch: tokenSearch,
  component: lazyRouteComponent(() => import('@/features/auth/AuthLinks'), 'ResetPasswordPage'),
});
const verifyEmail = createRoute({
  getParentRoute: () => root,
  path: '/auth/verify-email',
  validateSearch: tokenSearch,
  component: lazyRouteComponent(() => import('@/features/auth/AuthLinks'), 'VerifyEmailPage'),
});
const checkpoint = createRoute({
  getParentRoute: () => root,
  path: '/auth/login/checkpoint',
  validateSearch: tokenSearch,
  component: lazyRouteComponent(() => import('@/features/auth/AuthLinks'), 'CheckpointPage'),
});
/** Every other classic URL (`/auth/*`, `/server/*`, `/account/*`, `/admin/*`) goes to its H0rizon page, or to the
 *  404 page when there is none (classicToH0 returns null). */
const classicRedirect = ({
  location: l,
}: {
  location: { pathname: string; searchStr: string; hash: string };
}) => {
  const to = classicToH0(l.pathname, l.searchStr);
  if (to) throw redirect({ href: to, replace: true });
  throw notFound();
};
const classicRoutes = ['/auth/$', '/server/$', '/account/$', '/admin/$'].map((path) =>
  createRoute({ getParentRoute: () => root, path, beforeLoad: classicRedirect, component: () => null }),
);
/** Public pages from the sign-in footer (no sign-in needed). */
const status = createRoute({ getParentRoute: () => root, path: '/status', component: StatusPage });
const terms = createRoute({ getParentRoute: () => root, path: '/terms', component: TermsPage });
const privacy = createRoute({ getParentRoute: () => root, path: '/privacy', component: PrivacyPage });
/** The design system site (D-047) is static files at /design/index.html (web/ds-site); /design and /design/ land there. */
const design = createRoute({
  getParentRoute: () => root,
  path: '/design',
  beforeLoad: () => {
    window.location.replace(`/design/index.html${window.location.hash}`);
  },
  component: () => null,
});

/** Everything behind sign-in shares the AppShell. */
const app = createRoute({
  getParentRoute: () => root,
  id: 'app',
  component: SignedIn,
});
const home = createRoute({ getParentRoute: () => app, path: '/', component: HomePage });
/** One layout per server: the shared socket, the lock banner and the setup dialog (ServerLayout). */
/** The marketplace frame (MarketShell): its bar stays while you move between Discover, item and creator pages. */
const marketShell = createRoute({ getParentRoute: () => app, id: 'market-shell', component: MarketShell });
const market = createRoute({ getParentRoute: () => marketShell, path: '/market', component: MarketPage });
const marketLibrary = createRoute({
  getParentRoute: () => marketShell,
  path: '/market/library',
  component: LibraryPage,
});
const marketProfile = createRoute({
  getParentRoute: () => marketShell,
  path: '/market/profile',
  component: MarketProfile,
});
// Moderation lives in the Admin area (/manage/market); legacy /market/moderation links redirect there
const marketModeration = createRoute({
  getParentRoute: () => marketShell,
  path: '/market/moderation',
  beforeLoad: () => {
    throw redirect({ to: '/manage/market', replace: true });
  },
  component: () => null,
});
// Combined Collections + Watching (static segments win over /market/$provider/$id)
const marketCollections = createRoute({
  getParentRoute: () => marketShell,
  path: '/market/collections',
  component: MarketCollections,
});
const marketCollection = createRoute({
  getParentRoute: () => marketShell,
  path: '/market/collections/$id',
  component: MarketCollection,
});
const marketWatching = createRoute({
  getParentRoute: () => marketShell,
  path: '/market/watching',
  beforeLoad: () => {
    throw redirect({ to: '/market/collections', search: { tab: 'watching' } as never, replace: true });
  },
  component: () => null,
});
const marketCreator = createRoute({
  getParentRoute: () => marketShell,
  path: '/market/creators/$provider/$id',
  component: CreatorPage,
});
const marketPreset = createRoute({
  getParentRoute: () => marketShell,
  path: '/market/presets/$slug',
  component: PresetPage,
});
const marketItem = createRoute({
  getParentRoute: () => marketShell,
  path: '/market/$provider/$id',
  component: ItemPage,
});
const me = createRoute({ getParentRoute: () => app, path: '/me', component: AccountPage });
// Account activity is a section of Account settings since 2026-11-28 (owner); old links land there
const activity = createRoute({
  getParentRoute: () => app,
  path: '/activity',
  beforeLoad: () => {
    throw redirect({ href: '/me#set-activity', replace: true });
  },
  component: () => null,
});
const ServersPage = lazyRouteComponent(() => import('@/features/home/ServersPage'), 'ServersPage');
const serversList = createRoute({
  getParentRoute: () => app,
  path: '/servers',
  // show: All, Mine or Shared (Shared shows what you can do on each server shared with you)
  validateSearch: (s: Record<string, unknown>): { show?: 'mine' | 'shared' } => ({
    show: s.show === 'mine' || s.show === 'shared' ? s.show : undefined,
  }),
  component: ServersPage,
});
// Shared is part of Servers since 2026-11-28 (owner)
const sharedList = createRoute({
  getParentRoute: () => app,
  path: '/shared',
  beforeLoad: () => {
    throw redirect({ to: '/servers', search: { show: 'shared' }, replace: true });
  },
  component: () => null,
});
/** The admin area (`/manage`; classic `/admin/*` links redirect here). AppShell swaps in the admin shell here. */
const manage = createRoute({ getParentRoute: () => app, path: '/manage' });
const manageIndex = createRoute({ getParentRoute: () => manage, path: '/', component: AdminOverview });
const manageAlerts = createRoute({ getParentRoute: () => manage, path: '/alerts', component: AdminAlerts });
const manageActivity = createRoute({
  getParentRoute: () => manage,
  path: '/activity',
  component: AdminActivity,
});
const manageServers = createRoute({
  getParentRoute: () => manage,
  path: '/servers',
  // view: the All-servers filters as JSON (fleetView.validateQuery checks it), so a copied link brings them back
  validateSearch: (s: Record<string, unknown>): { state?: string; create?: string; view?: string } => ({
    state: typeof s.state === 'string' ? s.state : undefined,
    create: s.create === '1' || s.create === 1 ? '1' : undefined,
    view:
      typeof s.view === 'string'
        ? s.view
        : s.view && typeof s.view === 'object'
          ? JSON.stringify(s.view)
          : undefined,
  }),
  component: AdminServers,
});
const manageServer = createRoute({
  getParentRoute: () => manage,
  path: '/servers/$id',
  component: AdminServer,
});
const manageUsers = createRoute({ getParentRoute: () => manage, path: '/users', component: AdminUsers });
const manageUser = createRoute({ getParentRoute: () => manage, path: '/users/$id', component: AdminUser });
const manageNodes = createRoute({ getParentRoute: () => manage, path: '/nodes', component: NodeList });
const manageNode = createRoute({ getParentRoute: () => manage, path: '/nodes/$id', component: NodeDetail });
const manageRoles = createRoute({ getParentRoute: () => manage, path: '/roles', component: RoleList });
const manageRole = createRoute({ getParentRoute: () => manage, path: '/roles/$id', component: RoleDetail });
const manageAnns = createRoute({
  getParentRoute: () => manage,
  path: '/announcements',
  component: AnnouncementList,
});
const manageAnn = createRoute({
  getParentRoute: () => manage,
  path: '/announcements/$id',
  component: AnnouncementDetail,
});
const manageLocations = createRoute({
  getParentRoute: () => manage,
  path: '/locations',
  component: LocationList,
});
const manageMounts = createRoute({
  getParentRoute: () => manage,
  path: '/mounts',
  component: MountList,
});
const manageAssets = createRoute({
  getParentRoute: () => manage,
  path: '/assets',
  component: Assets,
});
const manageDevices = createRoute({
  getParentRoute: () => manage,
  path: '/devices',
  component: DeviceList,
});
const manageNetworking = createRoute({
  getParentRoute: () => manage,
  path: '/networking',
  component: Networking,
});
const manageEggConfigs = createRoute({
  getParentRoute: () => manage,
  path: '/egg-configurations',
  component: EggConfigList,
});
const manageEggRepos = createRoute({
  getParentRoute: () => manage,
  path: '/egg-repositories',
  component: EggRepoList,
});
const manageDatabases = createRoute({
  getParentRoute: () => manage,
  path: '/databases',
  component: DatabaseHosts,
});
const DbHostDetail = lazyRouteComponent(() => import('@/features/admin/DbHostDetail'), 'DbHostDetail');
const manageDatabase = createRoute({
  getParentRoute: () => manage,
  path: '/databases/$id',
  component: DbHostDetail,
});
const LocationDetail = lazyRouteComponent(() => import('@/features/admin/LocationDetail'), 'LocationDetail');
const manageLocation = createRoute({
  getParentRoute: () => manage,
  path: '/locations/$id',
  component: LocationDetail,
});
const manageSelfServe = createRoute({
  getParentRoute: () => manage,
  path: '/selfserve',
  component: SelfServe,
});
// Superseded by the live in-page Edit Discover editor on /market
const manageFeatured = createRoute({
  getParentRoute: () => manage,
  path: '/market/featured',
  beforeLoad: () => {
    throw redirect({ to: '/market', replace: true });
  },
  component: () => null,
});
// Flags merged into Admin › Moderation (/manage/market?tab=flags)
const manageFlags = createRoute({
  getParentRoute: () => manage,
  path: '/market/flags',
  beforeLoad: () => {
    throw redirect({ to: '/manage/market', search: { tab: 'flags' } as never, replace: true });
  },
  component: () => null,
});
const manageSources = createRoute({
  getParentRoute: () => manage,
  path: '/market/sources',
  component: MarketSources,
});
// Badges system retired
const manageBadges = createRoute({
  getParentRoute: () => manage,
  path: '/market/badges',
  beforeLoad: () => {
    throw redirect({ to: '/manage/market', replace: true });
  },
  component: () => null,
});
const manageOfficial = createRoute({
  getParentRoute: () => manage,
  path: '/market/presets',
  component: OfficialPresets,
});
// Superseded by the live in-page Edit Discover editor on /market
const manageLayout = createRoute({
  getParentRoute: () => manage,
  path: '/market/layout',
  beforeLoad: () => {
    throw redirect({ to: '/market', replace: true });
  },
  component: () => null,
});
const manageEggs = createRoute({ getParentRoute: () => manage, path: '/eggs', component: EggList });
const manageEgg = createRoute({
  getParentRoute: () => manage,
  path: '/eggs/$nest/$id',
  component: EggDetail,
});
const manageBackups = createRoute({
  getParentRoute: () => manage,
  path: '/backups',
  component: BackupTargets,
});
const manageBackup = createRoute({
  getParentRoute: () => manage,
  path: '/backups/$id',
  component: BackupTargetDetail,
});
const manageDbAgents = createRoute({
  getParentRoute: () => manage,
  path: '/database-agents',
  component: DatabaseAgents,
});
const manageBackupPolicies = createRoute({
  getParentRoute: () => manage,
  path: '/backup-policies',
  component: BackupPolicies,
});
const manageSystem = createRoute({ getParentRoute: () => manage, path: '/system', component: SystemHealth });
const manageExtensions = createRoute({
  getParentRoute: () => manage,
  path: '/extensions',
  component: Extensions,
});
const manageOAuth = createRoute({
  getParentRoute: () => manage,
  path: '/sign-in-providers',
  component: SignInProviders,
});
const manageOAuthOne = createRoute({
  getParentRoute: () => manage,
  path: '/sign-in-providers/$id',
  component: SignInProviderDetail,
});
const manageMarket = createRoute({
  getParentRoute: () => manage,
  path: '/market',
  component: AdminModeration,
});
const manageSettings = createRoute({
  getParentRoute: () => manage,
  path: '/settings',
  component: AdminSettings,
});
const manageSettingsSection = createRoute({
  getParentRoute: () => manage,
  path: '/settings/$section',
  component: AdminSettings,
});
const server = createRoute({ getParentRoute: () => app, path: '/servers/$id', component: ServerLayout });
const serverIndex = createRoute({ getParentRoute: () => server, path: '/', component: ServerOverview });
const serverFiles = createRoute({
  getParentRoute: () => server,
  path: '/files',
  validateSearch: (
    s: Record<string, unknown>,
  ): { path?: string; tab?: 'browse' | 'backups' | 'trash'; view?: 'advanced' } => ({
    path: typeof s.path === 'string' ? s.path : undefined,
    tab: s.tab === 'trash' || s.tab === 'backups' ? s.tab : undefined,
    view: s.view === 'advanced' ? 'advanced' : undefined,
  }),
  component: FilesPage,
});
const serverPlayers = createRoute({ getParentRoute: () => server, path: '/players', component: PlayersPage });
const serverWorlds = createRoute({ getParentRoute: () => server, path: '/worlds', component: WorldsPage });
const serverSchedules = createRoute({
  getParentRoute: () => server,
  path: '/schedules',
  component: SchedulesPage,
});
const serverContent = createRoute({ getParentRoute: () => server, path: '/content', component: ContentPage });
const serverInstances = createRoute({
  getParentRoute: () => server,
  path: '/instances',
  component: InstancesPage,
  // ?preset=<slug> opens New instance on that marketplace preset (Marketplace › Server presets);
  // ?modpack=<provider>/<project> opens it on a marketplace modpack (the item page's Set up)
  validateSearch: (s: Record<string, unknown>): { preset?: string; modpack?: string } => ({
    preset: typeof s.preset === 'string' && /^[a-z0-9-]{1,80}$/.test(s.preset) ? s.preset : undefined,
    modpack:
      typeof s.modpack === 'string' && /^(modrinth|curseforge)\/[A-Za-z0-9_-]{1,64}$/.test(s.modpack)
        ? s.modpack
        : undefined,
  }),
});
const serverSettings = createRoute({
  getParentRoute: () => server,
  path: '/settings',
  component: SettingsPage,
});
const serverActivity = createRoute({
  getParentRoute: () => server,
  path: '/activity',
  validateSearch: (s: Record<string, unknown>): { q?: string } => ({
    q: typeof s.q === 'string' ? s.q : undefined,
  }),
  component: ActivityPage,
});

/** The pop-out console window: signed in, no shell (REBUILD_PLAN §10, window name h0-console-<id>). */
const bare = createRoute({ getParentRoute: () => root, id: 'bare', component: Popout });
const popout = createRoute({ getParentRoute: () => bare, path: '/popout/$id', component: PopoutConsole });

export const routeTree = root.addChildren([
  design,
  login,
  ds,
  resetPassword,
  verifyEmail,
  checkpoint,
  ...classicRoutes,
  status,
  terms,
  privacy,
  app.addChildren([
    home,
    me,
    activity,
    serversList,
    sharedList,
    manage.addChildren([
      manageIndex,
      manageAlerts,
      manageActivity,
      manageServers,
      manageServer,
      manageUsers,
      manageUser,
      manageSettings,
      manageMarket,
      manageOAuth,
      manageOAuthOne,
      manageExtensions,
      manageSystem,
      manageBackupPolicies,
      manageDbAgents,
      manageBackups,
      manageBackup,
      manageEggs,
      manageEgg,
      manageFeatured,
      manageFlags,
      manageSources,
      manageBadges,
      manageLayout,
      manageOfficial,
      manageSelfServe,
      manageLocations,
      manageLocation,
      manageMounts,
      manageDatabases,
      manageDatabase,
      manageDevices,
      manageNetworking,
      manageAssets,
      manageEggRepos,
      manageEggConfigs,
      manageAnns,
      manageAnn,
      manageRoles,
      manageRole,
      manageNodes,
      manageNode,
      manageSettingsSection,
    ]),
    marketShell.addChildren([
      market,
      marketLibrary,
      marketProfile,
      marketModeration,
      marketCollections,
      marketCollection,
      marketWatching,
      marketCreator,
      marketPreset,
      marketItem,
    ]),
    server.addChildren([
      serverIndex,
      serverFiles,
      serverPlayers,
      serverWorlds,
      serverContent,
      serverSchedules,
      serverInstances,
      serverSettings,
      serverActivity,
    ]),
  ]),
  bare.addChildren([popout]),
]);

export function makeRouter() {
  return createRouter({ routeTree, defaultPreload: 'intent', scrollRestoration: true });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof makeRouter>;
  }
}
