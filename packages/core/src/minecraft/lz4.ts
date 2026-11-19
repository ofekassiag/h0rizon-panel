// LZ4 for region chunks with compression type 4 (Minecraft 1.20.5+, `region-file-compression=lz4`). The game writes
// them with lz4-java's LZ4BlockOutputStream: a run of blocks, each `LZ4Block` (8 bytes), a token byte (method in the
// high nibble: 0x10 stored, 0x20 LZ4; level in the low nibble), compressed length, decompressed length and an xxHash32
// checksum (all little-endian int32), then the data; an empty block ends the stream. The checksum isn't verified
// (a broken chunk just draws nothing). Pure.

const MAGIC = [0x4c, 0x5a, 0x34, 0x42, 0x6c, 0x6f, 0x63, 0x6b]; // "LZ4Block"
const MAX_OUT = 64 * 1024 * 1024;

/** Decompresses one raw LZ4 block into `out` at `at`; returns the bytes written. Throws on malformed input. */
export function lz4Block(src: Uint8Array, out: Uint8Array, at = 0): number {
  let i = 0;
  let o = at;
  while (i < src.length) {
    const token = src[i++] ?? 0;
    let lit = token >> 4;
    if (lit === 15) {
      let b = 255;
      while (b === 255) {
        if (i >= src.length) throw new Error('LZ4: truncated length');
        b = src[i++] ?? 0;
        lit += b;
      }
    }
    if (i + lit > src.length || o + lit > out.length) throw new Error('LZ4: literal out of range');
    out.set(src.subarray(i, i + lit), o);
    i += lit;
    o += lit;
    if (i >= src.length) break; // the last sequence has literals only
    const off = (src[i] ?? 0) | ((src[i + 1] ?? 0) << 8);
    i += 2;
    if (off === 0 || off > o - at) throw new Error('LZ4: bad offset');
    let len = (token & 15) + 4;
    if ((token & 15) === 15) {
      let b = 255;
      while (b === 255) {
        if (i >= src.length) throw new Error('LZ4: truncated match');
        b = src[i++] ?? 0;
        len += b;
      }
    }
    if (o + len > out.length) throw new Error('LZ4: match out of range');
    // byte by byte: a match may overlap the bytes it is copying
    for (let k = 0; k < len; k++, o++) out[o] = out[o - off] ?? 0;
  }
  return o - at;
}

/** Decodes an LZ4BlockOutputStream (lz4-java) stream, as region chunks of type 4 hold. */
export function lz4Stream(src: Uint8Array): Uint8Array {
  const v = new DataView(src.buffer, src.byteOffset, src.byteLength);
  const parts: Uint8Array[] = [];
  let total = 0;
  let i = 0;
  while (i + 21 <= src.length) {
    for (let k = 0; k < 8; k++) if (src[i + k] !== MAGIC[k]) throw new Error('LZ4: bad block magic');
    const method = (src[i + 8] ?? 0) & 0xf0;
    const clen = v.getInt32(i + 9, true);
    const dlen = v.getInt32(i + 13, true);
    i += 21;
    if (dlen === 0) break;
    if (clen < 0 || dlen < 0 || i + clen > src.length || total + dlen > MAX_OUT)
      throw new Error('LZ4: bad block');
    const data = src.subarray(i, i + clen);
    i += clen;
    if (method === 0x10) parts.push(data.slice());
    else if (method === 0x20) {
      const out = new Uint8Array(dlen);
      if (lz4Block(data, out) !== dlen) throw new Error('LZ4: short block');
      parts.push(out);
    } else throw new Error('LZ4: unknown method');
    total += dlen;
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
