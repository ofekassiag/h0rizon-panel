describe('rate limits', () => {
  it('turns Calagopus 429s into plain text with the wait', async () => {
    const { toApiError } = await import('./client');
    const e = toApiError(429, { errors: ['you are ratelimited, retry in 42s'] });
    expect(e.message).toBe('Too many requests. Try again in 42 seconds.');
    expect(e.retryAfter).toBe(42);
    expect(e.retryable).toBe(true);
    expect(toApiError(429, { errors: ['slow down'] }).message).toBe(
      'Too many requests. Try again in a moment.',
    );
    expect(toApiError(400, { errors: ['retry in 5s'] }).retryAfter).toBeUndefined();
  });

  it('does not retry long rate limits and waits as told for short ones', async () => {
    const { makeQueryClient } = await import('@/app/providers');
    const { toApiError } = await import('./client');
    const q = makeQueryClient().getDefaultOptions().queries as {
      retry: (n: number, e: unknown) => boolean;
      retryDelay: (n: number, e: unknown) => number;
    };
    const long = toApiError(429, { errors: ['you are ratelimited, retry in 120s'] });
    const short = toApiError(429, { errors: ['you are ratelimited, retry in 4s'] });
    expect(q.retry(0, long)).toBe(false);
    expect(q.retry(0, short)).toBe(true);
    expect(q.retryDelay(0, short)).toBe(5000);
    expect(q.retryDelay(2, new Error('x'))).toBe(4000);
  });
});
