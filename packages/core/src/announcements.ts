// Calagopus announcements as the new app shows them (ADMIN_CUSTOMISATION §1, D-031). Panel-wide ones come from
// GET /api/announcements, a server's from GET /api/client/servers/{server}/announcements [Verified: openapi 1.2.9].
// Calagopus already filters by schedule and target; dismissal is client-side, with the stock rules
// [Verified: stock DismissibleAnnouncementAlert.tsx, release-1.2.9]: a dismissal holds until `dismissible_end`
// changes or passes, and an announcement stops being dismissible after `dismissible_end`.
import type { components } from './api/schema';

export type Announcement = components['schemas']['ApiAnnouncement'];
export type AnnouncementTone = 'info' | 'ok' | 'warn' | 'error';

export const ANN_TONE: Record<Announcement['type'], AnnouncementTone> = {
  info: 'info',
  success: 'ok',
  warning: 'warn',
  error: 'error',
};

export const annKey = (uuid: string) => `h0:ann:${uuid}`;

/** What is stored on dismiss: the end it was dismissed under, or 'null' for "until the admin changes it". */
export const dismissValue = (a: Announcement) => a.dismissible_end ?? 'null';

export function canDismiss(a: Announcement, now = Date.now()): boolean {
  if (!a.dismissible) return false;
  return !a.dismissible_end || Date.parse(a.dismissible_end) > now;
}

/** True while a stored dismissal still applies. `stale` is true when the stored value should be removed. */
export function dismissState(
  a: Announcement,
  stored: string | null,
  now = Date.now(),
): { hidden: boolean; stale: boolean } {
  if (!a.dismissible || stored === null) return { hidden: false, stale: false };
  if (!a.dismissible_end)
    return stored === 'null' ? { hidden: true, stale: false } : { hidden: false, stale: true };
  if (Date.parse(a.dismissible_end) <= now || stored !== a.dismissible_end)
    return { hidden: false, stale: true };
  return { hidden: true, stale: false };
}

/** Title and content in the user's language when the admin translated it. */
export function annText(a: Announcement, lang: string): { title: string; content: string } {
  return {
    title: a.title_translations?.[lang] || a.title,
    content: a.content_translations?.[lang] || a.content,
  };
}
