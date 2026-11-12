import { afterEach, describe, expect, it, vi } from 'vitest';
import { installFile } from './install';

const sha = 'b'.repeat(128);
const file = {
  url: 'https://cdn.modrinth.com/x.jar',
  filename: 'x.jar',
  size: 100,
  primary: true,
  hashes: { sha512: sha },
};

const bodies: Record<string, string> = {};
function mock(o: { exists?: boolean; sizes?: number[]; hash?: string }) {
  const calls: string[] = [];
  const sizes = [...(o.sizes ?? [40, 100])];
  let pulled = false;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (r: Request) => {
      const p = new URL(r.url).pathname;
      calls.push(`${r.method} ${p.replace('/api/client/servers/s1/files/', '')}`);
      if (r.method !== 'GET') bodies[p.split('/').pop() ?? ''] = await r.clone().text();
      const json = (s: number, b: unknown) =>
        new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });
      if (p.endsWith('/stat')) {
        if (!pulled)
          return o.exists ? json(200, { entries: [{ size: 5 }] }) : json(404, { errors: ['not found'] });
        return json(200, { entries: [{ size: sizes.shift() ?? 100 }] });
      }
      if (p.endsWith('/pull')) {
        pulled = true;
        return json(202, { identifier: 'op' });
      }
      if (p.endsWith('/fingerprint')) return json(200, { fingerprint: o.hash ?? sha.toUpperCase() });
      return json(200, {});
    }),
  );
  return calls;
}
const sleep = () => Promise.resolve();

afterEach(() => vi.unstubAllGlobals());

describe('installFile', () => {
  it('creates a nested add-on folder inside the active instance', async () => {
    mock({});
    await installFile('s1', '/instances/survival/plugins', file, () => {}, { sleep });
    expect(JSON.parse(bodies['create-directory'] ?? '')).toEqual({
      root: '/instances/survival',
      name: 'plugins',
    });
    expect(JSON.parse(bodies.pull ?? '')).toMatchObject({
      root: '/instances/survival/plugins',
      name: 'x.jar',
    });
    mock({});
    await installFile('s1', '/plugins', file, () => {}, { sleep });
    expect(JSON.parse(bodies['create-directory'] ?? '')).toEqual({ root: '/', name: 'plugins' });
  });
  it('pulls, waits for the full size, then verifies sha512', async () => {
    const calls = mock({});
    const steps: string[] = [];
    expect(await installFile('s1', '/plugins', file, (s) => steps.push(s), { sleep })).toEqual({ ok: true });
    expect(steps).toEqual(['download', 'verify', 'done']);
    expect(calls).toEqual([
      'POST stat',
      'POST create-directory',
      'POST pull',
      'POST stat',
      'POST stat',
      'GET fingerprint',
    ]);
  });
  it('deletes a file whose checksum does not match', async () => {
    const calls = mock({ hash: 'c'.repeat(128) });
    const r = await installFile('s1', '/plugins', file, undefined, { sleep });
    expect(r).toEqual({
      ok: false,
      reason: "The downloaded file did not match Modrinth's checksum and was deleted.",
    });
    expect(calls.at(-1)).toBe('POST delete');
  });
  it('refuses to overwrite an existing file', async () => {
    const calls = mock({ exists: true });
    const r = await installFile('s1', '/plugins', file, undefined, { sleep });
    expect(r.ok).toBe(false);
    expect(calls).toEqual(['POST stat']);
  });

  it('removes a download that never reaches the expected size', async () => {
    const calls = mock({ sizes: Array(10).fill(40) });
    const r = await installFile('s1', '/plugins', file, undefined, { sleep, timeoutMs: -1 });
    expect(r.ok).toBe(false);
    expect(calls.at(-1)).toBe('POST delete');
    expect(calls).not.toContain('GET fingerprint');
  });
});
