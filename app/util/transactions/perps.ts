import { TransactionType } from '@metamask/transaction-controller';

export const PERPS_LIGHTER_DEPOSIT_TYPES: TransactionType[] = [
  TransactionType.perpsLighterDeposit,
  TransactionType.perpsLighterDepositAndOrder,
];

export const PERPS_LIGHTER_WITHDRAW_TYPES: TransactionType[] = [
  TransactionType.perpsLighterWithdraw,
];

export const PERPS_DEPOSIT_TYPES: TransactionType[] = [
  TransactionType.perpsDeposit,
  TransactionType.perpsLighterDeposit,
];

export const PERPS_DEPOSIT_AND_ORDER_TYPES: TransactionType[] = [
  TransactionType.perpsDepositAndOrder,
  TransactionType.perpsLighterDepositAndOrder,
];

export const PERPS_ALL_DEPOSIT_TYPES: TransactionType[] = [
  ...PERPS_DEPOSIT_TYPES,
  ...PERPS_DEPOSIT_AND_ORDER_TYPES,
];

export const PERPS_WITHDRAW_TYPES: TransactionType[] = [
  TransactionType.perpsWithdraw,
  ...PERPS_LIGHTER_WITHDRAW_TYPES,
];

export const PERPS_TRANSACTION_TYPES: TransactionType[] = [
  ...PERPS_ALL_DEPOSIT_TYPES,
  ...PERPS_WITHDRAW_TYPES,
];
