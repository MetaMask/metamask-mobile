import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useIsFocused } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import {
  useInfiniteQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
import { toChecksumHexAddress } from '@metamask/controller-utils';
import type { V1AccountTransactionsResponse } from '@metamask/core-backend';
import { apiClient } from '../../../../core/apiClient';
import {
  annotateTrace,
  trace,
  TraceName,
  TraceOperation,
} from '../../../../util/trace';
import { selectMoneyAccountDisplayAddress } from '../../../../selectors/moneyAccountLifecycleController';
import {
  selectMoneyAccountPremiumVaultConfig,
  selectMoneyAccountVaultConfig,
} from '../../../../selectors/featureFlagController/moneyAccount';
import {
  selectMoneyCardActivityCashbackMultisendContracts,
  selectMoneyEnableHistoricalVaultShareValuationsFlag,
} from '../selectors/featureFlags';
import { MUSD_MONEY_ACCOUNT_CHAIN_IDS } from '../../Earn/constants/musd';
import { MINUTE } from '../../../../constants/time';
import type {
  AccountsApiActivity,
  MoneyActivitySurface,
} from '../types/moneyActivity';
import {
  oldestRawActivityTime,
  parseAccountsApiActivity,
  type VaultShareToken,
} from '../utils/accountsApi';
import {
  readCachedFirstPage,
  writeCachedFirstPage,
} from '../utils/moneyActivityCache';
import { useMoneyActivityValuations } from './useMoneyActivityValuations';

interface UseMoneyAccountApiActivityOptions {
  enabled?: boolean;
  refetchIntervalMs?: number | false;
  surface?: MoneyActivitySurface;
}

export interface UseMoneyAccountApiActivityResult {
  activity: AccountsApiActivity[];
  /**
   * Pagination watermark in epoch ms. Merged activity older than this may have
   * un-fetched API rows that belong above it, so we withhold until more
   * pages load. Once all data has been fetched we set this to `Number.NEGATIVE_INFINITY`
   */
  watermark: number;
  /** True once the last page has been fetched — the activity list is exhaustive. */
  isComplete: boolean;
  /** Number of Accounts-API pages fetched so far. */
  pageCount: number;
  /** True while more pages remain to be fetched (false once the query errors). */
  hasMore: boolean;
  /**
   * Fetch the next page; no-op if a fetch is in flight, none remain, or the
   * query errored (use `refetch` to recover from an error).
   */
  loadMore: () => void;
  /** True while a follow-up (non-initial) page is being fetched. */
  isLoadingMore: boolean;
  isLoading: boolean;
  isValuationSettling: boolean;
  error: boolean;
  refetch: () => void;
}

const EMPTY_ACTIVITY: AccountsApiActivity[] = [];
const EMPTY_PAGES: V1AccountTransactionsResponse[] = [];
const EMPTY_PAGE_ACTIVITY: AccountsApiActivity[][] = [];
const EMPTY_VAULT_SHARE_TOKENS: VaultShareToken[] = [];

const ACCOUNT_ACTIVITY_QUERY_OPTIONS = {
  chainIds: MUSD_MONEY_ACCOUNT_CHAIN_IDS,
  sortDirection: 'DESC' as const,
};

export const MONEY_ACTIVITY_FETCH_TIMEOUT_MS = 5000;

class MoneyActivityFetchTimeoutError extends Error {
  constructor() {
    super('Money activity fetch timed out');
    this.name = 'MoneyActivityFetchTimeoutError';
  }
}

/**
 * Off-device MetaMask Card activity (spends and cashback) for the primary Money
 * account, sourced from the Accounts API via the shared {@link apiClient} (same
 * client/auth path as the unified activity list). Both kinds arrive in one
 * response — `parseAccountsApiActivity` splits them by type.
 *
 * Pages are fetched as we need them: the first page
 * backs the home preview, and `loadMore` pulls the rest as the full list is
 * scrolled. The `watermark` tells the consumer how far down the merged list is
 * complete and safe to display.
 */
export function useMoneyAccountApiActivity({
  enabled: callerEnabled = true,
  refetchIntervalMs = false,
  surface = 'unknown',
}: UseMoneyAccountApiActivityOptions = {}): UseMoneyAccountApiActivityResult {
  const rawAddress = useSelector(selectMoneyAccountDisplayAddress);
  const cashbackMultisendContracts = useSelector(
    selectMoneyCardActivityCashbackMultisendContracts,
  );
  const standardVault = useSelector(selectMoneyAccountVaultConfig);
  const premiumVault = useSelector(selectMoneyAccountPremiumVaultConfig);
  const historicalValuationsEnabled = useSelector(
    selectMoneyEnableHistoricalVaultShareValuationsFlag,
  );
  const vaultShareTokens = useMemo(() => {
    if (!historicalValuationsEnabled) {
      return EMPTY_VAULT_SHARE_TOKENS;
    }

    const tokens: VaultShareToken[] = [];
    if (standardVault) {
      tokens.push({
        chainId: standardVault.chainId,
        address: standardVault.boringVault,
      });
    }
    if (premiumVault) {
      tokens.push({
        chainId: premiumVault.chainId,
        address: premiumVault.boringVault,
      });
    }
    return tokens;
  }, [historicalValuationsEnabled, premiumVault, standardVault]);
  const moneyAddress = rawAddress ? toChecksumHexAddress(rawAddress) : '';
  const enabled = moneyAddress !== '' && callerEnabled;
  const isFocused = useIsFocused();

  // Reuse the client's query key (cursor-free) so all pages share one cache
  // entry and the home preview and full list don't refetch each other's pages.
  const queryOptions = apiClient.accounts.getV1AccountTransactionsQueryOptions(
    moneyAddress,
    ACCOUNT_ACTIVITY_QUERY_OPTIONS,
  );
  const queryClient = useQueryClient();
  const queryKeyRef = useRef(queryOptions.queryKey);
  queryKeyRef.current = queryOptions.queryKey;
  const moneyAddressRef = useRef(moneyAddress);
  moneyAddressRef.current = moneyAddress;

  // `initialDataUpdatedAt` carries the write time, so the `staleTime` below
  // still decides whether a background refetch runs — the freshness policy is
  // unchanged, only the starting point.
  const cachedFirstPage = useMemo(
    () => (enabled ? readCachedFirstPage(moneyAddress) : undefined),
    [enabled, moneyAddress],
  );

  const query = useInfiniteQuery({
    queryKey: queryOptions.queryKey,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }: { pageParam?: string }) => {
      // `useMoneyActivityItems` auto-fills pages serially, so `is_initial_page`
      // separates the request gating time-to-content from those behind it.
      const page = await trace(
        {
          name: TraceName.MoneyActivityFetch,
          op: TraceOperation.MoneyAccountDataFetch,
          tags: { is_initial_page: pageParam === undefined, surface },
        },
        async (context) => {
          let timeoutId: ReturnType<typeof setTimeout> | undefined;
          const timeout = new Promise<never>((_resolve, reject) => {
            timeoutId = setTimeout(
              () => reject(new MoneyActivityFetchTimeoutError()),
              MONEY_ACTIVITY_FETCH_TIMEOUT_MS,
            );
          });

          try {
            const response = await Promise.race([
              apiClient.accounts.fetchV1AccountTransactions(moneyAddress, {
                ...ACCOUNT_ACTIVITY_QUERY_OPTIONS,
                cursor: pageParam,
              }),
              timeout,
            ]);
            annotateTrace(context, {
              row_count: response.data?.length ?? 0,
              has_next_page: response.pageInfo?.hasNextPage ?? false,
            });
            return response;
          } catch (error) {
            if (error instanceof MoneyActivityFetchTimeoutError) {
              annotateTrace(context, { timed_out: true });
            }
            throw error;
          } finally {
            if (timeoutId !== undefined) {
              clearTimeout(timeoutId);
            }
          }
        },
      );

      // Outside the span: serialising is our cost, not the request's, and
      // folding it in would inflate the metric the span exists to measure.
      if (pageParam === undefined) {
        writeCachedFirstPage(moneyAddress, page);
      }
      return page;
    },
    // Guard the cursor too: react-query only stops on `undefined`, so a
    // malformed page with `hasNextPage: true` but an empty cursor would
    // otherwise refetch the first page in a loop.
    getNextPageParam: (lastPage: V1AccountTransactionsResponse) =>
      lastPage.pageInfo?.hasNextPage && lastPage.pageInfo.cursor
        ? lastPage.pageInfo.cursor
        : undefined,
    enabled,
    staleTime: 5 * MINUTE,
    retry: false,
    initialData: cachedFirstPage
      ? { pages: [cachedFirstPage.page], pageParams: [undefined] }
      : undefined,
    initialDataUpdatedAt: cachedFirstPage?.cachedAt,
  });

  useEffect(() => {
    // Only poll while the activity surface is on screen; a background poll would
    // keep writing the cache and query state for a list nobody is looking at.
    if (!enabled || !refetchIntervalMs || !isFocused) {
      return undefined;
    }
    const pollFirstPage = async () => {
      const polledAddress = moneyAddress;
      try {
        const page = await apiClient.accounts.fetchV1AccountTransactions(
          polledAddress,
          ACCOUNT_ACTIVITY_QUERY_OPTIONS,
        );
        if (moneyAddressRef.current !== polledAddress) {
          return;
        }
        writeCachedFirstPage(polledAddress, page);
        queryClient.setQueryData<InfiniteData<V1AccountTransactionsResponse>>(
          queryKeyRef.current,
          (oldData) => {
            if (!oldData || oldData.pages.length === 0) {
              return oldData;
            }
            const oldFirstPage = oldData.pages[0];
            const existingHashes = new Set(
              (oldFirstPage.data ?? []).map((row) => row.hash?.toLowerCase()),
            );
            const newRows = (page.data ?? []).filter(
              (row) => row.hash && !existingHashes.has(row.hash.toLowerCase()),
            );
            const mergedFirstPage =
              newRows.length > 0
                ? {
                    ...oldFirstPage,
                    data: [...newRows, ...(oldFirstPage.data ?? [])],
                  }
                : oldFirstPage;
            return {
              ...oldData,
              pages: [mergedFirstPage, ...oldData.pages.slice(1)],
            };
          },
        );
      } catch {
        // The main query owns the error surface; keep the last page on a miss.
      }
    };
    const intervalId = setInterval(() => {
      void pollFirstPage();
    }, refetchIntervalMs);
    return () => clearInterval(intervalId);
  }, [enabled, isFocused, moneyAddress, queryClient, refetchIntervalMs]);

  const pages = query.data?.pages ?? EMPTY_PAGES;

  const pageActivities = useMemo(
    () =>
      pages.length === 0
        ? EMPTY_PAGE_ACTIVITY
        : pages.map((page) =>
            parseAccountsApiActivity(
              page,
              moneyAddress,
              cashbackMultisendContracts,
              vaultShareTokens,
            ),
          ),
    [pages, moneyAddress, cashbackMultisendContracts, vaultShareTokens],
  );

  const { getDisplayAmount, isSettling: isValuationSettling } =
    useMoneyActivityValuations({
      pageActivities,
      moneyAddress,
      vaultShareTokens,
      enabled: Boolean(historicalValuationsEnabled && enabled),
      surface,
    });

  const activity = useMemo(() => {
    if (pageActivities.length === 0) {
      return EMPTY_ACTIVITY;
    }
    // Dedupe across page boundaries: if the API cursor is ever inclusive (the
    // last row of one page repeated as the first of the next), the duplicate
    // would otherwise render twice and collide on the list's `id` key.
    const seen = new Set<string>();
    return pageActivities
      .flatMap((rows) =>
        rows.map((row): AccountsApiActivity => {
          const displayAmount = getDisplayAmount(row);
          return displayAmount ? { ...row, displayAmount } : row;
        }),
      )
      .filter((row) => {
        const key = `${row.kind}:${row.hash.toLowerCase()}`;
        if (seen.has(key)) {
          return false;
        }
        seen.add(key);
        return true;
      });
  }, [pageActivities, getDisplayAmount]);

  // "Complete" means no further pages will arrive, so the merged list can be
  // shown in full. This happens if:
  //   - the query is disabled (no money account) — nothing will ever be fetched;
  //   - the fetch errored (`retry: false`, so it won't recover on its own);
  //   - we've paged to the end (`hasNextPage === false`).
  const isComplete = !enabled || query.isError || query.hasNextPage === false;
  const watermark = useMemo(
    () =>
      isComplete ? Number.NEGATIVE_INFINITY : oldestRawActivityTime(pages),
    [pages, isComplete],
  );

  const { hasNextPage, isFetchingNextPage, fetchNextPage, isError } = query;
  // An errored query is terminal (`retry: false`), but `hasNextPage` is derived
  // from the last *successful* page and stays true — without the `isError`
  // guards every pagination driver (fill effects, onEndReached) would re-issue
  // the failed request in a loop. Recovery is via the explicit `refetch`.
  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage && !isError) {
      void fetchNextPage();
    }
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, isError]);

  return {
    activity,
    watermark,
    isComplete,
    pageCount: pages.length,
    hasMore: hasNextPage === true && !isError,
    loadMore,
    isLoadingMore: isFetchingNextPage,
    isLoading: query.isLoading,
    isValuationSettling,
    error: query.isError,
    refetch: query.refetch,
  };
}
