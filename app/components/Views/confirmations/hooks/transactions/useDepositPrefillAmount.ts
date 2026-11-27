import { useEffect, useMemo, useState } from 'react';
import { BigNumber } from 'bignumber.js';
import { Hex } from '@metamask/utils';
import {
  TransactionMeta,
  TransactionType,
  hasTransactionType,
} from '@metamask/transaction-controller';
import { useSelector } from 'react-redux';
import {
  selectDepositLimits,
  selectMetaMaskPayFlags,
  PrefilledAmountConfig,
} from '../../../../../selectors/featureFlagController/confirmations';
import { selectStablecoins } from '../../../../../selectors/featureFlagController/stableTokens';
import {
  selectFeatureFlagThresholdGroups,
  selectRemoteFeatureFlags,
} from '../../../../../selectors/featureFlagController';
import { selectAccountOverrideByTransactionId } from '../../../../../selectors/transactionPayController';
import { RootState } from '../../../../../reducers';
import { resolveABTestAssignment } from '../../../../../util/abTest';
import {
  getMoneyAccountDepositIntent,
  isFullBalanceDepositIntent,
} from '../../../../UI/Money/utils/moneyAccountDepositIntent';
import {
  MONEY_ACCOUNT_DEPOSIT_PREFILL_AB_KEY,
  MONEY_ACCOUNT_DEPOSIT_PREFILL_VARIANTS,
  MoneyAccountDepositPrefillVariant,
} from './abTestConfig';
import { isMoneyAccountDepositPrefillEnabled } from './isMoneyAccountDepositPrefillEnabled';
import { useTransactionMetadataRequest } from './useTransactionMetadataRequest';
import { useTransactionPayToken } from '../pay/useTransactionPayToken';
import { useTransactionPayBalance } from '../pay/useTransactionPayBalance';
import { useTransactionPayFiatPayment } from '../pay/useTransactionPayData';
import { useTransactionPayAvailableTokens } from '../pay/useTransactionPayAvailableTokens';
import { useParams } from '../../../../../util/navigation/navUtils';
import { MONEY_ACCOUNT_DEPOSIT_TYPES } from '../../constants/confirmations';
import { decodePaymentTokenAssetId } from '../../../../../util/transactions/payment-token';

/** Smallest fiat amount the input can display and a quote can be built for. */
export const MIN_FIAT_AMOUNT = 0.01;

function formatFiatAmount(value: BigNumber): string {
  return value.isInteger() ? value.toString(10) : value.toFixed(2);
}

/**
 * True when the pay token is listed for its chain in the `stableTokens` flag.
 * Addresses and chain ids are compared case-insensitively because the flag
 * stores them lowercased.
 */
function isListedStablecoin(
  stablecoins: Record<Hex, Hex[]>,
  chainId: string,
  address: string,
): boolean {
  const listed = stablecoins[chainId.toLowerCase() as Hex];
  if (!listed) {
    return false;
  }

  const normalizedAddress = address.toLowerCase();
  return listed.some(
    (listedAddress) => listedAddress.toLowerCase() === normalizedAddress,
  );
}

export interface DepositPrefillResult {
  prefillAmount: string | undefined;
  /**
   * Percentage of balance used for the prefill. Money account deposits use
   * 100 when the pay token is in the stableTokens flag, and 50 otherwise.
   * Undefined when there is no prefill amount.
   */
  percentage: number | undefined;
  /**
   * True when the computed percentage amount was reduced by a deposit limit.
   * Limit-capped prefills must not go through the Max/percentage path.
   */
  isLimitCapped: boolean;
  status: DepositPrefillStatus;
}

export enum DepositPrefillStatus {
  Disabled = 'disabled',
  Loading = 'loading',
  Prefilled = 'prefilled',
  Skipped = 'skipped',
}

