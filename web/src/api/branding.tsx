// The admin's branding applied in the app (ADMIN_CUSTOMISATION §1 Branding): the panel name in the browser title,
// a custom icon as the mark and favicon, and a custom banner behind the sign-in brand panel. Without custom files
// the design system's Horizon mark and hero stay.
import { type Branding, branding } from '@h0/core/branding';
import { HorizonMark } from '@h0/ds';
import { useEffect } from 'react';
import { usePublicSettings } from './queries';

export function useBranding(): Branding {
  const s = usePublicSettings();
  return branding(s.data?.app);
}

/** The panel mark: the admin's icon (light variant on the light theme, by CSS) or the Horizon mark. */
export function BrandMark({ size = 26 }: { size?: number }) {
  const b = useBranding();
  if (!b.icon) return <HorizonMark size={size} />;
  const st = { height: size, width: 'auto', maxWidth: size * 2 };
  return (
    <>
      <img className="h0-bm h0-bm-d" src={b.icon} alt="" style={st} />
      <img className="h0-bm h0-bm-l" src={b.iconLight ?? b.icon} alt="" style={st} />
    </>
  );
}

/** Browser title suffix and favicon from the settings (runs once in the root). */
export function useBrandHead(): void {
  const b = useBranding();
  useEffect(() => {
    if (document.title === 'H0rizon' || document.title === '') document.title = b.name;
    if (!b.icon) return;
    const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!link) return;
    const before = { href: link.href, type: link.type };
    link.href = b.icon;
    link.removeAttribute('type');
    return () => {
      link.href = before.href;
      if (before.type) link.type = before.type;
    };
  }, [b.name, b.icon]);
}
