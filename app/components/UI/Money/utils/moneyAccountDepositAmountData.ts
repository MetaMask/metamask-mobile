import type { TransactionMeta } from '@metamask/transaction-controller';
import type {
  GetAmountDataRequest,
  GetAmountDataResponse,
} from '@metamask/transaction-pay-controller';
import ReduxService from '../../../../core/redux/ReduxService';
import { RootState } from '../../../../reducers';
import {
  selectMoneyAccountPremiumVaultConfig,
  selectMoneyAccountVaultConfig,
} from '../../../../selectors/featureFlagController/moneyAccount';
import {
  selectTransactionPayFiatPaymentByTransactionId,
  selectTransactionPayIsMaxAmountByTransactionId,
} from '../../../../selectors/transactionPayController';
import { isBridgeDepositTx } from '../../../../util/bridge/money-operations';
import { getProviderByChainId } from '../../../../util/notifications/methods/common';
import { prefixError } from '../../../../util/transactions/error-prefix';
import {
  getPremiumDepositAuthorization,
  isPremiumDepositCandidate,
} from './moneyAccountPremiumDeposit';
import { buildMoneyAccountDepositBatch } from './moneyAccountTransactions';

const MONEY_ACCOUNT_DEPOSIT_ERROR_PREFIX = 'Money Account Deposit: ';

// Max, fiat, and deposits queued behind a swap or bridge are excluded from
// direct premium routing. Keep the base teller even if Core requests a second leg.
function isPremiumDepositRoute(
  state: RootState,
  transaction: TransactionMeta,
): boolean {
  return (
    isPremiumDepositCandidate(state, transaction.chainId) &&
    !selectTransactionPayIsMaxAmountByTransactionId(state, transaction.id) &&
    !transaction.metamaskPay?.fiat?.orderId &&
    !selectTransactionPayFiatPaymentByTransactionId(state, transaction.id)
      ?.orderId &&
    !isBridgeDepositTx(transaction)
  );
}

/**
 * Builds updated approve + deposit calldata for a Money Account deposit amount,
 * switching to the premium teller with a Sentinel signature on eligible second legs.
 */
export async function getMoneyAccountDepositAmountData({
  amount,
  secondLeg,
  transaction,
}: GetAmountDataRequest): Promise<GetAmountDataResponse> {
  const state = ReduxService.store.getState();
  const baseVaultConfig = selectMoneyAccountVaultConfig(state);
  if (!baseVaultConfig) {
    return { updates: [] };
  }

  const chainIdHex = transaction.chainId;
  const provider = getProviderByChainId(chainIdHex);
  if (!provider) {
    return { updates: [] };
  }

  const rawAmount = BigInt(amount);

  const premiumVaultConfig =
    secondLeg && isPremiumDepositRoute(state, transaction)
      ? selectMoneyAccountPremiumVaultConfig(state)
      : undefined;
  const premiumAuthorization = premiumVaultConfig
    ? await getPremiumDepositAuthorization(
        chainIdHex,
        transaction.txParams.from,
        amount,
      )
    : undefined;
  const vaultConfig =
    premiumVaultConfig && premiumAuthorization
      ? premiumVaultConfig
      : baseVaultConfig;
  const buildResult = await buildMoneyAccountDepositBatch({
    amount: rawAmount,
    chainId: chainIdHex,
    boringVault: vaultConfig.boringVault,
    tellerAddress: vaultConfig.tellerAddress,
    accountantAddress: vaultConfig.accountantAddress,
    lensAddress: vaultConfig.lensAddress,
    provider,
    ...(premiumAuthorization && { premiumAuthorization }),
  }).catch((error: unknown) => {
    throw prefixError(error, MONEY_ACCOUNT_DEPOSIT_ERROR_PREFIX);
  });

  const approveData = buildResult.approveTx.params.data;
  const depositData = buildResult.depositTx.params.data;
  if (!approveData || !depositData) {
    throw new Error('Missing calldata in deposit batch result');
  }

  return {
    updates: [
      { nestedTransactionIndex: 0, data: approveData },
      {
        nestedTransactionIndex: 1,
        data: depositData,
        ...(secondLeg && { to: buildResult.depositTx.params.to }),
      },
    ],
  };
}
