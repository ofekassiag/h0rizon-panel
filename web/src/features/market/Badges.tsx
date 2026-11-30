// Marketplace layout hook and Official preset tag (custom admin badge system retired).
import { type BadgeTag, getLayout } from '@h0/core/marketCatalog';
import { Icon } from '@h0/ds';
import { useQuery } from '@tanstack/react-query';

export function useHomeLayout() {
  return useQuery({
    queryKey: ['market', 'layout'],
    queryFn: ({ signal }) => getLayout(signal),
    staleTime: 5 * 60_000,
    retry: false,
  });
}

export function BadgeChip({ b, small }: { b: Pick<BadgeTag, 'name' | 'color' | 'icon'>; small?: boolean }) {
  return (
    <span className={`h0-bdg${small ? ' sm' : ''}`} data-c={b.color}>
      <Icon name={b.icon} size={12} />
      {b.name}
    </span>
  );
}

/** Shows the Official tag on admin-curated presets (custom marketplace badges were retired). */
export function BadgeTags({
  official,
  small,
}: {
  item?: string;
  official?: boolean;
  small?: boolean;
  max?: number;
}) {
  if (!official) return null;
  return (
    <span className="h0-bdgs">
      <BadgeChip small={small} b={{ name: 'Official', color: 'accent', icon: 'shield' }} />
    </span>
  );
}
