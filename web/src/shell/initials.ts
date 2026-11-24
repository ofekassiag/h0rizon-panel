/** Two letters for a tile or avatar, from letters and digits in any script ("王秀英…" → 王秀, "🦊 Fox" → FO). */
export const ini = (n: string) => (n.match(/[\p{L}\p{N}]/gu) ?? []).slice(0, 2).join('').toUpperCase() || '?';
