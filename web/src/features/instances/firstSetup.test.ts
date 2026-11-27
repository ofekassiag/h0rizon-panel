import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls: string[] = [];
vi.mock('./api', () => ({
  applyPreset: vi.fn(),
  installFromMcjars: vi.fn(async (_id: string, o: { prepare?: () => Promise<void> }) => {
    calls.push('describe');
    if (o.prepare) await o.prepare();
    calls.push('download');
  }),
}));

import { runFirstInstall } from './firstSetup';

const target = { uuid: 'srv', image: 'java_21', images: ['java_21'], canImage: true };
const first = {
  type: 'FORGE',
  slug: 'forge',
  name: 'Forge',
  version: '1.20.1',
  java: 17,
  build: 9,
  buildName: null,
};

describe('runFirstInstall', () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it('runs `prepare` in the new instance folder before the software is downloaded', async () => {
    const slug = await runFirstInstall(target, first, null, {
      start: false,
      prepare: async (s) => {
        calls.push(`unpack into ${s}`);
      },
    });
    expect(calls).toEqual(['describe', `unpack into ${slug}`, 'download']);
  });

  it('without `prepare` it installs as before', async () => {
    await runFirstInstall(target, first, null, { start: false });
    expect(calls).toEqual(['describe', 'download']);
  });
});
