// Admin announcements (Calagopus, ADMIN_CUSTOMISATION §1): panel-wide ones at the top of every signed-in page,
// a server's ones on that server's pages. As a DS Alert in the type's tone; dismissals follow the stock rules
// (@h0/core/announcements) and are remembered per announcement in this browser (`h0:ann:<uuid>`).
import {
  ANN_TONE,
  type Announcement,
  annKey,
  annText,
  canDismiss,
  dismissState,
  dismissValue,
} from '@h0/core/announcements';
import { api, unwrap } from '@h0/core/api/client';
import { storage } from '@h0/core/storage';
import type { IconName } from '@h0/ds';
import { Alert, IconButton } from '@h0/ds';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useLang } from '@/i18n';
import { Markdown } from './Markdown';

const ICON: Record<Announcement['type'], IconName> = {
  info: 'bell',
  success: 'check',
  warning: 'bulb',
  error: 'x',
};

export function usePanelAnnouncements() {
  return useQuery({
    queryKey: ['announcements'],
    queryFn: () => unwrap(api.GET('/api/announcements')).then((d) => d.announcements),
    staleTime: 5 * 60_000,
    retry: false,
  });
}

export function useServerAnnouncements(uuid: string | undefined) {
  return useQuery({
    queryKey: ['server', uuid ?? '', 'announcements'],
    queryFn: () =>
      unwrap(
        api.GET('/api/client/servers/{server}/announcements', { params: { path: { server: uuid ?? '' } } }),
      ).then((d) => d.announcements),
    enabled: !!uuid,
    staleTime: 5 * 60_000,
    retry: false,
  });
}

function One({ a }: { a: Announcement }) {
  const lang = useLang((s) => s.lang);
  const [hidden, setHidden] = useState(() => {
    const st = dismissState(a, storage.get(annKey(a.uuid)));
    if (st.stale) storage.remove(annKey(a.uuid));
    return st.hidden;
  });
  if (hidden) return null;
  const { title, content } = annText(a, lang);
  const tone = ANN_TONE[a.type];
  return (
    <div className="h0-ann" role={tone === 'error' ? 'alert' : 'status'}>
      <Alert
        tone={tone}
        icon={ICON[a.type]}
        title={title}
        action={
          canDismiss(a) ? (
            <IconButton
              icon="x"
              label="Dismiss"
              onClick={() => {
                storage.set(annKey(a.uuid), dismissValue(a));
                setHidden(true);
              }}
            />
          ) : undefined
        }
      >
        {content ? <Markdown text={content} /> : null}
      </Alert>
    </div>
  );
}

/** Panel-wide announcements, plus the server's when `server` (its uuid) is given. */
export function Announcements({ server }: { server?: string }) {
  const panel = usePanelAnnouncements();
  const own = useServerAnnouncements(server);
  const list = [...(panel.data ?? []), ...(own.data ?? [])];
  const seen = new Set<string>();
  const items = list.filter((a) => !seen.has(a.uuid) && seen.add(a.uuid));
  if (!items.length) return null;
  return (
    <div className="h0-anns">
      {items.map((a) => (
        <One key={a.uuid} a={a} />
      ))}
    </div>
  );
}

/** How an announcement looks to people (the admin editor's live preview): the same Alert, without dismiss state. */
export function AnnouncementPreview({ a }: { a: Announcement }) {
  const tone = ANN_TONE[a.type];
  return (
    <div className="h0-ann">
      <Alert
        tone={tone}
        icon={ICON[a.type]}
        title={a.title || 'Title'}
        action={
          a.dismissible ? <IconButton icon="x" label="Dismiss (preview)" onClick={() => {}} /> : undefined
        }
      >
        {a.content ? <Markdown text={a.content} /> : null}
      </Alert>
    </div>
  );
}
