import {
  TransactionMeta,
  TransactionType,
  hasTransactionType,
} from '@metamask/transaction-controller';
import { Hex } from '@metamask/utils';
import { prefixError } from '../../../../../util/transactions/error-prefix';
import {
  updateMoneyAccountDepositTokenAmount,
  updateMoneyAccountWithdrawTokenAmount,
} from '../../../../UI/Money/utils/moneyAccountTransactions';
import { UpdateTransactionPayAmountCall } from '../../types/transactions';
import { MONEY_ACCOUNT_DEPOSIT_TYPES } from '../../constants/confirmations';
import { getLighterUsdcDepositAmountCalls } from '../../temp-lighter/lighter-usdc-deposit';
import { preparePredictDepositTransfer } from '../../../../UI/PredictNext';

/**
 * An update that wrote the transaction itself, so the caller commits nothing.
 *
 * - `written`: the transaction carries the new amount.
 * - `superseded`: a later update replaced this one and owns the transaction.
 */
export type WrittenPayAmountUpdate =
  | { kind: 'written' }
  | { kind: 'superseded' };

const DEPOSIT_ERROR_PREFIX = 'Money Account Deposit: ';
const WITHDRAW_ERROR_PREFIX = 'Money Account Withdrawal: ';

/**
 * Re-encodes the nested calls for transaction types that need bespoke amount
 * handling.
 *
 * This is the single junction where pay amount updates branch on transaction
 * type. Everything else stays generic in `useUpdateTransactionPayAmount`:
 * encoding the required asset amount, committing atomically, and the default
 * single-call token amount update.
 *
 * @param transactionMeta - Confirmation being updated.
 * @param amountHuman - Human-readable amount entered by the user.
 * @param accountOverride - Recipient override when the user picked another account.
 * @returns The calls to apply, `undefined` when no bespoke handling applies,
 * or a `WrittenPayAmountUpdate` when the bespoke handling wrote the
 * transaction itself.
 */
export async function getTransactionPayAmountCalls(
  transactionMeta: TransactionMeta,
  amountHuman: string,
  accountOverride?: Hex,
): Promise<
  UpdateTransactionPayAmountCall[] | WrittenPayAmountUpdate | undefined
> {
  if (hasTransactionType(transactionMeta, MONEY_ACCOUNT_DEPOSIT_TYPES)) {
    try {
      return await updateMoneyAccountDepositTokenAmount(
        transactionMeta,
        amountHuman,
      );
    } catch (error) {
      throw prefixError(error, DEPOSIT_ERROR_PREFIX);
    }
  }

  if (
    hasTransactionType(transactionMeta, [
      TransactionType.perpsLighterDeposit,
      TransactionType.perpsLighterDepositAndOrder,
    ])
  ) {
    return getLighterUsdcDepositAmountCalls(transactionMeta, amountHuman);
  }

  // A Lighter withdraw is quoted from its required asset, which holds the
  // amount. The nested transfer is only a placeholder, so there are no calls to
  // re-encode and only the required asset amount is committed by the caller.
  // Without this, the generic single-call update rewrites the transfer only and
  // the required asset stays at the amount it had when Lighter was selected.
  if (
    hasTransactionType(transactionMeta, [TransactionType.perpsLighterWithdraw])
  ) {
    return [];
  }

  if (
    hasTransactionType(transactionMeta, [TransactionType.moneyAccountWithdraw])
  ) {
    try {
      return await updateMoneyAccountWithdrawTokenAmount(
        transactionMeta,
        amountHuman,
        accountOverride,
      );
    } catch (error) {
      throw prefixError(error, WITHDRAW_ERROR_PREFIX);
    }
  }

  // The PredictNext deposit learns its recipient only on Continue: the
  // Predict API creates the deposit for the typed amount and answers the
  // venue's address. PredictNext writes the whole transfer, with a gas limit
  // for it, so there is nothing left to commit. A transfer PredictNext no
  // longer tracks must not fall through to the generic update: PredictNext
  // refuses it with the copy to show.
  //
  // `superseded` cannot happen from the deposit screen today:
  // CustomAmountInfo ignores Continue while an amount update runs, so no
  // second Continue starts on the transfer. It stays so a caller that does
  // overlap updates never commits over the newer one.
  if (
    hasTransactionType(transactionMeta, [TransactionType.predictKalshiDeposit])
  ) {
    const { superseded } = await preparePredictDepositTransfer(
      transactionMeta,
      amountHuman,
    );
    return { kind: superseded ? 'superseded' : 'written' };
  }

  return undefined;
}
