import { TransactionType } from '@metamask/transaction-controller';

export const PREDICT_DEPOSIT_TYPES: readonly TransactionType[] = [
  TransactionType.predictDeposit,
  TransactionType.predictDepositAndOrder,
  TransactionType.predictKalshiDeposit,
];

export const PREDICT_STANDALONE_DEPOSIT_TYPES = PREDICT_DEPOSIT_TYPES.filter(
  (type) => type !== TransactionType.predictDepositAndOrder,
);
