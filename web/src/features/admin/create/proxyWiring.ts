// Wires a newly created proxy to the servers picked in the wizard, through core client routes only (an admin passes
// the server checks, shared/src/models/server/mod.rs:648-668) [Verified: openapi 1.2.9]:
// GET  /api/client/servers/{server}/files/contents  (readText)   POST /api/client/servers/{server}/files/write (writeText)
// POST /api/client/servers/{server}/power {action}               GET  /api/client/servers/{server}/resources
// Order: the secret and every server's forwarding first, then the proxy's own config, then restarts one at a time
// (only servers that were running; stopped ones pick it up when they start). The secret is never logged or shown.
import { api, unwrap } from '@h0/core/api/client';
import { ACTIVE_FILE, at, instanceRoot, isMultiInstance } from '@h0/core/minecraft/gameRoot';
import { isNeverMove } from '@h0/core/moveToH0rizon';
import { writeText } from '@/features/server/queries';
import {
  bungeeConfig,
  type Forwarding,
  forwardingPlan,
  newSecret,
  offlineProps,
  type ProxyKind,
  paperGlobal,
  spigotYml,
  type Target,
  targetNames,
  velocityToml,
} from './proxyConfig';

export interface Backend {
  uuid: string;
  name: string;
  startup: string | null;
  /** egg name, the fallback for the software on servers without instances */
  egg: string;
  address: string;
}

export interface WireStep {
  /** server name, or the proxy's */
  name: string;
  state: 'run' | 'ok' | 'skip' | 'bad';
  note: string;
}

/** A file's text, null only when it doesn't exist (404). Any other failure throws, so a config is never rebuilt
 *  from scratch over a file that exists but couldn't be read. */
export async function readText(uuid: string, file: string): Promise<string | null> {
  const r = await api.GET('/api/client/servers/{server}/files/contents', {
    params: { path: { server: uuid }, query: { file } },
    parseAs: 'text',
  });
  if (r.response.ok) return String(r.data ?? '');
  if (r.response.status === 404) return null;
  throw new Error(`couldn’t read ${file.split('/').pop()} (${r.response.status})`);
}

/** The game root of a server: `/`, or its active instance's folder. */
export async function rootOf(uuid: string, startup: string | null): Promise<string | null> {
  if (!isMultiInstance({ startup })) return '/';
  return instanceRoot(await readText(uuid, ACTIVE_FILE));
}

/** A server's software slug and Minecraft version: its instance.json, else a guess from its egg's name. */
async function softwareOf(
  uuid: string,
  root: string,
  egg: string,
): Promise<{ software: string | null; version: string | null }> {
  if (root !== '/') {
    const j = await readText(uuid, at(root, '.h0/instance.json'));
    try {
      const v = JSON.parse(j ?? '{}') as { software?: unknown; version?: unknown };
      if (typeof v.software === 'string' && v.software)
        return {
          software: v.software.toLowerCase(),
          version: typeof v.version === 'string' ? v.version : null,
        };
    } catch {
      /* not JSON: fall through */
    }
  }
  const m = /paper|purpur|folia|pufferfish|spigot|fabric|forge|quilt|vanilla/i.exec(egg);
  return { software: m ? m[0].toLowerCase() : null, version: null };
}

/** Paper before 1.19 keeps Velocity forwarding in paper.yml, not config/paper-global.yml. */
const beforePaperGlobal = (version: string | null) => {
  const m = /^1\.(\d+)/.exec(version ?? '');
  return !!m && Number(m[1]) < 19;
};

const state = (uuid: string) =>
  unwrap(api.GET('/api/client/servers/{server}/resources', { params: { path: { server: uuid } } })).then(
    (d) => (d as { resources: { state: string } }).resources.state,
  );

const sleepMs = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function restartAndWait(uuid: string, sleep: (ms: number) => Promise<void>, timeoutMs = 240_000) {
  await unwrap(
    api.POST('/api/client/servers/{server}/power', {
      params: { path: { server: uuid } },
      body: { action: 'restart' },
    }),
  );
  const until = Date.now() + timeoutMs;
  // wait for it to go down first (a Paper stop can take a while to save worlds), then for it to come back,
  // so the next server never restarts while this one is still stopping
  let down = false;
  while (!down && Date.now() < until) {
    await sleep(2000);
    down = (await state(uuid).catch(() => 'running')) !== 'running';
  }
  if (!down) throw new Error('didn’t stop within 4 minutes');
  while (Date.now() < until) {
    if ((await state(uuid).catch(() => '')) === 'running') return;
    await sleep(3000);
  }
  throw new Error('didn’t come back within 4 minutes');
}

