import {
  CHAIN_IDS,
  TransactionMeta,
  TransactionStatus,
  type AuthorizationList,
  type BatchTransactionParams,
} from '@metamask/transaction-controller';
import {
  PaymentOverride,
  type GetPaymentOverrideDataRequest,
  type GetPaymentOverrideDataResponse,
} from '@metamask/transaction-pay-controller';
import type { Hex } from '@metamask/utils';
import BigNumber from 'bignumber.js';
import {
  getPremiumDepositAuthorization,
  isPremiumDepositCandidate,
} from '../../../../components/UI/Money/utils/moneyAccountPremiumDeposit';
import {
  buildMoneyAccountDepositBatch,
  buildMoneyAccountMultiVaultWithdrawBatch,
} from '../../../../components/UI/Money/utils/moneyAccountTransactions';
import { MUSD_DECIMALS } from '../../../../components/UI/Earn/constants/musd';
import Engine from '../../../../core/Engine';
import ReduxService from '../../../../core/redux/ReduxService';
import { RootState } from '../../../../reducers';
import {
  selectMoneyAccountPremiumVaultConfig,
  selectMoneyAccountVaultConfig,
} from '../../../../selectors/featureFlagController/moneyAccount';
import { selectPrimaryMoneyAccount } from '../../../../selectors/moneyAccountController';
import { getProviderByChainId } from '../../../../util/notifications/methods/common';
import { calcTokenValue } from '../../../../util/transactions';
import {
  getDelegationTransaction,
  type SignMessenger,
} from '../../../../util/transactions/delegation';

async function getMoneyAccountWithdrawPaymentOverrideData<
  T extends SignMessenger,
>(
  messenger: T,
  recipient: Hex,
  amountHuman: string,
  atomic: boolean,
): Promise<BatchTransactionParams[]> {
  const state = ReduxService.store.getState() as RootState;
  const primaryMoneyAccount = selectPrimaryMoneyAccount(state);
  const baseVaultConfig = selectMoneyAccountVaultConfig(state);
  const premiumVaultConfig = selectMoneyAccountPremiumVaultConfig(state);
  if (
    !primaryMoneyAccount?.address ||
    (!baseVaultConfig && !premiumVaultConfig)
  )
    return [];

  const moneyAccountAddress = primaryMoneyAccount.address as Hex;
  const chainId = CHAIN_IDS.MONAD as Hex;

  const provider = getProviderByChainId(chainId);
  if (!provider) return [];

  // ROUND_DOWN so Max / near-Max never requests more atomic units than the
  // withdrawable money-account balance (ROUND_UP was pushing past balance).
  const amount = BigInt(
    calcTokenValue(amountHuman, MUSD_DECIMALS)
      .decimalPlaces(0, BigNumber.ROUND_DOWN)
      .toFixed(0),
  );

  const { withdrawTxs, transferTx } =
    await buildMoneyAccountMultiVaultWithdrawBatch({
      amount,
      chainId,
      baseVaultConfig,
      premiumVaultConfig,
      moneyAccountAddress,
      recipient,
      provider,
    });

  const rawCalls: BatchTransactionParams[] = [
    ...withdrawTxs.map((tx) => ({
      to: tx.params.to,
      data: tx.params.data,
      value: tx.params.value,
    })),
    {
      to: transferTx.params.to,
      data: transferTx.params.data,
      value: transferTx.params.value,
    },
  ];

  // Non-atomic flows submit the raw calls directly as a sponsored batch after
  // Relay completion; the Money Account is already 7702-delegated so no fresh
  // delegation wrap is needed.
  if (!atomic) {
    return rawCalls;
  }

  const { NetworkController } = Engine.context;
  const networkClientId =
    NetworkController.findNetworkClientIdByChainId(chainId);

  const transactionMeta = {
    id: `money-account-withdraw-${Date.now()}`,
    chainId,
    networkClientId,
    status: TransactionStatus.unapproved,
    time: Date.now(),
    txParams: {
      from: moneyAccountAddress,
    },
    nestedTransactions: rawCalls,
  } as TransactionMeta;

  const delegation = await getDelegationTransaction(messenger, transactionMeta);

  return [
    {
      to: delegation.to,
      data: delegation.data,
      value: delegation.value,
    },
  ];
}

// shortcut: remove local secondLeg intersection once @metamask/transaction-pay-controller ships MetaMask/core#12218
type PaymentOverrideDataRequest = GetPaymentOverrideDataRequest & {
  secondLeg?: boolean;
};

async function getMoneyAccountDepositPaymentOverrideData<
  T extends SignMessenger,
