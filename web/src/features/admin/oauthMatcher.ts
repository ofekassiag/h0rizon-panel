// Sign-in provider role mappings: the OAuthProviderMappingMatcher tree [Verified: openapi 1.2.9;
// calagopus-panel shared/src/models/oauth_provider_mapping.rs]. none = always, never = no one, and/or/not groups,
// scopes = every listed scope granted, field_* = a JSONPath into the provider's user info (or one of its
// `info_urls`, named by `source`). Groups nest at most MAX_NESTING_DEPTH (3) deep: the backend refuses an and/or/not
// at depth 3 or more (nested_within_limit), the same cap as the stock RecursiveGroupBuilder (maxDepth 3).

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
export type MatcherType = Matcher['type'];
export type FieldType = Exclude<Leaf['type'], 'scopes'>;

export const MAX_MATCHER_DEPTH = 3;

/** The value key of each comparing field check (null for field_exists). */
export const VALUE_KEY = {
  field_exists: null,
  field_equals: 'equals',
  field_contains: 'contains',
  field_starts_with: 'starts_with',
  field_ends_with: 'ends_with',
} as const;
export const isField = (t: MatcherType): t is FieldType => t in VALUE_KEY;
export const isGroup = (t: MatcherType) => t === 'and' || t === 'or' || t === 'not';

export const MATCHER_KINDS: { value: MatcherType; label: string }[] = [
  { value: 'none', label: 'Everyone' },
  { value: 'never', label: 'Nobody' },
  { value: 'and', label: 'All of these' },
  { value: 'or', label: 'Any of these' },
  { value: 'not', label: 'Not this' },
  { value: 'field_equals', label: 'Field is' },
  { value: 'field_contains', label: 'Field contains' },
  { value: 'field_starts_with', label: 'Field starts with' },
  { value: 'field_ends_with', label: 'Field ends with' },
  { value: 'field_exists', label: 'Field is present' },
  { value: 'scopes', label: 'Scopes granted' },
];
/** The kinds a node at `depth` may take: no groups at depth 3 or more. */
export const kindsAt = (depth: number) =>
  MATCHER_KINDS.filter((k) => depth < MAX_MATCHER_DEPTH || !isGroup(k.value));

export function defaultMatcher(t: MatcherType): Matcher {
  switch (t) {
    case 'none':
    case 'never':
      return { type: t };
    case 'and':
    case 'or':
      return { type: t, matchers: [] };
    case 'not':
      return { type: 'not', matcher: { type: 'none' } };
    case 'scopes':
      return { type: 'scopes', scopes: [] };
    case 'field_exists':
      return { type: 'field_exists', path: '', source: null };
    default:
      return { type: t, path: '', [VALUE_KEY[t]]: '', source: null } as Leaf;
  }
}

/** How many group levels a matcher holds (a plain check is 0). */
export const height = (m: Matcher): number =>
  m.type === 'and' || m.type === 'or'
    ? 1 + Math.max(0, ...m.matchers.map(height))
    : m.type === 'not'
      ? 1 + height(m.matcher)
      : 0;

/**
 * Changing a node's kind keeps what still fits: a group's checks move to the new group, Not wraps or unwraps (a
 * group that would end up past three levels at `depth` stays unchanged), and field checks keep their field, source
 * and value.
 */
export function retype(m: Matcher, t: MatcherType, depth = 0): Matcher {
  if (t === m.type) return m;
  const kids = m.type === 'and' || m.type === 'or' ? m.matchers : m.type === 'not' ? [m.matcher] : [];
  const self = m.type === 'none' ? [] : isGroup(m.type) ? kids.filter((k) => k.type !== 'none') : [m];
  if (t === 'and' || t === 'or') return { type: t, matchers: self };
  if (t === 'not') {
    const inner =
      (m.type === 'and' || m.type === 'or') && kids.length !== 1 ? m : (self[0] ?? { type: 'none' });
    // Too deep to wrap: leave the node as it is rather than drop what it holds
    return depth + 1 + height(inner) <= MAX_MATCHER_DEPTH ? { type: 'not', matcher: inner } : m;
  }
  const next = defaultMatcher(t);
  if (isField(t) && isField(m.type)) {
    const o = m as unknown as Record<string, unknown>;
    const from = VALUE_KEY[m.type];
    const to = VALUE_KEY[t];
    return {
      ...next,
      path: o.path,
      source: o.source ?? null,
      ...(from && to ? { [to]: o[from] ?? '' } : {}),
    } as Matcher;
  }
  return next;
}

/** Scopes as typed ("a b, c") → the list Calagopus stores. */
export const parseScopes = (text: string) => text.split(/[\s,]+/).filter(Boolean);

const chars = (s: string) => [...s].length;
// garde `length` without `chars` on a CompactString counts bytes (compact_str garde HasSimpleLength = len()); only
// path and source use length(chars, …)
const bytes = (s: string) => new TextEncoder().encode(s).length;

