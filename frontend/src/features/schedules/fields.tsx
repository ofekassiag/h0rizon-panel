import { useId, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import {
  type Action,
  BACKUP_STATUSES,
  type BackupSelector,
  COMPARATORS,
  CONDITION_LABELS,
  type Comparator,
  type Condition,
  type ConditionType,
  type CronFriendly,
  cronError,
  cronFromFriendly,
  type Dyn,
  defaultCondition,
  defaultTrigger,
  describeCron,
  type FieldKind,
  friendlyFromCron,
  isVar,
  MAX_CONDITION_DEPTH,
  METRICS,
  type Metric,
  POWER_ACTIONS,
  SERVER_STATES,
  STEP_SPECS,
  TRIGGER_LABELS,
  type Trigger,
  type TriggerType,
  type Variable,
} from '@/lib/schedules/model';

const row: React.CSSProperties = { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' };

function Field({ label, children, help }: { label: string; children: React.ReactNode; help?: string }) {
  return (
    <div className="lr" style={{ alignItems: 'flex-start' }}>
      <div style={{ minWidth: 170, paddingTop: 6 }}>
        <b>{label}</b>
        {help ? <small style={{ display: 'block' }}>{help}</small> : null}
      </div>
      <div className="grow" style={{ minWidth: 0 }}>
        {children}
      </div>
    </div>
  );
}

function Switch({
  on,
  label,
  onChange,
  disabled,
}: {
  on: boolean;
  label: string;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      className="swb"
      disabled={disabled}
      onClick={() => onChange(!on)}
    >
      <span className={on ? 'sw on' : 'sw'}>
        <i />
      </span>
    </button>
  );
}

function Select<T extends string>({
  value,
  options,
  label,
  onChange,
  labels,
}: {
  value: T;
  options: readonly T[];
  label: string;
  onChange: (v: T) => void;
  labels?: Partial<Record<T, string>>;
}) {
  return (
    <select className="sel" aria-label={label} value={value} onChange={(e) => onChange(e.target.value as T)}>
      {options.map((o) => (
        <option key={o} value={o}>
          {labels?.[o] ?? o.replace(/_/g, ' ')}
        </option>
      ))}
    </select>
  );
}

const VAR_RE = /^[A-Za-z0-9_.-]*$/;
export function VarInput({
  value,
  onChange,
  label,
  optional,
}: {
  value: Variable | null | undefined;
  onChange: (v: Variable | null) => void;
  label: string;
  optional?: boolean;
}) {
  const v = value?.variable ?? '';
  return (
    <span style={row}>
      <input
        className="inp mono"
        style={{ maxWidth: 260 }}
        aria-label={label}
        placeholder={optional ? 'Not stored' : 'variable_name'}
        value={v}
        onChange={(e) => {
          const t = e.target.value;
          if (!VAR_RE.test(t)) return;
          onChange(t === '' && optional ? null : { variable: t });
        }}
      />
      {!optional && !v ? <span className="bad">Required.</span> : null}
    </span>
  );
}

/** Text or a schedule variable (docs: "Use a variable instead of plain text"). */
export function DynInput({
  value,
  onChange,
  label,
  multiline,
  optional,
  placeholder,
}: {
  value: Dyn | null | undefined;
  onChange: (v: Dyn | null) => void;
  label: string;
  multiline?: boolean;
  optional?: boolean;
  placeholder?: string;
}) {
  const asVar = isVar(value);
  const toggle = (
    <button
      type="button"
      className="ib"
      aria-pressed={asVar}
      aria-label={asVar ? `${label}: use plain text` : `${label}: use a variable`}
      title={asVar ? 'Use plain text' : 'Use a variable instead of plain text'}
      onClick={() => onChange(asVar ? '' : { variable: '' })}
    >
      <Icon name={asVar ? 'edit' : 'at'} size={14} />
    </button>
  );
  if (asVar)
    return (
      <span style={row}>
        <VarInput value={value} label={label} onChange={(v) => onChange(v ?? { variable: '' })} />
        {toggle}
      </span>
    );
  const text = value == null ? '' : String(value);
  const set = (t: string) => onChange(t === '' && optional ? null : t);
  return (
    <span style={{ ...row, flexWrap: 'nowrap', alignItems: 'flex-start' }}>
      {multiline ? (
        <textarea
          className="inp mono grow"
          rows={4}
          aria-label={label}
          value={text}
          placeholder={placeholder}
          onChange={(e) => set(e.target.value)}
        />
      ) : (
        <input
          className="inp mono grow"
          aria-label={label}
          value={text}
          placeholder={placeholder}
          onChange={(e) => set(e.target.value)}
        />
      )}
      {toggle}
    </span>
  );
}

function IntInput({
  value,
  onChange,
  label,
  min,
  max,
  unit,
}: {
  value: number;
  onChange: (v: number) => void;
  label: string;
  min?: number;
  max?: number;
  unit?: string;
}) {
  const [raw, setRaw] = useState(String(value ?? 0));
  const n = Number(raw);
  const err = !/^-?\d+(\.\d+)?$/.test(raw)
    ? 'Enter a number.'
    : min !== undefined && n < min
      ? `At least ${min}.`
      : max !== undefined && n > max
        ? `At most ${max}.`
        : null;
  return (
    <span style={row}>
      <input
        className="inp prin mono"
        aria-label={label}
        inputMode="numeric"
        value={raw}
        onChange={(e) => {
          setRaw(e.target.value);
          const x = Number(e.target.value);
          if (e.target.value !== '' && Number.isFinite(x)) onChange(x);
        }}
      />
      {unit ? <span className="mute">{unit}</span> : null}
      {unit === 'ms' && !err ? <small className="mute">= {(n / 1000).toLocaleString()}s</small> : null}
      {err ? <span className="bad">{err}</span> : null}
    </span>
  );
}

function StringsInput({
  value,
  onChange,
  label,
  placeholder,
}: {
  value: string[];
  onChange: (v: string[]) => void;
  label: string;
  placeholder?: string;
}) {
  const [text, setText] = useState(value.join('\n'));
  return (
    <textarea
      className="inp mono"
      style={{ width: '100%' }}
      rows={Math.max(2, Math.min(8, value.length + 1))}
      aria-label={label}
      placeholder={placeholder ? `${placeholder}\n(one per line)` : 'One per line'}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        onChange(
          e.target.value
            .split('\n')
            .map((l) => l.trim())
            .filter(Boolean),
        );
      }}
    />
  );
}

