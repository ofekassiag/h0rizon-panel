import { useLang } from '@/i18n';

/** Marketplace strings with an explicit Hebrew translation. */
export function useMarketCopy() {
  const lang = useLang((s) => s.lang);
  return (en: string, he: string) => (lang === 'he' ? he : en);
}
