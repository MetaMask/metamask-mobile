import {
  hasTransactionType,
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import type { Hex } from '@metamask/utils';
import type { RootState } from '../../../../reducers';
import { decodeErc20Transfer } from '../../../../util/transactions/erc20-transfer';

/**
 * The deposit address a Money withdrawal pays, when it goes to a bank account.
 * Recognized by its recipient, so the transaction needs no type of its own.
 *
 * @param state - Redux state, which holds the saved deposit addresses.
 * @param transactionMeta - The transaction to read.
 * @returns The address, or undefined for any other transaction.
 */
export const getBankWithdrawDepositAddress = (
  state: RootState,
  transactionMeta: TransactionMeta,
): Hex | undefined => {
  if (
    !hasTransactionType(transactionMeta, [TransactionType.moneyAccountWithdraw])
  ) {
    return undefined;
  }
  const recipient = decodeErc20Transfer(
    transactionMeta.nestedTransactions?.at(-1)?.data,
    TransactionType.tokenMethodTransfer,
  )?.recipient;
  const autoramps =
    state.engine?.backgroundState?.RampsController?.withdrawalAutoramps ?? [];
  const isDepositAddress = autoramps.some(
    ({ depositAddress }) =>
      depositAddress && depositAddress.toLowerCase() === recipient,
  );
  return isDepositAddress ? (recipient as Hex) : undefined;
};
