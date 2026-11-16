// The platform adapter (DESKTOP_AND_NODES §2 rule 1): every native-ish call (saving files, windows, external links,
// the clipboard, notifications) goes through here, so the Tauri app (phase 2) can swap in its plugins without
// touching screens. Only the web implementation exists today; `kind` is 'desktop' when the Tauri bridge is present,
// and until the desktop build lands it still uses the web calls [Proposed: desktop half in D-M1].
export interface Platform {
  kind: 'web' | 'desktop';
  /** Where the panel API lives. Web: this origin. */
  apiBase(): string;
  /** Extra request headers for auth. Web: none (the HttpOnly session cookie). */
  auth(): { header?: string };
  saveFile(name: string, data: Blob): Promise<void>;
  /** Starts a download from a signed URL (a Wings download link); the server names the file. */
  download(url: string): void;
  /** Opens an app route (for example `/popout/<id>`) as its own window; returns false when it was blocked. */
  openWindow(path: string, name: string, features?: string): boolean;
  /** Opens an external http(s) link without giving it access to this window. */
  openExternal(url: string): void;
  copy(text: string): Promise<void>;
  notify?(title: string, body: string): void;
}

const isHttp = (u: string) => {
  try {
    const p = new URL(u).protocol;
    return p === 'https:' || p === 'http:';
  } catch {
    return false;
  }
};

const web: Platform = {
  kind: 'web',
  apiBase: () => (typeof window === 'undefined' ? 'http://localhost' : window.location.origin),
  auth: () => ({}),
  async saveFile(name, data) {
    const url = URL.createObjectURL(data);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    // let the download start before the URL goes away
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  },
  download(url) {
    if (!isHttp(url)) return;
    const a = document.createElement('a');
    a.href = url;
    a.rel = 'noopener';
    a.download = '';
    document.body.appendChild(a);
    a.click();
    a.remove();
  },
  openWindow(path, name, features) {
    if (!path.startsWith('/') || path.startsWith('//')) return false; // app routes only
    const w = window.open(path, name, features);
    w?.focus();
    return !!w;
  },
  openExternal(url) {
    if (!isHttp(url)) return;
    window.open(url, '_blank', 'noopener,noreferrer');
  },
  async copy(text) {
    if (!navigator.clipboard) throw new Error('Clipboard unavailable');
    await navigator.clipboard.writeText(text);
  },
};

let current: Platform | null = null;

export function platform(): Platform {
  if (current) return current;
  const desktop = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
  current = desktop ? { ...web, kind: 'desktop' } : web;
  return current;
}

/** Tests only: replace the adapter. */
export function setPlatform(p: Platform | null): void {
  current = p;
}
