// A schedule's "Only if": every Calagopus 1.2.9 ScheduleCondition, with All / Any / Not groups nested up to three
// deep like the stock ScheduleConditionBuilder (RecursiveGroupBuilder maxDepth 3). Numbers use the units Wings
// compares in calagopus-wings server/schedule: uptime in milliseconds, memory and disk in bytes, CPU in % where 100
// is one core. "% of limit" sets `percentage`. A value that is exactly {{name}} reads that variable.
import {
  CONDITION_LABELS,
  type Comparator,
  type Condition,
  type ConditionType,
  cap,
  conditionProblem,
  type Dyn,
  defaultCondition,
  dynFromText,
  dynText,
  isGroup,
  MAX_CONDITION_DEPTH,
  METRICS,
  type Metric,
  SERVER_STATES,
} from '@h0/core/schedules/model';
import { Icon, Select } from '@h0/ds';
import { useState } from 'react';

/** The server's own limits: CPU in %, memory and disk in MiB, 0 = unlimited (ApiServer.limits). */
export interface Limits {
  cpu: number;
  memory: number;
  disk: number;
}

const KIND: Partial<Record<ConditionType, string>> = {
  none: 'Always',
  and: 'All of these',
  or: 'Any of these',
  not: 'Not this',
};
const kinds = (depth: number) =>
  (Object.keys(CONDITION_LABELS) as ConditionType[])
    .filter((t) => depth < MAX_CONDITION_DEPTH || !isGroup(t))
    .map((t) => ({ value: t, label: KIND[t] ?? CONDITION_LABELS[t] }));
/** Short words so a row reads as a sentence: "Uptime · above · 1 · hours". */
const CMP: Record<Comparator, string> = {
  smaller_than: 'below',
  smaller_than_or_equals: 'at most',
  equal: 'exactly',
  greater_than_or_equals: 'at least',
  greater_than: 'above',
};
const cmpOptions = (Object.keys(CMP) as Comparator[]).map((k) => ({ value: k, label: CMP[k] }));

/** How many group levels a condition holds (a plain check is 0). */
const height = (c: Condition): number =>
  c.type === 'and' || c.type === 'or'
    ? 1 + Math.max(0, ...c.conditions.map(height))
    : c.type === 'not'
      ? 1 + height(c.condition)
      : 0;
const VALUE_KEY = {
  variable_exists: null,
  variable_equals: 'equals',
  variable_contains: 'contains',
  variable_starts_with: 'starts_with',
  variable_ends_with: 'ends_with',
} as const;
type VarType = keyof typeof VALUE_KEY;
const isVarType = (t: ConditionType): t is VarType => t in VALUE_KEY;

/**
 * Changing the kind keeps what still fits: a group's checks move to the new group, Not wraps or unwraps (a group that
 * would end up past three levels at `depth` stays unchanged), variable checks keep their variable and value, and
 * uptime and usage keep their comparison.
 */
export function retype(c: Condition, t: ConditionType, depth = 0): Condition {
  if (t === c.type) return c;
  const kids = c.type === 'and' || c.type === 'or' ? c.conditions : c.type === 'not' ? [c.condition] : [];
  const self = c.type === 'none' ? [] : isGroup(c.type) ? kids : [c];
  if (t === 'and' || t === 'or') return { type: t, conditions: self };
  if (t === 'not') {
    const inner =
      (c.type === 'and' || c.type === 'or') && kids.length !== 1 ? c : (self[0] ?? { type: 'none' });
    // Too deep to wrap: leave the check as it is rather than drop what it holds
    return depth + 1 + height(inner) <= MAX_CONDITION_DEPTH ? { type: t, condition: inner } : c;
  }
  const next = defaultCondition(t);
  if (isVarType(t) && isVarType(c.type as ConditionType)) {
    const from = VALUE_KEY[c.type as VarType];
    const to = VALUE_KEY[t];
    const o = c as unknown as Record<string, unknown>;
    return { ...next, variable: o.variable, ...(from && to ? { [to]: o[from] } : {}) } as Condition;
  }
  if ((t === 'uptime' || t === 'resource_usage') && (c.type === 'uptime' || c.type === 'resource_usage'))
    return { ...next, comparator: c.comparator } as Condition;
  return next;
}

/** A hint for valid conditions Wings never finds true (conditions.rs: Or of nothing, Not of Always). */
export const neverTrue = (c: Condition): string | null =>
  c.type === 'or' && !c.conditions.length
    ? 'An empty “Any of these” is never true, so the schedule stops here. Add a check.'
    : c.type === 'not' && c.condition.type === 'none'
      ? '“Not” around Always is never true, so the schedule stops here.'
      : null;