function ListEditor<T>({
  items,
  onChange,
  make,
  render,
  addLabel,
  max,
}: {
  items: T[];
  onChange: (v: T[]) => void;
  make: () => T;
  render: (item: T, set: (v: T) => void, i: number) => React.ReactNode;
  addLabel: string;
  max?: number;
}) {
  return (
    <div style={{ display: 'grid', gap: 6 }}>
      {items.map((it, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: positional list editor
        <span key={i} style={row}>
          {render(it, (v) => onChange(items.map((x, j) => (j === i ? v : x))), i)}
          <button
            type="button"
            className="ib"
            aria-label={`Remove ${addLabel.toLowerCase()} ${i + 1}`}
            onClick={() => onChange(items.filter((_, j) => j !== i))}
          >
            <Icon name="x" size={14} />
          </button>
        </span>
      ))}
      <span>
        <button
          type="button"
          className="pbtn ol"
          disabled={max !== undefined && items.length >= max}
          onClick={() => onChange([...items, make()])}
        >
          <Icon name="plus" size={14} /> {addLabel}
        </button>
      </span>
    </div>
  );
}

export function BackupSelectorInput({
  value,
  onChange,
  label,
}: {
  value: BackupSelector;
  onChange: (v: BackupSelector) => void;
  label: string;
}) {
  const group = 'backup_group_uuid' in value ? (value.backup_group_uuid ?? '') : '';
  return (
    <div style={{ display: 'grid', gap: 6 }}>
      <span style={row}>
        <Select
          label={`${label} mode`}
          value={value.mode}
          options={['latest', 'oldest', 'name', 'uuid'] as const}
          labels={{
            latest: 'Latest backup',
            oldest: 'Oldest backup',
            name: 'By name',
            uuid: 'Specific backup (UUID)',
          }}
          onChange={(mode) =>
            onChange(
              mode === 'uuid'
                ? { mode, uuid: '' }
                : mode === 'name'
                  ? { mode, name: '', oldest: false, backup_group_uuid: group || null }
                  : { mode, backup_group_uuid: group || null },
            )
          }
        />
        {value.mode === 'name' ? (
          <span className="swb">
            <Switch
              on={!!value.oldest}
              label="Match the oldest instead of the newest"
              onChange={(o) => onChange({ ...value, oldest: o })}
            />
            Oldest match
          </span>
        ) : null}
      </span>
      {value.mode === 'uuid' ? (
        <DynInput
          label={`${label} UUID`}
          value={value.uuid}
          onChange={(u) => onChange({ ...value, uuid: u ?? '' })}
        />
      ) : null}
      {value.mode === 'name' ? (
        <DynInput
          label={`${label} name`}
          value={value.name}
          onChange={(n) => onChange({ ...value, name: n ?? '' })}
        />
      ) : null}
      {value.mode !== 'uuid' ? (
        <input
          className="inp mono"
          aria-label={`${label} backup group`}
          placeholder="Any backup group (optional UUID)"
          value={group}
          onChange={(e) =>
            onChange({ ...value, backup_group_uuid: e.target.value.trim() || null } as BackupSelector)
          }
        />
      ) : null}
    </div>
  );
}

