// The captcha providers besides Turnstile, as the stock Calagopus frontend renders them
// (frontend/src/elements/Captcha.tsx): reCAPTCHA v2 (a checkbox) and v3 (no widget, a fresh token per submit),
// hCaptcha, Friendly Captcha (@friendlycaptcha/sdk, bundled) and Cap (cap-widget, bundled, see capWidget.ts).
// Calagopus checks the token in shared/src/captcha.rs. reCAPTCHA and hCaptcha load their own script, so their hosts
// must be in the page's CSP; Calagopus' own CSP adds them (CaptchaProvider::to_csp_script_src).
import { useEffect, useRef, useState } from 'react';

export interface Provider {
  type: string;
  site_key?: string;
  v3?: boolean;
  api_url?: string;
}

const RECAPTCHA = 'https://www.google.com/recaptcha/api.js';
const HCAPTCHA = 'https://js.hcaptcha.com/1/api.js?render=explicit&recaptchacompat=off';

interface Grecaptcha {
  ready(cb: () => void): void;
  render(el: HTMLElement, opts: Record<string, unknown>): number;
  execute(siteKey: string, opts: { action: string }): Promise<string>;
}
interface Hcaptcha {
  render(el: HTMLElement, opts: Record<string, unknown>): string;
  remove(id: string): void;
}
declare global {
  interface Window {
    grecaptcha?: Grecaptcha;
    hcaptcha?: Hcaptcha;
  }
}

export const pageTheme = (): 'dark' | 'light' =>
  document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';

/** reCAPTCHA v2 and hCaptcha open their puzzles on <body>, outside any dialog: such a dialog must not be modal. */
export const popupChallenge = (p: Provider | null | undefined) =>
  p?.type === 'hcaptcha' || (p?.type === 'recaptcha' && !p.v3);

const scripts = new Map<string, Promise<void>>();
/**
 * One <script> per address. A load that fails, or that loads without `started()` becoming true, is forgotten, so
 * "try again" really loads it again.
 */
export function loadScript(src: string, started: () => boolean = () => true): Promise<void> {
  let p = scripts.get(src);
  if (!p) {
    p = new Promise<void>((resolve, reject) => {
      const s = document.createElement('script');
      const forget = (why: string) => {
        scripts.delete(src);
        s.remove();
        reject(new Error(why));
      };
      s.src = src;
      s.async = true;
      s.onload = () => (started() ? resolve() : forget(`${new URL(src).host} didn’t start`));
      s.onerror = () => forget(`${new URL(src).host} couldn’t load`);
      document.head.appendChild(s);
    });
    scripts.set(src, p);
  }
  return p;
}

/** Rejects after `ms`: a provider whose callback never comes must not leave the submit button waiting forever. */
const within = <T,>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timed out')), ms))]);

async function grecaptcha(query: string): Promise<Grecaptcha> {
  if (!window.grecaptcha) await loadScript(`${RECAPTCHA}?${query}`, () => !!window.grecaptcha);
  const g = window.grecaptcha;
  if (!g) throw new Error('reCAPTCHA didn’t start');
  await within(new Promise<void>((r) => g.ready(r)), 15_000);
  return g;
}

/** reCAPTCHA v3 has no widget: a token is asked for when the form is sent. Null when it can't get one in 15 s. */
export async function recaptchaV3Token(siteKey: string): Promise<string | null> {
  try {
    const g = await grecaptcha(`render=${encodeURIComponent(siteKey)}`);
    return (await within(g.execute(siteKey, { action: 'submit' }), 15_000)) || null;
  } catch {
    return null;
  }
}

/** Loads the v3 script ahead of the first submit, which also shows Google's badge (their terms ask for it). */
export function RecaptchaV3({ siteKey }: { siteKey: string }) {
  const [blocked, setBlocked] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let gone = false;
    void retry;
    setBlocked(false);
    grecaptcha(`render=${encodeURIComponent(siteKey)}`).catch(() => !gone && setBlocked(true));
    return () => {
      gone = true;
    };
  }, [siteKey, retry]);
  return blocked ? <CaptchaBlocked onRetry={() => setRetry((n) => n + 1)} /> : null;
}

interface Hooks {
  ok: (token: string) => void;
  lost: () => void;
  fail: () => void;
}
let friendly: import('@friendlycaptcha/sdk').FriendlyCaptchaSDK | null = null;