// Checks have no id of their own, so each condition object gets one; an edited check passes its id on. This keeps
// a check's unit picker with that check when one before it is removed.
const ids = new WeakMap<object, number>();
let lastId = 0;
const idOf = (c: Condition) => {
  let i = ids.get(c);
  if (i === undefined) {
    i = ++lastId;
    ids.set(c, i);
  }
  return i;
};

interface Unit {
  id: string;
  label: string;
  factor: number;
  pct?: boolean;
}
const MiB = 1024 ** 2;
const UPTIME: Unit[] = [
  { id: 's', label: 'seconds', factor: 1000 },
  { id: 'm', label: 'minutes', factor: 60_000 },
  { id: 'h', label: 'hours', factor: 3_600_000 },
];
const PCT: Unit = { id: 'pct', label: '% of limit', factor: 1, pct: true };
const usageUnits = (m: Metric): Unit[] =>
  m === 'cpu'
    ? [{ id: 'cpu', label: '% (100 = 1 core)', factor: 1 }, PCT]
    : [{ id: 'mib', label: 'MiB', factor: MiB }, { id: 'gib', label: 'GiB', factor: 1024 * MiB }, PCT];
const show = (n: number) => String(Number.isInteger(n) ? n : Number(n.toFixed(4)));

/**
 * A number and its unit. Switching unit converts, as the stock ResourceUsageValueInput does: MiB ↔ GiB and seconds ↔
 * hours keep the amount, and absolute ↔ "% of limit" goes through the server's limit (`limit`, in the stored unit)
 * when it has one.
 */
function Amount({
  label,
  value,
  pct = false,
  units,
  limit = 0,
  invalid,
  onChange,
}: {
  label: string;
  value: number;
  pct?: boolean;
  units: Unit[];
  limit?: number;
  invalid?: boolean;
  onChange: (value: number, pct: boolean) => void;
}) {
  const plain = units.filter((u) => !u.pct);
  const [pick, setPick] = useState(
    () => [...plain].reverse().find((u) => value >= u.factor && value % u.factor === 0)?.id ?? plain[0]?.id,
  );
  const unit = (pct && units.find((u) => u.pct)) || plain.find((u) => u.id === pick) || (plain[0] as Unit);
  // What was typed, kept while it still means the stored value ("1." stays "1." instead of jumping to "1")
  const [draft, setDraft] = useState<{ text: string; v: number; u: string } | null>(null);
  const text = draft && draft.v === value && draft.u === unit.id ? draft.text : show(value / unit.factor);
  const toValue = (n: number, u: Unit) => (u.factor > 1 ? Math.round(n * u.factor) : n);
  return (
    <span className="h0-cb-amt">
      <input
        className="inp"
        aria-label={label}
        aria-invalid={invalid || undefined}
        inputMode="decimal"
        value={text}
        onChange={(e) => {
          const t = e.target.value.replace(/,/g, '.').replace(/[^\d.]/g, '');
          const n = t === '' ? 0 : Number(t);
          if (!Number.isFinite(n)) return;
          const v = toValue(n, unit);
          setDraft({ text: t, v, u: unit.id });
          onChange(v, !!unit.pct);
        }}
      />
      <Select
        label={`${label} unit`}
        value={unit.id}
        onChange={(id) => {
          const u = units.find((x) => x.id === id);
          if (!u) return;
          if (!u.pct) setPick(u.id);
          if (!!u.pct === pct) return onChange(value, pct); // same kind: the amount stays, only its display changes
          if (limit <= 0) return onChange(toValue(Number(text) || 0, u), !!u.pct); // nothing to convert through
          onChange(
            u.pct
              ? Math.round((value / limit) * 1000) / 10
              : u.factor > 1
                ? toValue(((value / 100) * limit) / u.factor, u)
                : Math.round((value / 100) * limit * 10) / 10, // CPU %, to 0.1 like the stock builder
            !!u.pct,
          );
        }}
        options={units.map((u) => ({ value: u.id, label: u.label }))}
      />
    </span>
  );
}

