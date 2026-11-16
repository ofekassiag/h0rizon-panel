// "Remember me" on sign-in (design system LoginPage). Calagopus gives every session the same lifetime
// (app.session_duration_seconds [Verified: settings/app.rs]) and its cookie is HttpOnly, so "don't remember" is done
// here: a session cookie of our own (no expiry, gone when the browser closes) marks this browser session; on the
// next visit without it, the app signs out. Checked = the panel's normal session length.
const PREF = 'h0.remember';
const MARK = 'h0_live';

export function rememberChoice(): boolean {
  try {
    return localStorage.getItem(PREF) !== '0';
  } catch {
    return true;
  }
}

/** Called after a successful sign-in. */
export function markSignIn(remember: boolean): void {
  try {
    localStorage.setItem(PREF, remember ? '1' : '0');
  } catch {
    /* storage blocked: behaves as "remember" */
  }
  // biome-ignore lint/suspicious/noDocumentCookie: a session cookie (no expiry) is the only browser-session marker shared by every tab
  document.cookie = `${MARK}=1; path=/; SameSite=Lax; Secure`;
}

/** True when the user chose not to be remembered and this is a new browser session. */
export function sessionShouldEnd(): boolean {
  if (rememberChoice()) return false;
  return !document.cookie.split('; ').some((c) => c === `${MARK}=1`);
}

/** After signing out on purpose, forget the choice. */
export function clearRemember(): void {
  try {
    localStorage.removeItem(PREF);
  } catch {
    /* ignore */
  }
}
