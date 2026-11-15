/**
 * Where to go after sign-in: a same-origin path only. Parsed with URL (not prefix checks) because `/\evil.com` and
 * `/\t/evil.com` resolve to another origin (v1 PITFALLS "Post-login next").
 */
export function safeNext(next: string | null, origin = window.location.origin): string {
  const bad = (c: string) => c === '\\' || c.charCodeAt(0) < 0x20 || c.charCodeAt(0) === 0x7f;
  if (!next?.startsWith('/') || [...next].some(bad)) return '/';
  try {
    const u = new URL(next, origin);
    return u.origin === origin ? u.pathname + u.search + u.hash : '/';
  } catch {
    return '/';
  }
}

export const USERNAME_RE = /^[a-zA-Z0-9_]{3,15}$/;
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Register form rules (Calagopus register.rs garde rules, release-1.2.9). */
export function validateRegister(f: { username: string; email: string; password: string }) {
  if (!USERNAME_RE.test(f.username)) return 'Use 3–15 letters, numbers or _.';
  if (!EMAIL_RE.test(f.email.trim())) return 'Enter a valid email address.';
  if (f.password.length < 8) return 'Use at least 8 characters.';
  if (f.password.length > 512) return 'Use at most 512 characters.';
  return null;
}

/** Which second factor to show first. Calagopus accepts totp and email at the checkpoint (security keys don't). */
export type Factor = 'totp' | 'email' | 'recovery';
export const firstFactor = (methods: string[]): Factor =>
  methods.includes('totp') ? 'totp' : methods.includes('email') ? 'email' : 'recovery';
