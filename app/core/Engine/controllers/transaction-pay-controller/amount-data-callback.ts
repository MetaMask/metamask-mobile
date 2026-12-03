import {
  TransactionMeta,
  hasTransactionType,
} from '@metamask/transaction-controller';
import type {
  GetAmountDataRequest,
  GetAmountDataResponse,
} from '@metamask/transaction-pay-controller';
import type { Hex } from '@metamask/utils';
import {
  getPremiumDepositAuthorization,
  isPremiumDepositCandidate,
} from '../../../../components/UI/Money/utils/moneyAccountPremiumDeposit';
import { buildMoneyAccountDepositBatch } from '../../../../components/UI/Money/utils/moneyAccountTransactions';
import { MONEY_ACCOUNT_DEPOSIT_TYPES } from '../../../../components/Views/confirmations/constants/confirmations';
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
import Logger from '../../../../util/Logger';
import { isBridgeDepositTx } from '../../../../util/bridge/money-operations';
import { getProviderByChainId } from '../../../../util/notifications/methods/common';
import { prefixError } from '../../../../util/transactions/error-prefix';

const UPDATE_AMOUNT_DATA_ERROR_PREFIX = 'Update Amount Data: ';
const MONEY_ACCOUNT_DEPOSIT_ERROR_PREFIX = 'Money Account Deposit: ';

function isMoneyAccountDeposit(transaction: TransactionMeta): boolean {
  return hasTransactionType(transaction, MONEY_ACCOUNT_DEPOSIT_TYPES);
}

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

export async function getAmountData({
  amount,
  secondLeg,
  transaction,
}: GetAmountDataRequest): Promise<GetAmountDataResponse> {
  if (!isMoneyAccountDeposit(transaction)) {
    return { updates: [] };
  }

  const state = ReduxService.store.getState() as RootState;
  const baseVaultConfig = selectMoneyAccountVaultConfig(state);
  if (!baseVaultConfig) {
    return { updates: [] };
  }

  const chainIdHex = transaction.chainId as Hex;
  const provider = getProviderByChainId(chainIdHex);
  if (!provider) {
    return { updates: [] };
  }

  const rawAmount = BigInt(amount);

  try {
    const premiumVaultConfig =
      secondLeg && isPremiumDepositRoute(state, transaction)
        ? selectMoneyAccountPremiumVaultConfig(state)
        : undefined;
    const premiumAuthorization = premiumVaultConfig
      ? await getPremiumDepositAuthorization(
          chainIdHex,
          transaction.txParams.from,
          amount,
        ).catch((error: unknown) => {
          // CHOMP migrates an eligible account's base deposit to the premium vault.
          Logger.error(
            error as Error,
            'Premium deposit fell back to base vault',
          );
          return undefined;
        })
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
  } catch (error) {
    throw prefixError(error, UPDATE_AMOUNT_DATA_ERROR_PREFIX);
  }
}
