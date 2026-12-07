import {
  Dispatch,
  SetStateAction,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  useIsTransactionPayQuoteLoading,
  useTransactionPayPrimaryRequiredToken,
  useTransactionPayQuoteError,
  useTransactionPayQuotesLastUpdated,
  useTransactionPayQuotesRaw,
} from '../pay/useTransactionPayData';

/** Mutually-exclusive UI stages of the custom amount info screen. */
export enum CustomAmountStage {
  AmountInput = 'amountInput',
  Loading = 'loading',
  ShowTotals = 'showTotals',
  NoQuote = 'noQuote',
}

/**
 * Owns the rendering state machine for `CustomAmountInfo`.
 *
 * Stage is computed from two layers: a stateful override (`AmountInput` when
 * the keyboard is open, `Loading` while an amount update is in flight) set via
 * `setStage`; and a pure derivation from reactive inputs (quotes, prefill flags)
 * used whenever the override is `null`.
 * The hook reads quote state itself so the component renders purely
 * off the returned `stage`.
 *
 * @param options.amountFiat - Current fiat amount; detects a no-op re-commit
 * (unchanged amount → skip the loading window, no fetch will follow).
 * @param options.hasAccountNoFunds - Whether the account-no-funds alert is active.
 * @param options.hasPrefetchedQuote - Whether the current amount already has a quote.
 * @param options.isCommitPending - Whether a commit that does work even for an
 * unchanged amount is still running. `Loading` holds until it settles: a no-op
 * re-commit then clears, and a changed one waits for its quote as usual.
 * @param options.isFullBalanceMoneyDeposit - Whether this is a full-balance deposit intent.
 * @param options.isDepositPrefillEnabled - Whether deposit prefill is enabled.
 * @param options.isDepositPrefillLoading - Whether a deposit prefill is loading.
 * @param options.skipDepositPrefill - Whether deposit prefill is skipped.
 * @returns The current stage, whether the amount is updating, a setter to
 * override the stage, and a callback to start tracking a Predict Continue.
 */