/** Puts the provider's widget into `host`; resolves with its cleanup. Rejects when the script can't load. */
async function mount(p: Provider, host: HTMLElement, h: Hooks): Promise<() => void> {
  const sitekey = p.site_key ?? '';
  const theme = pageTheme();
  if (!sitekey) throw new Error('no site key');
  switch (p.type) {
    case 'recaptcha': {
      const g = await grecaptcha('render=explicit');
      g.render(host, {
        sitekey,
        theme,
        callback: h.ok,
        'expired-callback': h.lost,
        'error-callback': h.fail,
      });
      return () => undefined; // reCAPTCHA has no remove: the host element is thrown away
    }
    case 'hcaptcha': {
      if (!window.hcaptcha) await loadScript(HCAPTCHA, () => !!window.hcaptcha);
      const hc = window.hcaptcha;
      if (!hc) throw new Error('hCaptcha didn’t start');
      const id = hc.render(host, {
        sitekey,
        theme,
        callback: h.ok,
        'expired-callback': h.lost,
        'chalexpired-callback': h.lost,
        'error-callback': h.fail,
      });
      return () => hc.remove(id);
    }
    case 'friendly_captcha': {
      const { FriendlyCaptchaSDK } = await import('@friendlycaptcha/sdk');
      friendly ??= new FriendlyCaptchaSDK({ apiEndpoint: 'global', disableEvalPatching: false });
      const w = friendly.createWidget({ element: host, sitekey, theme });
      host.addEventListener('frc:widget.complete', (e) =>
        h.ok((e as CustomEvent<{ response: string }>).detail.response),
      );
      host.addEventListener('frc:widget.expire', h.lost);
      host.addEventListener('frc:widget.error', h.fail);
      return () => w.destroy();
    }
    case 'cap': {
      const { mountCap } = await import('./capWidget');
      return mountCap(host, { apiUrl: p.api_url ?? '', siteKey: sitekey, theme }, h);
    }
    default:
      throw new Error(`${p.type} isn’t a captcha this panel knows`);
  }
}

/** Shown when a captcha script is blocked (an ad blocker, a strict network) or the provider isn't set up right. */
export function CaptchaBlocked({ onRetry }: { onRetry: () => void }) {
  return (
    <p className="h0-cap-msg" role="alert">
      The human check couldn’t load. Check your connection or content blocker, then{' '}
      <button type="button" className="lnk" onClick={onRetry}>
        try again
      </button>
      .
    </p>
  );
}

/** The provider's own widget. Remount it (a new `key`) for a fresh token: tokens are single-use. */
export function ProviderWidget({
  provider,
  onToken,
}: {
  provider: Provider;
  onToken: (t: string | null) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'ok' | 'failed' | 'blocked'>('ok');
  const [retry, setRetry] = useState(0);
  const cb = useRef(onToken);
  cb.current = onToken;
  const { type, site_key, api_url } = provider;
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let gone = false;
    let cleanup: (() => void) | null = null;
    void retry;
    cb.current(null);
    setState('ok');
    // the provider owns this element; React only owns `box`, which it renders empty
    const host = document.createElement('div');
    el.replaceChildren(host);
    mount({ type, site_key, api_url }, host, {
      ok: (t) => {
        if (gone) return;
        setState('ok');
        cb.current(t);
      },
      lost: () => !gone && cb.current(null),
      fail: () => {
        if (gone) return;
        cb.current(null);
        setState('failed');
      },
    }).then(
      (c) => {
        if (gone) c();
        else cleanup = c;
      },
      () => !gone && setState('blocked'),
    );
    return () => {
      gone = true;
      cleanup?.();
      el.replaceChildren();
    };
  }, [type, site_key, api_url, retry]);
  return (
    <div className="h0-cap" role="group" aria-label="Human check">
      <div ref={box} className="h0-cap-host" />
      {state === 'blocked' ? (
        <CaptchaBlocked onRetry={() => setRetry((n) => n + 1)} />
      ) : state === 'failed' ? (
        <p className="h0-cap-msg" role="alert">
          We couldn’t check you’re human.{' '}
          <button type="button" className="lnk" onClick={() => setRetry((n) => n + 1)}>
            Try again
          </button>
        </p>
      ) : null}
    </div>
  );
}
