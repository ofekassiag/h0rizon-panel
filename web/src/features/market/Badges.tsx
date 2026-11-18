// Marketplace badges and the home layout (round 4, owner answer 4). Admins make badges (Staff pick, Verified, New
// and Popular come ready) and put them on projects and presets; every card and item page wears them as small tinted
// tags with an icon and a word, never colour alone. Both reads come from the extension's client routes and quietly
// return nothing on an older extension (404 → null), so the marketplace looks as it did.
import { type BadgeTag, badgesFor, getBadges, getLayout } from '@h0/core/marketCatalog';
import { Icon } from '@h0/ds';
import { useQuery } from '@tanstack/react-query';

export function useBadges() {
  return useQuery({
    queryKey: ['market', 'badges'],
    queryFn: ({ signal }) => getBadges(signal),
    staleTime: 5 * 60_000,
    retry: false,
  }).data;
}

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

/** The badges on one item (`provider:project_id`, or `preset:<id>`), plus Official for admin presets. */
export function BadgeTags({
  item,
  official,
  small,
  max = 3,
}: {
  item: string;
  official?: boolean;
  small?: boolean;
  max?: number;
}) {
  const view = useBadges();
  const list = badgesFor(view, item);
  if (!list.length && !official) return null;
  return (
    <span className="h0-bdgs">
      {official ? (
        <BadgeChip small={small} b={{ name: 'Official', color: 'accent', icon: 'shield' }} />
      ) : null}
      {list.slice(0, official ? max - 1 : max).map((b) => (
        <BadgeChip key={b.slug} b={b} small={small} />
      ))}
    </span>
  );
}
