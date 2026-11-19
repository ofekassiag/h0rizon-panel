// Cap (self-hosted proof of work), as the stock Calagopus frontend mounts it (frontend/src/elements/captcha/Cap.tsx):
// the cap-widget element with its WebAssembly solver served from this panel. Calagopus' CSP for Cap allows
// 'wasm-unsafe-eval' and a per-page script nonce it writes into <meta name="cap-script-nonce"> (backend/src/lib.rs).
// Loaded only when the panel uses Cap.
import wasmUrl from '@cap.js/wasm/browser/cap_wasm_bg.wasm?url';
import hashwxUrl from '@cap.js/wasm/browser/hashwx.wasm?url';
import pakoUrl from 'pako/dist/browser/pako_inflate.umd.min.js?url';

export async function mountCap(
  host: HTMLElement,
  o: { apiUrl: string; siteKey: string; theme: 'dark' | 'light' },
  h: { ok: (token: string) => void; lost: () => void; fail: () => void },
): Promise<() => void> {
  if (!o.apiUrl) throw new Error('no Cap address');
  window.CAP_CUSTOM_WASM_URL = wasmUrl;
  window.CAP_CUSTOM_HASHWX_URL = hashwxUrl;
  window.CAP_PAKO_URL = pakoUrl;
  window.CAP_SCRIPT_NONCE =
    document.querySelector<HTMLMetaElement>('meta[name="cap-script-nonce"]')?.content ?? undefined;
  await import('cap-widget');
  const w = document.createElement('cap-widget');
  w.setAttribute('data-cap-api-endpoint', `${o.apiUrl.replace(/\/+$/, '')}/${o.siteKey}/`);
  w.setAttribute('data-cap-lang', document.documentElement.lang || 'en');
  w.style.setProperty('--cap-background', 'transparent');
  w.style.setProperty('--cap-color', 'currentColor');
  w.style.setProperty('--cap-spinner-color', 'currentColor');
  w.style.setProperty('--cap-border-color', o.theme === 'dark' ? '#424242' : '#dee2e6');
  const solve = (e: { detail: { token: string } }) => h.ok(e.detail.token);
  w.addEventListener('solve', solve);
  w.addEventListener('reset', h.lost);
  w.addEventListener('error', h.fail);
  host.appendChild(w);
  return () => {
    w.removeEventListener('solve', solve);
    w.removeEventListener('reset', h.lost);
    w.removeEventListener('error', h.fail);
    w.remove();
  };
}
