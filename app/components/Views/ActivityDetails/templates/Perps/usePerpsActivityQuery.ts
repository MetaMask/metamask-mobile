import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { useInfiniteQuery, type InfiniteData } from '@tanstack/react-query';
import {
  hasTransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import type { CaipAccountId, CaipChainId } from '@metamask/utils';
import {
  HistoryDiscoveryError,
  PERPS_ERROR_CODES,
  type Funding,
  type OrderFill,
} from '@metamask/perps-controller';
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
  buildFillSizeByOrderKey,
  getProviderOrderKey,
  transformFillsToTransactions,
  transformFundingToTransactions,
  transformOrdersToTransactions,
  transformUserHistoryToTransactions,
  transformWalletPerpsDepositsToTransactions,
  transformWithdrawalRequestsToTransactions,
  walletPerpsWithdrawalsToRequests,
} from '../../../../UI/Perps/utils/transactionTransforms';

export type PerpsActivityHistorySource =
  | 'fills'
  | 'orders'
  | 'funding'
  | 'userHistory';

export interface PerpsActivityHistoryFailure {
  source: PerpsActivityHistorySource;
  providerId?: HistoryDiscoveryError['failures'][number]['providerId'];
}

type HistoryPartial = HistoryDiscoveryError['partial'];
type HistoryPartialMethod = HistoryPartial['method'];

interface HistoryLeg<Row> {
  rows: Row[];
  failures: PerpsActivityHistoryFailure[];
}

/**
 * Rows carried by a partial-history failure when it came from the given read
 * method. `method` is keyed on the controller's partial-read union, so a
 * renamed or misspelled method fails to compile.
 */
function partialRowsFor(
  partial: HistoryPartial,
  method: HistoryPartialMethod,
): readonly unknown[] | undefined {
  return partial.method === method ? partial.rows : undefined;
}

async function recoverPartialHistory<Row>(
  read: Promise<Row[]>,
  source: PerpsActivityHistorySource,
  method: HistoryPartialMethod,
): Promise<HistoryLeg<Row>> {
  try {
    return { rows: await read, failures: [] };
  } catch (error) {
    if (error instanceof HistoryDiscoveryError) {
      const rows = partialRowsFor(error.partial, method);
      if (rows !== undefined) {
        return {
          rows: [...rows] as Row[],
          failures: error.failures
            .filter(
              ({ errorCode }) =>
                !(
                  method === 'getFunding' &&
                  errorCode === PERPS_ERROR_CODES.HISTORY_TRUNCATED
                ),
            )
            .map(({ providerId }) => ({
              source,
              providerId,
            })),
        };
      }
    }
    throw error;
  }
}

/** Inclusive windows recover other payments at the cutoff; flattenPages deduplicates the overlap. */
function nextFundingCursor(
  rows: Funding[],
  endTime: number,
  maxStartTime: number,
): number | undefined {
  const cursor = rows.reduce(
    (boundary, row) =>
      row.historyTruncated
        ? Math.max(boundary, Math.min(row.timestamp, endTime - 1))
        : boundary,
    endTime - PAGE_WINDOW_MS,
  );
  return cursor > maxStartTime ? cursor : undefined;
}

interface PerpsActivityPage {
  transactions: PerpsTransaction[];
  /**
   * Raw fills are carried on the page so the Aggregated control can re-render the list
   * without refetching; they are turned into transactions when the list is assembled.
   */
  fills: OrderFill[];
  historyFailures: PerpsActivityHistoryFailure[];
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
}): Promise<PerpsActivityPage> {
  const controller = Engine.context.PerpsController;
  const provider = controller?.getActiveProviderOrNull();
  if (!controller || !provider) {
    throw new Error(providerUnavailableMessage);
  }

  const now = Date.now();
  const maxStartTime = now - MAX_LOOKBACK_MS;
  const historyFailures: PerpsActivityHistoryFailure[] = [];
  // Otherwise venue implementations may return [] for an unavailable read.
  const strictOptions = { throwOnUnavailable: true };

  if (cursor !== undefined) {
    if (cursor <= maxStartTime) {
      return { transactions: [], fills: [], historyFailures: [] };
    }

    const startTime = Math.max(cursor - PAGE_WINDOW_MS, maxStartTime);
    const olderFunding = await recoverPartialHistory(
      provider.getFunding({
        accountId,
        startTime,
        endTime: cursor,
        ...strictOptions,
      }),
      'funding',
      'getFunding',
    );

    return {
      transactions: transformFundingToTransactions(olderFunding.rows),
      fills: [],
      historyFailures: olderFunding.failures,
      nextCursor: nextFundingCursor(olderFunding.rows, cursor, maxStartTime),
    };
  }

  // One failing leg (e.g. a venue's order history in aggregated mode) must
  // not blank the whole list.
  const settled = await settleHistoryLegs(
    {
      fills: recoverPartialHistory(
        controller.getOrderFills(
          { accountId, aggregateByTime: false, ...strictOptions },
          { forceRefresh: true },
        ),
        'fills',
        'getOrderFills',
      ),
      orders: controller.getOrders({ accountId }, { forceRefresh: true }),
      funding: recoverPartialHistory(
        controller.getFunding(
          { accountId, ...strictOptions },
          { forceRefresh: true },
        ),
        'funding',
        'getFunding',
      ),
      userHistory: recoverPartialHistory(
        provider.getUserHistory({ accountId, ...strictOptions }),
        'userHistory',
        'getUserHistory',
      ),
    },
    'Perps activity',
    (source) => historyFailures.push({ source }),
  );
  const emptyLeg = { rows: [], failures: [] };
  const {
    fills = emptyLeg,
    orders = [],
    funding = emptyLeg,
    userHistory = emptyLeg,
  } = settled;
  historyFailures.push(
    ...fills.failures,
    ...funding.failures,
    ...userHistory.failures,
  );

  // Keyed by providerId + orderId: venue-local order ids can collide in
  // aggregated mode.
  const orderMap = new Map(
    orders.map((order) => [getProviderOrderKey(order), order]),
  );
  const fillSizeByOrderKey = buildFillSizeByOrderKey(fills.rows);

  // Attaching detailedOrderType keeps the TP/SL pill on the trade rows.
  const enrichedFills = fills.rows.map((fill) => ({
    ...fill,
    detailedOrderType: orderMap.get(getProviderOrderKey(fill))
      ?.detailedOrderType,
  }));

  const transactions = dedupeById([
    ...transformOrdersToTransactions(orders, fillSizeByOrderKey),
    ...transformFundingToTransactions(funding.rows),
    ...transformUserHistoryToTransactions(userHistory.rows),
  ]);

  return {
    transactions,
    fills: enrichedFills,
    historyFailures,
    nextCursor: nextFundingCursor(funding.rows, now, maxStartTime),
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
      fetchPerpsActivityPage({
        accountId,
        cursor: pageParam,
      }),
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

  const historyFailures = useMemo(
    () => query.data?.pages.flatMap((page) => page.historyFailures) ?? [],
    [query.data],
  );

  return {
    ...query,
    transactions,
    historyFailures,
  };
}