function MetricValue({
  metric,
  value,
  percentage,
  onChange,
  label,
}: {
  metric: Metric;
  value: number;
  percentage?: boolean;
  onChange: (v: { value: number; percentage: boolean }) => void;
  label: string;
}) {
  const unit = percentage ? '% of limit' : metric === 'cpu' ? '% (100 = one core)' : 'bytes';
  return (
    <span style={row}>
      <IntInput
        label={`${label} value`}
        value={value}
        min={0}
        max={percentage ? 100 : undefined}
        onChange={(v) => onChange({ value: v, percentage: !!percentage })}
      />
      <Select
        label={`${label} unit`}
        value={percentage ? 'pct' : 'abs'}
        options={['abs', 'pct'] as const}
        labels={{ abs: metric === 'cpu' ? '%' : 'bytes', pct: '% of limit' }}
        onChange={(u) => onChange({ value, percentage: u === 'pct' })}
      />
      <small className="mute">{unit}</small>
    </span>
  );
}

const LEAF_TYPES = Object.keys(CONDITION_LABELS) as ConditionType[];
export function ConditionEditor({
  value,
  onChange,
  depth = 0,
  label = 'Condition',
}: {
  value: Condition;
  onChange: (c: Condition) => void;
  depth?: number;
  label?: string;
}) {
  const types =
    depth >= MAX_CONDITION_DEPTH
      ? LEAF_TYPES.filter((t) => t !== 'and' && t !== 'or' && t !== 'not')
      : LEAF_TYPES;
  const header = (
    <Select
      label={`${label} type`}
      value={value.type}
      options={types}
      labels={CONDITION_LABELS}
      onChange={(t) => onChange(defaultCondition(t))}
    />
  );
  const box: React.CSSProperties = depth ? { borderLeft: '2px solid var(--line)', paddingLeft: 10 } : {};
  const cmp = (c: Comparator, set: (c: Comparator) => void) => (
    <Select
      label={`${label} comparator`}
      value={c}
      options={Object.keys(COMPARATORS) as Comparator[]}
      labels={COMPARATORS}
      onChange={set}
    />
  );
  let body: React.ReactNode = null;
  switch (value.type) {
    case 'and':
    case 'or':
      body = (
        <ListEditor
          items={value.conditions}
          addLabel="Add condition"
          make={() => ({ type: 'none' }) as Condition}
          onChange={(conditions) => onChange({ ...value, conditions })}
          render={(c, set, i) => (
            <div className="grow">
              <ConditionEditor value={c} onChange={set} depth={depth + 1} label={`${label} ${i + 1}`} />
            </div>
          )}
        />
      );
      break;
    case 'not':
      body = (
        <ConditionEditor
          value={value.condition}
          onChange={(condition) => onChange({ ...value, condition })}
          depth={depth + 1}
          label={`${label} (negated)`}
        />
      );
      break;
    case 'server_state':
      body = (
        <Select
          label={`${label} state`}
          value={value.state}
          options={SERVER_STATES}
          onChange={(state) => onChange({ ...value, state })}
        />
      );
      break;
    case 'uptime':
      body = (
        <span style={row}>
          {cmp(value.comparator, (comparator) => onChange({ ...value, comparator }))}
          <IntInput
            label={`${label} seconds`}
            value={value.value}
            min={0}
            unit="seconds"
            onChange={(v) => onChange({ ...value, value: v })}
          />
        </span>
      );
      break;
    case 'resource_usage':
      body = (
        <span style={row}>
          <Select
            label={`${label} metric`}
            value={value.metric}
            options={Object.keys(METRICS) as Metric[]}
            labels={METRICS}
            onChange={(metric) => onChange({ ...value, metric })}
          />
          {cmp(value.comparator, (comparator) => onChange({ ...value, comparator }))}
          <MetricValue
            label={label}
            metric={value.metric}
            value={value.value}
            percentage={value.percentage}
            onChange={(v) => onChange({ ...value, ...v })}
          />
        </span>
      );
      break;
    case 'file_exists':
      body = (
        <input
          className="inp mono"
          aria-label={`${label} file path`}
          placeholder="/world/level.dat"
          value={value.file}
          onChange={(e) => onChange({ ...value, file: e.target.value })}
        />
      );
      break;
    case 'variable_exists':
      body = (
        <VarInput
          label={`${label} variable`}
          value={value.variable}
          onChange={(v) => onChange({ ...value, variable: v ?? { variable: '' } })}
        />
      );
      break;
    case 'variable_equals':
    case 'variable_contains':
    case 'variable_starts_with':
    case 'variable_ends_with': {
      const key = (
        {
          variable_equals: 'equals',
          variable_contains: 'contains',
          variable_starts_with: 'starts_with',
          variable_ends_with: 'ends_with',
        } as const
      )[value.type];
      const cur = (value as Record<string, unknown>)[key] as Dyn;
      body = (
        <span style={row}>
          <VarInput
            label={`${label} variable`}
            value={value.variable}
            onChange={(v) => onChange({ ...value, variable: v ?? { variable: '' } })}
          />
          <span className="mute">{key.replace('_', ' ')}</span>
          <span className="grow">
            <DynInput
              label={`${label} value`}
              value={cur}
              onChange={(d) => onChange({ ...value, [key]: d ?? '' } as Condition)}
            />
          </span>
        </span>
      );
      break;
    }
  }
  return (
    <div style={{ display: 'grid', gap: 6, ...box }}>
      {header}
      {body}
    </div>
  );
}

const DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const hhmm = (h: number, m: number) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;

function CronEditor({
  t,
  onChange,
  timezone,
}: {
  t: Extract<Trigger, { type: 'cron' }>;
  onChange: (t: Trigger) => void;
  timezone: string;
}) {
  const friendly = friendlyFromCron(t.schedule);
  const [raw, setRaw] = useState(!friendly);
  const f: CronFriendly = friendly ?? { runs: 'daily', hour: 0, minute: 0 };
  const set = (c: CronFriendly) =>
    onChange({
      ...t,
      schedule: cronFromFriendly(c),
      week_interval: c.runs === 'weekly' ? t.week_interval : 1,
    });
  const time =
    'hour' in f ? (
      <input
        type="time"
        className="inp prin"
        aria-label="At"
        value={hhmm(f.hour, f.minute)}
        onChange={(e) => {
          const [h, m] = e.target.value.split(':').map(Number);
          set({ ...f, hour: h ?? 0, minute: m ?? 0 } as CronFriendly);
        }}
      />
    ) : null;
  const err = cronError(t.schedule);
  const weekly = raw || f.runs === 'weekly';
  return (
    <div style={{ display: 'grid', gap: 6 }}>
      <span className="swb">
        {/* only leave raw mode when the friendly editor can show this exact expression */}
        <Switch
          on={raw}
          label="Edit as cron expression"
          disabled={raw && !friendly}
          onChange={(r) => setRaw(r)}
        />{' '}
        Edit as cron expression
      </span>
      {raw && !friendly ? (
        <small className="mute">
          This expression is too detailed for the simple editor, so it stays as cron.
        </small>
      ) : null}
      {raw ? (
        <input
          className="inp mono"
          aria-label="Cron expression"
          value={t.schedule}
          placeholder="sec min hour day month weekday"
          onChange={(e) => onChange({ ...t, schedule: e.target.value })}
        />
      ) : (
        <span style={row}>
          <Select
            label="Runs"
            value={f.runs}
            options={['minutes', 'hours', 'daily', 'weekly', 'monthly'] as const}
            labels={{
              minutes: 'Every few minutes',
              hours: 'Every few hours',
              daily: 'Daily',
              weekly: 'Weekly',
              monthly: 'Monthly',
            }}
            onChange={(runs) =>
              set(
                runs === 'minutes'
                  ? { runs, every: 15 }
                  : runs === 'hours'
                    ? { runs, every: 6, minute: 0 }
                    : runs === 'weekly'
                      ? { runs, dow: 0, hour: 0, minute: 0 }
                      : runs === 'monthly'
                        ? { runs, dom: 1, hour: 0, minute: 0 }
                        : { runs, hour: 0, minute: 0 },
              )
            }
          />
          {f.runs === 'minutes' || f.runs === 'hours' ? (
            <IntInput
              label="Every"
              value={f.every}
              min={1}
              max={f.runs === 'minutes' ? 59 : 23}
              unit={f.runs}
              onChange={(every) => set({ ...f, every })}
            />
          ) : null}
          {f.runs === 'hours' ? (
            <IntInput
              label="At minute"
              value={f.minute}
              min={0}
              max={59}
              unit="past the hour"
              onChange={(minute) => set({ ...f, minute })}
            />
          ) : null}
          {f.runs === 'weekly' ? (
            <Select
              label="Weekday"
              value={String(f.dow)}
              options={DOW.map((_, i) => String(i))}
              labels={Object.fromEntries(DOW.map((d, i) => [String(i), d]))}
              onChange={(d) => set({ ...f, dow: Number(d) })}
            />
          ) : null}
          {f.runs === 'monthly' ? (
            <IntInput
              label="Day of month"
              value={f.dom}
              min={1}
              max={31}
              onChange={(dom) => set({ ...f, dom })}
            />
          ) : null}
          {time}
        </span>
      )}
      {weekly ? (
        <span style={row}>
          <IntInput
            label="Every (weeks)"
            value={t.week_interval ?? 1}
            min={1}
            max={52}
            unit="weeks"
            onChange={(w) =>
              onChange({
                ...t,
                week_interval: w,
                week_anchor: w > 1 ? (t.week_anchor ?? new Date().toISOString().slice(0, 10)) : t.week_anchor,
              })
            }
          />
          {(t.week_interval ?? 1) > 1 ? (
            <input
              type="date"
              className="inp prin"
              aria-label="Aligned to the week of"
              value={t.week_anchor ?? ''}
              onChange={(e) => onChange({ ...t, week_anchor: e.target.value || null })}
            />
          ) : null}
        </span>
      ) : null}
      {err ? (
        <span className="bad">{err}</span>
      ) : (
        <small className="mute">
          {describeCron(t.schedule)}
          {(t.week_interval ?? 1) > 1 ? `, every ${t.week_interval} weeks` : ''}. Times use the server
          timezone ({timezone}).
        </small>
      )}
    </div>
  );
}

