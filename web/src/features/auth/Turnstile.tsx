// Cloudflare Turnstile in the design system's Captcha slot (`.cft`). Ported from v1 (verified in a real browser with
// Cloudflare's test key). Calagopus checks the token server-side: `captcha` in the body of POST /api/auth/login,
// /auth/register and /auth/password/forgot [Verified: openapi 1.2.9]. Needs challenges.cloudflare.com in the CSP
// script-src and frame-src (already there for v1). Other providers, or a script that can't load, hand off to old.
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
  onToken: (t: string | null) => void;
  onUnavailable: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const cb = useRef({ onToken: p.onToken, onUnavailable: p.onUnavailable });
  cb.current = { onToken: p.onToken, onUnavailable: p.onUnavailable };
  const { siteKey, generation, invisible } = p;
  useEffect(() => {
    let id: string | undefined;
    let gone = false;
    cb.current.onToken(null);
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
          callback: (t: string) => cb.current.onToken(t),
          'expired-callback': () => cb.current.onToken(null),
          'error-callback': () => cb.current.onToken(null),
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
  return <div ref={box} className="cft" role="group" aria-label="Cloudflare Turnstile" />;
}

export type CaptchaProvider = { type: string; site_key?: string } | null | undefined;

export interface CaptchaField {
  needed: boolean;
  /** configured, but not one we render or its script couldn't load: use the classic panel */
  unavailable: boolean;
  token: string | null;
  reset: () => void;
  widget: ReactNode;
}

/** `invisible`: interaction-only (sign in); sign-up always shows the widget (design system Captcha). */
export function useCaptchaField(provider: CaptchaProvider, invisible = false): CaptchaField {
  const [token, setToken] = useState<string | null>(null);
  const [generation, setGeneration] = useState(0);
  const [down, setDown] = useState(false);
  const type = provider?.type ?? 'none';
  const siteKey = type === 'turnstile' && provider?.site_key ? provider.site_key : null;
  const needed = type !== 'none';
  return {
    needed,
    unavailable: needed && (!siteKey || down),
    token,
    reset: () => setGeneration((g) => g + 1),
    widget:
      siteKey && !down ? (
        <Widget
          siteKey={siteKey}
          generation={generation}
          invisible={invisible}
          onToken={setToken}
          onUnavailable={() => setDown(true)}
        />
      ) : null,
  };
}
