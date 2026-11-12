/** Deterministic hue from a name, as in the design system: Σ charCode·7 mod 360. */
export function hue(name: string): number {
  let n = 0;
  for (const ch of name) n += (ch.codePointAt(0) ?? 0) * 7;
  return n % 360;
}

/** Tile background (DS: hsl(h 50% 50% / .22)). */
export function tileColor(name: string): string {
  return `hsl(${hue(name)} 50% 50% / .22)`;
}

/** Two-letter monogram for rail tiles: "survival-smp" → "SS", "creative" → "CR". */
export function monogram(name: string): string {
  const parts = name.split(/[\s_\-.]+/).filter(Boolean);
  const a = parts[0] ?? name;
  const b = parts[1];
  return (b ? a.charAt(0) + b.charAt(0) : a.slice(0, 2)).toUpperCase();
}
