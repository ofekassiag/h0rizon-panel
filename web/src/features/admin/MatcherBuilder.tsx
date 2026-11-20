// A role mapping's "When": every Calagopus 1.2.9 OAuthProviderMappingMatcher, with All / Any / Not groups nested up
// to three deep like the stock OAuthProviderMappingMatcherBuilder (RecursiveGroupBuilder maxDepth 3; the backend's
// MAX_NESTING_DEPTH). Same look and structure as the schedule ConditionBuilder (.h0-cb).
import { Icon, Select } from '@h0/ds';
import { useState } from 'react';
import {
  isField,
  isGroup,
  kindsAt,
  type Leaf,
  type Matcher,
  type MatcherType,
  neverTrue,
  nodeProblem,
  parseScopes,
  retype,
  VALUE_KEY,
} from './oauthMatcher';

// Matchers have no id of their own, so each object gets one; an edited node passes its id on. This keeps a check's
// typed text (scopes draft) with that check when one before it is removed.
const ids = new WeakMap<object, number>();
let lastId = 0;
const idOf = (m: Matcher) => {
  let i = ids.get(m);
  if (i === undefined) {
    i = ++lastId;
    ids.set(m, i);
  }
  return i;
};

/** The scope list as typed: kept while it still means the stored list, so "a " doesn't lose its space. */
function ScopesInput({
  label,
  scopes,
  invalid,
  onChange,
}: {
  label: string;
  scopes: string[];
  invalid?: boolean;
  onChange: (s: string[]) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft !== null && parseScopes(draft).join(' ') === scopes.join(' ') ? draft : scopes.join(' ');
  return (
    <input
      className="inp mono"
      aria-label={label}
      aria-invalid={invalid || undefined}
      placeholder="guilds.members.read"
      value={text}
      onChange={(e) => {
        setDraft(e.target.value);
        onChange(parseScopes(e.target.value));
      }}
    />
  );
}

function LeafFields({
  m,
  name,
  sources,
  invalid,
  onChange,
}: {
  m: Matcher;
  name: string;
  sources: string[];
  invalid?: boolean;
  onChange: (m: Matcher) => void;
}) {
  if (m.type === 'scopes')
    return (
      <ScopesInput
        label={`${name} scopes`}
        scopes={m.scopes}
        invalid={invalid}
        onChange={(scopes) => onChange({ ...m, scopes })}
      />
    );
  if (!isField(m.type)) return null;
  const f = m as Leaf & { path: string; source?: string | null };
  const key = VALUE_KEY[m.type];
  const src = f.source ?? '';
  const opts = [...new Set([...sources, ...(src ? [src] : [])])];
  return (
    <>
      <input
        className="inp mono"
        aria-label={`${name} field`}
        aria-invalid={invalid || undefined}
        placeholder="$.email"
        value={f.path}
        onChange={(e) => onChange({ ...f, path: e.target.value } as Matcher)}
      />
      {key ? (
        <input
          className="inp"
          aria-label={`${name} value`}
          value={String((f as Record<string, unknown>)[key] ?? '')}
          onChange={(e) => onChange({ ...f, [key]: e.target.value } as Matcher)}
        />
      ) : null}
      {opts.length ? (
        <Select
          label={`${name} read from`}
          value={src}
          onChange={(v) => onChange({ ...f, source: v || null } as Matcher)}
          options={[{ value: '', label: 'User info' }, ...opts.map((s) => ({ value: s, label: s }))]}
        />
      ) : null}
    </>
  );
}

function Node({
  m,
  onChange,
  onRemove,
  depth,
  path,
  sources,
}: {
  m: Matcher;
  onChange: (m: Matcher) => void;
  onRemove?: () => void;
  depth: number;
  /** Position for accessible names: '' at the top, then "2", "2.1" … */
  path: string;
  sources: string[];
}) {
  const name = path ? `Rule ${path}` : 'When';
  const problem = nodeProblem(m, depth);
  const hint = problem ? null : neverTrue(m);
  const group = m.type === 'and' || m.type === 'or' ? m : null;
  const neg = m.type === 'not' ? m : null;
  const sub = (i: number) => (path ? `${path}.${i + 1}` : String(i + 1));
  // A group past the cap (from an older tree) still shows its own kind so it can be changed to something allowed
  // "Not this" only where wrapping fits under the cap (retype leaves the node as it is otherwise)
  const kinds = kindsAt(depth).filter(
    (k) => k.value !== 'not' || m.type === 'not' || retype(m, 'not', depth) !== m,
  );
  const options = kinds.some((k) => k.value === m.type)
    ? kinds
    : [...kinds, { value: m.type, label: 'Group (too deep)' }];
  return (
    <div className="h0-cb" data-depth={depth}>
      <div className="h0-cb-row">
        <Select
          label={name}
          value={m.type}
          onChange={(t) => onChange(retype(m, t as MatcherType, depth))}
          options={options}
          invalid={isGroup(m.type) && !!problem}
        />
        <LeafFields m={m} name={name} sources={sources} invalid={!!problem} onChange={onChange} />
        {onRemove ? (
          <button type="button" className="ib" aria-label={`Remove rule ${path}`} onClick={onRemove}>
            <Icon name="trash" size={14} />
          </button>
        ) : null}
      </div>
      {problem ? (
        <small className="h0-cb-err" role="alert">
          {problem}
        </small>
      ) : hint ? (
        <small className="hint">{hint}</small>
      ) : null}
      {group ? (
        <div className="h0-cb-kids">
          {group.matchers.map((k, i) => (
            <Node
              key={idOf(k)}
              m={k}
              depth={depth + 1}
              path={sub(i)}
              sources={sources}
              onChange={(n) => {
                ids.set(n, idOf(k));
                onChange({ ...group, matchers: group.matchers.map((x, j) => (j === i ? n : x)) });
              }}
              onRemove={() => onChange({ ...group, matchers: group.matchers.filter((_, j) => j !== i) })}
            />
          ))}
          <button
            type="button"
            className="h0-cb-add"
            aria-label={path ? `Add a check to rule ${path}` : 'Add a check'}
            onClick={() =>
              onChange({
                ...group,
                matchers: [...group.matchers, { type: 'field_equals', path: '', equals: '', source: null }],
              })
            }
          >
            <Icon name="plus" size={14} />
            Add a check
          </button>
        </div>
      ) : null}
      {neg ? (
        <div className="h0-cb-kids">
          <Node
            m={neg.matcher}
            depth={depth + 1}
            path={sub(0)}
            sources={sources}
            onChange={(n) => onChange({ ...neg, matcher: n })}
          />
        </div>
      ) : null}
    </div>
  );
}

/** `sources`: the provider's `info_urls` names, offered as "read from" next to the main user info. */
export function MatcherBuilder({
  value,
  onChange,
  sources = [],
}: {
  value: Matcher;
  onChange: (m: Matcher) => void;
  sources?: string[];
}) {
  return <Node m={value} onChange={onChange} depth={0} path="" sources={sources} />;
}
