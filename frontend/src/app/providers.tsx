import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { DialogHost } from '@/components/ui/Dialog';
import { Toaster } from '@/components/ui/Toaster';
import { JobTray, PlanReviewHost } from '@/features/market/engineUi';
import { ApiError } from '@/lib/api/client';

export function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: (n, e) => {
          if (e instanceof ApiError && !e.retryable) return false;
          // rate limited for longer than a short wait: retrying only burns more of the budget
          if (e instanceof ApiError && (e.retryAfter ?? 0) > 30) return false;
          return n < 3;
        },
        // honour the backend's wait on 429, otherwise the usual 1 s, 2 s, 4 s … (max 30 s)
        retryDelay: (n, e) =>
          e instanceof ApiError && e.retryAfter !== undefined
            ? Math.min(30_000, (e.retryAfter + 1) * 1000)
            : Math.min(30_000, 1000 * 2 ** n),
        refetchOnWindowFocus: true,
      },
      mutations: { retry: false },
    },
  });
}

export function Providers({ client, children }: { client: QueryClient; children: ReactNode }) {
  return (
    <QueryClientProvider client={client}>
      {children}
      <Toaster />
      <DialogHost />
      <PlanReviewHost />
      <JobTray />
    </QueryClientProvider>
  );
}
