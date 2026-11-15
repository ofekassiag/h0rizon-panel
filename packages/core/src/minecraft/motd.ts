/**
 * Minecraft MOTD formatting (legacy `§` codes, as server.properties `motd` uses): colours 0–f, k obfuscated,
 * l bold, m strikethrough, n underline, o italic, r reset; a colour code resets the formats. `\n` (written as
 * a literal backslash-n in server.properties) starts the second line. The colour values are the game's own
 * palette (content, not UI theme).
 */
export const MC_COLORS: Record<string, string> = {
  '0': '#000000',
  '1': '#0000AA',
  '2': '#00AA00',
  '3': '#00AAAA',
  '4': '#AA0000',
  '5': '#AA00AA',
  '6': '#FFAA00',
  '7': '#AAAAAA',
  '8': '#555555',
  '9': '#5555FF',
  a: '#55FF55',
  b: '#55FFFF',
  c: '#FF5555',
  d: '#FF55FF',
  e: '#FFFF55',
  f: '#FFFFFF',
};

export type MotdSpan = {
  text: string;
  color: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  obfuscated?: boolean;
};

/** Lines of styled spans (max 2 lines, like the server list). Default colour is gray (§7). */
export function parseMotd(raw: string): MotdSpan[][] {
  // `raw` is the real (unescaped) value, as the game sees it
  const text = raw;
  const lines: MotdSpan[][] = [];
  for (const line of text.split('\n').slice(0, 2)) {
    const spans: MotdSpan[] = [];
    let st: Omit<MotdSpan, 'text'> = { color: MC_COLORS['7'] as string };
    let buf = '';
    const flush = () => {
      if (buf) spans.push({ text: buf, ...st });
      buf = '';
    };
    for (let i = 0; i < line.length; i++) {
      const ch = line[i] as string;
      const code = line[i + 1]?.toLowerCase();
      if (ch === '§' && code !== undefined) {
        flush();
        if (MC_COLORS[code]) st = { color: MC_COLORS[code] as string };
        else if (code === 'r') st = { color: MC_COLORS['7'] as string };
        else if (code === 'l') st = { ...st, bold: true };
        else if (code === 'o') st = { ...st, italic: true };
        else if (code === 'n') st = { ...st, underline: true };
        else if (code === 'm') st = { ...st, strike: true };
        else if (code === 'k') st = { ...st, obfuscated: true };
        i++;
        continue;
      }
      buf += ch;
    }
    flush();
    lines.push(spans);
  }
  return lines;
}

/** Plain text (codes removed), e.g. for length checks. */
export const motdPlain = (raw: string) =>
  parseMotd(raw)
    .map((l) => l.map((s) => s.text).join(''))
    .join('\n');

/**
 * The MOTD is edited as escaped text in a single-line input: a real line break shows as `\n`, and typing
 * `\n` (or `\u00A7`) is turned back into a real newline (or §) before it reaches the properties
 * serializer, which then writes proper escapes. Without this, a typed `\n` would be saved as a literal
 * backslash-n and the game would show it as text.
 */
export const motdToInput = (v: string) => v.replace(/\\/g, '\\\\').replace(/\n/g, '\\n');
export const motdFromInput = (t: string) =>
  t.replace(/\\(\\|n|u00a7)/gi, (_m, c: string) =>
    c === '\\' ? '\\' : c.toLowerCase() === 'n' ? '\n' : '§',
  );
