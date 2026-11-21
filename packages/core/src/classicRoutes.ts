// Classic Calagopus URLs → H0rizon URLs, so H0rizon can answer every link the stock panel (and its emails, OAuth
// callbacks and bookmarks) produce. Path shapes [Verified: panel release-1.2.9 frontend/src/routers/routes/*.ts,
// backend forgot.rs (`/auth/reset-password`), _oauth_provider_.rs (`/auth/login?error=`, `/auth/login/checkpoint`,
// `/account/oauth-links`), server emails (`/server/{uuid_short}`)].
// Returns a same-origin path (with search and hash), or null when H0rizon has no such page (the app shows its 404).

const SERVER: Record<string, string> = {
  '': '',
  console: '',
  files: '/files',
  schedules: '/schedules',
  activity: '/activity',
  settings: '/settings',
  backups: '/files?tab=backups',
  startup: '/settings#startup',
  network: '/settings#network',
  databases: '/settings#databases',
  subusers: '/settings#users',
  mounts: '/settings#mounts',
};

const ACCOUNT: Record<string, string> = {
  '': '/me',
  activity: '/activity',
  'security-keys': '/me#set-passkeys',
  'api-keys': '/me#set-api',
  'ssh-keys': '/me#set-ssh',
  'oauth-links': '/me#set-connected',
  sessions: '/me#set-sessions',
  'command-snippets': '/me#set-snippets',
  shortcuts: '/me',
};

/** Classic admin sections → `/manage` sections; `true` keeps the same name. Missing ones are a 404. */
const ADMIN: Record<string, string | true> = {
  '': '',
  servers: true,
  users: true,
  nodes: true,
  roles: true,
  locations: true,
  mounts: true,
  devices: true,
  announcements: true,
  assets: true,
  extensions: true,
  activity: true,
  settings: true,
  'egg-configurations': true,
  'egg-repositories': true,
  nests: 'eggs',
  'egg-library': 'eggs',
  'database-hosts': 'databases',
  'backup-configurations': 'backups',
  'oauth-providers': 'sign-in-providers',
  'database-agent-hosts': 'database-agents',
  'database-agent-templates': 'database-agents',
  'system-backup-policies': 'backup-policies',
};
/** Admin sections whose `/:id` page we also have (same id). */
const ADMIN_DETAIL = new Set([
  'servers',
  'users',
  'nodes',
  'roles',
  'locations',
  'announcements',
  'database-hosts',
  'backup-configurations',
  'oauth-providers',
]);

const ID = /^[0-9a-zA-Z-]{1,64}$/;

export function classicToH0(pathname: string, search = ''): string | null {
  const q = new URLSearchParams(search);
  const parts = pathname.replace(/\/+$/, '').split('/').slice(1);
  const [top = '', a = '', b = ''] = parts;

  if (top === 'auth') {
    const keep = (names: string[]) => {
      const out = new URLSearchParams();
      for (const n of names) {
        const v = q.get(n);
        if (v) out.set(n, v);
      }
      const s = out.toString();
      return s ? `?${s}` : '';
    };
    if (a === 'login' && b === 'checkpoint') return `/auth/login/checkpoint${keep(['data'])}`;
    if (a === 'login') return `/login${keep(['error'])}`;
    if (a === 'register') return '/login?mode=register';
    if (a === 'forgot-password') return '/login?mode=forgot';
    if (a === 'reset-password') return `/auth/reset-password${keep(['token'])}`;
    if (a === 'verify-email') return `/auth/verify-email${keep(['token'])}`;
    return '/login';
  }

  if (top === 'server') {
    if (!/^[0-9a-f]{8}$/i.test(a)) return '/';
    const to = SERVER[b] ?? '';
    return `/servers/${a.toLowerCase()}${to}`;
  }

  if (top === 'account') return ACCOUNT[a] ?? '/me';

  if (top === 'admin') {
    const sec = ADMIN[a];
    if (sec === undefined) return null; // no such admin page: the app shows its 404
    if (a === '') return '/manage';
    const name = sec === true ? a : sec;
    if (a === 'servers' && b === 'new') return '/manage/servers?create=1';
    if (b && ID.test(b) && ADMIN_DETAIL.has(a)) return `/manage/${name}/${b}`;
    return `/manage/${name}`;
  }

  return null;
}