/** What stops this one node from saving (Calagopus' garde rules), or null. Children are checked by treeProblem. */
export function nodeProblem(m: Matcher, depth = 0): string | null {
  if (isGroup(m.type) && depth >= MAX_MATCHER_DEPTH) return 'Groups nest at most three deep.';
  if (m.type === 'scopes') {
    if (m.scopes.length > 255) return 'List at most 255 scopes.';
    if (m.scopes.some((s) => bytes(s) > 255)) return 'A scope is longer than 255 bytes.';
    return null;
  }
  if (!isField(m.type)) return null;
  const f = m as Leaf & { path: string; source?: string | null };
  const path = f.path.trim();
  if (!path) return 'Say which field.';
  if (chars(path) > 255) return 'The field path is longer than 255 characters.';
  // serde_json_path (RFC 9535) needs a root `$`; the backend checks the rest
  if (!path.startsWith('$')) return 'Field paths start with $, like $.email.';
  if (f.source && chars(f.source) > 64) return 'The source name is longer than 64 characters.';
  const key = VALUE_KEY[m.type];
  if (key && bytes(String((m as Record<string, unknown>)[key] ?? '')) > 255)
    return 'The value is longer than 255 bytes (fewer for accented or non-Latin letters).';
  return null;
}

/** The first problem anywhere in the tree, or null. */
export function treeProblem(m: Matcher, depth = 0): string | null {
  const own = nodeProblem(m, depth);
  if (own) return own;
  if (m.type === 'and' || m.type === 'or')
    for (const k of m.matchers) {
      const p = treeProblem(k, depth + 1);
      if (p) return p;
    }
  if (m.type === 'not') return treeProblem(m.matcher, depth + 1);
  return null;
}

/** A hint for valid rules that never match (matches(): Or of nothing, Not of everyone). */
export const neverTrue = (m: Matcher): string | null =>
  m.type === 'or' && !m.matchers.length
    ? 'An empty “Any of these” never matches. Add a check.'
    : m.type === 'not' && m.matcher.type === 'none'
      ? '“Not” around Everyone never matches.'
      : m.type === 'scopes' && !m.scopes.length
        ? 'No scopes listed, so this always matches.'
        : null;

/** The tree as sent: paths trimmed, an empty source is the main user info (null). */
export function clean(m: Matcher): Matcher {
  if (m.type === 'and' || m.type === 'or') return { type: m.type, matchers: m.matchers.map(clean) };
  if (m.type === 'not') return { type: 'not', matcher: clean(m.matcher) };
  if (isField(m.type)) {
    const f = m as Leaf & { path: string; source?: string | null };
    return { ...f, path: f.path.trim(), source: f.source?.trim() || null } as Matcher;
  }
  return m;
}

const OP: Record<Leaf['type'], [string, string]> = {
  scopes: ['was granted', 'wasn’t granted'],
  field_exists: ['is present', 'is missing'],
  field_equals: ['is', 'isn’t'],
  field_contains: ['contains', 'doesn’t contain'],
  field_starts_with: ['starts with', 'doesn’t start with'],
  field_ends_with: ['ends with', 'doesn’t end with'],
};

function describeLeaf(m: Leaf, not: boolean) {
  const op = OP[m.type][not ? 1 : 0];
  if (m.type === 'scopes') {
    if (!m.scopes.length) return not ? 'Nobody' : 'Everyone';
    return `Scope ${m.scopes.join(' ')} ${op}`;
  }
  const at = m.source ? ` (from ${m.source})` : '';
  const key = VALUE_KEY[m.type];
  return key
    ? `${m.path}${at} ${op} “${String((m as Record<string, unknown>)[key] ?? '')}”`
    : `${m.path}${at} ${op}`;
}

/** "Everyone", "$.groups contains “admins”", "… and (… or …)", "not (…)". */
export function describeMatcher(m: Matcher, nested = false): string {
  switch (m.type) {
    case 'none':
      return 'Everyone';
    case 'never':
      return 'Nobody';
    case 'and':
    case 'or': {
      if (!m.matchers.length) return m.type === 'and' ? 'Everyone' : 'Nobody';
      if (m.matchers.length === 1) return describeMatcher(m.matchers[0] as Matcher, nested);
      const s = m.matchers.map((k) => describeMatcher(k, true)).join(m.type === 'and' ? ' and ' : ' or ');
      return nested ? `(${s})` : s;
    }
    case 'not': {
      const k = m.matcher;
      if (k.type === 'none') return 'Nobody';
      if (k.type === 'never') return 'Everyone';
      if (k.type === 'not') return describeMatcher(k.matcher, nested);
      if (!isGroup(k.type)) return describeLeaf(k as Leaf, true);
      const inner = describeMatcher(k, true);
      if (inner === 'Everyone') return 'Nobody';
      if (inner === 'Nobody') return 'Everyone';
      return `not ${inner.startsWith('(') ? inner : `(${inner})`}`;
    }
    default:
      return describeLeaf(m, false);
  }
}
