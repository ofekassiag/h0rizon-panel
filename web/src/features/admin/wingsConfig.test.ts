import { describe, expect, it } from 'vitest';
import { configPatch, editableConfig } from './NodeConfig';
import { blankSecrets, mergeDiff, patchPaths, stripLocked } from './wingsConfig';

const live = {
  uuid: 'node-uuid',
  token_id: 'tid',
  token: 'super-secret-token',
  remote: 'https://panel',
  api: { host: '0.0.0.0', port: 8080, upload_limit: 100 },
  docker: {
    network: { mtu: 1500 },
    registries: { 'ghcr.io': { username: 'alice', password: 'reg-pass' } },
    log_config: { type: 'local', config: { max_size: '5m' } },
  },
  system: { root_directory: '/var/lib', sftp: { bind_port: 2022 } },
  allowed_origins: ['a'],
};
const locked = ['uuid', 'token', 'token_id', 'remote', 'api.host', 'api.port', 'system.root_directory'];

describe('Wings config.yml', () => {
  it('blanks secrets, keeping nulls and siblings', () => {
    const b = blankSecrets(live) as typeof live;
    expect(b.token).toBe('');
    expect(b.docker.registries['ghcr.io']).toEqual({ username: 'alice', password: '' });
    expect(b.docker.log_config).toEqual({ type: 'local', config: { max_size: '' } });
    expect(blankSecrets({ token: null })).toEqual({ token: null });
    expect(JSON.stringify(blankSecrets(live))).not.toContain('reg-pass');
  });
  it('takes locked paths out, a non-object parent as a whole', () => {
    expect(stripLocked({ a: 1, b: { c: 2, d: 3 } }, ['b.c'])).toEqual({ a: 1, b: { d: 3 } });
    expect(stripLocked({ b: 'x' }, ['b.c'])).toEqual({});
  });
  it('makes a merge patch of only what changed', () => {
    expect(mergeDiff({ a: 1, b: { c: 2, d: 3 }, e: [1] }, { a: 1, b: { c: 4, d: 3 }, e: [1, 2] })).toEqual({
      b: { c: 4 },
      e: [1, 2],
    });
    expect(mergeDiff({ a: 1, b: 2 }, { a: 1 })).toEqual({ b: null });
    expect(patchPaths({ b: { c: 4 }, e: [1] })).toEqual(['b.c', 'e']);
  });
  it('never puts the token or passwords in the editor or the patch', async () => {
    const { dump } = await import('js-yaml');
    const base = editableConfig(live, locked);
    const text = dump(base);
    expect(text).not.toContain('super-secret-token');
    expect(text).not.toContain('reg-pass');
    expect(text).not.toContain('node-uuid');
    const edited = text.replace('upload_limit: 100', 'upload_limit: 250');
    expect(configPatch(base, edited)).toEqual({ patch: { api: { upload_limit: 250 } } });
    expect(configPatch(base, 'a: [')).toHaveProperty('error');
    expect(configPatch(base, '- 1')).toEqual({ error: 'The file must be a map of settings at the top.' });
  });
});
