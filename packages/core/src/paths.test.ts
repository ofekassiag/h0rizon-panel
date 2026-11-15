import { describe, expect, it } from 'vitest';
import {
  basename,
  extension,
  isArchive,
  join,
  normalize,
  parent,
  segments,
  validateName,
  validatePath,
} from './paths';

describe('paths', () => {
  it('normalizes and blocks traversal above root', () => {
    expect(normalize('')).toBe('/');
    expect(normalize('a//b/./c/')).toBe('/a/b/c');
    expect(normalize('/a/../../..//etc')).toBe('/etc');
    expect(join('/plugins', '../world')).toBe('/world');
    expect(parent('/a/b')).toBe('/a');
    expect(parent('/')).toBe('/');
  });
  it('splits segments and names', () => {
    expect(segments('/a/b')).toEqual([
      { name: 'a', path: '/a' },
      { name: 'b', path: '/a/b' },
    ]);
    expect(basename('/a/server.properties')).toBe('server.properties');
    expect(extension('Paper.JAR')).toBe('jar');
    expect(extension('.env')).toBe('');
  });
  it('detects archives', () => {
    expect(isArchive('world.zip')).toBe(true);
    expect(isArchive('backup.tar.gz')).toBe(true);
    expect(isArchive('server.jar')).toBe(false);
  });
  it('validates names and paths', () => {
    expect(validateName('ok.yml')).toBeNull();
    expect(validateName('')).toMatch(/Enter/);
    expect(validateName('..')).toMatch(/reserved/);
    expect(validateName('a/b')).toMatch(/cannot contain/);
    expect(validatePath('/plugins')).toBeNull();
    expect(validatePath('/')).toMatch(/other than the root/);
  });
});
