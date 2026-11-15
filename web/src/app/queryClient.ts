import { queryRetry, queryRetryDelay } from '@h0/core/api/retry';
import { QueryClient } from '@tanstack/react-query';

/** One client per app. Rate-limit aware retries come from @h0/core (v1 behaviour, PITFALLS "Rate limits"). */
export function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: queryRetry, retryDelay: queryRetryDelay, refetchOnWindowFocus: true },
      mutations: { retry: false },
    },
  });
}
