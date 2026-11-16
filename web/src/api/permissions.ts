// The permission catalog (`GET /api/client/permissions` [Verified: openapi 1.2.9]): groups of keys with what each
// allows, for the PermissionMatrix.
import { api, unwrap } from '@h0/core/api/client';
import { isDangerous, type PermissionGroup } from '@h0/ds';
import { useQuery } from '@tanstack/react-query';

type Raw = Record<string, { description?: string; permissions?: Record<string, string> }>;

const title = (k: string) => k.replace(/[-_]/g, ' ').replace(/^./, (c) => c.toUpperCase());

export function toGroups(raw: Raw | undefined, disabled?: (key: string) => boolean): PermissionGroup[] {
  return Object.entries(raw ?? {}).map(([g, v]) => ({
    key: g,
    name: title(g),
    items: Object.entries(v.permissions ?? {}).map(([p, d]) => {
      const key = `${g}.${p}`;
      return { key, description: d, danger: isDangerous(key), disabled: disabled?.(key) };
    }),
  }));
}

export const usePermissionCatalog = () =>
  useQuery({
    queryKey: ['permissions'],
    queryFn: () =>
      unwrap(api.GET('/api/client/permissions')) as unknown as Promise<{
        user_permissions: Raw;
        server_permissions: Raw;
        admin_permissions: Raw;
      }>,
    staleTime: 3600_000,
    retry: false,
  });
