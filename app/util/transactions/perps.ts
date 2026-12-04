import { TransactionType } from '@metamask/transaction-controller';

export const PERPS_DEPOSIT_TYPES: TransactionType[] = [
  TransactionType.perpsDeposit,
  TransactionType.perpsDepositAndOrder,
  TransactionType.perpsLighterDeposit,
  TransactionType.perpsLighterDepositAndOrder,
];

export const PERPS_WITHDRAW_TYPES: TransactionType[] = [
  TransactionType.perpsLighterWithdraw,
  TransactionType.perpsWithdraw,
];

export const PERPS_TRANSACTION_TYPES: TransactionType[] = [
  ...PERPS_DEPOSIT_TYPES,
  ...PERPS_WITHDRAW_TYPES,
];
