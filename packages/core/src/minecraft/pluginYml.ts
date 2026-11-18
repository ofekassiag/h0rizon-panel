// Plugin commands for the console's quick type (round 4, owner answer 1): a Bukkit/Spigot/Paper plugin jar carries a
// `plugin.yml` whose `commands:` map lists every command it adds, with a description, usage and aliases. Jars are
// zip files, so this reads just that one entry: the end-of-central-directory record, the central directory, then
// the entry's local header and data (stored, or raw deflate via the browser's DecompressionStream). No zip library.
// The YAML reader handles only what `commands:` needs (nested keys by indentation, scalars, inline and dash lists).

export interface PluginCommand {
  name: string;
  description?: string;
  usage?: string;
  aliases: string[];
}
export interface PluginInfo {
  name: string;
  commands: PluginCommand[];
}

const u16 = (d: DataView, o: number) => d.getUint16(o, true);
const u32 = (d: DataView, o: number) => d.getUint32(o, true);

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate-raw');
  const src = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(data);
      c.close();
    },
  });
  const out = src.pipeThrough(ds as unknown as ReadableWritablePair<Uint8Array, Uint8Array>);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

/** One file out of a zip, or null when it isn't there (or the zip is something this can't read). */
export async function readZipEntry(buf: ArrayBuffer, name: string): Promise<Uint8Array | null> {
  const d = new DataView(buf);
  const len = buf.byteLength;
  // the end-of-central-directory record sits in the last 22 + 65535 bytes
  let eocd = -1;
  for (let i = len - 22; i >= Math.max(0, len - 22 - 0xffff); i--) {
    if (u32(d, i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return null;
  const count = u16(d, eocd + 10);
  let p = u32(d, eocd + 16);
  const dec = new TextDecoder();
  for (let k = 0; k < count && p + 46 <= len; k++) {
    if (u32(d, p) !== 0x02014b50) return null;
    const method = u16(d, p + 10);
    const csize = u32(d, p + 20);
    const nlen = u16(d, p + 28);
    const xlen = u16(d, p + 30);
    const clen = u16(d, p + 32);
    const local = u32(d, p + 42);
    const n = dec.decode(new Uint8Array(buf, p + 46, nlen));
    if (n === name) {
      if (u32(d, local) !== 0x04034b50) return null;
      const start = local + 30 + u16(d, local + 26) + u16(d, local + 28);
      const raw = new Uint8Array(buf, start, csize);
      if (method === 0) return raw.slice();
      if (method === 8) return inflateRaw(raw);
      return null;
    }
    p += 46 + nlen + xlen + clen;
  }
  return null;
}

const unquote = (v: string) => {
  const t = v.trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) return t.slice(1, -1);
  return t;
};
const inlineList = (v: string) =>
  v
    .trim()
    .replace(/^\[|\]$/g, '')
    .split(',')
    .map(unquote)
    .filter(Boolean);

/** The plugin's name and the commands under `commands:` in a plugin.yml. */
export function parsePluginYml(text: string): PluginInfo {
  const lines = text.replace(/\r/g, '').split('\n');
  let name = '';
  const commands: PluginCommand[] = [];
  let inCmds = false;
  let cmdIndent = -1;
  let cur: PluginCommand | null = null;
  let field: string | null = null;
  for (const line of lines) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const indent = line.length - line.trimStart().length;
    const m = /^(\s*)([^:#]+?):(?:\s+(.*))?$/.exec(line);
    if (indent === 0) {
      inCmds = false;
      cur = null;
      if (m && m[2]?.trim() === 'name') name = unquote(m[3] ?? '');
      if (m && m[2]?.trim() === 'commands') inCmds = true;
      continue;
    }
    if (!inCmds) continue;
    if (cmdIndent < 0) cmdIndent = indent;
    if (indent === cmdIndent && m) {
      cur = { name: unquote(m[2] ?? '').toLowerCase(), aliases: [] };
      commands.push(cur);
      field = null;
      continue;
    }
    if (!cur) continue;
    const dash = /^\s*-\s+(.*)$/.exec(line);
    if (dash && field === 'aliases') {
      cur.aliases.push(unquote(dash[1] ?? '').toLowerCase());
      continue;
    }
    if (m && indent > cmdIndent) {
      const k = m[2]?.trim() ?? '';
      const v = m[3] ?? '';
      field = k;
      if (k === 'description') cur.description = unquote(v);
      else if (k === 'usage') cur.usage = unquote(v).replace(/<command>/g, cur.name);
      else if (k === 'aliases')
        cur.aliases = v.trim().startsWith('[')
          ? inlineList(v).map((a) => a.toLowerCase())
          : v.trim()
            ? [unquote(v).toLowerCase()]
            : [];
    }
  }
  return { name, commands: commands.filter((c) => /^[a-z0-9_:.-]+$/.test(c.name)) };
}

/** Commands for quick type: each name and alias with what it does ("WorldEdit: Set blocks"). */
export function pluginCommandHints(plugins: PluginInfo[]): Record<string, { hint: string; from: string }> {
  const out: Record<string, { hint: string; from: string }> = {};
  for (const p of plugins)
    for (const c of p.commands) {
      const hint = c.description || (c.usage ? `Usage: ${c.usage}` : `${p.name} command`);
      for (const n of [c.name, ...c.aliases]) if (!out[n]) out[n] = { hint, from: p.name || 'Plugin' };
    }
  return out;
}
