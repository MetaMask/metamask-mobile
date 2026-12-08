import {
  TransactionType,
  hasTransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';

import type {
  TransactionMetrics,
  TransactionMetricsBuilderRequest,
} from '../types';

const KALSHI_TRANSACTION_TYPES = [TransactionType.predictKalshiDeposit];

// MetaMask Pay derives the relay and Across types only from Polymarket's
// `predictDeposit` and `predictWithdraw`.
const POLYMARKET_TRANSACTION_TYPES = [
  TransactionType.predictDeposit,
  TransactionType.predictDepositAndOrder,
  TransactionType.predictWithdraw,
  TransactionType.predictClaim,
  TransactionType.predictRelayDeposit,
  TransactionType.predictAcrossDeposit,
  TransactionType.predictAcrossWithdraw,
];

const getVenueProperties = (
  transactionMeta: TransactionMeta,
): Record<string, string> | undefined => {
  if (hasTransactionType(transactionMeta, KALSHI_TRANSACTION_TYPES)) {
    return { venue: 'kalshi', predict_implementation: 'next' };
  }
  if (hasTransactionType(transactionMeta, POLYMARKET_TRANSACTION_TYPES)) {
    return { venue: 'polymarket', predict_implementation: 'legacy' };
  }
  return undefined;
};

/**
 * Adds `venue` and `predict_implementation` to the events of a Predict
 * transaction, read from its type. A MetaMask Pay step (a bridge or swap)
 * takes the venue of the Predict transaction it pays for.
 */
export function getPredictVenueMetricsProperties({
  transactionMeta,
  allTransactions,
}: TransactionMetricsBuilderRequest): TransactionMetrics {
  const parentTransaction = allTransactions.find((tx) =>
    tx.requiredTransactionIds?.includes(transactionMeta.id),
  );
  const properties =
    getVenueProperties(transactionMeta) ??
    (parentTransaction ? getVenueProperties(parentTransaction) : undefined);

  return { properties: properties ?? {}, sensitiveProperties: {} };
}
