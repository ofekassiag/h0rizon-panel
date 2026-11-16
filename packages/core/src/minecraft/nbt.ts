// A small read-only NBT reader (Java edition, big-endian) for level.dat and playerdata, plus gzip via the
// platform's DecompressionStream. Values come back as plain JS: compounds as objects, lists as arrays,
// longs as bigint, arrays as typed arrays. Never evaluates anything.
export type Nbt =
  | number
  | bigint
  | string
  | Nbt[]
  | { [k: string]: Nbt }
  | Int8Array
  | Int32Array
  | BigInt64Array;

class Reader {
  private o = 0;
  private v: DataView;
  private dec = new TextDecoder();
  constructor(private b: Uint8Array) {
    this.v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  }
  u8() {
    return this.v.getUint8(this.o++);
  }
  i8() {
    return this.v.getInt8(this.o++);
  }
  i16() {
    const x = this.v.getInt16(this.o);
    this.o += 2;
    return x;
  }
  u16() {
    const x = this.v.getUint16(this.o);
    this.o += 2;
    return x;
  }
  i32() {
    const x = this.v.getInt32(this.o);
    this.o += 4;
    return x;
  }
  i64() {
    const x = this.v.getBigInt64(this.o);
    this.o += 8;
    return x;
  }
  f32() {
    const x = this.v.getFloat32(this.o);
    this.o += 4;
    return x;
  }
  f64() {
    const x = this.v.getFloat64(this.o);
    this.o += 8;
    return x;
  }
  str() {
    const n = this.u16();
    const s = this.dec.decode(this.b.subarray(this.o, this.o + n));
    this.o += n;
    return s;
  }
  len() {
    const n = this.i32();
    if (n < 0 || n > 50_000_000) throw new Error('NBT: bad length');
    return n;
  }
  tag(t: number, depth: number): Nbt {
    if (depth > 64) throw new Error('NBT: too deep');
    switch (t) {
      case 1:
        return this.i8();
      case 2:
        return this.i16();
      case 3:
        return this.i32();
      case 4:
        return this.i64();
      case 5:
        return this.f32();
      case 6:
        return this.f64();
      case 7: {
        const n = this.len();
        const a = new Int8Array(n);
        for (let i = 0; i < n; i++) a[i] = this.i8();
        return a;
      }
      case 8:
        return this.str();
      case 9: {
        const et = this.u8();
        const n = this.len();
        const out: Nbt[] = [];
        for (let i = 0; i < n; i++) out.push(this.tag(et, depth + 1));
        return out;
      }
      case 10: {
        const out: { [k: string]: Nbt } = {};
        for (;;) {
          const ct = this.u8();
          if (ct === 0) return out;
          const name = this.str();
          out[name] = this.tag(ct, depth + 1);
        }
      }
      case 11: {
        const n = this.len();
        const a = new Int32Array(n);
        for (let i = 0; i < n; i++) a[i] = this.i32();
        return a;
      }
      case 12: {
        const n = this.len();
        const a = new BigInt64Array(n);
        for (let i = 0; i < n; i++) a[i] = this.i64();
        return a;
      }
      default:
        throw new Error(`NBT: unknown tag ${t}`);
    }
  }
}

/** Parses an uncompressed NBT document (root compound). */
export function parseNbt(bytes: Uint8Array): { [k: string]: Nbt } {
  const r = new Reader(bytes);
  const t = r.u8();
  if (t !== 10) throw new Error('NBT: root is not a compound');
  r.str();
  return r.tag(10, 0) as { [k: string]: Nbt };
}

/** Gunzips when the bytes start with the gzip magic; otherwise returns them as they are. */
export async function gunzip(bytes: Uint8Array): Promise<Uint8Array> {
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes;
  const ds = new DecompressionStream('gzip');
  const body = new Response(bytes as BodyInit).body;
  if (!body) throw new Error('gzip: no stream');
  return new Uint8Array(await new Response(body.pipeThrough(ds)).arrayBuffer());
}
