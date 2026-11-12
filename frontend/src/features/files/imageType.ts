/** Raster image types previewable in the file manager (by extension; SVG deliberately excluded). */
export const IMAGE_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
};

export function imageType(name: string): string | null {
  const ext = name.toLowerCase().split('.').pop() ?? '';
  return name.includes('.') ? (IMAGE_TYPES[ext] ?? null) : null;
}

/** Above this many pixels the browser could run out of memory decoding it (decompression bomb). */
export const MAX_PIXELS = 50_000_000;

/** Width × height from the file header (PNG, GIF, BMP, WebP, JPEG), or null when unknown. */
export function imageDims(b: Uint8Array): [number, number] | null {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const at = (i: number, s: string) => [...s].every((c, k) => b[i + k] === c.charCodeAt(0));
  try {
    if (b[0] === 0x89 && at(1, 'PNG') && at(12, 'IHDR')) return [dv.getUint32(16), dv.getUint32(20)];
    if (at(0, 'GIF8')) return [dv.getUint16(6, true), dv.getUint16(8, true)];
    if (at(0, 'BM')) return [Math.abs(dv.getInt32(18, true)), Math.abs(dv.getInt32(22, true))];
    if (at(0, 'RIFF') && at(8, 'WEBP')) {
      if (at(12, 'VP8X')) {
        const u24 = (i: number) =>
          (b[i] as number) | ((b[i + 1] as number) << 8) | ((b[i + 2] as number) << 16);
        return [u24(24) + 1, u24(27) + 1];
      }
      if (at(12, 'VP8L')) {
        const v = dv.getUint32(21, true);
        return [(v & 0x3fff) + 1, ((v >> 14) & 0x3fff) + 1];
      }
      if (at(12, 'VP8 ')) return [dv.getUint16(26, true) & 0x3fff, dv.getUint16(28, true) & 0x3fff];
      return null;
    }
    if (b[0] === 0xff && b[1] === 0xd8) {
      let i = 2;
      while (i + 9 < b.length) {
        if (b[i] !== 0xff) return null;
        const m = b[i + 1] as number;
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc)
          return [dv.getUint16(i + 7), dv.getUint16(i + 5)];
        i += 2 + dv.getUint16(i + 2);
      }
    }
  } catch {
    /* truncated header */
  }
  return null;
}
