// Helpers for the Settings page (design system ServerSettings): reading and changing single values in the server's
// YAML configs without reformatting the file, the startup command (variables resolved, JVM flag presets) and the
// Java versions offered by the egg's images.

/** The scalar at a dotted path (`settings.allow-end`) in a block-style YAML file, or null when absent. */
export function yamlGet(text: string, path: string): string | null {
  const at = locate(text.split('\n'), path.split('.'));
  if (!at) return null;
  return unquote(at.value);
}

/** Replaces the scalar at a dotted path, keeping indentation, comments and everything else as it was. */
export function yamlSet(text: string, path: string, value: string): string {
  const lines = text.split('\n');
  const at = locate(lines, path.split('.'));
  if (!at) throw new Error(`${path} isn’t in this file`);
  const line = lines[at.line] ?? '';
  const quote = /^(['"])/.exec(at.value.trim())?.[1];
  const v = quote ? `${quote}${value}${quote}` : needsQuote(value) ? `'${value.replace(/'/g, "''")}'` : value;
  lines[at.line] = line.slice(0, at.start) + v + line.slice(at.end);
  return lines.join('\n');
}

const needsQuote = (v: string) => v === '' || /^[\s'"#&*!|>%@`{}[\],]|:\s|\s#|\s$/.test(v);
function unquote(v: string): string {
  const t = v.trim();
  if (/^'.*'$/.test(t)) return t.slice(1, -1).replace(/''/g, "'");
  if (/^".*"$/.test(t)) return t.slice(1, -1);
  return t;
}

function locate(
  lines: string[],
  keys: string[],
): { line: number; start: number; end: number; value: string } | null {
  let from = 0;
  let to = lines.length;
  let parentIndent = -1;
  for (let k = 0; k < keys.length; k++) {
    const key = keys[k] ?? '';
    let found = -1;
    let indent = -1;
    for (let i = from; i < to; i++) {
      const l = lines[i] ?? '';
      if (!l.trim() || l.trimStart().startsWith('#')) continue;
      const ind = l.length - l.trimStart().length;
      if (ind <= parentIndent) {
        to = i;
        break;
      }
      const m = /^(\s*)(['"]?)([^'":#]+)\2:(\s|$)/.exec(l);
      if (m && m[3] === key && (indent === -1 || ind === indent)) {
        found = i;
        indent = ind;
        break;
      }
      if (indent === -1) indent = ind;
    }
    if (found < 0) return null;
    if (k === keys.length - 1) {
      const l = lines[found] ?? '';
      const colon = l.indexOf(':', l.indexOf(key) + key.length - 1);
      let start = colon + 1;
      while (l[start] === ' ') start++;
      // value ends before a trailing comment
      let end = l.length;
      const cm = /\s+#.*$/.exec(l.slice(start));
      if (cm && !/^['"]/.test(l.slice(start))) end = start + cm.index;
      const value = l.slice(start, end);
      if (!value.trim() || /^[|>]/.test(value.trim())) return null; // a block, not a scalar
      return { line: found, start, end, value };
    }
    from = found + 1;
    parentIndent = indent;
    to = lines.length;
  }
  return null;
}

/** `{SERVER_MEMORY}` and `${SERVER_MEMORY}` replaced by the variables' values. */
export function resolveStartup(cmd: string, vars: Record<string, string>): string {
  return cmd.replace(/\$?\{\{?([A-Z0-9_]+)\}?\}/g, (m, k: string) => (k in vars ? (vars[k] ?? '') : m));
}

/** Aikar's flags (the well-known G1 set for Paper). */
export const AIKAR =
  '-XX:+UseG1GC -XX:+ParallelRefProcEnabled -XX:MaxGCPauseMillis=200 -XX:+UnlockExperimentalVMOptions -XX:+DisableExplicitGC -XX:+AlwaysPreTouch -XX:G1NewSizePercent=30 -XX:G1MaxNewSizePercent=40 -XX:G1HeapRegionSize=8M -XX:G1ReservePercent=20 -XX:G1HeapWastePercent=5 -XX:G1MixedGCCountTarget=4 -XX:InitiatingHeapOccupancyPercent=15 -XX:G1MixedGCLiveThresholdPercent=90 -XX:G1RSetUpdatingPauseIntervalMillis=100 -XX:SurvivorRatio=32 -XX:+PerfDisableSharedMem -XX:MaxTenuringThreshold=1 -Dusing.aikars.flags=https://mcflags.emc.gs -Daikars.new.flags=true';

export type FlagPreset = 'aikar' | 'default' | 'custom';

/** Splits a java command into [before -jar flags, the rest]. Null when it isn't a plain `java … -jar` command. */
function split(cmd: string): { head: string; flags: string[]; tail: string } | null {
  const m = /^(\s*java)\s+(.*?)\s*(-jar\s.*)$/s.exec(cmd);
  if (!m) return null;
  return { head: m[1] ?? 'java', flags: (m[2] ?? '').split(/\s+/).filter(Boolean), tail: m[3] ?? '' };
}
const isMem = (f: string) => /^-Xm[sx]/.test(f);
const isXX = (f: string) => /^-XX:|^-Dusing\.aikars|^-Daikars\./.test(f);

export function flagPreset(cmd: string): FlagPreset {
  const p = split(cmd);
  if (!p) return 'custom';
  const xx = p.flags.filter(isXX);
  if (!xx.length) return 'default';
  return xx.join(' ') === AIKAR ? 'aikar' : 'custom';
}

/** Extra arguments: flags before -jar that are neither memory nor -XX/Aikar flags (e.g. -Dfile.encoding=UTF-8). */
export function extraArgs(cmd: string): string {
  return (split(cmd)?.flags ?? []).filter((f) => !isMem(f) && !isXX(f)).join(' ');
}

/** Rebuilds the command with a flag preset and extra arguments; memory flags and everything after -jar stay. */
export function withFlags(cmd: string, preset: 'aikar' | 'default', extra: string): string {
  const p = split(cmd);
  if (!p) throw new Error('The startup command isn’t a plain java … -jar command; edit it under Startup.');
  const mem = p.flags.filter(isMem);
  const parts = [p.head, ...mem, ...(preset === 'aikar' ? [AIKAR] : []), extra.trim(), p.tail].filter(
    Boolean,
  );
  return parts.join(' ');
}

/** Java versions from the egg's image names ("Java 21" → 21, `…:java_17` → 17), newest last. */
export function javaVersions(
  images: Record<string, string>,
): { version: number; label: string; image: string }[] {
  const out: { version: number; label: string; image: string }[] = [];
  for (const [label, image] of Object.entries(images)) {
    const m = /java[ _-]?(\d{1,2})\b/i.exec(label) ?? /java[_-]?(\d{1,2})\b/i.exec(image);
    if (m) out.push({ version: Number(m[1]), label, image });
  }
  return out.sort((a, b) => a.version - b.version);
}

/** The variable names a startup command uses. */
export const startupVars = (cmd: string) => [
  ...new Set([...cmd.matchAll(/\{\{?([A-Z0-9_]+)\}?\}/g)].map((m) => m[1] ?? '')),
];
