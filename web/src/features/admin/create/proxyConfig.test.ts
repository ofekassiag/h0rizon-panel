import yaml from 'js-yaml';
import { describe, expect, it } from 'vitest';
import {
  bungeeConfig,
  forwardingPlan,
  newSecret,
  offlineProps,
  paperGlobal,
  reachAddress,
  spigotYml,
  targetNames,
  velocityToml,
} from './proxyConfig';

describe('forwardingPlan', () => {
  it('uses paper-global.yml for Velocity modern forwarding on Paper and its forks', () => {
    expect(forwardingPlan('paper', 'velocity', 'modern')).toEqual({ file: 'paper' });
    expect(forwardingPlan('Purpur', 'velocity', 'modern')).toEqual({ file: 'paper' });
  });
  it('uses spigot.yml for legacy forwarding and BungeeCord', () => {
    expect(forwardingPlan('spigot', 'velocity', 'legacy')).toEqual({ file: 'spigot' });
    expect(forwardingPlan('paper', 'bungeecord', 'modern')).toEqual({ file: 'spigot' });
  });
  it('skips software that cannot follow the proxy by itself', () => {
    expect(forwardingPlan('spigot', 'velocity', 'modern')).toHaveProperty('skip');
    expect(forwardingPlan('fabric', 'bungeecord', 'legacy')).toHaveProperty('skip');
    expect(forwardingPlan(null, 'velocity', 'modern')).toHaveProperty('skip');
  });
});

describe('targetNames', () => {
  it('makes names safe and unique, in order', () => {
    expect(targetNames(['Survival', 'survival', 'Sky Block!', ''])).toEqual([
      'survival',
      'survival-2',
      'sky-block',
      'server-4',
    ]);
  });
});

describe('velocityToml', () => {
  const toml = velocityToml({
    port: 25570,
    forwarding: 'modern',
    targets: [
      { name: 'lobby', address: '10.0.0.5:25565' },
      { name: 'survival', address: '10.0.0.5:25566' },
    ],
  });
  it('binds to the allocation port and lists servers with the lobby tried first', () => {
    expect(toml).toContain('bind = "0.0.0.0:25570"');
    expect(toml).toContain('player-info-forwarding-mode = "modern"');
    expect(toml).toContain('"lobby" = "10.0.0.5:25565"');
    expect(toml).toContain('"survival" = "10.0.0.5:25566"');
    expect(toml).toContain('try = ["lobby"]');
    expect(toml).toContain('forwarding-secret-file = "forwarding.secret"');
  });
  it('escapes quotes in values', () => {
    expect(velocityToml({ port: 1, forwarding: 'legacy', targets: [], motd: 'say "hi"' })).toContain(
      'motd = "say \\"hi\\""',
    );
  });
});

describe('bungeeConfig', () => {
  it('is YAML with the servers, ip_forward on and the lobby as the priority', () => {
    const doc = yaml.load(bungeeConfig({ port: 25577, targets: [{ name: 'lobby', address: 'h:1' }] })) as {
      ip_forward: boolean;
      servers: Record<string, { address: string }>;
      listeners: { host: string; priorities: string[] }[];
    };
    expect(doc.ip_forward).toBe(true);
    expect(doc.servers.lobby?.address).toBe('h:1');
    expect(doc.listeners[0]?.host).toBe('0.0.0.0:25577');
    expect(doc.listeners[0]?.priorities).toEqual(['lobby']);
  });
});

describe('server files', () => {
  it('sets Velocity forwarding in place, keeping comments', () => {
    const src = `# Paper global config\nproxies:\n  velocity:\n    enabled: false\n    online-mode: false\n    secret: ''\n`;
    const out = paperGlobal(src, 'abc123');
    expect(out).toContain('# Paper global config');
    expect(out).toContain('enabled: true');
    expect(out).toContain("secret: 'abc123'");
  });
  it('merges the keys in when the file or a key is missing', () => {
    const doc = yaml.load(paperGlobal(null, 's')) as {
      proxies: { velocity: { enabled: boolean; secret: string } };
    };
    expect(doc.proxies.velocity).toMatchObject({ enabled: true, secret: 's' });
    const sp = yaml.load(spigotYml('settings:\n  debug: false\n')) as {
      settings: { debug: boolean; bungeecord: boolean };
    };
    expect(sp.settings).toEqual({ debug: false, bungeecord: true });
  });
  it('turns online-mode off and leaves other lines alone', () => {
    expect(offlineProps('motd=Hi\nonline-mode=true\n')).toBe('motd=Hi\nonline-mode=false\n');
    expect(offlineProps(null)).toContain('online-mode=false');
  });
});

describe('helpers', () => {
  it('makes a 32-character letters-and-digits secret', () => {
    const s = newSecret();
    expect(s).toMatch(/^[A-Za-z0-9]{32}$/);
    expect(newSecret()).not.toBe(s);
  });
  it('reaches a 0.0.0.0 allocation through the node host', () => {
    expect(reachAddress({ ip: '0.0.0.0', port: 25565 }, 'https://node1.example.com:8080')).toBe(
      'node1.example.com:25565',
    );
    expect(reachAddress({ ip: '10.0.0.2', ip_alias: 'mc.example.com', port: 1 }, '')).toBe(
      'mc.example.com:1',
    );
    expect(reachAddress({ ip: '10.0.0.2', port: 2 }, '')).toBe('10.0.0.2:2');
  });
});
