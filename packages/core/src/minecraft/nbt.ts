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

/* ---------------- typed tree and writer (level.dat game rules while the server is stopped) ---------------- */

/**
 * A tag with its type kept, so a document can be written back byte-for-byte equivalent: `parseNbt` folds byte, short,
 * int, float and double into one JS number, which can't be written again. Lists keep their element type.
 */
export type Tag =
  | { t: 1 | 2 | 3 | 5 | 6; v: number }
  | { t: 4; v: bigint }
  | { t: 7; v: Int8Array }
  | { t: 8; v: string }
  | { t: 9; et: number; v: Tag[] }
  | { t: 10; v: Map<string, Tag> }
  | { t: 11; v: Int32Array }
  | { t: 12; v: BigInt64Array };

export interface NbtDoc {
  name: string;
  root: Map<string, Tag>;
}

class TagReader extends Reader {
  typed(t: number, depth: number): Tag {
    if (depth > 64) throw new Error('NBT: too deep');
    switch (t) {
      case 9: {
        const et = this.u8();
        const n = this.len();
        const v: Tag[] = [];
        for (let i = 0; i < n; i++) v.push(this.typed(et, depth + 1));
        return { t: 9, et, v };
      }
      case 10: {
        const v = new Map<string, Tag>();
        for (;;) {
          const ct = this.u8();
          if (ct === 0) return { t: 10, v };
          const name = this.str();
          v.set(name, this.typed(ct, depth + 1));
        }
      }
      default:
        return { t, v: this.tag(t, depth) } as Tag;
    }
  }
}

/** Parses an uncompressed NBT document keeping every tag's type (see `writeNbt`). */
export function parseNbtDoc(bytes: Uint8Array): NbtDoc {
  const r = new TagReader(bytes);
  if (r.u8() !== 10) throw new Error('NBT: root is not a compound');
  const name = r.str();
  const root = r.typed(10, 0);
  if (root.t !== 10) throw new Error('NBT: root is not a compound');
  return { name, root: root.v };
}

class Writer {
  private buf = new Uint8Array(1024);
  private v = new DataView(this.buf.buffer);
  private o = 0;
  private enc = new TextEncoder();
  private room(n: number) {
    if (this.o + n <= this.buf.length) return;
    let size = this.buf.length * 2;
    while (size < this.o + n) size *= 2;
    const next = new Uint8Array(size);
    next.set(this.buf.subarray(0, this.o));
    this.buf = next;
    this.v = new DataView(next.buffer);
  }
  u8(x: number) {
    this.room(1);
    this.v.setUint8(this.o++, x);
  }
  i8(x: number) {
    this.room(1);
    this.v.setInt8(this.o++, x);
  }
  i16(x: number) {
    this.room(2);
    this.v.setInt16(this.o, x);
    this.o += 2;
  }
  i32(x: number) {
    this.room(4);
    this.v.setInt32(this.o, x);
    this.o += 4;
  }
  i64(x: bigint) {
    this.room(8);
    this.v.setBigInt64(this.o, x);
    this.o += 8;
  }
  str(s: string) {
    // Java's modified UTF-8 differs only for NUL and characters outside the BMP, which game data doesn't use
    const b = this.enc.encode(s);
    if (b.length > 65535) throw new Error('NBT: string too long');
    this.room(2 + b.length);
    this.v.setUint16(this.o, b.length);
    this.o += 2;
    this.buf.set(b, this.o);
    this.o += b.length;
  }
  tag(x: Tag) {
    switch (x.t) {
      case 1:
        return this.i8(x.v);
      case 2:
        return this.i16(x.v);
      case 3:
        return this.i32(x.v);
      case 4:
        return this.i64(x.v);
      case 5:
        this.room(4);
        this.v.setFloat32(this.o, x.v);
        this.o += 4;
        return;
      case 6:
        this.room(8);
        this.v.setFloat64(this.o, x.v);
        this.o += 8;
        return;
      case 7:
        this.i32(x.v.length);
        for (const b of x.v) this.i8(b);
        return;
      case 8:
        return this.str(x.v);
      case 9:
        this.u8(x.v.length ? (x.v[0]?.t ?? x.et) : x.et);
        this.i32(x.v.length);
        for (const e of x.v) this.tag(e);
        return;
      case 10:
        for (const [k, e] of x.v) {
          this.u8(e.t);
          this.str(k);
          this.tag(e);
        }
        this.u8(0);
        return;
      case 11:
        this.i32(x.v.length);
        for (const n of x.v) this.i32(n);
        return;
      case 12:
        this.i32(x.v.length);
        for (const n of x.v) this.i64(n);
        return;
    }
  }
  done() {
    return this.buf.slice(0, this.o);
  }
}

/** Writes a typed document back to uncompressed NBT bytes. */
export function writeNbt(doc: NbtDoc): Uint8Array {
  const w = new Writer();
  w.u8(10);
  w.str(doc.name);
  w.tag({ t: 10, v: doc.root });
  return w.done();
}

/** Gzips bytes with the platform's CompressionStream (level.dat is stored gzipped). */
export async function gzip(bytes: Uint8Array): Promise<Uint8Array> {
  const cs = new CompressionStream('gzip');
  const body = new Response(bytes as BodyInit).body;
  if (!body) throw new Error('gzip: no stream');
  return new Uint8Array(await new Response(body.pipeThrough(cs)).arrayBuffer());
}

/** Gunzips when the bytes start with the gzip magic; otherwise returns them as they are. */
export async function gunzip(bytes: Uint8Array): Promise<Uint8Array> {
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes;
  const ds = new DecompressionStream('gzip');
  const body = new Response(bytes as BodyInit).body;
  if (!body) throw new Error('gzip: no stream');
  return new Uint8Array(await new Response(body.pipeThrough(ds)).arrayBuffer());
}
