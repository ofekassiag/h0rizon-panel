// Server Activity: the whole activity log of one server, searchable, filterable by type and person, exportable.
// No design-system preview: composed from Table (docs/DESIGN_GAPS.md, "Pages without a preview").
import { api, unwrap } from '@h0/core/api/client';
import { can } from '@h0/core/permissions';
import { EmptyState, Icon } from '@h0/ds';
import { useParams, useSearch } from '@tanstack/react-router';
import { useServer } from '@/features/server/queries';
import { ActivityLog, type ActivityPage as Page } from './ActivityLog';

export function ActivityPage() {
  const { id } = useParams({ strict: false }) as { id: string };
  const server = useServer(id);
  const { q } = useSearch({ strict: false }) as { q?: string };
  const s = server.data;
  if (!s) return <div className="s2" aria-busy="true" />;
  return (
    <div className="s2">
      <div className="fm2-h">
        <div className="grow">
          <h2>Activity</h2>
          <div className="meta">
            <span>
              <Icon name="clock" size={13} />
              Everything done on {s.name}
            </span>
            <span>·</span>
            <span>Newest first</span>
          </div>
        </div>
      </div>
      {can(s, 'activity.read') ? (
        <ActivityLog
          people
          initialSearch={q}
          fileName={s.name.replace(/[^\w-]+/g, '-')}
          queryKey={['server', s.uuid_short, 'activity', 'log']}
          fetch={(query) =>
            unwrap(
              api.GET('/api/client/servers/{server}/activity', {
                params: { path: { server: s.uuid_short }, query },
              }),
            ).then((d) => d.activities as unknown as Page)
          }
        />
      ) : (
        <EmptyState icon="lock" title="You can’t see this server’s activity">
          Ask the owner for the Activity permission.
        </EmptyState>
      )}
    </div>
  );
}
