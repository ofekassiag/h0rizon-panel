import { page, server } from './.cache/fixtures.mjs';
const now = new Date().toISOString();
const entry = (name, dir, size = 1234) => ({ name, mode: dir ? 'drwxr-xr-x' : '-rw-r--r--', size, editable: !dir, directory: dir, file: !dir, symlink: false, virtual: false, mime: dir ? 'inode/directory' : 'text/plain', created: now, modified: now });
const srv = { ...server, node_name: 'node1', node_uuid: '00000000-0000-4000-8000-000000000001', location_name: 'Home', location_uuid: '00000000-0000-4000-8000-000000000002', allocation: { uuid: 'a', ip: '10.0.0.1', ip_alias: 'play.example.com', port: 25565, is_primary: true }, limits: { memory: 4096, disk: 10240, cpu: 200, swap: 0 } };
const EXTRA = [
  [/^\/api\/client\/servers\/srv$/, { server: srv }],
  [/^\/api\/client\/servers$/, { servers: page([srv, { ...srv, uuid: 'srv2', uuid_short: 'b1', name: 'Creative' }]) }],
  [/\/resources$/, { resources: { state: 'running', memory_bytes: 1.9e9, memory_limit_bytes: 4.29e9, cpu_absolute: 37.5, disk_bytes: 3.1e9, network: { rx_bytes: 5e7, tx_bytes: 9e7 }, uptime: 7_200_000 } }],
  [/\/files\/list$/, { entries: page([entry('plugins', true), entry('world', true), entry('world_nether', true), entry('logs', true), entry('server.properties', false), entry('eula.txt', false, 9), entry('paper.jar', false, 52e6)]) }],
  [/\/files\/contents$/, 'motd=\\u00A7aWelcome \\u00A7lhome\nmax-players=20\ndifficulty=normal\ngamemode=survival\npvp=true\nonline-mode=true\nwhite-list=false\nlevel-name=world\nview-distance=10\nserver-port=25565\n'],
  [/^\/api\/client\/servers\/srv\/announcements$/, { announcements: [{ uuid: 'n1', type: 'warning', dismissible: true, dismissible_end: null, title: 'Node maintenance', content: 'The node restarts **Sunday 04:00 UTC**. See [status](https://example.com).' }] }],
  [/\/schedules\/s$/, { schedule: { uuid: 's', name: 'Nightly', enabled: true, triggers: [{ type: 'cron', schedule: '0 0 4 * * *' }], condition: { type: 'none' }, created: now } }],
  [/\/schedules\/s\/steps$/, { schedule_steps: [
    { uuid: 'x1', order: 1, created: now, action: { type: 'send_command', command: 'say Backup in 1 minute', ignore_failure: false } },
    { uuid: 'x2', order: 2, created: now, action: { type: 'create_backup', foreground: true, ignored_files: [], ignore_failure: true, name: null } },
    { uuid: 'x3', order: 3, created: now, error: 'server offline', action: { type: 'send_command', command: { variable: 'msg' }, ignore_failure: false } },
  ] }],
  [/\/schedules\/s\/status$/, { status: { running: false, errors: {} } }],
  [/^\/api\/client\/servers\/srv\/databases$/, { databases: page([{ uuid: 'd1', database_host_uuid: 'h1', type: 'mysql', host: '10.0.0.9', port: 3306, name: 's1_stats', is_locked: false, username: 'u1_stats', created: now }]) }],
  [/^\/api\/client\/servers\/srv\/databases\/hosts$/, { database_hosts: [{ uuid: 'h1', name: 'Main MySQL', maintenance_enabled: false, type: 'mysql', host: '10.0.0.9', port: 3306 }] }],
  [/^\/api\/client\/servers\/srv\/databases\/instances$/, { instances: page([]) }],
  [/^\/api\/client\/servers\/srv\/databases\/instances\/templates$/, { templates: [] }],
  [/\/websocket$/, { token: 'x', url: 'wss://127.0.0.1:1/ws' }],
];
export { EXTRA };
