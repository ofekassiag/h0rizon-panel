// Tiny typed message catalog (REBUILD_PLAN §3.3). English is the source; Hebrew is written copy, not machine-mirrored
// (milestone M8). Every user-facing string goes through t() so adding a language is translation work only.
import { create } from 'zustand';
import { en, type MessageKey } from './en';
import { he } from './he';

export type Lang = 'en' | 'he';
const CATALOGS: Record<Lang, Partial<Record<MessageKey, string>>> = { en, he };
const KEY = 'h0:lang';

function read(): Lang {
  try {
    return localStorage.getItem(KEY) === 'he' ? 'he' : 'en';
  } catch {
    return 'en';
  }
}

export function applyLang(lang: Lang) {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'he' ? 'rtl' : 'ltr';
}

export const useLang = create<{ lang: Lang; setLang: (l: Lang) => void }>((set) => ({
  lang: read(),
  setLang: (lang) => {
    try {
      localStorage.setItem(KEY, lang);
    } catch {
      /* storage unavailable */
    }
    applyLang(lang);
    set({ lang });
  },
}));

/** Translate; `{name}` placeholders are filled from vars. Falls back to English, then the key. */
export function translate(lang: Lang, key: MessageKey, vars?: Record<string, string | number>): string {
  const raw = CATALOGS[lang][key] ?? en[key] ?? key;
  return vars ? raw.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? `{${k}}`)) : raw;
}

export function useT() {
  const lang = useLang((s) => s.lang);
  return (key: MessageKey, vars?: Record<string, string | number>) => translate(lang, key, vars);
}
