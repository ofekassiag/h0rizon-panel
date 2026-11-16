// Admin activity (T1 list): every admin action, searchable and filterable by person
// [Verified: openapi 1.2.9 GET /api/admin/activity (user, page, per_page, search)].
import { api, unwrap } from '@h0/core/api/client';
import { ActivityLog, type ActivityPage as Page } from '@/features/activity/ActivityLog';

export function AdminActivity() {
  return (
    <div className="adm2">
      <div className="scr-h">
        <div className="grow">
          <h2>Activity</h2>
          <p>What admins and the system changed, newest first.</p>
        </div>
      </div>
      <ActivityLog
        people
        fileName="admin"
        queryKey={['admin', 'activity', 'log']}
        fetch={(query) =>
          unwrap(api.GET('/api/admin/activity', { params: { query } } as never)).then(
            (d) => (d as { activities: Page }).activities,
          )
        }
      />
    </div>
  );
}
