import type { ReactNode } from 'react';
import { Icon } from '@/components/ui/Icon';

/** Honest placeholder for sections not built yet. `children` explains why and what works today. */
export function ComingSoon({
  title,
  phase,
  children,
}: {
  title: string;
  phase: number;
  children?: ReactNode;
}) {
  return (
    <>
      <div className="hdr">
        <div>
          <h2>{title}</h2>
          <p className="mute">Arrives in Phase {phase} of the roadmap.</p>
        </div>
      </div>
      <div className="card ck2 wn">
        <Icon name="bulb" />
        <span>
          {children ?? (
            <>
              Not built yet in H0rizon. You can still do this in the classic panel at{' '}
              <a href="https://old.ofekassiag.com" target="_blank" rel="noopener noreferrer">
                old.ofekassiag.com
              </a>
              .
            </>
          )}
        </span>
      </div>
    </>
  );
}

/** Copy for sections that depend on the H0rizon backend extension (not in the classic panel either). */
export const NEEDS_EXTENSION: Record<string, ReactNode> = {};
