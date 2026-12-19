import type { Hex } from '@metamask/utils';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTokenFiatRate } from '../tokens/useTokenFiatRates';
import { BigNumber } from 'bignumber.js';
import { useTransactionMetadataRequest } from './useTransactionMetadataRequest';
import {
  TransactionMeta,
  TransactionType,
  hasTransactionType,
} from '@metamask/transaction-controller';
import { useTransactionPayToken } from '../pay/useTransactionPayToken';
import { useTransactionPayBalance } from '../pay/useTransactionPayBalance';
import { useTransactionPayPrefetch } from '../pay/useTransactionPayPrefetch';
import { useUpdateTransactionPayAmount } from '../pay/useUpdateTransactionPayAmount';
import { getTokenAddress } from '../../utils/transaction-pay';
import { useParams } from '../../../../../util/navigation/navUtils';
import { dotAndCommaDecimalFormatter } from '../../../../../util/number/bigint';
import { ConfirmationParams } from '../../components/confirm/confirm-component';
import { debounce } from 'lodash';
import Engine from '../../../../../core/Engine';
import EngineService from '../../../../../core/EngineService';
import {
  useIsTransactionPayQuoteLoading,
  useTransactionPayFiatPayment,
  useTransactionPayIsMaxAmount,
  useTransactionPayIsPostQuote,
  useTransactionPayIsTrueExactOutput,
  useTransactionPayQuotesLastUpdated,
} from '../pay/useTransactionPayData';
import { useMMPayFiatConfig } from '../pay/useMMPayFiatConfig';
import { useRampsBuyLimits } from '../../../../UI/Ramp/hooks/useRampsBuyLimits';
import { useTransactionPayHasSourceAmount } from '../pay/useTransactionPayHasSourceAmount';
import { useConfirmationMetricEvents } from '../metrics/useConfirmationMetricEvents';
import {
  getMoneyAccountDepositIntent,
  isFullBalanceDepositIntent,
} from '../../../../UI/Money/utils/moneyAccountDepositIntent';
import {
  getDepositPrefillAmountInputType,
  MM_PAY_AMOUNT_INPUT_PREFILL_PRESENTED_KEY,
  MM_PAY_AMOUNT_INPUT_TYPE_KEY,
  MM_PAY_AMOUNT_INPUT_TYPE_PREFILLED_MAX,
} from '../../utils/pay-amount-input-metrics';
import {
  DepositPrefillStatus,
  MIN_FIAT_AMOUNT,
  useDepositPrefillAmount,
} from './useDepositPrefillAmount';
import { useMoneyAccountDepositAtomic } from '../../../../UI/Money/hooks/useMoneyAccountDepositAtomic';
import {
  MONEY_ACCOUNT_DEPOSIT_TYPES,
  NO_PAY_MAX_BALANCE_TYPES,
} from '../../constants/confirmations';
import { decodePaymentTokenAssetId } from '../../../../../util/transactions/payment-token';
import { useFirstDepositAmountClamp } from './useFirstDepositAmountClamp';
import { useKeepAmountAfterReplacement } from './useKeepAmountAfterReplacement';
import { MM_PAY_AMOUNT_INPUT_TYPE_MANUAL_SNAPPED_MAX } from '../custom-amount/useSnapAmountToMax';

export const MAX_LENGTH = 28;
const DEBOUNCE_DELAY = 300;

interface DepositPrefetchQuoteRequest {
  amountHuman: string;
  payTokenKey: string;
  isAmountPrepared: boolean;
  quoteBaseline: number | undefined;
  sawQuoteLoading: boolean;
}

