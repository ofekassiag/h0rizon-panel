/**
 * Minimal ANSI SGR → styled segments for console output. Colours map to DS tokens (CSS classes a-*),
 * never raw hex. Non-SGR escapes (cursor moves, OSC titles) are stripped.
 */
export interface Segment {
  text: string;
  cls?: string;
}

const FG: Record<number, string> = {
  30: 'a-mute',
  31: 'a-bad',
  32: 'a-ok',
  33: 'a-warn',
  34: 'a-blue',
  35: 'a-mag',
  36: 'a-cyan',
  37: 'a-text',
  90: 'a-mute',
  91: 'a-bad',
  92: 'a-ok',
  93: 'a-warn',
  94: 'a-blue',
  95: 'a-mag',
  96: 'a-cyan',
  97: 'a-text',
};

// Built from strings so the source has no literal control characters (ESC = \u001b, BEL = \u0007).
const E = String.fromCharCode(27);
const BEL = String.fromCharCode(7);
const ESC = new RegExp(
  `${E}\\[([0-9;]*)([A-Za-z])|${E}\\][^${BEL}${E}]*(?:${BEL}|${E}\\\\)|${E}[()][A-Za-z0-9]|\\r`,
  'g',
);

export function parseAnsi(input: string): Segment[] {
  const out: Segment[] = [];
  let fg: string | undefined;
  let bold = false;
  let bgBad = false;
  let last = 0;
  const cls = () =>
    [fg, bold ? 'a-b' : undefined, bgBad ? 'a-bgbad' : undefined].filter(Boolean).join(' ') || undefined;
  const push = (text: string) => {
    if (!text) return;
    const c = cls();
    const prev = out[out.length - 1];
    if (prev && prev.cls === c) prev.text += text;
    else out.push(c ? { text, cls: c } : { text });
  };
  for (const m of input.matchAll(ESC)) {
    push(input.slice(last, m.index));
    last = (m.index ?? 0) + m[0].length;
    if (m[2] !== 'm') continue; // non-SGR CSI: drop
    const codes = (m[1] || '0').split(';').map((n) => Number(n) || 0);
    for (let i = 0; i < codes.length; i++) {
      const c = codes[i] ?? 0;
      if (c === 0) {
        fg = undefined;
        bold = false;
        bgBad = false;
      } else if (c === 1) bold = true;
      else if (c === 22) bold = false;
      else if (c === 39) fg = undefined;
      else if (c === 49) bgBad = false;
      else if (c === 41 || c === 101) bgBad = true;
      else if (FG[c]) fg = FG[c];
      else if (c === 38 || c === 48) {
        // 256-colour / truecolour: skip parameters, keep default colour
        i += codes[i + 1] === 5 ? 2 : 4;
      }
    }
  }
  push(input.slice(last));
  return out;
}

/** Minecraft log level heuristics when the server sends no colours (prototype .w / .e classes). */
export function levelClass(line: string): string | undefined {
  if (/\b(ERROR|SEVERE|FATAL)\b/.test(line)) return 'e';
  if (/\bWARN(ING)?\b/.test(line)) return 'w';
  return undefined;
}
