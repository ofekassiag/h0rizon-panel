// Facts read from the console (plain text, ANSI removed) for ServerOverview: plugin errors grouped by plugin, the
// boot time ("Done (8.123s)!"), and when each online player joined. Works on Paper/Spigot and Vanilla-style logs.

/** `[12:03:41 ERROR]:` or `[12:03:41] [Server thread/ERROR]:` → seconds since midnight of that line. */
function lineTime(text: string): number | null {
  const m = /^\[(\d{2}):(\d{2}):(\d{2})/.exec(text);
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
}

/** Turns a log time of day into a timestamp: today, or yesterday when it would be in the future. */
export function atToday(secs: number, now = new Date()): Date {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  d.setSeconds(secs);
  if (d.getTime() > now.getTime() + 60_000) d.setDate(d.getDate() - 1);
  return d;
}

export interface PluginError {
  plugin: string;
  /** the exception class (NullPointerException) when a stack trace follows */
  kind: string | null;
  count: number;
  /** time of day (seconds) of the latest occurrence */
  last: number | null;
}

const PLUGIN_RE = [
  /Could not pass event \S+ to ([A-Za-z0-9_.-]+)/,
  /Error occurred while (?:enabling|disabling|loading) ([A-Za-z0-9_.-]+)/,
  /\[([A-Za-z0-9_.-]+)\] .*(?:Exception|Error)/,
  /Exception (?:in|while) .* ([A-Za-z0-9_.-]+) v[\d.]+/,
];
const EXC_RE = /\b((?:[a-z][\w$]*\.)*([A-Z][\w$]*(?:Exception|Error)))\b/;

/** Errors in the log grouped by plugin (or mod), most frequent first. */
export function pluginErrors(lines: readonly string[]): PluginError[] {
  const by = new Map<string, PluginError>();
  let open: PluginError | null = null;
  for (const text of lines) {
    const isErr = /\b(ERROR|SEVERE)\b/.test(text);
    if (isErr) {
      const name = PLUGIN_RE.map((re) => re.exec(text)?.[1]).find(Boolean);
      open = null;
      if (!name) continue;
      const e = by.get(name) ?? { plugin: name, kind: null, count: 0, last: null };
      e.count += 1;
      e.last = lineTime(text) ?? e.last;
      const exc = EXC_RE.exec(text);
      if (exc && !e.kind) e.kind = exc[2] ?? null;
      by.set(name, e);
      open = e;
    } else if (open && !/^\[\d{2}:/.test(text)) {
      // a stack trace line under the error: take the exception name from it
      const exc = EXC_RE.exec(text);
      if (exc && !open.kind) open.kind = exc[2] ?? null;
    } else open = null;
  }
  return [...by.values()].sort((a, b) => b.count - a.count);
}

/** The latest "Done (8.123s)!" line: boot seconds and its time of day. */
export function lastBoot(lines: readonly string[]): { seconds: number; at: number | null } | null {
  for (let i = lines.length - 1; i >= 0; i--) {
    const text = lines[i] ?? '';
    const m = /Done \((\d+(?:\.\d+)?)s\)!/.exec(text);
    if (m) return { seconds: Number(m[1]), at: lineTime(text) };
  }
  return null;
}

/** When each player last joined (time of day), dropping players who left afterwards. */
export function joinTimes(lines: readonly string[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const text of lines) {
    const j = /]: ([A-Za-z0-9_]{1,16}) joined the game\b/.exec(text);
    const l = /]: ([A-Za-z0-9_]{1,16}) left the game\b/.exec(text);
    const t = lineTime(text);
    if (j?.[1] && t != null) out.set(j[1], t);
    else if (l?.[1]) out.delete(l[1]);
  }
  return out;
}

const ESC = new RegExp(`${String.fromCharCode(27)}\\[[0-9;?]*[A-Za-z]`, 'g');
const BOOT_STEPS: [RegExp, (m: RegExpExecArray) => string][] = [
  // Fabric / Quilt / NeoForge: "Loading 112 mods:"
  [/\bLoading (\d+) mods\b/, (m) => `Loading ${m[1]} mods…`],
  // Forge: "Found 112 mods" / "Mod list: 112 mods"
  [/\bFound (\d+) mods\b/, (m) => `Loading ${m[1]} mods…`],
  [/Preparing spawn area: (\d+)\s*%/, (m) => `Preparing spawn area ${m[1]} %…`],
  [/Preparing level "([^"]+)"/, (m) => `Preparing ${m[1]}…`],
  [/Preparing start region/, () => 'Preparing the world…'],
  [/\bLoading server plugin ([A-Za-z0-9_.-]+)/, (m) => `Loading ${m[1]}…`],
  [/\b(?:Initialized|Loading) (\d+) plugins?\b/, (m) => `Loading ${m[1]} plugins…`],
  [/Loading libraries/, () => 'Loading libraries…'],
  [/Starting [Mm]inecraft server version ([\w.-]+)/, (m) => `Starting Minecraft ${m[1]}…`],
  [/Downloading .*(?:mojang|vanilla|server) ?jar|Downloading mojang_/i, () => 'Downloading the server…'],
];

/** One console line → what a starting server is doing ("Loading 112 mods…"), or null when the line says nothing
 *  about the boot. "Done (…)!" returns '' (the boot finished). */
export function bootStep(line: string): string | null {
  const text = line.replace(ESC, '');
  if (/Done \(\d+(?:\.\d+)?s\)!/.test(text)) return '';
  for (const [re, say] of BOOT_STEPS) {
    const m = re.exec(text);
    if (m) return say(m);
  }
  return null;
}

/** The latest boot step in a run of lines (the replay from `send logs`), or null. */
export function lastBootStep(lines: readonly string[]): string | null {
  for (let i = lines.length - 1; i >= 0; i--) {
    const s = bootStep(lines[i] ?? '');
    if (s !== null) return s || null;
  }
  return null;
}
