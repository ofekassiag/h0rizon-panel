import { matchBackends, nestProxies, proxyTargets } from './proxyLinks';
import { row, server } from './testkit';

const at = (name: string, port: number, over: Record<string, unknown> = {}) =>
  row(server(name, { allocation: { ip: '0.0.0.0', ip_alias: null, port }, ...over }));

describe('proxyTargets', () => {
  it('reads the [servers] table of velocity.toml, not try or other tables', () => {
    const toml = [
      'bind = "0.0.0.0:25577"',
      '[servers]',
      'lobby = "127.0.0.1:25566"',
      '"survival-2" = "10.0.0.4:25567"',
      'try = ["lobby"]',
      '[forced-hosts]',
      '"lobby.example.com" = ["lobby"]',
    ].join('\n');
    expect(proxyTargets(toml, 'velocity.toml')).toEqual(['127.0.0.1:25566', '10.0.0.4:25567']);
  });
  it('reads servers.*.address from a BungeeCord config.yml', () => {
    const yml = 'servers:\n  lobby:\n    address: 127.0.0.1:25566\n  pvp:\n    address: localhost:25568\n';
    expect(proxyTargets(yml, 'config.yml')).toEqual(['127.0.0.1:25566', 'localhost:25568']);
  });
  it('gives nothing for a missing or broken file', () => {
    expect(proxyTargets(null, 'config.yml')).toEqual([]);
    expect(proxyTargets('servers: [', 'config.yml')).toEqual([]);
  });
});

describe('matchBackends', () => {
  it('matches by port on the proxy’s node for loopback, and by allocation IP elsewhere', () => {
    const proxy = at('proxy', 25577);
    const lobby = at('lobby', 25566);
    const far = row(
      server('far', { node: 'node2', allocation: { ip: '10.0.0.4', ip_alias: null, port: 25567 } }),
    );
    const otherNode = row(
      server('ghost', { node: 'node2', allocation: { ip: '10.0.0.9', ip_alias: null, port: 25566 } }),
    );
    expect(
      matchBackends(
        proxy,
        ['127.0.0.1:25566', '10.0.0.4:25567', 'mc.example.com:9999'],
        [proxy, lobby, far, otherNode],
      ),
    ).toEqual([lobby.s.uuid, far.s.uuid]);
  });
});

describe('nestProxies', () => {
  it('moves each proxy’s servers right under it, in the proxy’s order', () => {
    const a = at('a', 1);
    const lobby = at('lobby', 2);
    const proxy = at('proxy', 3);
    const pvp = at('pvp', 4);
    const z = at('z', 5);
    const out = nestProxies([a, lobby, proxy, pvp, z], new Map([[proxy.s.uuid, [pvp.s.uuid, lobby.s.uuid]]]));
    expect(out.map((r) => r.s.name)).toEqual(['a', 'proxy', 'pvp', 'lobby', 'z']);
  });
  it('leaves a server in place when its proxy is filtered out', () => {
    const lobby = at('lobby', 2);
    const out = nestProxies([lobby], new Map([['gone-uuid', [lobby.s.uuid]]]));
    expect(out).toEqual([lobby]);
  });
});
