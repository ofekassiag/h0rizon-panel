// PermissionMatrix (design system PermissionMatrix): groups of permissions with a group select-all, a filter and
// Expand all. `.acard` → `.acard-h` (title, "n of m allowed", SearchPill, Expand all) → `.pm-g` groups (`.pm-gh`
// chevron, group Checkbox on/mix/off, name, "3 of 5") → `.pm-r` rows (Checkbox, mono key, what it allows).
// Dangerous permissions carry a `bad` icon in the description, never colour alone.
import { type ReactNode, useState } from 'react';
import { Button, Icon } from './basics';
import { Checkbox } from './forms';

export interface PermissionItem {
  key: string;
  description: string;
  /** shown with the warning icon (deletes, impersonation) */
  danger?: boolean;
  /** can't be granted (you don't have it yourself) */
  disabled?: boolean;
}
export interface PermissionGroup {
  key: string;
  name: string;
  items: PermissionItem[];
}

export const isDangerous = (key: string) => /\.delete$|impersonate|\.kill$|\.reinstall$/.test(key);

export function PermissionMatrix({
  title,
  sub,
  groups,
  value,
  onChange,
  extra,
}: {
  title: string;
  /** after "n of m allowed" */
  sub?: ReactNode;
  groups: PermissionGroup[];
  value: Set<string>;
  onChange: (next: Set<string>) => void;
  /** more header actions */
  extra?: ReactNode;
}) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const needle = q.trim().toLowerCase();
  const all = groups.flatMap((g) => g.items);
  const shown = groups
    .map((g) => ({
      ...g,
      items: needle
        ? g.items.filter((i) => `${i.key} ${i.description} ${g.name}`.toLowerCase().includes(needle))
        : g.items,
    }))
    .filter((g) => g.items.length);
  const allOpen = shown.every((g) => open.has(g.key));
  const set = (keys: string[], on: boolean) => {
    const n = new Set(value);
    for (const k of keys) {
      if (on) n.add(k);
      else n.delete(k);
    }
    onChange(n);
  };
  const toggle = (k: string) => {
    const n = new Set(open);
    if (n.has(k)) n.delete(k);
    else n.add(k);
    setOpen(n);
  };
  return (
    <div className="acard">
      <div className="acard-h">
        <div className="grow">
          <h3>{title}</h3>
          <small>
            {needle ? `${shown.reduce((a, g) => a + g.items.length, 0)} match · ` : ''}
            {all.filter((i) => value.has(i.key)).length} of {all.length} allowed
            {sub ? <> · {sub}</> : null}
          </small>
        </div>
        <div className="spill" style={{ width: 200 }}>
          <Icon name="search" size={14} />
          <input
            placeholder="Filter permissions"
            aria-label="Filter permissions"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setOpen(allOpen ? new Set() : new Set(shown.map((g) => g.key)))}
        >
          {allOpen ? 'Collapse all' : 'Expand all'}
        </Button>
        {extra}
      </div>
      {shown.map((g) => {
        const usable = g.items.filter((i) => !i.disabled);
        const on = g.items.filter((i) => value.has(i.key)).length;
        const state = on === 0 ? false : on === g.items.length ? true : 'mixed';
        // searching opens the groups that match
        const expanded = !!needle || open.has(g.key);
        return (
          <div className="pm-g" key={g.key}>
            <div className="pm-gh">
              <button
                type="button"
                className="pm-tg"
                aria-expanded={expanded}
                aria-label={`${expanded ? 'Collapse' : 'Expand'} ${g.name}`}
                onClick={() => toggle(g.key)}
              >
                <Icon name="chevr" size={14} />
              </button>
              <Checkbox
                label={`${g.name} group`}
                checked={state}
                disabled={!usable.length}
                onChange={() =>
                  set(
                    usable.map((i) => i.key),
                    state !== true,
                  )
                }
              />
              {g.name}
              <span className="c">
                {on} of {g.items.length}
              </span>
            </div>
            {expanded
              ? g.items.map((i) => (
                  <div className="pm-r" key={i.key}>
                    <Checkbox
                      label={i.key}
                      checked={value.has(i.key)}
                      disabled={i.disabled}
                      onChange={(c) => set([i.key], c)}
                    />
                    <code>{i.key}</code>
                    <span>
                      {i.danger ? (
                        <span className="pm-bad">
                          <Icon name="trash" size={14} label="Dangerous" />
                        </span>
                      ) : null}{' '}
                      {i.description}
                      {i.disabled ? ' · you don’t have this one' : ''}
                    </span>
                  </div>
                ))
              : null}
          </div>
        );
      })}
      {!shown.length ? <div className="erow">No permission matches “{q}”.</div> : null}
    </div>
  );
}