export function TriggerEditor({
  value,
  onChange,
  schedules,
  timezone,
  canReadConsole,
}: {
  value: Trigger;
  onChange: (t: Trigger) => void;
  schedules: { uuid: string; name: string }[];
  timezone: string;
  canReadConsole: boolean;
}) {
  const types = (Object.keys(TRIGGER_LABELS) as TriggerType[]).filter(
    (t) => t !== 'console_line' || canReadConsole || value.type === 'console_line',
  );
  let body: React.ReactNode = null;
  switch (value.type) {
    case 'cron':
      body = <CronEditor t={value} onChange={onChange} timezone={timezone} />;
      break;
    case 'power_action':
      body = (
        <Select
          label="Power action"
          value={value.action}
          options={POWER_ACTIONS}
          onChange={(action) => onChange({ ...value, action })}
        />
      );
      break;
    case 'server_state':
      body = (
        <Select
          label="Server state"
          value={value.state}
          options={SERVER_STATES}
          onChange={(state) => onChange({ ...value, state })}
        />
      );
      break;
    case 'backup_status':
    case 'database_backup_status':
      body = (
        <Select
          label="Backup status"
          value={value.status}
          options={BACKUP_STATUSES}
          onChange={(status) => onChange({ ...value, status })}
        />
      );
      break;
    case 'schedule_completion':
      body = (
        <span style={row}>
          <select
            className="sel"
            aria-label="Schedule"
            value={value.schedule}
            onChange={(e) => onChange({ ...value, schedule: e.target.value })}
          >
            <option value="">Pick a schedule…</option>
            {schedules.map((s) => (
              <option key={s.uuid} value={s.uuid}>
                {s.name}
              </option>
            ))}
          </select>
          <Select
            label="Completion status"
            value={value.successful ? 'ok' : 'fail'}
            options={['ok', 'fail'] as const}
            labels={{ ok: 'Successful', fail: 'Failed' }}
            onChange={(s) => onChange({ ...value, successful: s === 'ok' })}
          />
        </span>
      );
      break;
    case 'resource_usage':
      body = (
        <span style={row}>
          <Select
            label="Metric"
            value={value.metric}
            options={Object.keys(METRICS) as Metric[]}
            labels={METRICS}
            onChange={(metric) => onChange({ ...value, metric })}
          />
          <Select
            label="Comparator"
            value={value.comparator}
            options={Object.keys(COMPARATORS) as Comparator[]}
            labels={COMPARATORS}
            onChange={(comparator) => onChange({ ...value, comparator })}
          />
          <MetricValue
            label="Trigger"
            metric={value.metric}
            value={value.value}
            percentage={value.percentage}
            onChange={(v) => onChange({ ...value, ...v })}
          />
          <IntInput
            label="For (seconds)"
            value={value.for_seconds ?? 0}
            min={0}
            unit="seconds"
            onChange={(for_seconds) => onChange({ ...value, for_seconds })}
          />
        </span>
      );
      break;
    case 'console_line':
      body = (
        <div style={{ display: 'grid', gap: 6 }}>
          <input
            className="inp mono"
            aria-label="Line contains"
            placeholder="Done ("
            value={value.contains}
            onChange={(e) => onChange({ ...value, contains: e.target.value })}
          />
          <span style={row}>
            <span className="swb">
              <Switch
                on={!!value.case_insensitive}
                label="Case insensitive"
                onChange={(c) => onChange({ ...value, case_insensitive: c })}
              />{' '}
              Case insensitive
            </span>
            <span className="mute">Output into</span>
            <VarInput
              label="Output into"
              optional
              value={value.output_into}
              onChange={(v) => onChange({ ...value, output_into: v })}
            />
          </span>
          {!canReadConsole ? (
            <span className="bad">Console line triggers need the control.read-console permission.</span>
          ) : null}
        </div>
      );
      break;
    case 'crash':
      body = <small className="mute">Fires when the server crashes.</small>;
      break;
  }
  return (
    <div style={{ display: 'grid', gap: 6, flex: 1, minWidth: 0 }}>
      <Select
        label="Trigger type"
        value={value.type}
        options={types}
        labels={TRIGGER_LABELS}
        onChange={(t) => onChange(defaultTrigger(t))}
      />
      {body}
    </div>
  );
}

