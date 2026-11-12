/**
 * Unsaved editor drafts, so a reload, crash or closed tab doesn't lose edits (stock lib/files/fileDrafts.ts
 * keeps them in localStorage for 3 days; so do we). File contents can be sensitive, so drafts are capped,
 * expire after DRAFT_TTL_MS, and are all removed on sign-out (`clearDrafts` in features/auth/session.ts).
 * `base` is a hash of the file as loaded, to tell whether the file changed on the server since.
 */
export type Draft = { content: string; base: string; at: number };

const PREFIX = 'h0:draft:';
export const DRAFT_TTL_MS = 3 * 24 * 3600_000;
/** Larger drafts aren't stored (localStorage is ~5 MB per origin). */
export const DRAFT_MAX_CHARS = 1024 * 1024;

const key = (server: string, path: string) => `${PREFIX}${server}:${path}`;
const store = () => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

/** Short, stable, non-cryptographic hash (FNV-1a) — only used to detect a changed file. */
export function hashText(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${(h >>> 0).toString(16)}:${s.length}`;
}

export function readDraft(server: string, path: string, now = Date.now()): Draft | null {
  const ls = store();
  try {
    const raw = ls?.getItem(key(server, path));
    if (!raw) return null;
    const d = JSON.parse(raw) as Draft;
    if (typeof d?.content !== 'string' || typeof d.at !== 'number' || now - d.at > DRAFT_TTL_MS) {
      ls?.removeItem(key(server, path));
      return null;
    }
    return d;
  } catch {
    return null;
  }
}

/** Set while signing out: an unmounting editor must not write file contents back after `clearDrafts`. */
let blocked = false;
const OWNER = 'h0:draft-owner';

/**
 * Called when the account loads: drafts belong to one account. If a different account signs in on this
 * browser (or the previous one's session simply expired), the old drafts are deleted, not offered.
 * Also lifts the sign-out block.
 */
export function claimDrafts(userUuid: string) {
  blocked = false;
  const ls = store();
  try {
    if (ls?.getItem(OWNER) !== userUuid) {
      clearDrafts();
      ls?.setItem(OWNER, userUuid);
    }
  } catch {
    /* storage unavailable: nothing stored either */
  }
}

/** Sign-out: stop all draft writes and delete every draft. */
export function endDrafts() {
  blocked = true;
  clearDrafts();
}

/** Stores the draft; returns false when it's too big or storage refused it. */
export function writeDraft(server: string, path: string, content: string, base: string): boolean {
  const ls = store();
  if (blocked) return false;
  if (!ls || content.length > DRAFT_MAX_CHARS) {
    removeDraft(server, path);
    return false;
  }
  try {
    ls.setItem(key(server, path), JSON.stringify({ content, base, at: Date.now() } satisfies Draft));
    return true;
  } catch {
    removeDraft(server, path); // never leave an older version of these edits behind (quota full)
    return false;
  }
}

export function removeDraft(server: string, path: string) {
  try {
    store()?.removeItem(key(server, path));
  } catch {
    /* ignore */
  }
}

function eachKey(fn: (k: string, ls: Storage) => void) {
  const ls = store();
  if (!ls) return;
  try {
    for (let i = ls.length - 1; i >= 0; i--) {
      const k = ls.key(i);
      if (k?.startsWith(PREFIX)) fn(k, ls);
    }
  } catch {
    /* ignore */
  }
}

/** Drops expired drafts (call on editor open). */
export function purgeDrafts(now = Date.now()) {
  eachKey((k, ls) => {
    try {
      const d = JSON.parse(ls.getItem(k) ?? 'null') as Draft | null;
      if (!d || now - d.at > DRAFT_TTL_MS) ls.removeItem(k);
    } catch {
      ls.removeItem(k);
    }
  });
}

/** Removes every draft (not the owner marker). */
export function clearDrafts() {
  eachKey((k, ls) => ls.removeItem(k));
}

/** Names in `dir` (directly, not nested) that have an unexpired draft — one storage scan per call. */
export function draftNames(server: string, dir: string, now = Date.now()): Set<string> {
  const base = `${PREFIX}${server}:${dir === '/' ? '' : dir}/`;
  const out = new Set<string>();
  eachKey((k, ls) => {
    if (!k.startsWith(base)) return;
    const name = k.slice(base.length);
    if (!name || name.includes('/')) return;
    try {
      const d = JSON.parse(ls.getItem(k) ?? 'null') as Draft | null;
      if (d && now - d.at <= DRAFT_TTL_MS) out.add(name);
    } catch {
      /* ignore */
    }
  });
  return out;
}
