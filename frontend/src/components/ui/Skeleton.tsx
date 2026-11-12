import type { CSSProperties } from 'react';

export function Skeleton({ w = '100%', h = 14, r }: { w?: number | string; h?: number; r?: 8 | 10 | 14 }) {
  const style: CSSProperties = { width: w, height: h };
  return <span className={r ? `skel r${r}` : 'skel'} style={style} aria-hidden />;
}

export function Loading({ label = 'Loading…', children }: { label?: string; children: React.ReactNode }) {
  return (
    <div role="status" aria-busy="true">
      <span className="sr">{label}</span>
      {children}
    </div>
  );
}
