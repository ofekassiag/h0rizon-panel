import { useMemo, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { Select } from '@/components/ui/Select';
import {
  type CaseMode,
  DEFAULT_RULES,
  previewRenames,
  type RenameRules,
  type Scope,
  STATUS_TEXT,
} from './massRename';

/** Batch rename panel with a live preview. Only rows marked "Will rename" are sent. */
export function MassRename({
  entries,
  existing,
  busy,
  onApply,
  onClose,
}: {
  entries: { name: string; directory: boolean }[];
  existing: Set<string>;
  busy: boolean;
  onApply: (pairs: { from: string; to: string }[]) => void | Promise<void>;
  onClose: () => void;
}) {
  const [r, setR] = useState<RenameRules>(DEFAULT_RULES);
  const set = <K extends keyof RenameRules>(k: K, v: RenameRules[K]) => setR((x) => ({ ...x, [k]: v }));
  const rows = useMemo(() => previewRenames(entries, r, existing), [entries, r, existing]);
  const ready = rows.filter((x) => x.ok);
  const blocked = rows.filter((x) => !x.ok && x.status !== 'unchanged').length;
  const toggle = (label: string, on: boolean, f: () => void) => (
    <button type="button" role="checkbox" aria-checked={on} className="swb" onClick={f}>
      <span className={on ? 'cb on' : 'cb'} /> {label}
    </button>
  );
  return (
    <section className="card" aria-label="Rename several items" style={{ marginBottom: 12 }}>
      <div className="hdr" style={{ margin: 0 }}>
        <h3 className="grow" style={{ margin: 0 }}>
          Rename {entries.length} items
        </h3>
        <button type="button" className="ib" aria-label="Close rename" onClick={onClose}>
          <Icon name="x" size={14} />
        </button>
      </div>
      <div className="mrn">
        <div className="f">
          <label htmlFor="mr-find">Find</label>
          <input id="mr-find" className="mono" value={r.find} onChange={(e) => set('find', e.target.value)} />
        </div>
        <div className="f">
          <label htmlFor="mr-rep">Replace with</label>
          <input
            id="mr-rep"
            className="mono"
            value={r.replace}
            onChange={(e) => set('replace', e.target.value)}
          />
        </div>
        <div className="f">
          <label htmlFor="mr-scope">Apply to</label>
          <Select
            id="mr-scope"
            value={r.scope}
            onChange={(v) => set('scope', v as Scope)}
            options={[
              { value: 'name', label: 'Name (keep extension)' },
              { value: 'extension', label: 'Extension only' },
              { value: 'full', label: 'Whole name' },
            ]}
          />
        </div>
        <div className="hdr" style={{ gridColumn: '1 / -1', margin: 0, flexWrap: 'wrap' }}>
          {toggle('Regular expression', r.regex, () => set('regex', !r.regex))}
          {toggle('Match case', r.caseSensitive, () => set('caseSensitive', !r.caseSensitive))}
          {toggle('Every match', r.all, () => set('all', !r.all))}
        </div>
        <div className="f">
          <label htmlFor="mr-pre">Add before</label>
          <input
            id="mr-pre"
            className="mono"
            value={r.prefix}
            onChange={(e) => set('prefix', e.target.value)}
          />
        </div>
        <div className="f">
          <label htmlFor="mr-suf">Add after</label>
          <input
            id="mr-suf"
            className="mono"
            value={r.suffix}
            onChange={(e) => set('suffix', e.target.value)}
          />
        </div>
        <div className="f">
          <label htmlFor="mr-case">Letter case</label>
          <Select
            id="mr-case"
            value={r.caseMode}
            onChange={(v) => set('caseMode', v as CaseMode)}
            options={[
              { value: 'none', label: 'Keep' },
              { value: 'lower', label: 'lowercase' },
              { value: 'upper', label: 'UPPERCASE' },
              { value: 'title', label: 'Title Case' },
              { value: 'capitalize', label: 'Capitalize first' },
            ]}
          />
        </div>
        <div className="hdr" style={{ gridColumn: '1 / -1', margin: 0, flexWrap: 'wrap' }}>
          {toggle('Numbering: replace {n}', r.numbering.on, () =>
            set('numbering', { ...r.numbering, on: !r.numbering.on }),
          )}
          {r.numbering.on
            ? (
                [
                  ['start', 'Start'],
                  ['step', 'Step'],
                  ['pad', 'Digits'],
                ] as const
              ).map(([k, label]) => (
                <label key={k} className="spill" style={{ width: 110 }}>
                  <small className="mute">{label}</small>
                  <input
                    aria-label={`Numbering ${label.toLowerCase()}`}
                    inputMode="numeric"
                    value={String(r.numbering[k])}
                    onChange={(e) => {
                      const n = Number.parseInt(e.target.value, 10);
                      set('numbering', {
                        ...r.numbering,
                        [k]: Number.isFinite(n)
                          ? Math.min(k === 'pad' ? 10 : 1e6, Math.max(k === 'pad' ? 1 : -1e6, n))
                          : 0,
                      });
                    }}
                  />
                </label>
              ))
            : null}
        </div>
      </div>
      <div className="lst" style={{ marginTop: 10, maxHeight: 320, overflow: 'auto' }}>
        {rows.map((x) => (
          <div key={x.name} className="lr">
            <span className="mono grow" style={{ minWidth: 0, wordBreak: 'break-all' }}>
              {x.name}
              {x.status !== 'unchanged' ? (
                <>
                  {' '}
                  <span aria-hidden>→</span> <b>{x.to}</b>
                </>
              ) : null}
            </span>
            <small
              className={x.ok ? 'mute' : x.status === 'unchanged' ? 'mute' : undefined}
              style={x.ok || x.status === 'unchanged' ? undefined : { color: 'var(--bad)' }}
            >
              {STATUS_TEXT[x.status]}
            </small>
          </div>
        ))}
      </div>
      <div className="hdr" style={{ marginBottom: 0 }}>
        <small className="mute grow">
          {ready.length} to rename{blocked ? ` · ${blocked} blocked (nothing is overwritten)` : ''}
        </small>
        <button type="button" className="pbtn ol" onClick={() => setR(DEFAULT_RULES)}>
          Reset
        </button>
        <button
          type="button"
          className="pbtn wh"
          disabled={!ready.length || busy}
          onClick={() => onApply(ready.map((x) => ({ from: x.name, to: x.to })))}
        >
          Rename {ready.length || ''}
        </button>
      </div>
    </section>
  );
}
