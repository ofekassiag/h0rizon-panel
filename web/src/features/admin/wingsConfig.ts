// Wings' config.yml as the panel sees it, for Admin › Node › Configuration.
// [Verified: calagopus-panel 1.2.9 routes/api/admin/nodes/_node_/config.rs, api-clients/wings-api/src/extra.rs,
// calagopus-wings application/src/routes/api/update.rs]
//  - GET /api/admin/nodes/{node}/config → {config, locked_paths}: Wings' live config, read from the node.
//  - PATCH /api/admin/nodes/{node}/config takes a JSON merge patch (RFC 7386): Wings merges it into its config,
//    drops `locked_paths` (FORBIDDEN_CONFIG_PATHS) and answers {applied} (false when the node ignores panel updates).
// What the browser keeps: secrets (SECRET_CONFIG_PATHS below) are blanked the moment the config arrives, so the
// token and passwords are never rendered or held in state, and locked paths are taken out of the editable text.
// Saving sends only what changed, so a blanked secret left alone is never sent back.

export type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
type Obj = { [k: string]: Json };

/** Mirrors wings-api SECRET_CONFIG_PATHS (`*` matches every key of a map). */
export const SECRET_PATHS = [
  'token',
  'token_id',
  'remote_headers.*',
  'docker.registries.*.password',
  'docker.log_config.config.*',
  'system.backups.restic.environment.*',
];

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

function walk(v: Json, parts: string[], at: (o: Obj, key: string) => void) {
  if (!isObj(v) || !parts.length) return;
  const [head, ...rest] = parts as [string, ...string[]];
  const keys = head === '*' ? Object.keys(v) : head in v ? [head] : [];
  for (const k of keys) {
    if (!rest.length) at(v, k);
    else walk(v[k] as Json, rest, at);
  }
}

const clone = <T extends Json>(v: T): T => structuredClone(v);

/** Replaces every non-null secret with "" (as Calagopus' censor does). Returns a copy. */
export function blankSecrets(config: Json, paths = SECRET_PATHS): Json {
  const out = clone(config);
  for (const p of paths)
    walk(out, p.split('.'), (o, k) => {
      if (o[k] !== null && o[k] !== undefined) o[k] = '';
    });
  return out;
}

/** Takes locked paths out, as the backend's strip_config_paths: a non-object parent goes as a whole. */
export function stripLocked(config: Json, locked: string[]): Json {
  const out = clone(config);
  for (const p of locked) {
    let cur: Json = out;
    const parts = p.split('.');
    for (let i = 0; i < parts.length; i++) {
      if (!isObj(cur)) break;
      const k = parts[i] as string;
      if (i === parts.length - 1 || (k in cur && !isObj(cur[k] as Json))) {
        delete cur[k];
        break;
      }
      cur = cur[k] as Json;
    }
  }
  return out;
}

export function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((x, i) => deepEqual(x, b[i]));
  if (isObj(a) && isObj(b)) {
    const ka = Object.keys(a);
    return ka.length === Object.keys(b).length && ka.every((k) => k in b && deepEqual(a[k], b[k]));
  }
  return false;
}

/** The JSON merge patch that turns `before` into `after`: removed keys become null, arrays are replaced whole. */
export function mergeDiff(before: Obj, after: Obj): Obj {
  const out: Obj = {};
  for (const k of Object.keys(before)) if (!(k in after)) out[k] = null;
  for (const [k, v] of Object.entries(after)) {
    const was = before[k];
    if (!(k in before)) out[k] = v;
    else if (isObj(was) && isObj(v)) {
      const d = mergeDiff(was, v);
      if (Object.keys(d).length) out[k] = d;
    } else if (!deepEqual(was, v)) out[k] = v;
  }
  return out;
}

/** Dotted paths a patch touches, for the summary ("3 settings change: api.upload_limit, …"). */
export function patchPaths(patch: Obj, prefix = ''): string[] {
  return Object.entries(patch).flatMap(([k, v]) =>
    isObj(v) && Object.keys(v).length ? patchPaths(v, `${prefix}${k}.`) : [`${prefix}${k}`],
  );
}

export const asObj = (v: unknown): Obj | null => (isObj(v) ? (v as Obj) : null);
