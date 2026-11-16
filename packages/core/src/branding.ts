// Branding from the admin's Calagopus settings (ADMIN_CUSTOMISATION §1 Branding, D-031): name, icon and banner,
// dark and light. Relative paths are Calagopus' own files, so they resolve against `app.url` (where Calagopus
// serves them). Calagopus' default icon (`/icon.svg`) means "not customised": the H0rizon mark stays.
export interface AppBranding {
  name?: string | null;
  url?: string | null;
  icon?: string | null;
  icon_light?: string | null;
  banner?: string | null;
  banner_light?: string | null;
}
export interface Branding {
  name: string;
  icon: string | null;
  iconLight: string | null;
  banner: string | null;
  bannerLight: string | null;
}

const DEFAULT_ICONS = new Set(['/icon.svg']);

export function brandUrl(v: string | null | undefined, base: string | null | undefined): string | null {
  if (!v || DEFAULT_ICONS.has(v)) return null;
  try {
    const u = new URL(v, base || undefined);
    return u.protocol === 'https:' || (u.protocol === 'http:' && u.hostname === 'localhost') ? u.href : null;
  } catch {
    return null;
  }
}

export function branding(app: AppBranding | undefined): Branding {
  const base = app?.url;
  const icon = brandUrl(app?.icon, base);
  const banner = brandUrl(app?.banner, base);
  return {
    name: app?.name?.trim() || 'H0rizon',
    icon,
    iconLight: brandUrl(app?.icon_light, base) ?? icon,
    banner,
    bannerLight: brandUrl(app?.banner_light, base) ?? banner,
  };
}