export function useTransactionCustomAmount({
  autoSelectFiatPayment,
  commitAmount,
  currency,
  disableDepositPrefill = false,
  exactOutputAtPar = false,
  resetOnZero = false,
}: {
  autoSelectFiatPayment?: boolean;
  /**
   * Writes the amount in place of `updateTransactionPayAmount`, and is the
   * only writer: amount prefetch and the first deposit clamp stay off, so
   * the amount is written only when the user commits it. Resolves `true`
   * when it wrote the amount, `false` when a later commit replaced it.
   */
  commitAmount?: (amountHuman: string) => Promise<boolean>;
  currency?: string;
  /** Turns deposit prefill off. See `useDepositPrefillAmount`. */
  disableDepositPrefill?: boolean;
  /**
   * When the transaction asks for exact output, the amount entered is the
   * token amount at par: no fiat rate applies, and the amount is normalized
   * (`10.` is `10`).
   */
  exactOutputAtPar?: boolean;
  /**
   * When true, clearing an edited amount back to `'0'` clears the prefetched
   * quote state and calls `updateTransactionPayAmount('0')`.
   */
  resetOnZero?: boolean;
} = {}) {
  // Absent when the caller has no pending transaction.
  const transactionMeta = useTransactionMetadataRequest();
  const chainId = transactionMeta?.chainId as Hex;
  const transactionId = transactionMeta?.id ?? '';

  const isMoneyAccountDeposit = hasTransactionType(
    transactionMeta,
    MONEY_ACCOUNT_DEPOSIT_TYPES,
  );
  const isFullBalanceDepositFlow =
    isMoneyAccountDeposit &&
    isFullBalanceDepositIntent(
      getMoneyAccountDepositIntent(transactionMeta?.batchId),
    );

  const isMembershipSubscription = hasTransactionType(transactionMeta, [
    TransactionType.membershipSubscription,
  ]);
  const { amount: rawDefaultAmount } = useParams<ConfirmationParams>();
  const defaultAmount =
    rawDefaultAmount === undefined
      ? undefined
      : dotAndCommaDecimalFormatter(rawDefaultAmount);
  const [amountFiat, setAmountFiat] = useState(defaultAmount ?? '0');
  const [isInputChanged, setInputChanged] = useState(false);
  const [hasInput, setHasInput] = useState(false);
  const [amountHumanDebounced, setAmountHumanDebounced] = useState('0');
  const [amountFiatDebounced, setAmountFiatDebounced] = useState(
    defaultAmount ?? '0',
  );
  const hasSourceAmount = useTransactionPayHasSourceAmount();
  const isPostQuote = useTransactionPayIsPostQuote();
  const isQuoteLoading = useIsTransactionPayQuoteLoading();
  const quotesLastUpdated = useTransactionPayQuotesLastUpdated();
  const { setConfirmationMetric } = useConfirmationMetricEvents();
  const [isTokenAmountUpdated, setIsTokenAmountUpdated] = useState(false);
  const [isPrefillPending, setIsPrefillPending] = useState(
    isFullBalanceDepositFlow,
  );
  const hasPrefilled = useRef(false);
  const userHasEditedRef = useRef(false);
  // Dispatching the metric per keystroke triggers a store-wide selector sweep;
  // only dispatch when the input type actually changes.
  const lastAmountInputTypeRef = useRef<string | null>(null);
  const amountChangeTimeRef = useRef<number>(0);
  const prefetchQuoteRequestRef = useRef<
    DepositPrefetchQuoteRequest | undefined
  >(undefined);
  const prefetchedQuoteAmountHumanRef = useRef<string | undefined>(undefined);
  const prefetchedQuotePayTokenKeyRef = useRef<string | undefined>(undefined);
  const [prefetchedQuoteAmountHuman, setPrefetchedQuoteAmountHuman] =
    useState<string>();
  const [prefetchedQuotePayTokenKey, setPrefetchedQuotePayTokenKey] =
    useState<string>();
  const isQuoteLoadingRef = useRef(isQuoteLoading);
  const quotesLastUpdatedRef = useRef(quotesLastUpdated);
  isQuoteLoadingRef.current = isQuoteLoading;
  quotesLastUpdatedRef.current = quotesLastUpdated;

  const debounceSetAmountDelayed = useMemo(
    () =>
      debounce((humanValue: string, fiatValue: string) => {
        setAmountHumanDebounced(humanValue);
        setAmountFiatDebounced(fiatValue);
      }, DEBOUNCE_DELAY),
    [],
  );
  const isMaxAmount = useTransactionPayIsMaxAmount();
  const isTrueExactOutput = useTransactionPayIsTrueExactOutput();
  const isMoneyAccountWithdraw = hasTransactionType(transactionMeta, [
    TransactionType.moneyAccountWithdraw,
  ]);
  const isPayMaxBalanceUnavailable = hasTransactionType(
    transactionMeta,
    NO_PAY_MAX_BALANCE_TYPES,
  );
  const tokenAddress = getTokenAddress(transactionMeta);
  const tokenFiatRate = useTokenFiatRate(tokenAddress, chainId, currency);
  // Deposit/withdraw amounts are human mUSD and the input is already USD, so
  // the typed value is the mUSD amount. Converting through a market rate is
  // not just lossy, it disagrees with the background: the UI priced mUSD from
  // mainnet (withdraw) or vault-chain (deposit) market data while
  // TransactionPayController values the committed `requiredAssets` from the
  // vault chain's, and Total came out short of amount + fee by that spread.
  // The money account itself counts 1 mUSD as $1, so par is the figure every
  // other surface uses. A flow with `exactOutputAtPar` (the PredictNext
  // deposit, USDC on Base) is entered in USD and must encode that amount
  // exactly, so `$10` is 10.000000 USDC, not 10 divided by a market rate.
  const isExactOutputAtPar = exactOutputAtPar && isTrueExactOutput;
  const skipFiatRateConversion =
    isMoneyAccountDeposit || isMoneyAccountWithdraw || isExactOutputAtPar;
  const { balanceUsd } = useTransactionPayBalance({ currency });
  const { payToken } = useTransactionPayToken();
  const payTokenKey = payToken?.assetId.toLowerCase() ?? '';
  const payTokenAsset = decodePaymentTokenAssetId(payToken);

  const applyMoneyAccountAtomic = useMoneyAccountDepositAtomic({
    payTokenAsset,
    transactionMeta,
  });

  const setIsMax = useCallback(
    (value: boolean) => {
      if (!transactionId) {
        return;
      }

      const { TransactionPayController } = Engine.context;

      TransactionPayController.setTransactionConfig(transactionId, (config) => {
        config.isMaxAmount = value;
        applyMoneyAccountAtomic(config, value);
      });
      // Flush synchronously so useUpdateTokenAmount sees isMaxAmount on the commit tick.
      EngineService.flushState();
    },
    [applyMoneyAccountAtomic, transactionId],
  );

  const resetForTokenChange = useCallback(
    (keptAcrossReplacement: boolean): void => {
      if (!keptAcrossReplacement && userHasEditedRef.current && isMaxAmount) {
        setIsMax(false);
      }
      prefetchQuoteRequestRef.current = undefined;
      prefetchedQuoteAmountHumanRef.current = undefined;
      prefetchedQuotePayTokenKeyRef.current = undefined;
      setPrefetchedQuoteAmountHuman(undefined);
      setPrefetchedQuotePayTokenKey(undefined);
    },
    [isMaxAmount, setIsMax],
  );
  const { ignoreNextAutomaticTokenChangeRef, keepAmountAfterReplacementRef } =
    useKeepAmountAfterReplacement({
      onGenuineTokenChange: resetForTokenChange,
      payTokenAddress: payTokenAsset?.address,
      payTokenChainId: payTokenAsset?.chainId,
      payTokenKey,
    });

  const { enabled: isPrefetchEnabledForTransaction } =
    useTransactionPayPrefetch();
  // A flow with its own `commitAmount` writes the amount only on commit.
  const hasCustomCommit = commitAmount !== undefined;
  const isAmountPrefetchEnabled =
    isPrefetchEnabledForTransaction && !hasCustomCommit;
  const { updateTransactionPayAmount } = useUpdateTransactionPayAmount();

  const depositPrefill = useDepositPrefillAmount({
    autoSelectFiatPayment,
    disableDepositPrefill,
  });

  useEffect(() => {
    if (!isAmountPrefetchEnabled) {
      return;
    }

    const prefetchRequest = prefetchQuoteRequestRef.current;
    if (!prefetchRequest?.isAmountPrepared) {
      return;
    }

    if (isQuoteLoading) {
      prefetchRequest.sawQuoteLoading = true;
      return;
    }

    const hasNewerQuote =
      prefetchRequest.sawQuoteLoading &&
      quotesLastUpdated !== undefined &&
      (prefetchRequest.quoteBaseline === undefined ||
        quotesLastUpdated > prefetchRequest.quoteBaseline);
    if (
      hasNewerQuote &&
      (prefetchedQuoteAmountHumanRef.current !== prefetchRequest.amountHuman ||
        prefetchedQuotePayTokenKeyRef.current !== prefetchRequest.payTokenKey)
    ) {
      prefetchedQuoteAmountHumanRef.current = prefetchRequest.amountHuman;
      prefetchedQuotePayTokenKeyRef.current = prefetchRequest.payTokenKey;
      setPrefetchedQuoteAmountHuman(prefetchRequest.amountHuman);
      setPrefetchedQuotePayTokenKey(prefetchRequest.payTokenKey);
    }
  }, [isAmountPrefetchEnabled, isQuoteLoading, quotesLastUpdated]);

  // Gating mirrors useFiatBuyLimitAlert so the keypad cap and the limit alert agree.
  const { enabledTransactionTypes } = useMMPayFiatConfig();
  const fiatPaymentMethodId =
    useTransactionPayFiatPayment()?.selectedPaymentMethodId;
  const isFiatBuyLimited =
    hasTransactionType(transactionMeta, enabledTransactionTypes) &&
    Boolean(fiatPaymentMethodId);
  const { maxAmount: fiatMaxAmount } = useRampsBuyLimits({
    amount: 0,
    paymentMethodId: fiatPaymentMethodId,
    // Money Account confirmations are always USD-denominated.
    currency: 'usd',
  });

  const amountHuman = useMemo(
    () =>
      getAmountHumanFromFiat(
        amountFiat,
        tokenFiatRate,
        skipFiatRateConversion,
        isExactOutputAtPar,
      ),
    [amountFiat, isExactOutputAtPar, skipFiatRateConversion, tokenFiatRate],
  );

  useEffect(() => {
    debounceSetAmountDelayed(amountHuman, amountFiat);

    // Clearing the input should drop pending-amount alerts immediately —
    // don't make the user wait out the debounce for a stale error to vanish.
    if (amountFiat === '0' || amountFiat === '') {
      debounceSetAmountDelayed.flush();
    }

    return () => debounceSetAmountDelayed.cancel();
  }, [amountHuman, amountFiat, debounceSetAmountDelayed]);

  useEffect(() => {
    if (amountHumanDebounced !== '0') {
      setInputChanged(true);
    }

    setHasInput(
      Boolean(amountHumanDebounced?.length) && amountHumanDebounced !== '0',
    );
  }, [amountHumanDebounced]);

  const shouldResetOnZero = isInputChanged && resetOnZero;

  useEffect(() => {
    if (
      !isAmountPrefetchEnabled ||
      (amountHumanDebounced === '0' && !shouldResetOnZero)
    ) {
      return;
    }

    if (amountHumanDebounced === '0') {
      prefetchQuoteRequestRef.current = undefined;
      prefetchedQuoteAmountHumanRef.current = undefined;
      setPrefetchedQuoteAmountHuman(undefined);
      updateTransactionPayAmount('0').catch(() => undefined);
      return;
    }

    const isNewPrefetch =
      prefetchQuoteRequestRef.current?.amountHuman !== amountHumanDebounced ||
      prefetchQuoteRequestRef.current?.payTokenKey !== payTokenKey;
    if (isNewPrefetch) {
      prefetchQuoteRequestRef.current = {
        amountHuman: amountHumanDebounced,
        payTokenKey,
        isAmountPrepared: false,
        quoteBaseline: quotesLastUpdatedRef.current,
        sawQuoteLoading: false,
      };
      prefetchedQuoteAmountHumanRef.current = undefined;
      setPrefetchedQuoteAmountHuman(undefined);
    }

    // Prefetch failures stay speculative. Continue retries the cleared request
    // and uses the existing toast path if the committed update also fails.
    updateTransactionPayAmount(amountHumanDebounced).then(
      (isPublished) => {
        if (!isPublished) {
          return;
        }

        const prefetchRequest = prefetchQuoteRequestRef.current;
        if (
          isNewPrefetch &&
          prefetchRequest?.amountHuman === amountHumanDebounced &&
          prefetchRequest.payTokenKey === payTokenKey
        ) {
          prefetchRequest.isAmountPrepared = true;
          prefetchRequest.quoteBaseline = quotesLastUpdatedRef.current;
          prefetchRequest.sawQuoteLoading = isQuoteLoadingRef.current;
        }
      },
      () => {
        if (
          prefetchQuoteRequestRef.current?.amountHuman ===
            amountHumanDebounced &&
          prefetchQuoteRequestRef.current.payTokenKey === payTokenKey
        ) {
          prefetchQuoteRequestRef.current = undefined;
        }
      },
    );
  }, [
    amountHumanDebounced,
    isAmountPrefetchEnabled,
    payTokenKey,
    shouldResetOnZero,
    updateTransactionPayAmount,
  ]);

  const updatePendingAmount = useCallback(
    (value: string) => {
      if (isMembershipSubscription) {
        return;
      }
      let newAmount =
        dotAndCommaDecimalFormatter(value).replace(/^0+/, '') || '0';

      if (newAmount.startsWith('.')) {
        newAmount = '0' + newAmount;
      }

      if (newAmount.length >= MAX_LENGTH) {
        return;
      }

      if (
        isFiatBuyLimited &&
        fiatMaxAmount != null &&
        Number(newAmount) > fiatMaxAmount
      ) {
        return;
      }

      if (isMaxAmount) {
        setIsMax(false);
      }

      userHasEditedRef.current = newAmount !== '0';
      keepAmountAfterReplacementRef.current = false;
      amountChangeTimeRef.current = Date.now();

      if (lastAmountInputTypeRef.current !== 'manual') {
        lastAmountInputTypeRef.current = 'manual';

        setConfirmationMetric({
          properties: {
            mm_pay_amount_input_type: 'manual',
          },
        });
      }

      setAmountFiat(newAmount);
    },
    [
      isMembershipSubscription,
      isFiatBuyLimited,
      fiatMaxAmount,
      isMaxAmount,
      keepAmountAfterReplacementRef,
      setIsMax,
      setConfirmationMetric,
    ],
  );

  const updatePendingAmountPercentage = useCallback(
    (percentage: number, inputType = `${percentage}%`): boolean => {
      if (isMembershipSubscription) {
        return false;
      }
      if (!balanceUsd) {
        // No balance to derive a percentage/Max amount from — signal the caller
        // that nothing was applied so it can avoid submitting the page.
        return false;
      }

      const rawAmount = new BigNumber(percentage)
        .dividedBy(100)
        .multipliedBy(balanceUsd);

      // Max keeps every digit so the sweep still encodes the whole balance.
      // Any smaller percentage applies the cents the input displays: the
      // input truncates to cents while Total prices the committed amount in
      // full, so sub-cent digits made Total a cent more than the amount plus
      // fee on screen. Round down so the amount never exceeds the share of
      // balance the user asked for.
      const appliedAmount =
        percentage === 100
          ? rawAmount
          : rawAmount.decimalPlaces(2, BigNumber.ROUND_DOWN);

      // Pad a lone decimal to cents (`500.1` -> `500.10`).
      // Anything more precise keeps every digit.
      const newAmount =
        appliedAmount.decimalPlaces() === 1
          ? appliedAmount.toFixed(2)
          : appliedAmount.toFixed();

      // Sub-cent dust renders as $0.00 and cannot produce a usable quote, so
      // treat it like no balance rather than arming auto-submit and stranding
      // the page on Loading. Checked against the raw amount because Max
      // deliberately applies it in full precision.
      if (rawAmount.lt(MIN_FIAT_AMOUNT)) {
        return false;
      }

      if (inputType !== MM_PAY_AMOUNT_INPUT_TYPE_MANUAL_SNAPPED_MAX) {
        userHasEditedRef.current = false;
      }

      lastAmountInputTypeRef.current = inputType;
      amountChangeTimeRef.current = Date.now();

      setConfirmationMetric({
        properties: {
          mm_pay_amount_input_type: inputType,
        },
      });

      // For types in `NO_PAY_MAX_BALANCE_TYPES` (e.g. Lighter withdraw) Pay
      // does not resolve the source balance for Max, and fees are charged on
      // top of the amount sent. So Max is requested as the entered balance net
      // of the fee (see `useUpdateTransactionPayAmount`) rather than as
      // `isMaxAmount`.
      if (percentage === 100 && !isPayMaxBalanceUnavailable) {
        setIsMax(true);
      } else if (isMaxAmount) {
        setIsMax(false);
      }

      setAmountFiat(newAmount);
      return true;
    },
    [
      balanceUsd,
      isPayMaxBalanceUnavailable,
      isMaxAmount,
      isMembershipSubscription,
      setIsMax,
      setConfirmationMetric,
    ],
  );

  const amountHumanFromFiat = useCallback(
    (value: string): string =>
      getAmountHumanFromFiat(
        value,
        tokenFiatRate,
        skipFiatRateConversion,
        isExactOutputAtPar,
      ),
    [isExactOutputAtPar, skipFiatRateConversion, tokenFiatRate],
  );

  const { isClampCommitFailed, isClampCommitPending } =
    useFirstDepositAmountClamp({
      amountFiat,
      amountHumanFromFiat,
      balanceUsd,
      disabled: hasCustomCommit,
      ignoreNextAutomaticTokenChangeRef,
      keepAmountAfterReplacementRef,
      setAmountFiat,
      skipFiatRateConversion,
      tokenFiatRate,
      transactionId,
      transactionMeta,
      updateTransactionPayAmount,
    });

  const isDepositPrefilled =
    depositPrefill.status === DepositPrefillStatus.Prefilled;
  const prevHasPrefilled = useRef(isDepositPrefilled);
  useEffect(() => {
    // Keep the original payment amount through token/account changes; prefill
    // readiness still triggers quote preparation in CustomAmountInfo.
    if (isMembershipSubscription) {
      return;
    }
    // Skip if the user has manually typed on the keypad — a transient
    // hasPrefilled toggle or pay token switch must not overwrite their input.
    if (userHasEditedRef.current || keepAmountAfterReplacementRef.current) {
      prevHasPrefilled.current = isDepositPrefilled;
      return;
    }
    // Apply when committed, or on the token-switch frame where the next
    // amount is already computed but `hasPrefilled` has not flipped true yet.
    // Clearing to $0 in that gap is what made the prefill disappear.
    if (isDepositPrefilled || depositPrefill.prefillAmount !== undefined) {
      amountChangeTimeRef.current = Date.now();
      // Percentage prefills go through the same Max/percentage path as the
      // keypad buttons so money-account Max gets isMaxAmount — matching other
      // Max deposits.
      if (depositPrefill.percentage !== undefined) {
        updatePendingAmountPercentage(depositPrefill.percentage);
      } else {
        setAmountFiat(depositPrefill.prefillAmount ?? '0');
      }

      // Prefill is not a keypad press — use prefilled_* so analytics can
      // distinguish automatic prefill from user Max / 50%. Sticky
      // prefill_presented survives later manual / % edits.
      const prefillInputType = getDepositPrefillAmountInputType({
        percentage: depositPrefill.percentage,
      });
      lastAmountInputTypeRef.current = prefillInputType;
      setConfirmationMetric({
        properties: {
          [MM_PAY_AMOUNT_INPUT_TYPE_KEY]: prefillInputType,
          [MM_PAY_AMOUNT_INPUT_PREFILL_PRESENTED_KEY]: true,
        },
      });
    } else if (prevHasPrefilled.current) {
      setAmountFiat('0');
      if (isMaxAmount) {
        setIsMax(false);
      }
    }
    prevHasPrefilled.current = isDepositPrefilled;
    // Re-run on token change so a new funded token applies immediately instead
    // of waiting for hasPrefilled to toggle. Same-token balance updates do not
    // change payTokenKey, so the one-shot prefill is preserved.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDepositPrefilled, payTokenKey, isMembershipSubscription]);

  useEffect(() => {
    if (
      isFullBalanceDepositFlow &&
      !isMembershipSubscription &&
      balanceUsd &&
      balanceUsd > 0 &&
      !hasPrefilled.current
    ) {
      hasPrefilled.current = true;
      updatePendingAmountPercentage(100);
      lastAmountInputTypeRef.current = MM_PAY_AMOUNT_INPUT_TYPE_PREFILLED_MAX;
      setConfirmationMetric({
        properties: {
          [MM_PAY_AMOUNT_INPUT_TYPE_KEY]:
            MM_PAY_AMOUNT_INPUT_TYPE_PREFILLED_MAX,
          [MM_PAY_AMOUNT_INPUT_PREFILL_PRESENTED_KEY]: true,
        },
      });
      setIsPrefillPending(false);
    }
  }, [
    isFullBalanceDepositFlow,
    isMembershipSubscription,
    balanceUsd,
    setConfirmationMetric,
    updatePendingAmountPercentage,
  ]);

  /**
   * Writes the current amount onto the confirmation.
   *
   * @returns `true` when the amount was written. Only a `commitAmount` can
   * answer `false`, when a later commit replaced it.
   */
  const updateTokenAmount = useCallback(async (): Promise<boolean> => {
    let isWritten = true;
    if (commitAmount) {
      isWritten = await commitAmount(amountHuman);
    } else {
      await updateTransactionPayAmount(amountHuman);
    }
    setIsTokenAmountUpdated(true);
    return isWritten;
  }, [amountHuman, commitAmount, updateTransactionPayAmount]);

  useEffect(() => {
    if (isTokenAmountUpdated && (hasSourceAmount || isPostQuote)) {
      const properties: Record<string, unknown> = {
        mm_pay_quote_requested: true,
      };

      if (amountChangeTimeRef.current > 0) {
        properties.mm_pay_time_to_request_quote_ms = Math.round(
          Date.now() - amountChangeTimeRef.current,
        );
      }

      setConfirmationMetric({ properties });
      setIsTokenAmountUpdated(false);
    }
  }, [
    hasSourceAmount,
    isPostQuote,
    isTokenAmountUpdated,
    setConfirmationMetric,
  ]);

  const hasPrefetchedQuote =
    isAmountPrefetchEnabled &&
    prefetchedQuoteAmountHuman === amountHuman &&
    prefetchedQuotePayTokenKey === payTokenKey;

  return {
    amountFiat,
    amountFiatDebounced,
    amountHuman,
    amountHumanDebounced,
    hasInput,
    hasPrefetchedQuote,
    // Exposed so callers can tell a keypad the user is typing on apart from
    // one opened for them. Resets when cleared to zero or replaced by a percentage preset.
    hasUserEditedAmountRef: userHasEditedRef,
    depositPrefillStatus: depositPrefill.status,
    isInputChanged,
    isPrefillPending,
    updatePendingAmount,
    updatePendingAmountPercentage,
    updateTokenAmount,
    isClampCommitPending,
    isClampCommitFailed,
  };
}

function getAmountHumanFromFiat(
  amountFiatValue: string,
  tokenFiatRate: number | undefined,
  skipFiatRateConversion: boolean,
  isExactOutputAtPar: boolean,
): string {
  if (isExactOutputAtPar) {
    const amount = new BigNumber(amountFiatValue || '0');
    return amount.isFinite() ? amount.toFixed() : '0';
  }

  if (skipFiatRateConversion) {
    return amountFiatValue || '0';
  }

  return tokenFiatRate
    ? new BigNumber(amountFiatValue || '0')
        .dividedBy(tokenFiatRate)
        .toString(10)
    : '0';
}