>(
  messenger: T,
  amountHuman: string,
  atomic: boolean,
  secondLeg?: boolean,
): Promise<{
  calls: BatchTransactionParams[];
  recipient?: Hex;
  authorizationList?: AuthorizationList;
}> {
  const state = ReduxService.store.getState() as RootState;
  const primaryMoneyAccount = selectPrimaryMoneyAccount(state);
  const baseVaultConfig = selectMoneyAccountVaultConfig(state);
  if (!primaryMoneyAccount?.address || !baseVaultConfig) return { calls: [] };

  const moneyAccountAddress = primaryMoneyAccount.address as Hex;

  // Non-atomic post-quote calls before settlement (quote-time recipient lookup
  // and resume) only need `recipient`; skip RPC and Sentinel until the second leg.
  if (!atomic && !secondLeg) {
    return { calls: [], recipient: moneyAccountAddress };
  }

  const chainId = CHAIN_IDS.MONAD as Hex;

  const provider = getProviderByChainId(chainId);
  if (!provider) return { calls: [] };

  // ROUND_DOWN so Max / near-Max from an 18-decimal pay token never encodes
  // more mUSD than the source balance can fund (ROUND_UP was pushing past it).
  const amount = BigInt(
    calcTokenValue(amountHuman, MUSD_DECIMALS)
      .decimalPlaces(0, BigNumber.ROUND_DOWN)
      .toFixed(0),
  );

  const premiumVaultConfig =
    !atomic && secondLeg && isPremiumDepositCandidate(state, chainId)
      ? selectMoneyAccountPremiumVaultConfig(state)
      : undefined;
  const premiumAuthorization = premiumVaultConfig
    ? await getPremiumDepositAuthorization(
        chainId,
        moneyAccountAddress,
        amount.toString(),
      )
    : undefined;
  const vaultConfig =
    premiumVaultConfig && premiumAuthorization
      ? premiumVaultConfig
      : baseVaultConfig;

  const { approveTx, depositTx } = await buildMoneyAccountDepositBatch({
    amount,
    chainId,
    boringVault: vaultConfig.boringVault,
    tellerAddress: vaultConfig.tellerAddress,
    accountantAddress: vaultConfig.accountantAddress,
    lensAddress: vaultConfig.lensAddress,
    provider,
    ...(premiumAuthorization && { premiumAuthorization }),
  });

  const rawCalls: BatchTransactionParams[] = [
    {
      to: approveTx.params.to,
      data: approveTx.params.data,
      value: approveTx.params.value,
    },
    {
      to: depositTx.params.to,
      data: depositTx.params.data,
      value: depositTx.params.value,
    },
  ];

  // Non-atomic flows submit the raw calls directly as a sponsored batch after
  // Relay completion; the Money Account is already 7702-delegated so no fresh
  // delegation wrap is needed.
  if (!atomic) {
    return { calls: rawCalls, recipient: moneyAccountAddress };
  }

  const { NetworkController } = Engine.context;
  const networkClientId =
    NetworkController.findNetworkClientIdByChainId(chainId);

  const transactionMeta = {
    id: `money-account-deposit-${Date.now()}`,
    chainId,
    networkClientId,
    status: TransactionStatus.unapproved,
    time: Date.now(),
    txParams: {
      from: moneyAccountAddress,
    },
    nestedTransactions: rawCalls,
  } as TransactionMeta;

  const delegation = await getDelegationTransaction(messenger, transactionMeta);

  return {
    recipient: moneyAccountAddress,
    authorizationList: delegation.authorizationList,
    calls: [
      {
        to: delegation.to,
        data: delegation.data,
        value: delegation.value,
      },
    ],
  };
}

export async function getPaymentOverrideData<T extends SignMessenger>(
  request: PaymentOverrideDataRequest,
  messenger: T,
): Promise<GetPaymentOverrideDataResponse & { recipient?: Hex }> {
  const { amount, secondLeg, transaction, transactionData } = request;

  if (transactionData?.paymentOverride === PaymentOverride.MoneyAccount) {
    const atomic = transactionData.atomic !== false;

    if (transactionData?.isPostQuote) {
      return await getMoneyAccountDepositPaymentOverrideData(
        messenger,
        amount,
        atomic,
        secondLeg,
      );
    }

    if (!transaction.txParams?.from) return { calls: [] };

    const calls = await getMoneyAccountWithdrawPaymentOverrideData(
      messenger,
      transaction.txParams.from as Hex,
      amount,
      atomic,
    );
    return { calls };
  }

  return { calls: [] };
}
