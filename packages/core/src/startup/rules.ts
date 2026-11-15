/**
 * Client-side check of egg variable rules (Laravel-style strings, e.g. `required`, `max:20`,
 * `regex:/^…$/`, `in:a,b`). Advisory only: Calagopus validates again on PUT.
 * Unknown rules are ignored so a newer egg never blocks the user in the UI.
 */
export interface RuleInfo {
  required: boolean;
  nullable: boolean;
  numeric: boolean;
  boolean: boolean;
  options: string[] | null;
  max: number | null;
}

const BOOL_VALUES = ['0', '1', 'true', 'false'];

export function ruleInfo(rules: readonly string[]): RuleInfo {
  const info: RuleInfo = {
    required: false,
    nullable: false,
    numeric: false,
    boolean: false,
    options: null,
    max: null,
  };
  for (const r of rules) {
    const [name = '', arg = ''] = splitRule(r);
    if (name === 'required') info.required = true;
    else if (name === 'nullable') info.nullable = true;
    else if (name === 'integer' || name === 'numeric') info.numeric = true;
    else if (name === 'boolean') info.boolean = true;
    else if (name === 'in') info.options = arg.split(',');
    else if (name === 'max') info.max = Number(arg);
  }
  return info;
}

/** Calagopus' rule-validator also accepts these aliases (rule-validator/src/rules/mod.rs @550027d). */
const ALIASES: Record<string, string> = { int: 'integer', num: 'numeric' };
function splitRule(r: string): [string, string] {
  const i = r.indexOf(':');
  const [name, arg] = i === -1 ? [r.trim(), ''] : [r.slice(0, i).trim(), r.slice(i + 1)];
  return [ALIASES[name] ?? name, arg];
}

/** Converts a PHP `/pattern/flags` literal to a JS RegExp (null if unsupported). */
export function phpRegex(lit: string): RegExp | null {
  const m = /^\/(.*)\/([a-z]*)$/s.exec(lit.trim());
  if (!m) return null;
  const src = m[1] ?? '';
  // PHP-only features JS would silently misread: extended mode, \A \z \Z \G anchors, atomic groups,
  // possessive quantifiers. Treat as "can't check here" (the server still validates).
  if ((m[2] ?? '').includes('x') || /\\[AzZG]|\(\?[>|#]|[*+?}]\+/.test(src)) return null;
  const flags = (m[2] ?? '').replace(/[^imsu]/g, '');
  try {
    return new RegExp(src, flags);
  } catch {
    return null;
  }
}

export function validateVariable(rules: readonly string[], value: string): string | null {
  const info = ruleInfo(rules);
  if (value === '') return info.required && !info.nullable ? 'This value is required.' : null;
  for (const r of rules) {
    const [name, arg] = splitRule(r);
    const n = Number(arg);
    switch (name) {
      case 'integer':
        if (!/^-?\d+$/.test(value)) return 'Must be a whole number.';
        break;
      case 'numeric':
        if (value.trim() === '' || Number.isNaN(Number(value))) return 'Must be a number.';
        break;
      case 'boolean':
        if (!BOOL_VALUES.includes(value)) return 'Must be true/false (or 1/0).';
        break;
      case 'max':
        if (info.numeric ? Number(value) > n : value.length > n)
          return info.numeric ? `Must be at most ${n}.` : `At most ${n} characters.`;
        break;
      case 'min':
        if (info.numeric ? Number(value) < n : value.length < n)
          return info.numeric ? `Must be at least ${n}.` : `At least ${n} characters.`;
        break;
      case 'between': {
        const [lo, hi] = arg.split(',').map(Number);
        const v = info.numeric ? Number(value) : value.length;
        if (lo !== undefined && hi !== undefined && (v < lo || v > hi))
          return info.numeric ? `Must be between ${lo} and ${hi}.` : `${lo}–${hi} characters.`;
        break;
      }
      case 'in':
        if (!arg.split(',').includes(value)) return `Must be one of: ${arg.split(',').join(', ')}.`;
        break;
      case 'alpha_num':
        if (!/^[A-Za-z0-9]+$/.test(value)) return 'Letters and numbers only.';
        break;
      case 'alpha_dash':
        if (!/^[A-Za-z0-9_-]+$/.test(value)) return 'Letters, numbers, dashes and underscores only.';
        break;
      case 'url':
        try {
          new URL(value);
        } catch {
          return 'Must be a valid URL.';
        }
        break;
      case 'regex': {
        const re = phpRegex(arg);
        if (re && !re.test(value)) return "Value doesn't match the required format.";
        break;
      }
    }
  }
  return null;
}

/** Startup command preview with `{{VAR}}` placeholders filled (secrets masked). */
export function renderStartup(
  command: string,
  vars: readonly { env_variable: string; value: string; is_secret: boolean }[],
  extra: Record<string, string> = {},
): string {
  const map = new Map<string, string>(Object.entries(extra));
  for (const v of vars) map.set(v.env_variable, v.is_secret ? '••••' : v.value);
  return command.replace(/\{\{\s*([A-Za-z0-9_.]+)\s*\}\}/g, (all, k: string) => {
    const key = k.replace(/^(env|server\.build\.env)\./, '');
    return map.get(key) ?? all;
  });
}
