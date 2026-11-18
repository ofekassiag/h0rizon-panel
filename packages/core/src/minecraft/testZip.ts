// Test helper: builds a minimal zip in memory (stored or raw-deflated entries).
import { deflateRawSync } from 'node:zlib';

/** A minimal zip with the given files (method 8 when `deflate`). */
export function zip(files: Record<string, string>, deflate = true): ArrayBuffer {
  const enc = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let off = 0;
  for (const [name, text] of Object.entries(files)) {
    const n = enc.encode(name);
    const raw = enc.encode(text);
    const data = deflate ? new Uint8Array(deflateRawSync(raw)) : raw;
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true);
    lh.setUint16(8, deflate ? 8 : 0, true);
    lh.setUint32(18, data.length, true);
    lh.setUint32(22, raw.length, true);
    lh.setUint16(26, n.length, true);
    const local = new Uint8Array(30 + n.length + data.length);
    local.set(new Uint8Array(lh.buffer), 0);
    local.set(n, 30);
    local.set(data, 30 + n.length);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true);
    ch.setUint16(10, deflate ? 8 : 0, true);
    ch.setUint32(20, data.length, true);
    ch.setUint32(24, raw.length, true);
    ch.setUint16(28, n.length, true);
    ch.setUint32(42, off, true);
    const central = new Uint8Array(46 + n.length);
    central.set(new Uint8Array(ch.buffer), 0);
    central.set(n, 46);
    locals.push(local);
    centrals.push(central);
    off += local.length;
  }
  const cdSize = centrals.reduce((a, c) => a + c.length, 0);
  const eocd = new DataView(new ArrayBuffer(22));
  eocd.setUint32(0, 0x06054b50, true);
  eocd.setUint16(8, centrals.length, true);
  eocd.setUint16(10, centrals.length, true);
  eocd.setUint32(12, cdSize, true);
  eocd.setUint32(16, off, true);
  const parts = [...locals, ...centrals, new Uint8Array(eocd.buffer)];
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out.buffer;
}
