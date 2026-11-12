import { useEffect, useState } from 'react';
import { Icon } from '@/components/ui/Icon';

/** Shown while the browser reports no network, so failing requests have a visible reason. */
export function OfflineBanner() {
  const [online, setOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine !== false,
  );
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);
  if (online) return null;
  return (
    <div className="offline" role="status">
      <Icon name="globe" size={14} /> You're offline. Changes can't be saved until the connection is back; the
      console reconnects on its own.
    </div>
  );
}
