import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { gunzipText } from './GzLogViewer';
import { isGzLog } from './gzlog';

const blobOf = (b: Uint8Array) => new Blob([b as BlobPart]);

describe('gzipped logs', () => {
  it('recognises rotated Minecraft logs only', () => {
    expect(isGzLog('2026-11-09-1.log.gz')).toBe(true);
    expect(isGzLog('debug-1.TXT.GZ')).toBe(true);
    expect(isGzLog('world.tar.gz')).toBe(false);
    expect(isGzLog('latest.log')).toBe(false);
  });

  it('decompresses text', async () => {
    const out = await gunzipText(blobOf(gzipSync('[12:00:00] [Server thread/INFO]: Done (3.2s)!\nline 2\n')));
    expect(out.truncated).toBe(false);
    expect(out.text.split('\n')[1]).toBe('line 2');
  });

  it('stops at the cap', async () => {
    const out = await gunzipText(blobOf(gzipSync('x'.repeat(100_000))), 1000);
    expect(out.truncated).toBe(true);
    expect(out.text.length).toBe(1000);
  });

  it('rejects data that is not gzip', async () => {
    await expect(gunzipText(blobOf(new TextEncoder().encode('plain text')))).rejects.toBeTruthy();
  });
});
