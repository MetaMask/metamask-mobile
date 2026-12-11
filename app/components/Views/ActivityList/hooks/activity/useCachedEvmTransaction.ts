import { useMemo } from 'react';
import { useQueryClient, type InfiniteData } from '@tanstack/react-query';
import type {
  V5MultiAccountTransactionsResponse,
  V5TransactionRecord,
} from '@metamask/core-backend';

export const activityQueryKey = [
  'accounts',
  'transactions',
  'v5MultiAccount',
] as const;

type ActivityCacheData = InfiniteData<V5MultiAccountTransactionsResponse>;

/**
 * `chainId|hash` index over every cached page of one query entry.
 *
 * Rebuilt only when the cached `InfiniteData` object identity changes, which
 * react-query replaces on every write. Keyed by the cached object so each of
 * the (two) hooks that resolve a row for the activity list shares one index.
 */
const indexByCacheEntry = new WeakMap<
  ActivityCacheData,
  Map<string, V5TransactionRecord>
>();

function buildIndex(data: ActivityCacheData): Map<string, V5TransactionRecord> {
  const index = new Map<string, V5TransactionRecord>();

  for (const page of data.pages) {
    for (const record of page.data) {
      const tx = record?.tx;
      if (!tx) {
        continue;
      }

      const key = `${tx.chainId}|${tx.id.toLowerCase()}`;
      // First occurrence wins, matching the previous `.find()` scan order.
      if (!index.has(key)) {
        index.set(key, record);
      }
    }
  }

  return index;
}

function getIndex(data: ActivityCacheData): Map<string, V5TransactionRecord> {
  const cached = indexByCacheEntry.get(data);
  if (cached) {
    return cached;
  }

  const index = buildIndex(data);
  indexByCacheEntry.set(data, index);
  return index;
}

export function useCachedEvmTransaction({
  chainId,
  txHash,
}: {
  chainId: string | undefined;
  txHash: string | undefined;
}) {
  const queryClient = useQueryClient();

  return useMemo(() => {
    if (!chainId?.startsWith('eip155:') || !txHash) {
      return undefined;
    }

    const key = `${chainId}|${txHash.toLowerCase()}`;
    const cachedQueries = queryClient.getQueriesData<ActivityCacheData>({
      queryKey: activityQueryKey,
    });

    for (const [, cachedData] of cachedQueries) {
      if (!cachedData?.pages) {
        continue;
      }

      const transaction = getIndex(cachedData).get(key);
      if (transaction) {
        return transaction;
      }
    }

    return undefined;
  }, [chainId, queryClient, txHash]);
}
