export const TOKEN_WATCHLIST_QUERY_ROOT = 'tokenWatchlist';

/**
 * Cache scope used when no account group is selected yet. Entries under this
 * scope are never persisted, because they cannot be attributed to an account.
 */
export const NO_ACCOUNT_GROUP_CACHE_ID = 'no-account';

const accountCacheId = (accountGroupId: string | null | undefined): string =>
  accountGroupId ?? NO_ACCOUNT_GROUP_CACHE_ID;

/**
 * Query keys for the token watchlist. The base `hydrated` and `suggested`
 * arrays stay prefixes so broad invalidation still covers every account, and
 * each concrete key ends with the selected account group so cached data can
 * never answer for another account.
 */
export const tokenWatchlistQueryKeys = {
  all: [TOKEN_WATCHLIST_QUERY_ROOT] as const,
  blob: [TOKEN_WATCHLIST_QUERY_ROOT, 'blob'] as const,
  hydrated: [TOKEN_WATCHLIST_QUERY_ROOT, 'hydrated'] as const,
  suggested: (includeSpaceX: boolean) =>
    [
      TOKEN_WATCHLIST_QUERY_ROOT,
      'suggested',
      includeSpaceX ? 'with-spacex' : 'base',
    ] as const,
  hydratedFor: (accountGroupId?: string | null) =>
    [
      TOKEN_WATCHLIST_QUERY_ROOT,
      'hydrated',
      accountCacheId(accountGroupId),
    ] as const,
  suggestedFor: (includeSpaceX: boolean, accountGroupId?: string | null) =>
    [
      TOKEN_WATCHLIST_QUERY_ROOT,
      'suggested',
      includeSpaceX ? 'with-spacex' : 'base',
      accountCacheId(accountGroupId),
    ] as const,
};