export async function wireProxy(o: {
  proxy: { uuid: string; name: string; startup: string | null; port: number };
  kind: ProxyKind;
  forwarding: Forwarding;
  /** in order: the first is where players land */
  backends: Backend[];
  /** host:port of servers outside this panel */
  outside: string[];
  onStep: (s: WireStep) => void;
  /** waits between restart checks (tests pass a no-op) */
  sleep?: (ms: number) => Promise<void>;
}): Promise<void> {
  const secret = newSecret();
  const names = targetNames([
    ...o.backends.map((b) => b.name),
    ...o.outside.map((_, i) => `outside-${i + 1}`),
  ]);
  const targets: Target[] = [
    ...o.backends.map((b, i) => ({ name: names[i] as string, address: b.address })),
    ...o.outside.map((a, i) => ({ name: names[o.backends.length + i] as string, address: a })),
  ];
  const toRestart: Backend[] = [];

  for (const b of o.backends) {
    if (isNeverMove(b.uuid)) {
      o.onStep({
        name: b.name,
        state: 'skip',
        note: 'Left alone: this server is never changed by the panel',
      });
      continue;
    }
    o.onStep({ name: b.name, state: 'run', note: 'Turning forwarding on' });
    try {
      const root = await rootOf(b.uuid, b.startup);
      if (!root) throw new Error('no active instance');
      const sw = await softwareOf(b.uuid, root, b.egg);
      const plan = forwardingPlan(sw.software, o.kind, o.forwarding);
      if ('skip' in plan) {
        o.onStep({ name: b.name, state: 'skip', note: `${plan.skip}; set it up by hand` });
        continue;
      }
      if (plan.file === 'paper' && beforePaperGlobal(sw.version)) {
        o.onStep({
          name: b.name,
          state: 'skip',
          note: `Paper ${sw.version} keeps forwarding in paper.yml; set it up by hand`,
        });
        continue;
      }
      if (plan.file === 'paper') {
        const p = at(root, 'config/paper-global.yml');
        await writeText(b.uuid, p, paperGlobal(await readText(b.uuid, p), secret));
      } else {
        const p = at(root, 'spigot.yml');
        await writeText(b.uuid, p, spigotYml(await readText(b.uuid, p)));
      }
      const props = at(root, 'server.properties');
      await writeText(b.uuid, props, offlineProps(await readText(b.uuid, props)));
      const running = (await state(b.uuid).catch(() => 'offline')) === 'running';
      if (running) toRestart.push(b);
      o.onStep({
        name: b.name,
        state: 'ok',
        note: running ? 'Forwarding on, restarts next' : 'Forwarding on, applies when it starts',
      });
    } catch (e) {
      o.onStep({ name: b.name, state: 'bad', note: (e as Error).message });
    }
  }

  o.onStep({ name: o.proxy.name, state: 'run', note: 'Writing the proxy’s config' });
  const root = await rootOf(o.proxy.uuid, o.proxy.startup);
  if (!root) throw new Error('The proxy has no active instance yet.');
  if (o.kind === 'velocity') {
    await writeText(o.proxy.uuid, at(root, 'forwarding.secret'), secret);
    await writeText(
      o.proxy.uuid,
      at(root, 'velocity.toml'),
      velocityToml({ port: o.proxy.port, forwarding: o.forwarding, targets }),
    );
  } else {
    await writeText(o.proxy.uuid, at(root, 'config.yml'), bungeeConfig({ port: o.proxy.port, targets }));
  }
  o.onStep({
    name: o.proxy.name,
    state: 'ok',
    note: `${targets.length} server${targets.length === 1 ? '' : 's'} listed, ${targets[0]?.name ?? '—'} first`,
  });

  for (const b of toRestart) {
    o.onStep({ name: b.name, state: 'run', note: 'Restarting' });
    try {
      await restartAndWait(b.uuid, o.sleep ?? sleepMs);
      o.onStep({ name: b.name, state: 'ok', note: 'Restarted with forwarding on' });
    } catch (e) {
      o.onStep({ name: b.name, state: 'bad', note: `Restart: ${(e as Error).message}` });
    }
  }
}