function Leaf({
  c,
  onChange,
  limits,
  invalid,
}: {
  c: Condition;
  onChange: (c: Condition) => void;
  limits?: Limits;
  invalid?: boolean;
}) {
  const bad = invalid || undefined;
  switch (c.type) {
    case 'server_state':
      return (
        <Select
          label="Server state"
          value={c.state}
          onChange={(v) => onChange({ ...c, state: v as typeof c.state })}
          options={SERVER_STATES.map((x) => ({ value: x, label: cap(x) }))}
        />
      );
    case 'uptime':
      return (
        <>
          <Select
            label="Compared"
            value={c.comparator}
            onChange={(v) => onChange({ ...c, comparator: v as Comparator })}
            options={cmpOptions}
          />
          <Amount
            label="Uptime"
            value={c.value}
            units={UPTIME}
            invalid={invalid}
            onChange={(value) => onChange({ ...c, value })}
          />
        </>
      );
    case 'resource_usage':
      return (
        <>
          <Select
            label="Resource"
            value={c.metric}
            onChange={(v) => onChange({ ...c, metric: v as Metric, ...(c.percentage ? {} : { value: 0 }) })}
            options={(Object.keys(METRICS) as Metric[]).map((m) => ({ value: m, label: cap(m) }))}
          />
          <Select
            label="Compared"
            value={c.comparator}
            onChange={(v) => onChange({ ...c, comparator: v as Comparator })}
            options={cmpOptions}
          />
          <Amount
            key={c.metric}
            label="Usage"
            value={c.value}
            pct={!!c.percentage}
            units={usageUnits(c.metric)}
            limit={limits ? (c.metric === 'cpu' ? limits.cpu : limits[c.metric] * MiB) : 0}
            invalid={invalid}
            onChange={(value, percentage) => onChange({ ...c, value, percentage })}
          />
        </>
      );
    case 'file_exists':
      return (
        <input
          className="inp mono"
          aria-label="File path"
          aria-invalid={bad}
          value={c.file}
          maxLength={255}
          placeholder="plugins/maintenance.lock"
          onChange={(e) => onChange({ ...c, file: e.target.value })}
        />
      );
    case 'variable_exists':
    case 'variable_equals':
    case 'variable_contains':
    case 'variable_starts_with':
    case 'variable_ends_with': {
      const key = VALUE_KEY[c.type];
      return (
        <>
          <input
            className="inp mono"
            aria-label="Variable"
            aria-invalid={bad}
            value={c.variable.variable}
            placeholder="variable"
            onChange={(e) => onChange({ ...c, variable: { variable: e.target.value.trim() } })}
          />
          {key ? (
            <input
              className="inp"
              aria-label="Value"
              value={dynText((c as unknown as Record<string, Dyn>)[key])}
              placeholder="text or {{variable}}"
              onChange={(e) => onChange({ ...c, [key]: dynFromText(e.target.value) } as Condition)}
            />
          ) : null}
        </>
      );
    }
    default:
      return null;
  }
}

function Node({
  c,
  onChange,
  onRemove,
  depth,
  path,
  limits,
}: {
  c: Condition;
  onChange: (c: Condition) => void;
  onRemove?: () => void;
  depth: number;
  /** Position for accessible names: '' at the top, then "2", "2.1" … */
  path: string;
  limits?: Limits;
}) {
  const problem = isGroup(c.type)
    ? depth >= MAX_CONDITION_DEPTH
      ? 'Groups nest at most three deep.'
      : null
    : conditionProblem(c, limits);
  const hint = problem ? null : neverTrue(c);
  const group = c.type === 'and' || c.type === 'or' ? c : null;
  const neg = c.type === 'not' ? c : null;
  const sub = (i: number) => (path ? `${path}.${i + 1}` : String(i + 1));
  return (
    <div className="h0-cb" data-depth={depth}>
      <div className="h0-cb-row">
        <Select
          label={path ? `Check ${path}` : 'Only if'}
          value={c.type}
          onChange={(t) => onChange(retype(c, t as ConditionType, depth))}
          options={kinds(depth)}
          invalid={isGroup(c.type) && !!problem}
        />
        <Leaf c={c} onChange={onChange} limits={limits} invalid={!!problem} />
        {onRemove ? (
          <button type="button" className="ib" aria-label={`Remove check ${path}`} onClick={onRemove}>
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
          {group.conditions.map((k, i) => (
            <Node
              key={idOf(k)}
              c={k}
              depth={depth + 1}
              path={sub(i)}
              limits={limits}
              onChange={(n) => {
                ids.set(n, idOf(k));
                onChange({ ...group, conditions: group.conditions.map((x, j) => (j === i ? n : x)) });
              }}
              onRemove={() => onChange({ ...group, conditions: group.conditions.filter((_, j) => j !== i) })}
            />
          ))}
          <button
            type="button"
            className="h0-cb-add"
            onClick={() =>
              onChange({ ...group, conditions: [...group.conditions, defaultCondition('server_state')] })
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
            c={neg.condition}
            depth={depth + 1}
            path={sub(0)}
            limits={limits}
            onChange={(n) => onChange({ ...neg, condition: n })}
          />
        </div>
      ) : null}
    </div>
  );
}

export function ConditionBuilder({
  value,
  onChange,
  limits,
}: {
  value: Condition;
  onChange: (c: Condition) => void;
  limits?: Limits;
}) {
  return <Node c={value} onChange={onChange} depth={0} path="" limits={limits} />;
}
