import { useInfiniteQuery } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { useSelector } from 'react-redux';
import {
  type CaipAssetType,
  KnownCaipNamespace,
  parseCaipAssetType,
  toCaipAccountId,
} from '@metamask/utils';
import { apiClient } from '../../../core/apiClient';
import { selectEvmAddress } from '../../../selectors/accountsController';
import { selectSelectedAccountGroupEvmInternalAccount } from '../../../selectors/multichainAccounts/accountTreeController';
import { selectAllConfiguredEvmCaipNetworks } from '../../../selectors/networkController';
import {
  selectApiEvmTransactions,
  type ActivityListItem,
} from './helpers/transformations';
import { MINUTE } from '../../../constants/time';
import { selectExcludedActivityTransactionHashes } from '../../../selectors/transactionController';

type TransactionQueryOptions = ReturnType<
  typeof apiClient.accounts.getV5MultiAccountTransactionsInfiniteQueryOptions
>;
type QueryOptions = Extract<
  TransactionQueryOptions,
  { getNextPageParam: unknown }
>;

const maxPagesPerVisibleFetch = 5;

export const useTransactionsQuery = (filters?: {
  assetId?: CaipAssetType;
  enabled?: boolean;
}) => {
  const groupEvmAccount = useSelector(
    selectSelectedAccountGroupEvmInternalAccount,
  );
  const globalEvmAddress = useSelector(selectEvmAddress);
  /** Activity must load EVM history for the group's EVM account when e.g. Bitcoin is selected. */
  const evmAddress = (groupEvmAccount?.address ?? globalEvmAddress ?? '') || '';
  // Fetch history for every configured network — decoupled from
  // NetworkEnablementController so enabling/disabling a single network (e.g.
  // Predict enabling Polygon) never collapses the Activity feed to one network.
  const allNetworks = useSelector(selectAllConfiguredEvmCaipNetworks);
  const excludedTxHashes = useSelector(selectExcludedActivityTransactionHashes);

  const networks = useMemo(() => {
    if (filters?.assetId) {
      const { chainId } = parseCaipAssetType(filters.assetId);
      return allNetworks.filter((network) => network === chainId);
    }
    return allNetworks;
  }, [filters?.assetId, allNetworks]);

  const accountIds = useMemo(
    () =>
      evmAddress
        ? [toCaipAccountId(KnownCaipNamespace.Eip155, '0', evmAddress)]
        : [],
    [evmAddress],
  );

  const assetIds = useMemo(() => {
    if (!filters?.assetId) {
      return undefined;
    }
    // The API can name a native by another coin type, so natives stay
    // filtered on device (see isSameAsset).
    const { assetNamespace } = parseCaipAssetType(filters.assetId);
    return assetNamespace === 'slip44' ? undefined : [filters.assetId];
  }, [filters?.assetId]);

  const queryOptions =
    apiClient.accounts.getV5MultiAccountTransactionsInfiniteQueryOptions({
      accountIds,
      networks,
      assetIds,
      includeTxMetadata: true,
    }) as QueryOptions;

  const selectFn = useMemo(
    () =>
      selectApiEvmTransactions({
        address: evmAddress,
        excludedTxHashes,
        assetId: filters?.assetId,
      }),
    [evmAddress, excludedTxHashes, filters?.assetId],
  );

  // Returned as is: spreading it would read every field and turn off
  // TanStack's tracked re-renders for every caller.
  return useInfiniteQuery({
    ...queryOptions,
    select: selectFn,
    enabled:
      filters?.enabled !== false &&
      accountIds.length > 0 &&
      networks.length > 0,
    staleTime: 5 * MINUTE,
    retry: false,
  });
};

type TransactionsQueryResult = ReturnType<typeof useTransactionsQuery>;

/**
 * Fetches older pages until enough items are visible, at most
 * `maxPagesPerVisibleFetch` pages per call. Kept apart from
 * `useTransactionsQuery` so only callers that page read `isFetching`.
 */
export const useFetchNextVisiblePage = ({
  data,
  fetchNextPage,
  hasNextPage,
  isFetching,
}: Pick<
  TransactionsQueryResult,
  'data' | 'fetchNextPage' | 'hasNextPage' | 'isFetching'
>) =>
  useCallback(
    async (options?: {
      minVisibleItems?: number;
      countVisibleItems?: (items: ActivityListItem[]) => number;
    }) => {
      const minVisibleItems = options?.minVisibleItems ?? 1;
      const countVisibleItems =
        options?.countVisibleItems ??
        ((items: ActivityListItem[]) => items.length);
      // A running refresh would be returned instead of a new page.
      if (!hasNextPage || isFetching || minVisibleItems <= 0) {
        return;
      }

      async function fetchPages() {
        let visibleItemCount = countVisibleItems(
          data?.pages.flatMap((page) => page.data) ?? [],
        );
        let pageCount = data?.pages.length ?? 0;

        for (
          let pagesFetched = 0;
          pagesFetched < maxPagesPerVisibleFetch &&
          visibleItemCount < minVisibleItems;
          pagesFetched++
        ) {
          // Cancelling a running refresh would append older pages to stale data.
          const result = await fetchNextPage({ cancelRefetch: false });
          const pages = result.data?.pages ?? [];
          const nextPageCount = pages.length;
          if (nextPageCount <= pageCount) {
            break;
          }
          pageCount = nextPageCount;
          visibleItemCount = countVisibleItems(
            pages.flatMap((page) => page.data),
          );
          if (!result.hasNextPage) {
            break;
          }
        }
      }

      return fetchPages().catch(() => undefined);
    },
    [data?.pages, fetchNextPage, hasNextPage, isFetching],
  );
