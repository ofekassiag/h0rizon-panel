import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { Loading, Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { compactNumber, getCreator, httpsOnly, isProvider } from '@/lib/marketCatalog';
import { CardGrid, ListingCard, ListingIcon, PROVIDER_NAME } from './components';
import { SafeMarkdown } from './SafeMarkdown';

/** Creator profile (`/market/creators/:provider/:id`): the provider's profile and their projects. */
export function CreatorPage() {
  const { provider: raw, author: id = '' } = useParams();
  const provider = isProvider(raw) ? raw : null;
  const q = useQuery({
    queryKey: ['market', 'creator', provider, id],
    queryFn: ({ signal }) => getCreator(provider as NonNullable<typeof provider>, id, signal),
    enabled: !!provider,
    staleTime: 10 * 60_000,
    retry: false,
  });
  if (!provider) return <EmptyState>Unknown marketplace source.</EmptyState>;
  if (q.isPending)
    return (
      <Loading>
        <Skeleton h={300} r={14} />
      </Loading>
    );
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data)
    return (
      <EmptyState
        action={
          <Link to="/market" className="pbtn ol">
            Back to the marketplace
          </Link>
        }
      >
        Creator profiles aren't available for {PROVIDER_NAME[provider]} on this panel.
      </EmptyState>
    );
  const { author, projects } = q.data;
  const total = projects.reduce((n, p) => n + (p.downloads || 0), 0);
  const url = httpsOnly(author.url);
  return (
    <div className="mk">
      <div className="mk-head">
        <ListingIcon url={author.avatar_url} size={72} />
        <div className="grow" style={{ minWidth: 0 }}>
          <h2>{author.name}</h2>
          <div className="mk-meta">
            <span>{projects.length} projects</span>
            <span>{compactNumber(total)} downloads</span>
            {author.joined ? <span>Joined {new Date(author.joined).toLocaleDateString()}</span> : null}
            <span className="mk-src">{PROVIDER_NAME[provider]}</span>
            {url ? (
              <a href={url} target="_blank" rel="noopener noreferrer nofollow">
                Profile on {PROVIDER_NAME[provider]}
              </a>
            ) : null}
          </div>
        </div>
      </div>
      {author.bio ? (
        <div className="card">
          <SafeMarkdown text={author.bio} format="text" />
        </div>
      ) : null}
      {projects.length ? (
        <CardGrid>
          {projects.map((p) => (
            <ListingCard key={p.project_id} item={p} provider={provider} category={p.category ?? 'plugin'} />
          ))}
        </CardGrid>
      ) : (
        <EmptyState>No public projects.</EmptyState>
      )}
    </div>
  );
}
