import {
  TransactionMeta,
  TransactionType,
  hasTransactionType,
} from '@metamask/transaction-controller';
import { isEvmAccountType } from '@metamask/keyring-api';
import type { Hex } from '@metamask/utils';
import { getBankWithdrawDepositAddress } from '../../../../../components/UI/Money/utils/bankWithdrawal';
import { getMoneyAccountDepositAtomic } from '../../../../../components/UI/Money/utils/moneyAccountDepositAtomic';
import { MONEY_ACCOUNT_DEPOSIT_TYPES } from '../../../../../components/Views/confirmations/constants/confirmations';

import Engine from '../../../../Engine';
import ReduxService from '../../../../redux';
import { loadAssetsForAddresses } from '../../../../Assets/accountGroupAssetLoader';
import {
  isBridgeDepositTx,
  isBridgeWithdrawTx,
} from '../../../../../util/bridge/money-operations';

/**
 * Eagerly refresh native and token balances for the override account so that
 * balance checks in the confirmation UI have up-to-date data. Without this, an
 * account that was never selected would have empty/stale balance state on every
 * chain, causing false "insufficient funds" alerts.
 *
 * Delegates to the shared loader: calling the balance controllers directly here
 * did not work, because `AccountTrackerController.refresh` and
 * `TokenBalancesController.updateBalances` both narrow to the *selected* account
 * unless explicitly told otherwise, so the override account was never fetched.
 *
 * @param address - The override account's address.
 */
function refreshOverrideAccountBalances(address: string): void {
  loadAssetsForAddresses([address]).catch(() => {
    // Non-critical: the confirmation UI still renders, and the balance is
    // refreshed again by the ordinary polling paths.
  });
}

const MONEY_ACCOUNT_TRANSACTION_TYPES: readonly TransactionType[] = [
  ...MONEY_ACCOUNT_DEPOSIT_TYPES,
  TransactionType.moneyAccountWithdraw,
];

function isMoneyAccountTransaction(transaction: TransactionMeta): boolean {
  return hasTransactionType(transaction, MONEY_ACCOUNT_TRANSACTION_TYPES);
}

function isMoneyAccountWithdraw(transaction: TransactionMeta): boolean {
  return hasTransactionType(transaction, [
    TransactionType.moneyAccountWithdraw,
  ]);
}

/**
 * Seeds `accountOverride` on TransactionPayController with the globally
 * selected account when a new money-account (deposit/withdraw) transaction
 * is added and no override is already set. Skips non-EVM selected accounts.
 * Handles both single transactions (withdraw) and EIP-7702 batches (deposit),
 * where the `moneyAccountDeposit` type sits in `nestedTransactions`.
 * A withdrawal to a bank account is marked post-quote instead.
 */
export function handleUnapprovedTransactionAddedForMoneyAccount(
  transaction: TransactionMeta,
): void {
  if (!isMoneyAccountTransaction(transaction)) {
    return;
  }

  const { TransactionPayController, AccountsController } = Engine.context;

  /*
   * Deposit/withdraw transactions can be queued before or after a swap or bridge.
   * In this case the transactionConfig overrides are set by the bridge-status-controller
   */
  if (isBridgeDepositTx(transaction) || isBridgeWithdrawTx(transaction)) {
    return;
  }

  // The bank gets the money, not the selected account. There is no confirmation
  // screen to mark it post-quote, and publishing fails without that.
  if (
    getBankWithdrawDepositAddress(ReduxService.store.getState(), transaction)
  ) {
    TransactionPayController.setTransactionConfig(transaction.id, (config) => {
      config.isPostQuote = true;
      config.refundTo = transaction.txParams.from as Hex;
    });
    return;
  }

  const existingOverride =
    TransactionPayController.state.transactionData[transaction.id]
      ?.accountOverride;

  if (existingOverride) {
    return;
  }

  const selectedAccount = AccountsController.getSelectedAccount();

  if (!selectedAccount || !isEvmAccountType(selectedAccount.type)) {
    return;
  }

  TransactionPayController.setTransactionConfig(transaction.id, (config) => {
    config.accountOverride = selectedAccount.id;

    if (!isMoneyAccountWithdraw(transaction)) {
      config.isQuoteRequired = true;
      const atomic = getMoneyAccountDepositAtomic({
        state: ReduxService.store.getState(),
        transaction,
        isMaxAmount: false,
      });
      if (atomic !== undefined) {
        config.atomic = atomic;
      }
    }
  });

  refreshOverrideAccountBalances(selectedAccount.address);
}