export function useCustomAmountStage({
  amountFiat,
  disablePay,
  hasAccountNoFunds,
  hasPrefetchedQuote = false,
  isCommitPending = false,
  isFullBalanceMoneyDeposit,
  isDepositPrefillEnabled,
  isDepositPrefillLoading,
  skipDepositPrefill,
}: {
  amountFiat: string;
  disablePay: boolean | undefined;
  hasAccountNoFunds: boolean;
  hasPrefetchedQuote?: boolean;
  isCommitPending?: boolean;
  isFullBalanceMoneyDeposit: boolean;
  isDepositPrefillEnabled: boolean;
  isDepositPrefillLoading: boolean;
  skipDepositPrefill: boolean;
}): {
  isAmountUpdating: boolean;
  startPredictDepositCommit: (amount: string) => () => void;
  stage: CustomAmountStage;
  setStage: Dispatch<SetStateAction<CustomAmountStage | null>>;
} {
  // `null` = derive the stage. Initial override opens the keyboard unless a
  // deposit prefill is expected to resolve first.
  const [stageOverride, setStage] = useState<CustomAmountStage | null>(() =>
    !isFullBalanceMoneyDeposit &&
    (!isDepositPrefillEnabled || skipDepositPrefill)
      ? CustomAmountStage.AmountInput
      : CustomAmountStage.Loading,
  );

  const isQuotesLoading = useIsTransactionPayQuoteLoading();
  const quotesLastUpdated = useTransactionPayQuotesLastUpdated();
  const quotes = useTransactionPayQuotesRaw();
  const quoteError = useTransactionPayQuoteError();
  const hasQuotes = Boolean(quotes?.length);
  const requiredToken = useTransactionPayPrimaryRequiredToken();
  const hasAmount = Boolean(
    requiredToken?.amountRaw && requiredToken.amountRaw !== '0',
  );

  // Quote timestamp when Loading began, so we only leave on a genuinely newer
  // quote, not a stale one predating the amount update.
  const loadingBaselineRef = useRef<number | undefined>(undefined);
  const wasLoadingRef = useRef(false);
  // Quote error present when this Loading cycle armed. A leftover error from
  // the previous amount must not count as this fetch settling.
  const quoteErrorAtArmRef = useRef<typeof quoteError>(undefined);
  const lastArmedFiatRef = useRef<string | undefined>(undefined);
  const lastCommittedPredictAmountRef = useRef<string | undefined>(undefined);
  const isPredictRecommitRef = useRef<boolean | undefined>(undefined);
  const startPredictDepositCommit = useCallback((amount: string) => {
    // Snapshot before the write: a quick Continue can settle before React
    // renders Loading. It must not compare against its own successful write.
    isPredictRecommitRef.current =
      lastCommittedPredictAmountRef.current === amount;
    return () => {
      lastCommittedPredictAmountRef.current = amount;
    };
  }, []);
  // A no-op re-commit armed while `isCommitPending`, cleared once it settles.
  const isHeldNoOpRecommitRef = useRef(false);

  /**
   * Clear the `Loading` override once its amount update settles, handing the
   * stage back to the derive path. The override bridges the commit→fetch window
   * that no reactive input yet reflects.
   *
   * Arm (first `Loading` render): snapshot the quote timestamp and compare the
   * amount with the previous attempt. Predict compares with the last successful
   * Continue instead, since a failed Continue can leave the old transfer and
   * its direct quote intact.
   *
   * Settle (later renders): clear on `hasFreshQuote` or `isQuotesLoading`. Key
   * off *current* loading, not a latch: the controller pulses `isLoading` for
   * an empty pre-fetch update before the real fetch, and a latch would clear in
   * the gap and briefly derive `NoQuote`.
   */
  useEffect(() => {
    if (stageOverride !== CustomAmountStage.Loading) {
      wasLoadingRef.current = false;
      quoteErrorAtArmRef.current = undefined;
      isHeldNoOpRecommitRef.current = false;
      return;
    }

    if (!wasLoadingRef.current) {
      const isNoOpRecommit =
        isPredictRecommitRef.current ?? lastArmedFiatRef.current === amountFiat;
      isPredictRecommitRef.current = undefined;

      wasLoadingRef.current = true;
      loadingBaselineRef.current = quotesLastUpdated;
      lastArmedFiatRef.current = amountFiat;
      quoteErrorAtArmRef.current = quoteError;

      if (isNoOpRecommit && isCommitPending) {
        isHeldNoOpRecommitRef.current = true;
        return;
      }

      // `disablePay` flows are direct transfers: no pay token, no quote, and the
      // required-token amount may never resolve. There is nothing to await once
      // the amount is committed, so settle on the arm frame itself — the settle
      // branch below is never re-entered when no reactive input changes.
      if (isNoOpRecommit || disablePay || hasPrefetchedQuote) {
        setStage(null);
      }
      return;
    }

    if (isHeldNoOpRecommitRef.current) {
      if (!isCommitPending) {
        setStage(null);
      }
      return;
    }

    // A running commit has not written its amount yet, so any quote or error
    // seen now belongs to the previous amount.
    if (isCommitPending) {
      return;
    }

    // A failed quote fetch carries no quotes, so `hasFreshQuote` can never
    // fire and the override would hold the loader forever. Only an error that
    // appeared after this cycle armed is that failure — a leftover error from
    // the previous amount would otherwise clear during the commit→fetch window
    // before `isQuotesLoading` is true.
    if (
      quoteError &&
      quoteError !== quoteErrorAtArmRef.current &&
      !isQuotesLoading
    ) {
      setStage(null);
      return;
    }

    // Newer than the baseline, gated on `hasQuotes` so an empty pre-fetch bump
    // (advances the timestamp but carries no quotes) never counts.
    const hasFreshQuote =
      hasQuotes &&
      quotesLastUpdated !== undefined &&
      (loadingBaselineRef.current === undefined ||
        quotesLastUpdated > loadingBaselineRef.current);

    if (hasAmount && (hasFreshQuote || isQuotesLoading)) {
      setStage(null);
    }
  }, [
    stageOverride,
    amountFiat,
    disablePay,
    hasAmount,
    hasPrefetchedQuote,
    hasQuotes,
    isCommitPending,
    isQuotesLoading,
    quoteError,
    quotesLastUpdated,
  ]);

  const isAwaitingPrefillResult =
    !hasAccountNoFunds && !skipDepositPrefill && isDepositPrefillLoading;

  // `disablePay` flows never fetch quotes, so totals (a plain `TotalRow`) show
  // as soon as the override clears — they must never fall through to `NoQuote`.
  const showTotals = hasQuotes || disablePay;

  // Re-assert the keyboard when prefill is enabled but skipped: nothing to
  // prefill, so the user should be entering an amount. The updater is a no-op
  // when already `AmountInput`, so it never clobbers a `Loading` stage.
  useEffect(() => {
    if (isDepositPrefillEnabled && skipDepositPrefill) {
      setStage((prev) =>
        prev === CustomAmountStage.AmountInput
          ? prev
          : CustomAmountStage.AmountInput,
      );
    }
  }, [isDepositPrefillEnabled, skipDepositPrefill]);

  // The override wins while set. Otherwise derive from reactive inputs: stay
  // in Loading while quotes fetch or a prefill preload resolves, show totals
  // when quotes exist, or fall through to NoQuote after a settled empty fetch.
  let stage: CustomAmountStage;
  if (stageOverride !== null) {
    stage = stageOverride;
  } else if (
    (isQuotesLoading && !hasPrefetchedQuote) ||
    isAwaitingPrefillResult
  ) {
    stage = CustomAmountStage.Loading;
  } else if (showTotals) {
    stage = CustomAmountStage.ShowTotals;
  } else {
    stage = CustomAmountStage.NoQuote;
  }

  const isAmountUpdating =
    stage === CustomAmountStage.Loading && !isQuotesLoading;

  return { isAmountUpdating, setStage, stage, startPredictDepositCommit };
}