/** Schema-driven form for any step type (STEP_SPECS). */
export function StepFields({ action, onChange }: { action: Action; onChange: (a: Action) => void }) {
  const spec = STEP_SPECS[action.type];
  const a = action as unknown as Record<string, unknown>;
  const set = (k: string, v: unknown) => onChange({ ...a, [k]: v } as unknown as Action);
  const id = useId();
  const field = (k: string, f: FieldKind) => {
    const v = a[k];
    switch (f.k) {
      case 'dyn':
        return (
          <DynInput
            label={f.label}
            value={v as Dyn}
            multiline={f.multiline}
            optional={f.optional}
            placeholder={f.placeholder}
            onChange={(d) => set(k, d)}
          />
        );
      case 'text':
        return f.multiline ? (
          <textarea
            className="inp mono"
            style={{ width: '100%' }}
            aria-label={f.label}
            value={String(v ?? '')}
            placeholder={f.placeholder}
            onChange={(e) => set(k, e.target.value)}
          />
        ) : (
          <input
            className="inp mono"
            aria-label={f.label}
            value={String(v ?? '')}
            placeholder={f.placeholder}
            onChange={(e) => set(k, e.target.value)}
          />
        );
      case 'int':
        return (
          <IntInput
            label={f.label}
            value={Number(v ?? 0)}
            min={f.min}
            max={f.max}
            unit={f.unit}
            onChange={(n) => set(k, Math.round(n))}
          />
        );
      case 'bool':
        return <Switch on={!!v} label={f.label} onChange={(b) => set(k, b)} />;
      case 'enum':
        return <Select label={f.label} value={String(v)} options={f.options} onChange={(e) => set(k, e)} />;
      case 'var':
        return (
          <VarInput
            label={f.label}
            optional={f.optional}
            value={v as Variable | null}
            onChange={(x) => set(k, x)}
          />
        );
      case 'vars':
        return (
          <ListEditor
            items={(v as Variable[] | null) ?? []}
            addLabel="Add output"
            make={() => ({ variable: '' })}
            onChange={(x) => set(k, x)}
            render={(it, s, i) => (
              <VarInput label={`Capture ${i + 1}`} value={it} onChange={(x) => s(x ?? { variable: '' })} />
            )}
          />
        );
      case 'strings':
        return (
          <StringsInput
            label={f.label}
            value={(v as string[]) ?? []}
            placeholder={f.placeholder}
            onChange={(x) => set(k, x)}
          />
        );
      case 'pairs':
        return (
          <ListEditor
            items={(v as { from: string; to: string }[]) ?? []}
            addLabel="Add file"
            make={() => ({ from: '', to: '' })}
            onChange={(x) => set(k, x)}
            render={(it, s, i) => (
              <>
                <input
                  className="inp mono"
                  aria-label={`From ${i + 1}`}
                  placeholder="from"
                  value={it.from}
                  onChange={(e) => s({ ...it, from: e.target.value })}
                />
                <span className="mute">→</span>
                <input
                  className="inp mono"
                  aria-label={`To ${i + 1}`}
                  placeholder="to"
                  value={it.to}
                  onChange={(e) => s({ ...it, to: e.target.value })}
                />
              </>
            )}
          />
        );
      case 'headers':
        return (
          <ListEditor
            items={(v as { name: string; value: Dyn }[]) ?? []}
            addLabel="Add header"
            max={32}
            make={() => ({ name: '', value: '' as Dyn })}
            onChange={(x) => set(k, x)}
            render={(it, s, i) => (
              <>
                <input
                  className="inp mono"
                  style={{ maxWidth: 180 }}
                  aria-label={`Header name ${i + 1}`}
                  placeholder="Content-Type"
                  value={it.name}
                  onChange={(e) => s({ ...it, name: e.target.value })}
                />
                <span className="grow">
                  <DynInput
                    label={`Header value ${i + 1}`}
                    value={it.value}
                    onChange={(d) => s({ ...it, value: d ?? '' })}
                  />
                </span>
              </>
            )}
          />
        );
      case 'condition':
        return <ConditionEditor value={(v as Condition) ?? { type: 'none' }} onChange={(c) => set(k, c)} />;
      case 'backup':
        return (
          <BackupSelectorInput label={f.label} value={v as BackupSelector} onChange={(b) => set(k, b)} />
        );
      case 'uuid':
        return (
          <input
            className="inp mono"
            aria-label={f.label}
            placeholder={f.placeholder ?? (f.optional ? 'Optional' : 'UUID')}
            value={String(v ?? '')}
            onChange={(e) => set(k, e.target.value.trim() || (f.optional ? null : ''))}
          />
        );
    }
  };
  return (
    <div className="lst" id={id}>
      {Object.entries(spec.fields).map(([k, f]) => (
        <Field key={k} label={f.label} help={f.k === 'bool' ? f.help : undefined}>
          {field(k, f)}
        </Field>
      ))}
    </div>
  );
}

export { Switch as ScheduleSwitch };
