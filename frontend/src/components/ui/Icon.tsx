import { ICONS, type IconName } from './icons';

export type { IconName };

export function Icon({
  name,
  size = 16,
  label,
}: {
  name: IconName;
  size?: 14 | 16 | 18 | 20 | 24;
  label?: string;
}) {
  return (
    <svg
      className="i"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      // biome-ignore lint/security/noDangerouslySetInnerHtml: static, trusted path data from the design system
      dangerouslySetInnerHTML={{ __html: ICONS[name] }}
    />
  );
}
