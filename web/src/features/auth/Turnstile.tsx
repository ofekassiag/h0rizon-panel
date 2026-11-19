// Cloudflare Turnstile in the design system's Captcha slot (`.cft`). Ported from v1 (verified in a real browser with
// Cloudflare's test key). Calagopus checks the token server-side: `captcha` in the body of POST /api/auth/login,
// /auth/register, /auth/password/forgot and POST servers/{server}/subusers [Verified: openapi 1.2.9]. Needs
// challenges.cloudflare.com in the CSP script-src and frame-src. useCaptchaField below also serves the other
// Calagopus providers (captchaWidgets.tsx); a script that can't load shows "try again" in the slot.
// Design system Captcha (LoginPage preview): the 65px `.cft` slot with the drawn states (Verifying…, Success!, Failed)
// while Turnstile runs interaction-only; Cloudflare's own widget fills the slot only when it asks for a click (and
// always on sign-up). The primary button stays enabled and waits for the token ("Checking…").
import { Icon, Spinner } from '@h0/ds';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import {
  CaptchaBlocked,
  type Provider,
  ProviderWidget,
  RecaptchaV3,
  recaptchaV3Token,
} from './captchaWidgets';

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
  const shown = !invisible || ask; // Cloudflare's own widget is visible in the slot
  const state = failed ? 'err' : p.token ? 'ok' : '';
  return (
    <div className={`cft ${shown ? '' : state}`} role="group" aria-label="Cloudflare Turnstile">
      {/* the render target: empty while Turnstile runs invisibly, Cloudflare's widget when it asks for a click */}
      <div ref={box} className={shown ? 'h0-cft-host' : 'h0-cft-idle'} />
      {shown ? null : failed ? (
        <span className="bx" role="alert">
          <Icon name="x" size={14} />
        </span>
      ) : (
        <span className="bx">{p.token ? <Icon name="check" size={14} /> : <Spinner size={16} />}</span>
      )}
      {shown ? null : failed ? (
        <span className="tx">
          <span>
            We couldn’t check you’re human.{' '}
            <button type="button" className="lnk" onClick={p.onRetry}>
              Try again
            </button>
          </span>
        </span>
      ) : (
        <span className="tx" role="status">
          {p.token ? 'Success!' : 'Verifying…'}
        </span>
      )}
      {shown ? null : (
        <span className="by ltr">
          <b>CLOUDFLARE</b>
          <span>
            <a
              className="lnk"
              href="https://www.cloudflare.com/privacypolicy/"
              target="_blank"
              rel="noreferrer"
            >
              Privacy
            </a>
            {' · '}
            <a
              className="lnk"
              href="https://www.cloudflare.com/website-terms/"
              target="_blank"
              rel="noreferrer"
            >
              Terms
            </a>
          </span>
        </span>
      )}
    </div>
  );
}

/** The public `captcha_provider` from GET /api/settings (Calagopus PublicCaptchaProvider: no secrets). */
export type CaptchaProvider = Provider | null | undefined;

export interface CaptchaField {
  needed: boolean;
  token: string | null;
  reset: () => void;
  /** Resolves with the token once the widget has one (null after `ms`): the submit button waits instead of failing. */
  waitToken: (ms?: number) => Promise<string | null>;
  widget: ReactNode;
}

/** `invisible`: Turnstile runs interaction-only (sign in); elsewhere the widget always shows (design system Captcha). */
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
  const siteKey = provider?.site_key ?? '';
  const needed = type !== 'none';
  const v3 = type === 'recaptcha' && !!provider?.v3;
  const retry = () => {
    setDown(false);
    setGeneration((g) => g + 1);
  };
  let widget: ReactNode = null;
  if (!needed || !provider) widget = null;
  else if (v3) widget = <RecaptchaV3 siteKey={siteKey} />;
  else if (type !== 'turnstile')
    widget = <ProviderWidget key={generation} provider={provider} onToken={onToken} />;
  else if (!siteKey || down) widget = <CaptchaBlocked onRetry={retry} />;
  else
    widget = (
      <Widget
        siteKey={siteKey}
        generation={generation}
        invisible={invisible}
        token={token}
        onToken={onToken}
        onUnavailable={() => setDown(true)}
        onRetry={() => setGeneration((g) => g + 1)}
      />
    );
  return {
    needed,
    token,
    reset: () => setGeneration((g) => g + 1),
    waitToken: (ms = 15_000) =>
      v3
        ? recaptchaV3Token(siteKey) // a fresh token per submit
        : tokenRef.current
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
    widget,
  };
}
