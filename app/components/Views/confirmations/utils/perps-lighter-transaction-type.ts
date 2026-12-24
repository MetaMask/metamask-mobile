import type {
  PerpsEvmCall,
  PerpsProviderType,
} from '@metamask/perps-controller';
import {
  TransactionMeta,
  TransactionType,
} from '@metamask/transaction-controller';
import { PERPS_LIGHTER_DEPOSIT_TYPES } from '../../../../util/transactions/perps';

export type PerpsProviderSelection = PerpsProviderType;

/**
 * Transaction type for the provider the user picked, or undefined when the
 * current transaction is not a Perps deposit, withdraw, or deposit-and-order.
 *
 * Deposit and deposit-and-order follow `destination`. Withdraw follows
 * `source`. Hyperliquid keeps the existing types.
 *
 * @param options - Current type and the two selectors on the amount screen.
 * @param options.currentType - Type on the open confirmation.
 * @param options.destination - Receive-to choice on a deposit.
 * @param options.source - From choice on a withdraw.
 * @returns The type to store, or undefined when this confirmation is unchanged.
 */
export function perpsTransactionTypeForSelection({
  currentType,
  destination,
  source,
}: {
  currentType: string | undefined;
  destination: PerpsProviderSelection;
  source: PerpsProviderSelection;
}): TransactionType | undefined {
  if (
    currentType === TransactionType.perpsDeposit ||
    currentType === TransactionType.perpsLighterDeposit
  ) {
    return destination === 'lighter'
      ? TransactionType.perpsLighterDeposit
      : TransactionType.perpsDeposit;
  }

  if (
    currentType === TransactionType.perpsDepositAndOrder ||
    currentType === TransactionType.perpsLighterDepositAndOrder
  ) {
    return destination === 'lighter'
      ? TransactionType.perpsLighterDepositAndOrder
      : TransactionType.perpsDepositAndOrder;
  }

  if (
    currentType === TransactionType.perpsWithdraw ||
    currentType === TransactionType.perpsLighterWithdraw
  ) {
    return source === 'lighter'
      ? TransactionType.perpsLighterWithdraw
      : TransactionType.perpsWithdraw;
  }

  return undefined;
}

/**
 * Provider shown for a transaction type. Lighter types select Lighter.
 * Every other type, including the Hyperliquid Perps types, selects
 * Hyperliquid.
 *
 * @param type - Type on the open confirmation.
 * @returns The selector value that matches `type`.
 */
export function perpsProviderSelectionForType(
  type: string | undefined,
): PerpsProviderSelection {
  if (
    type === TransactionType.perpsLighterDeposit ||
    type === TransactionType.perpsLighterWithdraw ||
    type === TransactionType.perpsLighterDepositAndOrder
  ) {
    return 'lighter';
  }

  return 'hyperliquid';
}

/**
 * Perps withdraw type of a confirmation. The Perps withdraw is created as a
 * batch whose single nested transaction carries the type, so the type on the
 * confirmation itself is `batch`.
 *
 * @param transactionMeta - Open confirmation.
 * @returns The withdraw type, or undefined when this is not a Perps withdraw.
 */
export function getPerpsWithdrawType(
  transactionMeta:
    | Pick<TransactionMeta, 'type' | 'nestedTransactions'>
    | undefined,
):
  | TransactionType.perpsWithdraw
  | TransactionType.perpsLighterWithdraw
  | undefined {
  const types = [
    transactionMeta?.type,
    ...(transactionMeta?.nestedTransactions?.map(({ type }) => type) ?? []),
  ];

  return types.find(
    (
      type,
    ): type is
      | TransactionType.perpsWithdraw
      | TransactionType.perpsLighterWithdraw =>
      type === TransactionType.perpsWithdraw ||
      type === TransactionType.perpsLighterWithdraw,
  );
}

/**
 * True when `type` is a Lighter Perps deposit or deposit-and-order.
 *
 * @param type - Transaction type to check.
 * @returns Whether `type` is a Lighter Perps deposit.
 */
export function isLighterPerpsDeposit(
  type: TransactionType | string | undefined,
): boolean {
  return PERPS_LIGHTER_DEPOSIT_TYPES.some(
    (depositType) => depositType === type,
  );
}

/**
 * True when `transactionMeta` is any Lighter Perps deposit, deposit-and-order,
 * or withdraw (including batch withdraws whose nested transaction carries the
 * type).
 *
 * @param transactionMeta - Transaction metadata to inspect.
 * @returns Whether `transactionMeta` belongs to Lighter.
 */
export function isLighterPerpsTransaction(
  transactionMeta:
    | Pick<TransactionMeta, 'type' | 'nestedTransactions'>
    | undefined,
): boolean {
  return (
    perpsProviderSelectionForType(
      getPerpsWithdrawType(transactionMeta) ?? transactionMeta?.type,
    ) === 'lighter'
  );
}

/**
 * Converts confirmation nested transactions into `PerpsEvmCall` entries for
 * `PerpsController` deposit builders.
 *
 * @param nestedTransactions - Nested calls on the confirmation.
 * @returns EVM calls, or undefined if an existing call is incomplete.
 */
export function toPerpsEvmCalls(
  nestedTransactions: TransactionMeta['nestedTransactions'],
): PerpsEvmCall[] | undefined {
  const calls: PerpsEvmCall[] = [];
  for (const { data, to, value } of nestedTransactions ?? []) {
    if (!data || !to) {
      return undefined;
    }
    // An omitted EVM value sends no native currency.
    calls.push({ data, to, value: value ?? '0x0' });
  }
  return calls;
}
