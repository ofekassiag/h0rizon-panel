// Sign-in provider role mappings: the OAuthProviderMappingMatcher tree [Verified: openapi 1.2.9] as a flat list of
// conditions joined by "all" or "any", each optionally negated, which is what the mapping dialog edits. Trees that
// don't fit that shape (an and inside an or, …) are kept as they are unless the admin rebuilds them.

export type Leaf =
  | { type: 'scopes'; scopes: string[] }
  | { type: 'field_exists'; path: string; source?: string | null }
  | { type: 'field_equals'; path: string; equals: string; source?: string | null }
  | { type: 'field_contains'; path: string; contains: string; source?: string | null }
  | { type: 'field_starts_with'; path: string; starts_with: string; source?: string | null }
  | { type: 'field_ends_with'; path: string; ends_with: string; source?: string | null };
export type Matcher =
  | { type: 'none' }
  | { type: 'never' }
  | { type: 'and' | 'or'; matchers: Matcher[] }
  | { type: 'not'; matcher: Matcher }
  | Leaf;

export interface Cond {
  kind: Leaf['type'];
  not: boolean;
  path: string;
  value: string;
  source: string;
}
export interface Flat {
  join: 'all' | 'any';
  conds: Cond[];
}

const VALUE_KEY = {
  field_equals: 'equals',
  field_contains: 'contains',
  field_starts_with: 'starts_with',
  field_ends_with: 'ends_with',
} as const;

function leafToCond(m: Matcher, not: boolean): Cond | null {
  if (m.type === 'not') return m.matcher.type === 'not' ? null : leafToCond(m.matcher, !not);
  if (m.type === 'scopes') return { kind: 'scopes', not, path: '', value: m.scopes.join(' '), source: '' };
  if (m.type === 'field_exists')
    return { kind: m.type, not, path: m.path, value: '', source: m.source ?? '' };
  if (m.type in VALUE_KEY) {
    const k = VALUE_KEY[m.type as keyof typeof VALUE_KEY];
    return {
      kind: m.type as Cond['kind'],
      not,
      path: (m as { path: string }).path,
      value: String((m as Record<string, unknown>)[k] ?? ''),
      source: (m as { source?: string | null }).source ?? '',
    };
  }
  return null;
}

/** The matcher as a flat list, or null when it doesn't fit (nested and/or). `none` is an empty list. */
export function flatten(m: Matcher): Flat | null {
  if (m.type === 'none') return { join: 'all', conds: [] };
  if (m.type === 'and' || m.type === 'or') {
    const conds = m.matchers.map((x) => leafToCond(x, false));
    return conds.every(Boolean) ? { join: m.type === 'and' ? 'all' : 'any', conds: conds as Cond[] } : null;
  }
  const c = leafToCond(m, false);
  return c ? { join: 'all', conds: [c] } : null;
}

function condToMatcher(c: Cond): Matcher {
  const source = c.source.trim() || null;
  let leaf: Leaf;
  if (c.kind === 'scopes') leaf = { type: 'scopes', scopes: c.value.split(/[\s,]+/).filter(Boolean) };
  else if (c.kind === 'field_exists') leaf = { type: 'field_exists', path: c.path.trim(), source };
  else leaf = { type: c.kind, path: c.path.trim(), [VALUE_KEY[c.kind]]: c.value, source } as Leaf;
  return c.not ? { type: 'not', matcher: leaf } : leaf;
}

export function build(f: Flat): Matcher {
  if (!f.conds.length) return { type: 'none' };
  if (f.conds.length === 1) return condToMatcher(f.conds[0] as Cond);
  return { type: f.join === 'all' ? 'and' : 'or', matchers: f.conds.map(condToMatcher) };
}

export function condProblem(c: Cond): string | null {
  if (c.kind === 'scopes') return c.value.trim() ? null : 'List at least one scope.';
  if (c.path.trim().length < 1) return 'Say which field.';
  if (c.kind !== 'field_exists' && !c.value) return 'Say what to compare with.';
  return null;
}

const OP: Record<Cond['kind'], [string, string]> = {
  scopes: ['was granted', 'wasn’t granted'],
  field_exists: ['is present', 'is missing'],
  field_equals: ['is', 'isn’t'],
  field_contains: ['contains', 'doesn’t contain'],
  field_starts_with: ['starts with', 'doesn’t start with'],
  field_ends_with: ['ends with', 'doesn’t end with'],
};

export function describeCond(c: Cond) {
  const op = OP[c.kind][c.not ? 1 : 0];
  if (c.kind === 'scopes') return `Scope ${c.value} ${op}`;
  const at = c.source ? ` (from ${c.source})` : '';
  return c.kind === 'field_exists' ? `${c.path}${at} ${op}` : `${c.path}${at} ${op} “${c.value}”`;
}

/** "Everyone", "groups contains “admins”", "… and …", or "A custom rule" for nested trees. */
export function describeMatcher(m: Matcher): string {
  if (m.type === 'never') return 'Nobody';
  const f = flatten(m);
  if (!f) return 'A custom rule';
  if (!f.conds.length) return 'Everyone';
  return f.conds.map(describeCond).join(f.join === 'all' ? ' and ' : ' or ');
}

export const COND_KINDS: { value: Cond['kind']; label: string }[] = [
  { value: 'field_equals', label: 'Field is' },
  { value: 'field_contains', label: 'Field contains' },
  { value: 'field_starts_with', label: 'Field starts with' },
  { value: 'field_ends_with', label: 'Field ends with' },
  { value: 'field_exists', label: 'Field is present' },
  { value: 'scopes', label: 'Scopes granted' },
];
