// Cloudflare Turnstile in the design system's Captcha slot (`.cft`). Ported from v1 (verified in a real browser with
// Cloudflare's test key). Calagopus checks the token server-side: `captcha` in the body of POST /api/auth/login,
// /auth/register and /auth/password/forgot [Verified: openapi 1.2.9]. Needs challenges.cloudflare.com in the CSP
// script-src and frame-src (already there for v1). Other providers, or a script that can't load, hand off to old.
// Design system Captcha: interaction-only shows the `.cft.inv` line and only grows the 65px `.cft` slot when
// Cloudflare asks for a click; the primary button stays enabled and waits for the token ("Checking…").
import { Icon, Spinner } from '@h0/ds';
import { type ReactNode, useEffect, useRef, useState } from 'react';

const SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

interface TurnstileApi {
  render(el: HTMLElement, opts: Record<string, unknown>): string;
  remove(id: string): void;
}
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let loading: Promise<TurnstileApi> | null = null;
function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!loading)
    loading = new Promise<TurnstileApi>((resolve, reject) => {
      const s = document.createElement('script');
      s.src = SRC;
      s.async = true;
      s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('no turnstile')));
      s.onerror = () => reject(new Error('turnstile script blocked'));
      document.head.appendChild(s);
    }).catch((e) => {
      loading = null; // allow a later retry
      throw e;
    });
  return loading;
}

function Widget(p: {
  siteKey: string;
  generation: number;
  invisible: boolean;
  token: string | null;
  onToken: (t: string | null) => void;
  onUnavailable: () => void;
  onRetry: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [ask, setAsk] = useState(false); // Cloudflare wants a click: show the full slot
  const [failed, setFailed] = useState(false);
  const cb = useRef({ onToken: p.onToken, onUnavailable: p.onUnavailable });
  cb.current = { onToken: p.onToken, onUnavailable: p.onUnavailable };
  const { siteKey, generation, invisible } = p;
  useEffect(() => {
    let id: string | undefined;
    let gone = false;
    cb.current.onToken(null);
    setAsk(false);
    setFailed(false);
    void generation; // a fresh widget per generation: tokens are single-use
    loadTurnstile().then(
      (ts) => {
        if (gone || !box.current) return;
        const theme = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
        id = ts.render(box.current, {
          sitekey: siteKey,
          theme,
          size: 'flexible',
          language: document.documentElement.lang === 'he' ? 'he' : 'auto',
          appearance: invisible ? 'interaction-only' : 'always',
          callback: (t: string) => {
            setFailed(false);
            cb.current.onToken(t);
          },
          'expired-callback': () => cb.current.onToken(null),
          'error-callback': () => {
            setFailed(true);
            cb.current.onToken(null);
          },
          'before-interactive-callback': () => setAsk(true),
          'after-interactive-callback': () => setAsk(false),
        });
      },
      () => {
        if (!gone) cb.current.onUnavailable();
      },
    );
    return () => {
      gone = true;
      if (id) window.turnstile?.remove(id);
    };
  }, [siteKey, generation, invisible]);
  const full = !invisible || ask;
  return (
    <>
      {/* the render target: the 65px slot when the widget shows, an unstyled host while it runs invisibly */}
      <div ref={box} className={full ? 'cft' : undefined} role="group" aria-label="Cloudflare Turnstile" />
      {full ? null : (
        <div className="cft inv" role="status">
          {failed ? (
            <>
              <Icon name="x" size={14} />
              We couldn’t check you’re human.{' '}
              <button type="button" className="lnk" onClick={p.onRetry}>
                Try again
              </button>
            </>
          ) : p.token ? (
            <>
              <Icon name="check" size={14} />
              You’re verified
            </>
          ) : (
            <>
              <Spinner size={12} />
              Checking you’re human…
            </>
          )}
          <span className="ltr" style={{ marginInlineStart: 'auto' }}>
            Cloudflare
          </span>
        </div>
      )}
    </>
  );
}

export type CaptchaProvider = { type: string; site_key?: string } | null | undefined;

export interface CaptchaField {
  needed: boolean;
  /** configured, but not one we render or its script couldn't load: use the classic panel */
  unavailable: boolean;
  token: string | null;
  reset: () => void;
  /** Resolves with the token once Turnstile has one (null after `ms`): the submit button waits instead of failing. */
  waitToken: (ms?: number) => Promise<string | null>;
  widget: ReactNode;
}

/** `invisible`: interaction-only (sign in); sign-up always shows the widget (design system Captcha). */
export function useCaptchaField(provider: CaptchaProvider, invisible = false): CaptchaField {
  const [token, setToken] = useState<string | null>(null);
  const [generation, setGeneration] = useState(0);
  const [down, setDown] = useState(false);
  const tokenRef = useRef<string | null>(null);
  const waiters = useRef<((t: string) => void)[]>([]);
  const onToken = (t: string | null) => {
    tokenRef.current = t;
    setToken(t);
    if (t) for (const w of waiters.current.splice(0)) w(t);
  };
  const type = provider?.type ?? 'none';
  const siteKey = type === 'turnstile' && provider?.site_key ? provider.site_key : null;
  const needed = type !== 'none';
  return {
    needed,
    unavailable: needed && (!siteKey || down),
    token,
    reset: () => setGeneration((g) => g + 1),
    waitToken: (ms = 15_000) =>
      tokenRef.current
        ? Promise.resolve(tokenRef.current)
        : new Promise((resolve) => {
            const done = (t: string | null) => {
              clearTimeout(timer);
              resolve(t);
            };
            const timer = setTimeout(() => {
              waiters.current = waiters.current.filter((w) => w !== done);
              done(null);
            }, ms);
            waiters.current.push(done);
          }),
    widget:
      siteKey && !down ? (
        <Widget
          siteKey={siteKey}
          generation={generation}
          invisible={invisible}
          token={token}
          onToken={onToken}
          onUnavailable={() => setDown(true)}
          onRetry={() => setGeneration((g) => g + 1)}
        />
      ) : null,
  };
}
