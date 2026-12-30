import BigNumber from 'bignumber.js';
import { ethers } from 'ethers';
import { ORIGIN_METAMASK } from '@metamask/controller-utils';
import { CHAIN_IDS } from '@metamask/transaction-controller';
import type { Hex } from '@metamask/utils';
import { getWithdrawableAccounts } from '@metamask/ramps-controller';
import Engine from '../../../../../core/Engine';
import ReduxService from '../../../../../core/redux/ReduxService';
import type { RootState } from '../../../../../reducers';
import {
  selectMoneyAccountPremiumVaultConfig,
  selectMoneyAccountVaultConfig,
} from '../../../../../selectors/featureFlagController/moneyAccount';
import { selectPrimaryMoneyAccount } from '../../../../../selectors/moneyAccountController';
import { selectRampsControllerState } from '../../../../../selectors/rampsController';
import { ensureError } from '../../../../../util/errorUtils';
import { getProviderByChainId } from '../../../../../util/notifications/methods/common';
import { addTransactionBatch } from '../../../../../util/transaction-controller';
import { MUSD_DECIMALS } from '../../../Earn/constants/musd';
import { selectMoneyAccountAccessBlockReason } from '../../../Money/selectors/visibility';
import { createMoneyAccountBatchId } from '../../../Money/utils/createMoneyAccountBatchId';
import { assertMoneyAccountAccessibleFromReason } from '../../../Money/utils/moneyAccountAccess';
import { buildMoneyAccountMultiVaultWithdrawBatch } from '../../../Money/utils/moneyAccountTransactions';
import {
  selectBankWithdrawReadiness,
  selectCanWithdrawToSomeoneElse,
} from './bankWithdrawReadiness';

/** MoonPay's deposit addresses are on Monad. */
const CHAIN_ID = CHAIN_IDS.MONAD as Hex;
/** The relay's status when its rules refuse to pay the network fee. */
const SPONSORSHIP_REFUSED = 'FAILED_SPONSORSHIP_RULE';

export type BankWithdrawErrorReason =
  | 'unavailable'
  | 'account_not_ready'
  | 'invalid_amount'
  | 'sponsorship_refused';

/** Why a withdrawal was not sent. No money moved. */
export class BankWithdrawError extends Error {
  readonly reason: BankWithdrawErrorReason;

  constructor(reason: BankWithdrawErrorReason, detail: string = reason) {
    super(`Bank withdrawal: ${detail}`);
    this.name = 'BankWithdrawError';
    this.reason = reason;
  }
}

/** Reads the saved deposit address at the last moment, so it is never stale. */
const getDepositAddress = (state: RootState, accountId: string): Hex => {
  const rampsState = selectRampsControllerState(state);
  const withdrawable = getWithdrawableAccounts(
    rampsState?.withdrawalAccounts ?? [],
    rampsState?.withdrawalAutoramps ?? [],
  ).find(({ account }) => account.id === accountId);
  const depositAddress = withdrawable?.autoramp.depositAddress;
  if (!depositAddress || !ethers.utils.isAddress(depositAddress)) {
    throw new BankWithdrawError('account_not_ready');
  }
  if (
    selectBankWithdrawReadiness(state).status !== 'ready' ||
    (withdrawable.account.isThirdParty &&
      !selectCanWithdrawToSomeoneElse(state))
  ) {
    throw new BankWithdrawError('unavailable');
  }
  return depositAddress as Hex;
};

const toRawMusd = (musdAmount: string): bigint => {
  const raw = new BigNumber(musdAmount).shiftedBy(MUSD_DECIMALS);
  if (!raw.isInteger() || !raw.gt(0)) {
    throw new BankWithdrawError('invalid_amount');
  }
  return BigInt(raw.toFixed());
};

/**
 * Sends mUSD from the Money account to MoonPay's deposit address for a saved
 * bank account. The review step is the user's approval, so the exact amount is
 * sent without another confirmation.
 *
 * @param options - What to withdraw.
 * @param options.accountId - Id of the saved account to pay.
 * @param options.musdAmount - The mUSD to send, as a decimal string.
 * @returns The id of the transaction batch, once it is submitted.
 * @throws {BankWithdrawError} When the withdrawal is refused.
 */
export const submitBankWithdrawal = async ({
  accountId,
  musdAmount,
}: {
  accountId: string;
  musdAmount: string;
}): Promise<{ batchId: Hex }> => {
  const state = ReduxService.store.getState();
  assertMoneyAccountAccessibleFromReason(
    selectMoneyAccountAccessBlockReason(state),
  );
  const recipient = getDepositAddress(state, accountId);
  const amount = toRawMusd(musdAmount);

  const from = selectPrimaryMoneyAccount(state)?.address as Hex | undefined;
  const provider = getProviderByChainId(CHAIN_ID);
  const networkClientId =
    Engine.context.NetworkController.findNetworkClientIdByChainId(CHAIN_ID);
  if (!from || !provider || !networkClientId) {
    throw new BankWithdrawError('unavailable', 'no Money account or network');
  }

  const { withdrawTxs, transferTx } =
    await buildMoneyAccountMultiVaultWithdrawBatch({
      amount,
      chainId: CHAIN_ID,
      baseVaultConfig: selectMoneyAccountVaultConfig(state),
      premiumVaultConfig: selectMoneyAccountPremiumVaultConfig(state),
      moneyAccountAddress: from,
      recipient,
      provider,
    });

  const batchId = createMoneyAccountBatchId();
  try {
    await addTransactionBatch({
      batchId,
      disableHook: true,
      disableSequential: true,
      disableUpgrade: true,
      from,
      isGasFeeSponsored: true,
      isInternal: true,
      networkClientId,
      origin: ORIGIN_METAMASK,
      requireApproval: false,
      skipInitialGasEstimate: true,
      transactions: [...withdrawTxs, transferTx],
    });
  } catch (error) {
    const { message } = ensureError(error);
    throw message.includes(SPONSORSHIP_REFUSED)
      ? new BankWithdrawError('sponsorship_refused', message)
      : error;
  }
  return { batchId };
};
