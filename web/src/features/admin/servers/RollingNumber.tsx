import { useRef } from 'react';

/** A number that rolls in from below when it grows and from above when it shrinks (none under reduced motion). */
export function RollingNumber({ value }: { value: number }) {
  const last = useRef(value);
  const dir = value > last.current ? 'up' : value < last.current ? 'down' : 'none';
  last.current = value;
  return (
    <span className="inline-flex overflow-hidden align-bottom tabular-nums">
      <span
        key={value}
        className={
          dir === 'none'
            ? undefined
            : `fade-in-0 animate-in duration-300 motion-reduce:animate-none ${
                dir === 'up' ? 'slide-in-from-bottom-3' : 'slide-in-from-top-3'
              }`
        }
      >
        {value}
      </span>
    </span>
  );
}
