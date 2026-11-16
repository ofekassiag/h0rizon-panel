// Browser storage, in one place (DESKTOP_AND_NODES §2 rule 4). Keys are `h0:`/`h0.`-prefixed by the callers' naming
// rule; every call survives a throwing or missing localStorage (private windows, blocked site data, tests, Tauri
// before the webview is ready) and then behaves as if nothing were stored.
function ls(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export const storage = {
  get(key: string): string | null {
    try {
      return ls()?.getItem(key) ?? null;
    } catch {
      return null;
    }
  },
  set(key: string, value: string): void {
    try {
      ls()?.setItem(key, value);
    } catch {
      /* quota or blocked: best effort */
    }
  },
  remove(key: string): void {
    try {
      ls()?.removeItem(key);
    } catch {
      /* ignore */
    }
  },
  /** A stored value from an allowed list, else the fallback. */
  pick<T extends string>(key: string, ok: readonly T[], fallback: T): T {
    const v = storage.get(key) as T | null;
    return v !== null && ok.includes(v) ? v : fallback;
  },
  /** Parsed JSON, or the fallback when missing or malformed. */
  json<T>(key: string, fallback: T): T {
    const v = storage.get(key);
    if (v === null) return fallback;
    try {
      return JSON.parse(v) as T;
    } catch {
      return fallback;
    }
  },
  setJson(key: string, value: unknown): void {
    storage.set(key, JSON.stringify(value));
  },
};
