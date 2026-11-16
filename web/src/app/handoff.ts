// Pages the new app hasn't built yet open on the classic panel (REBUILD_PLAN §4.1). When a section ships, its entry
// leaves this table. Stock server URLs are /server/<uuidShort>/<section> [Verified: stock frontend links
// `/server/${server.uuidShort}` and RouterRoutes `/server/:id/*`, panel release-1.2.9].
export const CLASSIC = 'https://old.ofekassiag.com';

/** Stock paths for a server section (from stock serverRoutes.ts, release-1.2.9). */
const SERVER_SECTIONS = {
  console: '',
  files: '/files',
  databases: '/databases',
  schedules: '/schedules',
  users: '/subusers',
  backups: '/backups',
  network: '/network',
  startup: '/startup',
  mounts: '/mounts',
  settings: '/settings',
  activity: '/activity',
} as const;
export type ServerSection = keyof typeof SERVER_SECTIONS;

/** Global stock pages (accountRoutes.ts, adminRoutes.ts). */
const GLOBAL = {
  home: '/',
  account: '/account',
  'account-activity': '/account/activity',
  'api-keys': '/account/api-keys',
  'ssh-keys': '/account/ssh-keys',
  'security-keys': '/account/security-keys',
  sessions: '/account/sessions',
  admin: '/admin',
} as const;
export type GlobalPage = keyof typeof GLOBAL;

export function classicServerUrl(uuidShort: string, section: ServerSection): string {
  if (!/^[0-9a-f]{8}$/i.test(uuidShort)) return `${CLASSIC}/`;
  return `${CLASSIC}/server/${uuidShort}${SERVER_SECTIONS[section]}`;
}

export function classicUrl(page: GlobalPage): string {
  return `${CLASSIC}${GLOBAL[page]}`;
}

/** Classic admin pages for one server, and "new server" [Verified: stock AdminServers.tsx routes `/:id/*`, `/new`]. */
export function classicAdminServerUrl(uuid: string): string {
  if (!/^[0-9a-f-]{36}$/i.test(uuid)) return `${CLASSIC}/admin/servers`;
  return `${CLASSIC}/admin/servers/${uuid}`;
}
export const CLASSIC_NEW_SERVER = `${CLASSIC}/admin/servers/new`;
