import { Icon } from '@/components/ui/Icon';
import type { PresetDiff } from '@/lib/marketPresets';

const ACTION_LABEL: Record<string, string> = {
  add: 'Added',
  update: 'Updated',
  keep: 'Kept',
  conflict: 'Conflict',
  remove: 'Removed',
  replace: 'Replaced',
  merge: 'Merged',
};

/**
 * What a preset changes on an instance (MARKETPLACE_PLAN.md §8.4 step 2): software, each component, each file (with
 * "you edited this" for files changed since a previous preset wrote them), properties, the world, and what is kept.
 */
export function PresetDiffView({ diff }: { diff: PresetDiff }) {
  const changes = diff.components.filter((c) => c.action !== 'keep');
  const kept = diff.components.filter((c) => c.action === 'keep');
  return (
    <div className="mk-diff">
      <section aria-label="Software">
        <h4>Software</h4>
        <p className={diff.software.compatible ? undefined : 'bad'}>
          {diff.software.from && diff.software.from !== diff.software.to
            ? `${diff.software.from} → ${diff.software.to}`
            : `${diff.software.to} (unchanged)`}
          {diff.software.reason ? ` · ${diff.software.reason}` : ''}
        </p>
      </section>
      {changes.length ? (
        <section aria-label="Plugins and mods">
          <h4>Plugins and mods</h4>
          <ul className="mk-plan-list">
            {changes.map((c) => (
              <li
                key={c.id}
                className={c.action === 'conflict' || c.action === 'remove' ? 'mk-op-dng' : undefined}
              >
                <b>{ACTION_LABEL[c.action]}</b> {c.title}
                {c.from || c.to ? ` (${[c.from, c.to].filter(Boolean).join(' → ')})` : ''}
                {c.required ? '' : ' · optional'}
                {c.reason ? ` · ${c.reason}` : ''}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {diff.files.length ? (
        <section aria-label="Files">
          <h4>Files</h4>
          <ul className="mk-plan-list">
            {diff.files.map((f) => (
              <li key={f.path} className={f.action === 'replace' ? 'mk-op-dng' : undefined}>
                <b>{ACTION_LABEL[f.action]}</b> <span className="mono">{f.path}</span>
                {f.user_edited ? (
                  <>
                    {' '}
                    <Icon name="edit" size={14} /> you changed this file; it is{' '}
                    {f.action === 'merge' ? 'merged' : 'kept unless you tick replace'}
                  </>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {diff.properties.length ? (
        <section aria-label="Settings">
          <h4>server.properties</h4>
          <ul className="mk-plan-list">
            {diff.properties.map((p) => (
              <li key={p.key}>
                <span className="mono">{p.key}</span>: {p.from ?? '(unset)'} → <b>{p.to}</b>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section aria-label="World">
        <h4>World</h4>
        <p className={diff.world.action === 'replace' ? 'mk-op-dng' : undefined}>
          {diff.world.action === 'keep'
            ? 'Your world is not touched.'
            : diff.world.action === 'add'
              ? `A new world folder ${diff.world.name ?? ''} is added; your current world stays.`
              : 'Your current world is replaced (a backup is made first).'}
        </p>
      </section>
      {kept.length || diff.kept.length ? (
        <section aria-label="Kept">
          <h4>Kept as they are</h4>
          <p className="cap">{[...diff.kept, ...kept.map((c) => c.title)].join(', ')}</p>
        </section>
      ) : null}
    </div>
  );
}
