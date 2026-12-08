import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import {
  TransactionStatus,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import {
  selectLocalActivityItems,
  selectLocalTransactionGroups,
} from '../../../../selectors/activity';
import { selectLocalTransactions } from '../../../../selectors/transactionController';

const QUEUE_BLOCKING_STATUSES = new Set<string>([
  TransactionStatus.submitted,
  TransactionStatus.signed,
  'approved',
  'unapproved',
]);

/** Sender + chain, the scope a nonce competes in. */
const getSenderChainKey = (tx: TransactionMeta): string | undefined => {
  const from = tx.txParams?.from;
  if (!from) {
    return undefined;
  }
  // Lowercased: `equalsIgnoreCase` treated the sender as case-insensitive.
  return `${from.toLowerCase()}|${tx.chainId}`;
};

/**
 * Lowest blocking nonce per sender+chain across the local queue. Built once per
 * queue so each row is an O(1) lookup instead of a scan of every other row.
 */
function getLowestBlockingNonceBySenderChain(
  allLocalTxs: TransactionMeta[],
): Map<string, number> {
  const lowest = new Map<string, number>();

  for (const tx of allLocalTxs) {
    if (!QUEUE_BLOCKING_STATUSES.has(tx.status)) {
      continue;
    }
    const rawNonce = tx.txParams?.nonce;
    if (rawNonce === undefined || rawNonce === null) {
      continue;
    }
    const nonce = Number(rawNonce);
    if (Number.isNaN(nonce)) {
      continue;
    }
    const key = getSenderChainKey(tx);
    if (!key) {
      continue;
    }
    const current = lowest.get(key);
    if (current === undefined || nonce < current) {
      lowest.set(key, nonce);
    }
  }

  return lowest;
}

/**
 * Returns whether the pending transaction has the lowest nonce among all pending
 * transactions for the same sender+chain, which determines if it is "earliest".
 */
function computeIsEarliestNonce(
  tx: TransactionMeta,
  lowestBlockingNonceBySenderChain: Map<string, number>,
): boolean {
  const { txParams } = tx;
  if (
    !txParams?.from ||
    txParams.nonce === undefined ||
    txParams.nonce === null
  ) {
    return true;
  }

  const ownNonce = Number(txParams.nonce);
  if (Number.isNaN(ownNonce)) {
    return true;
  }

  const key = getSenderChainKey(tx);
  const lowestNonce = key
    ? lowestBlockingNonceBySenderChain.get(key)
    : undefined;

  // No lower blocking nonce in the queue means this one is next. The map holds
  // this transaction's own nonce too, so compare strictly rather than relying on
  // the entry being absent.
  return lowestNonce === undefined || ownNonce <= lowestNonce;
}

// Extension: useLocalTransactions
export function useLocalActivityItems() {
  const items = useSelector(selectLocalActivityItems);
  const groups = useSelector(selectLocalTransactionGroups);
  const localTransactions = useSelector(selectLocalTransactions);

  return useMemo(() => {
    const metas = localTransactions.filter((tx): tx is TransactionMeta =>
      Boolean(tx && typeof tx === 'object' && 'txParams' in tx),
    );
    const lowestBlockingNonceBySenderChain =
      getLowestBlockingNonceBySenderChain(metas);

    return items.map((item, index) => {
      const group = groups[index];
      if (!group) {
        return item;
      }

      return {
        ...item,
        isEarliestNonce: computeIsEarliestNonce(
          group.primaryTransaction,
          lowestBlockingNonceBySenderChain,
        ),
      };
    });
  }, [groups, items, localTransactions]);
}
