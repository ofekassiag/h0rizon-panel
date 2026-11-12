import { Link } from 'react-router';
import { EmptyState } from '@/components/ui/States';

export function NotFound() {
  return (
    <EmptyState
      action={
        <Link to="/" className="pbtn wh">
          Back to dashboard
        </Link>
      }
    >
      This page doesn't exist.
    </EmptyState>
  );
}
