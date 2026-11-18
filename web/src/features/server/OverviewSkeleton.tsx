// Design system Skeleton: the ServerOverview layout with the content taken out (header, four stat tiles, the
// console card and the side rows), shown while the server, its console and its first stats arrive (owner
// 2026-11-17). Same containers as the real page, so nothing moves when the data lands.
import type { CSSProperties } from 'react';

const K = ({ w, h, r = 6, style }: { w: number | string; h: number; r?: number; style?: CSSProperties }) => (
  <span className="skel" style={{ width: w, height: h, borderRadius: r, ...style }} />
);
const LINES = ['72%', '58%', '81%', '44%', '66%', '38%', '74%', '52%', '61%', '47%'];

export function OverviewSkeleton({ name }: { name?: string }) {
  return (
    <div
      className="ov"
      role="status"
      aria-busy="true"
      aria-label={name ? `Loading ${name}` : 'Loading the server'}
    >
      <div className="ov-h">
        <K w={56} h={56} r={14} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
          <K w={200} h={18} />
          <K w={150} h={12} />
        </div>
        <K w={90} h={30} r={15} />
        <K w={260} h={36} r={10} />
      </div>
      <div className="tiles4">
        {[0, 1, 2, 3].map((k) => (
          <div key={k} className="st2" style={{ gap: 10 }}>
            <K w={60} h={12} />
            <K w={120} h={22} />
            <K w="100%" h={34} r={8} />
          </div>
        ))}
      </div>
      <div className="ov-g">
        <div>
          <div className="con cmdb" style={{ padding: 12, gap: 8, display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', gap: 8 }}>
              <K w={64} h={28} r={8} />
              <K w={72} h={28} r={8} />
              <K w={80} h={28} r={8} />
              <span className="grow" />
              <K w={200} h={28} r={8} />
            </div>
            {LINES.map((w) => (
              <K key={w} w={w} h={12} />
            ))}
            <K w="100%" h={40} r={10} style={{ marginTop: 8 }} />
          </div>
        </div>
        <div>
          <div className="igrp">
            {[0, 1, 2, 3].map((k) => (
              <div key={k} className="irow">
                <K w={36} h={36} r={10} />
                <span className="irow-c" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <K w="60%" h={12} />
                  <K w="40%" h={10} />
                </span>
                <K w={44} h={10} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
