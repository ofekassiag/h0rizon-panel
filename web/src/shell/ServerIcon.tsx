// A server's picture: its own Minecraft icon (extension route), else coloured initials. Any non-image answer
// (404 no icon, 409 installing/suspended) fires the img's error event, which switches to the initials for good.
import { hue } from '@h0/core/hue';
import { useEffect, useState } from 'react';
import { ini } from '../features/admin/serverFleet';

/** Coloured initials in a rounded square; the fallback for every server picture. */
export function Initials({ name, size }: { name: string; size: number }) {
  return (
    <span
      aria-hidden
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.22),
        background: `oklch(0.42 0.11 ${hue(name)})`,
        fontSize: Math.round(size * 0.36),
      }}
      className="flex shrink-0 items-center justify-center font-bold text-white"
    >
      {ini(name)}
    </span>
  );
}

/** `id` is whatever the client routes accept (`uuid_short` on server pages, `uuid` on admin pages). */
export function ServerIcon({ id, name, size = 36 }: { id: string; name: string; size?: number }) {
  const [broken, setBroken] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a different server gets its own chance at an icon
  useEffect(() => setBroken(false), [id]);
  if (broken) return <Initials name={name} size={size} />;
  return (
    <img
      src={`/api/client/servers/${id}/h0rizon/minecraft/icon`}
      alt={`${name} icon`}
      width={size}
      height={size}
      style={{ width: size, height: size, borderRadius: 8, imageRendering: 'pixelated' }}
      className="shrink-0"
      onError={() => setBroken(true)}
    />
  );
}
