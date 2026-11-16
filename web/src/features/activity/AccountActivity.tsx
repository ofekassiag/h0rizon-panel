// Your account's activity (`/activity`, the Home NavBar's Activity tab): sign-ins and account changes.
// No design-system preview: composed from Table (docs/DESIGN_GAPS.md, "Pages without a preview").
import { api, unwrap } from '@h0/core/api/client';
import { Icon } from '@h0/ds';
import { Link } from '@tanstack/react-router';
import { useAccount } from '@/api/queries';
import { ActivityLog, type ActivityPage as Page } from './ActivityLog';

export function AccountActivity() {
  const me = useAccount().data;
  return (
    <div className="s2">
      <div className="fm2-h">
        <div className="grow">
          <h2>Activity</h2>
          <div className="meta">
            <span>
              <Icon name="clock" size={13} />
              Sign-ins and changes to {me ? `${me.username}’s account` : 'your account'}
            </span>
            <span>·</span>
            <span>Server events are on each server’s Activity page</span>
          </div>
        </div>
        <Link className="pbtn ol" to="/me" aria-label="Account settings">
          <Icon name="gear" size={14} />
          <span className="lbx">Account settings</span>
        </Link>
      </div>
      <ActivityLog
        fileName="account"
        queryKey={['account', 'activity']}
        fetch={(query) =>
          unwrap(api.GET('/api/client/account/activity', { params: { query } })).then(
            (d) => d.activities as unknown as Page,
          )
        }
      />
    </div>
  );
}
