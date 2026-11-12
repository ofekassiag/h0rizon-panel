import { validateName } from '@/lib/paths';

/**
 * Batch rename rules, matching the stock MassRenameModal (lib/files/massRename.ts @550027d): find/replace
 * (plain or regex, first or all, case-sensitive or not) on the name, extension or whole name; prefix/suffix;
 * `{n}` numbering; case change. Targets that clash with each other or with an existing name are blocked,
 * never overwritten.
 */
export type Scope = 'name' | 'extension' | 'full';
export type CaseMode = 'none' | 'lower' | 'upper' | 'title' | 'capitalize';
export type RowStatus = 'unchanged' | 'renamed' | 'invalid' | 'badRegex' | 'conflict' | 'duplicate';

export interface RenameRules {
  find: string;
  replace: string;
  regex: boolean;
  caseSensitive: boolean;
  all: boolean;
  scope: Scope;
  prefix: string;
  suffix: string;
  caseMode: CaseMode;
  numbering: { on: boolean; start: number; step: number; pad: number };
}

export const DEFAULT_RULES: RenameRules = {
  find: '',
  replace: '',
  regex: false,
  caseSensitive: false,
  all: true,
  scope: 'name',
  prefix: '',
  suffix: '',
  caseMode: 'none',
  numbering: { on: false, start: 1, step: 1, pad: 1 },
};

export interface PreviewRow {
  name: string;
  to: string;
  status: RowStatus;
  ok: boolean;
}

const escapeRe = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function split(name: string, dir: boolean) {
  const dot = name.lastIndexOf('.');
  return dir || dot <= 0 ? { base: name, ext: '' } : { base: name.slice(0, dot), ext: name.slice(dot + 1) };
}

function recase(v: string, m: CaseMode) {
  if (m === 'lower') return v.toLowerCase();
  if (m === 'upper') return v.toUpperCase();
  if (m === 'capitalize') return v.charAt(0).toUpperCase() + v.slice(1).toLowerCase();
  if (m === 'title')
    return v.replace(/[^\s\-_]+/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
  return v;
}

export function renameOne(name: string, dir: boolean, r: RenameRules, index: number): string | null {
  const { base, ext } = split(name, dir);
  let t = r.scope === 'name' ? base : r.scope === 'extension' ? ext : name;
  if (r.find) {
    let re: RegExp;
    try {
      re = new RegExp(
        r.regex ? r.find : escapeRe(r.find),
        `${r.caseSensitive ? '' : 'i'}${r.all ? 'g' : ''}`,
      );
    } catch {
      return null;
    }
    t = t.replace(re, r.replace);
  }
  t = `${r.prefix}${t}${r.suffix}`;
  if (r.numbering.on) {
    const v = r.numbering.start + index * r.numbering.step;
    const s = `${v < 0 ? '-' : ''}${String(Math.abs(v)).padStart(Math.max(1, r.numbering.pad), '0')}`;
    t = t.split('{n}').join(s);
  }
  t = recase(t, r.caseMode);
  if (r.scope === 'name') return ext ? `${t}.${ext}` : t;
  if (r.scope === 'extension') return t ? `${base}.${t}` : base;
  return t;
}

export function previewRenames(
  entries: { name: string; directory: boolean }[],
  rules: RenameRules,
  existing: Set<string>,
): PreviewRow[] {
  const rows: PreviewRow[] = entries.map((e, i) => {
    const to = renameOne(e.name, e.directory, rules, i);
    if (to === null) return { name: e.name, to: e.name, status: 'badRegex', ok: false };
    if (to === e.name) return { name: e.name, to, status: 'unchanged', ok: false };
    if (validateName(to)) return { name: e.name, to, status: 'invalid', ok: false };
    return { name: e.name, to, status: 'renamed', ok: true };
  });
  const count = new Map<string, number>();
  for (const r of rows) if (r.ok) count.set(r.to, (count.get(r.to) ?? 0) + 1);
  for (const r of rows) {
    if (!r.ok) continue;
    if ((count.get(r.to) ?? 0) > 1) Object.assign(r, { status: 'duplicate', ok: false });
    else if (existing.has(r.to)) Object.assign(r, { status: 'conflict', ok: false });
  }
  return rows;
}

export const STATUS_TEXT: Record<RowStatus, string> = {
  unchanged: 'No change',
  renamed: 'Will rename',
  invalid: 'Invalid name',
  badRegex: 'Invalid pattern',
  conflict: 'Name already exists',
  duplicate: 'Two items would get this name',
};