export function useDepositPrefillAmount({
  autoSelectFiatPayment = false,
  disableDepositPrefill = false,
}: {
  /**
   * Turns prefill off. A prefill submits Continue on its own, so a flow whose
   * Continue only a user's tap may run sets this.
   */
  disableDepositPrefill?: boolean;
  autoSelectFiatPayment?: boolean;
} = {}): DepositPrefillResult {
  const transactionMeta = useTransactionMetadataRequest() as TransactionMeta;
  const { amount } = useParams<{ amount?: string }>();
  const { payToken: selectedPayToken } = useTransactionPayToken();
  // A non-EVM source, such as Solana, is only selected explicitly after entry,
  // so only an EVM pay token drives the balance-based prefill.
  const isNonEvmPayToken =
    Boolean(selectedPayToken) && !decodePaymentTokenAssetId(selectedPayToken);
  const payToken = isNonEvmPayToken ? undefined : selectedPayToken;
  const fiatPayment = useTransactionPayFiatPayment();
  const { availableTokens } = useTransactionPayAvailableTokens();

  const { prefilledAmount } = useSelector(selectMetaMaskPayFlags);
  const depositLimits = useSelector(selectDepositLimits);
  const stablecoins = useSelector(selectStablecoins);

  const prefilledAmountConfig = useMemo((): PrefilledAmountConfig => {
    for (const [type, config] of Object.entries(prefilledAmount.overrides)) {
      if (hasTransactionType(transactionMeta, [type as TransactionType])) {
        return config;
      }
    }
    return prefilledAmount.default;
  }, [transactionMeta, prefilledAmount]);

  const depositLimit = useMemo(() => {
    for (const [type, limit] of Object.entries(depositLimits)) {
      if (hasTransactionType(transactionMeta, [type as TransactionType])) {
        return limit;
      }
    }
    return undefined;
  }, [transactionMeta, depositLimits]);

  const isMoneyAccountDeposit = hasTransactionType(
    transactionMeta,
    MONEY_ACCOUNT_DEPOSIT_TYPES,
  );
  const depositIntent = getMoneyAccountDepositIntent(transactionMeta?.batchId);

  const remoteFeatureFlags = useSelector(selectRemoteFeatureFlags);
  const thresholdGroups = useSelector(selectFeatureFlagThresholdGroups);

  // Scope the deposit-prefill experiment to moneyAccountDeposit only. Other
  // CustomAmountInfo flows (perps/predict/withdraw) must not read or apply it.
  // Experiment Viewed is emitted from MoneyAccountDepositInfo via useABTest.
  const enabled = useMemo(() => {
    if (disableDepositPrefill) {
      return false;
    }

    if (!isMoneyAccountDeposit) {
      return prefilledAmountConfig.enabled;
    }

    // Full-balance intents own their 100% prefill in useTransactionCustomAmount.
    if (isFullBalanceDepositIntent(depositIntent)) {
      return false;
    }

    // Explicit amounts use the same quote preparation flow without opting into
    // balance-based prefill or changing card funding behavior.
    if (amount !== undefined) {
      const explicitAmount = new BigNumber(amount);
      return (
        depositIntent !== 'card' &&
        explicitAmount.isFinite() &&
        explicitAmount.gt(0)
      );
    }

    const { variantName } = resolveABTestAssignment(
      remoteFeatureFlags,
      MONEY_ACCOUNT_DEPOSIT_PREFILL_AB_KEY,
      Object.values(MoneyAccountDepositPrefillVariant),
      thresholdGroups,
    );
    const abTestPrefillEnabled =
      MONEY_ACCOUNT_DEPOSIT_PREFILL_VARIANTS[
        variantName as MoneyAccountDepositPrefillVariant
      ]?.prefillEnabled ??
      MONEY_ACCOUNT_DEPOSIT_PREFILL_VARIANTS[
        MoneyAccountDepositPrefillVariant.Control
      ].prefillEnabled;

    return isMoneyAccountDepositPrefillEnabled({
      remotePrefillEnabled: prefilledAmountConfig.enabled,
      abTestPrefillEnabled,
      intent: depositIntent,
    });
  }, [
    amount,
    depositIntent,
    disableDepositPrefill,
    isMoneyAccountDeposit,
    prefilledAmountConfig.enabled,
    remoteFeatureFlags,
    thresholdGroups,
  ]);

  const transactionId = transactionMeta?.id ?? '';
  const accountOverride = useSelector((state: RootState) =>
    selectAccountOverrideByTransactionId(state, transactionId),
  );

  // `payToken.balanceUsd` is a one-time snapshot written when the token is
  // selected, so it reads 0 until AccountTracker catches up. Skipping on that
  // opened the keypad on a funded wallet, so read the reactive balance — the
  // same source `updatePendingAmountPercentage` applies the amount from.
  const { balanceUsd } = useTransactionPayBalance();

  const tokenKey = `${payToken?.assetId}:${accountOverride}`;
  const [committedKey, setCommittedKey] = useState<string | null>(null);

  const { prefillAmount, percentage, isLimitCapped } = useMemo(() => {
    if (!enabled || !balanceUsd || balanceUsd <= 0 || !payToken) {
      return {
        prefillAmount: undefined,
        percentage: undefined,
        isLimitCapped: false,
      };
    }

    if (isMoneyAccountDeposit && amount !== undefined) {
      return {
        prefillAmount: amount,
        percentage: undefined,
        isLimitCapped: false,
      };
    }

    const payTokenAsset = decodePaymentTokenAssetId(payToken);
    const stable =
      payTokenAsset !== undefined &&
      isListedStablecoin(
        stablecoins,
        payTokenAsset.chainId,
        payTokenAsset.address,
      );
    const nextPercentage = isMoneyAccountDeposit && stable ? 100 : 50;

    const raw = new BigNumber(nextPercentage)
      .dividedBy(100)
      .multipliedBy(balanceUsd)
      .decimalPlaces(2, BigNumber.ROUND_DOWN);

    // Sub-cent dust renders as $0.00 and cannot produce a usable quote.
    // `updatePendingAmountPercentage` refuses to apply it, which left the
    // previous token's amount in place and quoted it against the new token.
    if (raw.lt(MIN_FIAT_AMOUNT)) {
      return {
        prefillAmount: undefined,
        percentage: undefined,
        isLimitCapped: false,
      };
    }

    const capped =
      depositLimit !== undefined && raw.isGreaterThan(depositLimit);

    return {
      prefillAmount: formatFiatAmount(
        capped ? new BigNumber(depositLimit) : raw,
      ),
      percentage: nextPercentage,
      isLimitCapped: capped,
    };
  }, [
    amount,
    isMoneyAccountDeposit,
    enabled,
    balanceUsd,
    payToken,
    depositLimit,
    stablecoins,
  ]);

  useEffect(() => {
    if (!enabled) {
      return;
    }

    // Token/account changed. Commit the new key immediately when the amount is
    // already computed so we skip an extra empty-loading frame; otherwise wait.
    if (committedKey !== null && committedKey !== tokenKey) {
      setCommittedKey(prefillAmount !== undefined ? tokenKey : null);
      return;
    }

    if (committedKey === null && prefillAmount !== undefined) {
      setCommittedKey(tokenKey);
    }
  }, [enabled, tokenKey, prefillAmount, committedKey]);

  const hasPrefilled = committedKey === tokenKey;
  // Disabled tokens are excluded from automatic pay-token selection, so a
  // funded-but-disabled token would leave this waiting on a pay token that can
  // never arrive.
  const hasFundedToken = availableTokens.some(
    (token) => !token.disabled && (token.fiat?.balance ?? 0) > 0,
  );
  const isFiatPrefillSkipped =
    autoSelectFiatPayment ||
    (Boolean(fiatPayment?.selectedPaymentMethodId) && !payToken);
  // `NaN` produces no prefill amount and is not `<= 0`, so treating it as a
  // skip rather than waiting prevents an unbounded loader.
  const hasUsableBalance = Number.isFinite(balanceUsd) && balanceUsd > 0;
  // With a pay token and a usable balance, the only way to have no prefill
  // amount is a sub-cent dust balance, which is skipped like no balance.
  const isDustBalance =
    Boolean(payToken) && hasUsableBalance && prefillAmount === undefined;
  const isSkipped =
    enabled &&
    (isNonEvmPayToken ||
      isFiatPrefillSkipped ||
      (Boolean(payToken) && !hasUsableBalance) ||
      isDustBalance ||
      (!payToken && !hasFundedToken));

  let status = DepositPrefillStatus.Loading;
  if (!enabled) {
    status = DepositPrefillStatus.Disabled;
  } else if (isSkipped) {
    // Nothing can produce a prefill amount. Marking this skipped prevents
    // CustomAmountInfo from rendering its loading state indefinitely.
    status = DepositPrefillStatus.Skipped;
  } else if (hasPrefilled) {
    // Keep loading until this token's amount is committed. Treating a merely
    // computed amount as ready flashes $0 before the amount is applied.
    status = DepositPrefillStatus.Prefilled;
  }

  return {
    prefillAmount,
    percentage,
    isLimitCapped,
    status,
  };
}
