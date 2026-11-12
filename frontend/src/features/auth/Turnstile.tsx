import { type ReactNode, useEffect, useRef, useState } from 'react';

/**
 * Cloudflare Turnstile for the sign-in, sign-up and forgot-password forms. Calagopus verifies the token
 * server-side: `captcha` in the body of `POST /api/auth/login`, `/auth/register` and `/auth/password/forgot`
 * [Verified: live openapi, release-1.2.9]; the public settings carry only `captcha_provider.site_key`.
 * Other providers (reCAPTCHA, hCaptcha, Friendly Captcha, Cap) are not rendered here: the login page then
 * sends people to the classic panel, as before.
 *
 * Needs `https://challenges.cloudflare.com` in the panel CSP `script-src` and `frame-src`. If the script
 * can't load (CSP, network, ad blocker), `unavailable` turns true and the forms fall back the same way.
 */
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
export function loadTurnstile(): Promise<TurnstileApi> {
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
      loading = null; // allow a later retry (e.g. after the network comes back)
      throw e;
    });
  return loading;
}

function Turnstile({
  siteKey,
  generation,
  onToken,
  onUnavailable,
}: {
  siteKey: string;
  generation: number;
  onToken: (t: string | null) => void;
  onUnavailable: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const cb = useRef({ onToken, onUnavailable });
  cb.current = { onToken, onUnavailable };
  useEffect(() => {
    let id: string | undefined;
    let gone = false;
    cb.current.onToken(null);
    // `generation` re-renders a fresh widget: tokens are single-use, so every failed submit needs a new one
    void generation;
    loadTurnstile().then(
      (ts) => {
        if (gone || !box.current) return;
        id = ts.render(box.current, {
          sitekey: siteKey,
          theme: document.documentElement.dataset.theme === 'light' ? 'light' : 'dark',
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
  }, [siteKey, generation]);
  return <div ref={box} className="captcha" />;
}

export type CaptchaProvider = { type: string; site_key?: string } | null | undefined;

export interface CaptchaField {
  /** a captcha is configured and rendered here */
  needed: boolean;
  /** configured, but not one we render, or its script couldn't load: use the classic panel */
  unavailable: boolean;
  token: string | null;
  /** new widget (after a failed submit) */
  reset: () => void;
  widget: ReactNode;
}

export function useCaptchaField(provider: CaptchaProvider): CaptchaField {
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
        <Turnstile
          siteKey={siteKey}
          generation={generation}
          onToken={setToken}
          onUnavailable={() => setDown(true)}
        />
      ) : null,
  };
}

export const CAPTCHA_FIRST = 'Complete the "verify you are human" check first.';
