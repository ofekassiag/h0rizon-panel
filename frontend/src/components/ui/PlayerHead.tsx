import { useState } from 'react';

/** Real (online-mode) Mojang UUIDs are version 4; offline-mode servers make version 3 ones from the name. */
const MOJANG_UUID = /^[0-9a-f]{8}-?[0-9a-f]{4}-?4[0-9a-f]{3}-?[89ab][0-9a-f]{3}-?[0-9a-f]{12}$/i;
const NAME = /^[A-Za-z0-9_]{1,16}$/;

/** mc-heads.net face (with the hat layer) for a Mojang UUID, else the name; null when neither is usable. */
export function headUrl(name: string, uuid: string | null | undefined, size: number): string | null {
  const who = uuid && MOJANG_UUID.test(uuid) ? uuid.replace(/-/g, '') : NAME.test(name) ? name : null;
  if (!who) return null;
  // 2× for sharp pixels on HiDPI screens; the service only scales the 8×8 face up
  return `https://mc-heads.net/avatar/${encodeURIComponent(who)}/${size * 2}`;
}

/**
 * A player's Minecraft skin head (owner request 2026-11-12). Loaded from mc-heads.net (allowed by the panel CSP's
 * `img-src https:`), without a referrer. Falls back to initials when the name isn't a Java name or the image fails.
 */
export function PlayerHead({ name, uuid, size = 24 }: { name: string; uuid?: string | null; size?: number }) {
  const [failed, setFailed] = useState(false);
  const url = headUrl(name, uuid, size);
  if (!url || failed)
    return (
      <span
        className="phead ini"
        style={{ width: size, height: size, fontSize: Math.max(9, size * 0.38) }}
        aria-hidden
      >
        {name
          .replace(/[^A-Za-z0-9]/g, '')
          .slice(0, 2)
          .toUpperCase() || '?'}
      </span>
    );
  return (
    <img
      className="phead"
      src={url}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}
