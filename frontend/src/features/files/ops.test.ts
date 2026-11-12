import { describe, expect, it } from 'vitest';
import { ARCHIVE_FORMATS, archiveName, copyName, defaultArchiveName, splitExt } from './ops';

describe('file op helpers', () => {
  it('lists every Wings ArchiveFormat once', () => {
    expect(new Set(ARCHIVE_FORMATS.map((f) => f.value)).size).toBe(9);
  });
  it('builds archive names like the stock UI', () => {
    const now = new Date(2026, 10, 10, 5, 7, 9);
    expect(defaultArchiveName('.zip', now)).toBe('archive-2026-11-10T050709.zip');
    expect(archiveName('', 'tar_gz', now)).toBe('archive-2026-11-10T050709.tar.gz');
    expect(archiveName('world', 'tar_zstd')).toBe('world.tar.zst');
    expect(archiveName('world.zip', 'zip')).toBe('world.zip');
  });
  it('keeps .tar.* together when splitting', () => {
    expect(splitExt('world.tar.gz')).toEqual(['world', '.tar.gz']);
    expect(splitExt('server.properties')).toEqual(['server', '.properties']);
    expect(splitExt('.env')).toEqual(['.env', '']);
    expect(splitExt('Makefile')).toEqual(['Makefile', '']);
  });
  it('picks the first free copy name', () => {
    expect(copyName('config.yml', ['config.yml'])).toBe('config copy.yml');
    expect(copyName('config.yml', ['config copy.yml'])).toBe('config copy 1.yml');
    expect(copyName('world.tar.gz', [])).toBe('world copy.tar.gz');
    expect(copyName('plugins.d', [], true)).toBe('plugins.d copy');
  });
});
