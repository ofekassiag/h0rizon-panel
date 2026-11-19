// Marketplace activity in plain words (Home › Recent activity, design system HomeOverview: "Alex installed Warp
// Master 2.4.1"). Contract agreed with the extension work (brief F, 2026-11-18) [Proposed]: server events
// `h0rizon:market.install|update|remove` with data `{title, version, kind, action}`. The engine's existing
// `h0rizon:market.job.*` events (`job`, `kind` only) are read too, as a fallback. `title` wins over `name`. Anything
// without an item name returns null, so the caller keeps its generic label.

const VERBS: Record<string, string> = {
  install: 'installed',
  add: 'installed',
  update: 'updated',
  upgrade: 'updated',
  remove: 'removed',
  uninstall: 'removed',
  delete: 'removed',
  rollback: 'rolled back',
  enable: 'turned on',
  disable: 'turned off',
  preset: 'applied',
  modpack: 'set up',
};

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);

/** True for marketplace events (`h0rizon:market.install`, `server:h0rizon.market.job.create`, …). */
export function isMarketEvent(event: string): boolean {
  return /(^|[:.])h0rizon[:.]market\./.test(event) || /(^|:)market\./.test(event);
}

/** "Alex installed Warp Master 2.4.1", or null when the event isn't a marketplace one or names no item. */
export function marketSentence(event: string, data: unknown, actor?: string | null): string | null {
  if (!isMarketEvent(event) || !data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  const item = d.item && typeof d.item === 'object' ? (d.item as Record<string, unknown>) : {};
  const name = str(d.title) ?? str(d.name) ?? str(item.title) ?? str(item.name) ?? str(d.project);
  if (!name) return null;
  const last = event.split('.').pop() ?? '';
  // job.create says what the job does in `action` or `kind`
  const how =
    (last === 'create' ? (str(d.action) ?? str(d.kind)) : (str(d.action) ?? last))?.toLowerCase() ?? '';
  const verb = VERBS[how] ?? (how.endsWith('e') ? `${how}d` : how ? `${how}ed` : 'changed');
  const version = str(d.version) ?? str(item.version) ?? str(d.to);
  const from = str(d.from);
  const what = version ? `${name} ${from && verb === 'updated' ? `${from} → ` : ''}${version}` : name;
  return `${actor?.trim() || 'Someone'} ${verb} ${what}`;
}
