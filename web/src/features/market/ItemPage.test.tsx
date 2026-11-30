import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { fileSize, itemCategory, PixelIcon, versionLoaders } from './ItemPage';

describe('item page helpers', () => {
  it('writes file sizes like the prototype (MiB, else KiB)', () => {
    expect(fileSize(2 * 1024 * 1024)).toBe('2 MiB');
    expect(fileSize(1.5 * 1024 * 1024)).toBe('1.5 MiB');
    expect(fileSize(340 * 1024)).toBe('340 KiB');
    expect(fileSize(10)).toBe('1 KiB');
  });

  it('treats a mod-and-plugin project as what it was opened from, or what the server runs', () => {
    expect(itemCategory('mod', ['fabric', 'paper'], 'plugin', null)).toBe('plugin');
    expect(itemCategory('mod', ['fabric', 'paper'], undefined, 'paper')).toBe('plugin');
    expect(itemCategory('mod', ['fabric', 'paper'], undefined, 'fabric')).toBe('mod');
    expect(itemCategory(undefined, ['paper'], undefined, null)).toBe('plugin');
  });

  it('asks versions for the target’s loaders when the project has them', () => {
    expect(versionLoaders('plugin', ['paper', 'purpur', 'fabric'], 'paper')).toEqual(['paper']);
    expect(versionLoaders('plugin', ['paper', 'purpur'], null)).toEqual(['paper', 'purpur']);
  });

  it('draws the same mirrored pixel icon for the same name', () => {
    const a = render(<PixelIcon seed="Warp Master" size={112} radius={22} />).container.innerHTML;
    const b = render(<PixelIcon seed="Warp Master" size={112} radius={22} />).container.innerHTML;
    const c = render(<PixelIcon seed="Vault" size={112} radius={22} />).container.innerHTML;
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toContain('viewBox="-1 -1 8 8"');
  });
});
