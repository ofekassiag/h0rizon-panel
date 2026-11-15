// English source strings. Sentence case, verb-first buttons, real ellipsis (design system "Content fundamentals").
export const en = {
  'app.name': 'H0rizon',
  'app.skip': 'Skip to content',
  'nf.title': 'Page not found',
  'nf.body': 'This address doesn’t match any page. It may have moved.',
  'nf.home': 'Go home',
  'err.title': 'Something went wrong',
  'err.body': 'The page failed to load. Try again; if it keeps failing, reload.',
  'err.retry': 'Try again',
  'err.reload': 'Reload',
  'handoff.title': 'This page opens in the classic panel',
  'handoff.body': 'H0rizon is being rebuilt. Until this page is ready here, it opens on old.ofekassiag.com.',
  'handoff.open': 'Open in classic panel',
  'home.title': 'H0rizon is being rebuilt',
  'home.body': 'The new panel is on its way. Use the classic panel in the meantime.',
  'ds.title': 'Design system',
} as const;

export type MessageKey = keyof typeof en;
