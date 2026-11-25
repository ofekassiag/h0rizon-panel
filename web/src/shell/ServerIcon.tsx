// A server's picture: its own Minecraft icon (extension route), else coloured initials. Any non-image answer
// (404 no icon, 409 installing/suspended) fires the img's error event, which switches to the initials for good.
import { hue } from '@h0/core/hue';
import { useState } from 'react';
import { ini } from './initials';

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

// Ids whose icon request already failed: every dialog mount would otherwise log another 404.
const missing = new Set<string>();

/** Test-only: forget which icons are known missing. */
export function __resetMissingIcons() {
  missing.clear();
}

/** `id` is whatever the client routes accept (`uuid_short` on server pages, `uuid` on admin pages).
 *  `decorative` (empty alt) is for the tile of a dialog whose title already names the server. */
export function ServerIcon({
  id,
  name,
  size = 36,
  decorative = false,
}: {
  id: string;
  name: string;
  size?: number;
  decorative?: boolean;
}) {
  const [failedId, setFailedId] = useState<string | null>(null);
  const broken = failedId === id || missing.has(id);
  if (broken) return <Initials name={name} size={size} />;
  return (
    <img
      src={`/api/client/servers/${id}/h0rizon/minecraft/icon`}
      alt={decorative ? '' : `${name} icon`}
      width={size}
      height={size}
      style={{ width: size, height: size, borderRadius: 8, imageRendering: 'pixelated' }}
      className="shrink-0"
      onError={() => {
        missing.add(id);
        setFailedId(id);
      }}
    />
  );
}
