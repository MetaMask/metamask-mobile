import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { useInfiniteQuery, type InfiniteData } from '@tanstack/react-query';
import { BigNumber } from 'bignumber.js';
import {
  hasTransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import type { CaipAccountId, CaipChainId } from '@metamask/utils';
import type { OrderFill } from '@metamask/perps-controller';
import Engine from '../../../../../core/Engine';
import { settleHistoryLegs } from '../../../../UI/Perps/utils/settleHistoryLegs';
import { MINUTE } from '../../../../../constants/time';
import { selectPerpsProvider } from '../../../../UI/Perps/selectors/perpsController';
import { selectSelectedAccountGroupEvmInternalAccount } from '../../../../../selectors/multichainAccounts/accountTreeController';
import { selectNonReplacedTransactions } from '../../../../../selectors/transactionController';
import { areAddressesEqual } from '../../../../../util/address';
import {
  PERPS_ALL_DEPOSIT_TYPES,
  PERPS_WITHDRAW_TYPES,
} from '../../../../../util/transactions/perps';
import {
  MAX_LOOKBACK_MS,
  PAGE_WINDOW_MS,
} from '../../../../UI/Perps/constants/perpsConfig';
import type { PerpsTransaction } from '../../../../UI/Perps/types/transactionHistory';
import {
  transformFillsToTransactions,
  transformFundingToTransactions,
  transformOrdersToTransactions,
  transformUserHistoryToTransactions,
  transformWalletPerpsDepositsToTransactions,
  transformWithdrawalRequestsToTransactions,
  walletPerpsWithdrawalsToRequests,
} from '../../../../UI/Perps/utils/transactionTransforms';

interface PerpsActivityPage {
  transactions: PerpsTransaction[];
  /**
   * Raw fills are carried on the page so the Aggregated control can re-render the list
   * without refetching; they are turned into transactions when the list is assembled.
   */
  fills: OrderFill[];
  nextCursor?: number;
}

const providerUnavailableMessage = 'Perps provider unavailable';
const providerReadyRetryLimit = 20;
const providerReadyRetryDelayMs = 250;

function dedupeById(transactions: PerpsTransaction[]) {
  const seen = new Set<string>();
  return transactions.filter((transaction) => {
    if (seen.has(transaction.id)) {
      return false;
    }
    seen.add(transaction.id);
    return true;
  });
}

async function fetchPerpsActivityPage({
  accountId,
  cursor,
}: {
  accountId?: CaipAccountId;
  cursor?: number;
}) {
  const controller = Engine.context.PerpsController;
  const provider = controller?.getActiveProviderOrNull();
  if (!controller || !provider) {
    throw new Error(providerUnavailableMessage);
  }

  const now = Date.now();
  const maxStartTime = now - MAX_LOOKBACK_MS;

  if (cursor !== undefined) {
    if (cursor <= maxStartTime) {
      return { transactions: [], fills: [] };
    }

    const startTime = Math.max(cursor - PAGE_WINDOW_MS, maxStartTime);
    const olderFunding = await provider.getFunding({
      accountId,
      startTime,
      endTime: cursor,
    });
    const nextCursor = cursor - PAGE_WINDOW_MS;

    return {
      transactions: transformFundingToTransactions(olderFunding),
      fills: [],
      nextCursor: nextCursor > maxStartTime ? nextCursor : undefined,
    };
  }

  // One failing leg (e.g. a venue's order history in aggregated mode) must
  // not blank the whole list.
  const { fills, orders, funding, userHistory } = await settleHistoryLegs(
    {
      fills: controller.getOrderFills(
        { accountId, aggregateByTime: false },
        { forceRefresh: true },
      ),
      orders: controller.getOrders({ accountId }, { forceRefresh: true }),
      funding: controller.getFunding({ accountId }, { forceRefresh: true }),
      userHistory: provider.getUserHistory({ accountId }),
    },
    'Perps activity',
  );

  const orderMap = new Map(orders.map((order) => [order.orderId, order]));
  const fillSizeByOrderId = new Map<string, BigNumber>();
  for (const fill of fills) {
    if (!fill.orderId) {
      continue;
    }
    const current = fillSizeByOrderId.get(fill.orderId) ?? new BigNumber(0);
    fillSizeByOrderId.set(fill.orderId, current.plus(fill.size || '0'));
  }

  // Attaching detailedOrderType keeps the TP/SL pill on the trade rows.
  const enrichedFills = fills.map((fill) => ({
    ...fill,
    detailedOrderType: orderMap.get(fill.orderId)?.detailedOrderType,
  }));

  const transactions = dedupeById([
    ...transformOrdersToTransactions(orders, fillSizeByOrderId),
    ...transformFundingToTransactions(funding),
    ...transformUserHistoryToTransactions(userHistory),
  ]);

  const nextCursor = now - PAGE_WINDOW_MS;
  return {
    transactions,
    fills: enrichedFills,
    nextCursor: nextCursor > maxStartTime ? nextCursor : undefined,
  };
}

function flattenPages(data?: InfiniteData<PerpsActivityPage>) {
  if (!data) {
    return [];
  }

  const seen = new Set<string>();
  const transactions: PerpsTransaction[] = [];
  for (const page of data.pages) {
    for (const transaction of page.transactions) {
      if (seen.has(transaction.id)) {
        continue;
      }
      seen.add(transaction.id);
      transactions.push(transaction);
    }
  }

  return transactions.sort((left, right) => right.timestamp - left.timestamp);
}

/**
 * Collects the raw fills across loaded pages. Every execution is kept: the provider does not
 * expose an id that identifies one, and two legitimate fills of the same order can share
 * timestamp, size and price, so any content-derived key would drop real executions.
 */
function flattenFills(data?: InfiniteData<PerpsActivityPage>) {
  if (!data) {
    return [];
  }

  return data.pages.flatMap((page) => page.fills ?? []);
}

/**
 * How the trade rows present an order that HyperLiquid filled in several pieces:
 * `aggregated` collapses them into the one trade the user placed, `individual` lists every
 * execution on its own row.
 */
export type PerpsFillDisplay = 'aggregated' | 'individual';

export interface UsePerpsActivityQueryOptions {
  /** Defaults to `aggregated`. */
  fillDisplay?: PerpsFillDisplay;
}

export function usePerpsActivityQuery(
  accountId: CaipAccountId | undefined,
  enabled: boolean,
  { fillDisplay = 'aggregated' }: UsePerpsActivityQueryOptions = {},
) {
  const activeProvider = useSelector(selectPerpsProvider);
  const query = useInfiniteQuery({
    // Provider mode is part of the key so switching between aggregated and a
    // single venue never shows the other mode's cached rows.
    queryKey: ['perpsActivity', accountId ?? null, activeProvider ?? null],
    queryFn: ({ pageParam }: { pageParam: number | undefined }) =>
      fetchPerpsActivityPage({ accountId, cursor: pageParam }),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (lastPage: PerpsActivityPage) => lastPage.nextCursor,
    enabled,
    retry: (failureCount, error) =>
      error instanceof Error &&
      error.message === providerUnavailableMessage &&
      failureCount < providerReadyRetryLimit,
    retryDelay: providerReadyRetryDelayMs,
    staleTime: 5 * MINUTE,
  });

  const walletTransactions = useSelector(selectNonReplacedTransactions);
  const selectedAddress = useSelector(
    selectSelectedAccountGroupEvmInternalAccount,
  )?.address;

  const { walletDeposits, walletWithdrawals } = useMemo(() => {
    if (!selectedAddress) {
      return {
        walletDeposits: [] as PerpsTransaction[],
        walletWithdrawals: [] as PerpsTransaction[],
      };
    }

    const deposits: TransactionMeta[] = [];
    const withdrawals: TransactionMeta[] = [];
    for (const transaction of walletTransactions) {
      if (
        !areAddressesEqual(transaction.txParams?.from ?? '', selectedAddress)
      ) {
        continue;
      }
      if (hasTransactionType(transaction, PERPS_ALL_DEPOSIT_TYPES)) {
        deposits.push(transaction);
      } else if (hasTransactionType(transaction, PERPS_WITHDRAW_TYPES)) {
        withdrawals.push(transaction);
      }
    }

    return {
      walletDeposits: transformWalletPerpsDepositsToTransactions(deposits),
      walletWithdrawals: transformWithdrawalRequestsToTransactions(
        walletPerpsWithdrawalsToRequests(withdrawals),
      ),
    };
  }, [selectedAddress, walletTransactions]);

  const transactions = useMemo(() => {
    // Transforming here rather than in the query keeps the Aggregated control instant:
    // flipping it re-renders from cached fills instead of refetching.
    const fillTransactions = transformFillsToTransactions(
      flattenFills(query.data),
      { aggregate: fillDisplay === 'aggregated' },
    );
    const rest = flattenPages(query.data);
    const walletChainIdByHash = new Map<string, CaipChainId>();
    for (const tx of [...walletDeposits, ...walletWithdrawals]) {
      const hash = tx.depositWithdrawal?.txHash?.toLowerCase?.()?.trim();
      if (hash && tx.chainId) {
        walletChainIdByHash.set(hash, tx.chainId);
      }
    }
    const restWithChain = rest.map((tx) => {
      if (tx.chainId) {
        return tx;
      }
      const hash = tx.depositWithdrawal?.txHash?.toLowerCase?.()?.trim();
      const walletChainId = hash ? walletChainIdByHash.get(hash) : undefined;
      return walletChainId ? { ...tx, chainId: walletChainId } : tx;
    });
    const restHashes = new Set(
      restWithChain
        .map((tx) => tx.depositWithdrawal?.txHash?.toLowerCase?.()?.trim())
        .filter((hash): hash is string => Boolean(hash)),
    );
    const extra = [...walletDeposits, ...walletWithdrawals].filter((tx) => {
      const hash = tx.depositWithdrawal?.txHash?.toLowerCase?.()?.trim() ?? '';
      return hash === '' || !restHashes.has(hash);
    });
    return [...fillTransactions, ...restWithChain, ...extra].sort(
      (left, right) => right.timestamp - left.timestamp,
    );
  }, [query.data, walletDeposits, walletWithdrawals, fillDisplay]);

  return {
    ...query,
    transactions,
  };
}
