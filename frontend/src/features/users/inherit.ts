/**
 * A subuser can't give someone fewer restrictions than they have themselves: Calagopus requires the submitted
 * `ignored_files` to END WITH the editor's own `server.ignored_files` (subusers/mod.rs, _subuser_.rs @550027d).
 * Same helpers as stock lib/domain/subusers.ts: strip the inherited tail for editing, append it on save.
 */
export function appendInherited(patterns: string[], inherited: readonly string[]): string[] {
  return inherited.length ? [...patterns, ...inherited] : patterns;
}

export function stripInherited(patterns: readonly string[], inherited: readonly string[]): string[] {
  if (!inherited.length || patterns.length < inherited.length) return [...patterns];
  const off = patterns.length - inherited.length;
  return inherited.every((p, i) => patterns[off + i] === p) ? patterns.slice(0, off) : [...patterns];
}
