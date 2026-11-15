// Server pages arrive in M2. Until then a server opens on the classic panel (same job, one click).
import { useParams } from '@tanstack/react-router';
import { classicServerUrl } from '@/app/handoff';
import { Handoff } from './system';

export function ServerHandoff() {
  const { id } = useParams({ strict: false }) as { id: string };
  return (
    <div className="h0-center">
      <Handoff href={classicServerUrl(id, 'console')} />
    </div>
  );
}
