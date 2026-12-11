import {
  Dispatch,
  SetStateAction,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { BigNumber } from 'bignumber.js';
import { hasNonZeroRequiredAsset } from '../../utils/transaction-pay';
import {
  useIsTransactionPayQuoteLoading,
  useTransactionPayPrimaryRequiredToken,
  useTransactionPayQuoteError,
  useTransactionPayQuotesLastUpdated,
  useTransactionPayQuotesRaw,
} from '../pay/useTransactionPayData';
import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';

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
 * @param options.amountHuman - Current token amount; detects a no-op re-commit
 * (same amount as the last successful commit → skip the loading window, no
 * fetch will follow) when `Loading` starts before `runCommit`, as Max does.
 * @param options.hasAccountNoFunds - Whether the account-no-funds alert is active.
 * @param options.hasPrefetchedQuote - Whether the current amount already has a quote.
 * @param options.holdLoadingDuringCommit - Whether `Loading` holds while a
 * commit runs. `CustomAmountInfo` sets it for a flow that passes its own
 * `commitAmount`, whose commit can do work even for an unchanged amount: a
 * no-op re-commit clears once the commit settles instead of on the first
 * `Loading` frame, and a changed one ignores quotes until it settles.
 * @param options.isFullBalanceMoneyDeposit - Whether this is a full-balance deposit intent.
 * @param options.isDepositPrefillEnabled - Whether deposit prefill is enabled.
 * @param options.isDepositPrefillLoading - Whether a deposit prefill is loading.
 * @param options.skipDepositPrefill - Whether deposit prefill is skipped.
 * @returns The current stage, whether the amount is updating, a setter to
 * override the stage, and `runCommit` to run an amount commit.
 */
export function useCustomAmountStage({
  amountHuman,
  disablePay,
  hasAccountNoFunds,
  hasPrefetchedQuote = false,
  holdLoadingDuringCommit = false,
  isFullBalanceMoneyDeposit,
  isDepositPrefillEnabled,
  isDepositPrefillLoading,
  skipDepositPrefill,
}: {
  amountHuman: string;
  disablePay: boolean | undefined;
  hasAccountNoFunds: boolean;
  hasPrefetchedQuote?: boolean;
  holdLoadingDuringCommit?: boolean;
  isFullBalanceMoneyDeposit: boolean;
  isDepositPrefillEnabled: boolean;
  isDepositPrefillLoading: boolean;
  skipDepositPrefill: boolean;
}): {
  isAmountUpdating: boolean;
  runCommit: (
    amount: string,
    commitFn: () => Promise<boolean>,
  ) => Promise<boolean>;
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

  const transactionMeta = useTransactionMetadataRequest();
  const isQuotesLoading = useIsTransactionPayQuoteLoading();
  const quotesLastUpdated = useTransactionPayQuotesLastUpdated();
  const quotes = useTransactionPayQuotesRaw();
  const quoteError = useTransactionPayQuoteError();
  const hasQuotes = Boolean(quotes?.length);
  const requiredToken = useTransactionPayPrimaryRequiredToken();
  const hasAmount = Boolean(
    (requiredToken?.amountRaw && requiredToken.amountRaw !== '0') ||
      (!requiredToken && hasNonZeroRequiredAsset(transactionMeta)),
  );

  // Quote timestamp when Loading began, so we only leave on a genuinely newer
  // quote, not a stale one predating the amount update.
  const loadingBaselineRef = useRef<number | undefined>(undefined);
  const wasLoadingRef = useRef(false);
  // Quote error present when this Loading cycle armed. A leftover error from
  // the previous amount must not count as this fetch settling.
  const quoteErrorAtArmRef = useRef<typeof quoteError>(undefined);
  // Amount of the last commit that succeeded. A failed commit can leave the
  // previous amount and its quote in place, so it must not count.
  const lastSuccessfulCommitRef = useRef<string | undefined>(undefined);
  // Whether the running commit repeats the last successful one, decided
  // before it runs: a quick commit can settle before React renders `Loading`,
  // and must not compare against its own success. Read once on the arm frame.
  const isNoOpCommitRef = useRef<boolean | undefined>(undefined);
  const isCommitPendingRef = useRef(false);
  const [isCommitPending, setIsCommitPending] = useState(false);

  const runCommit = useCallback(
    async (amount: string, commitFn: () => Promise<boolean>) => {
      isNoOpCommitRef.current = isSameAmount(
        lastSuccessfulCommitRef.current,
        amount,
      );
      isCommitPendingRef.current = true;
      setIsCommitPending(true);

      try {
        const result = await commitFn();
        // Only `true` writes the amount. `false`: a later commit replaced
        // this one and owns the amount.
        if (result) {
          lastSuccessfulCommitRef.current = amount;
        }
        return result;
      } finally {
        isCommitPendingRef.current = false;
        setIsCommitPending(false);
      }
    },
    [],
  );

  // A no-op re-commit armed while `holdLoadingDuringCommit` and the commit
  // runs, cleared once it settles.
  const isHeldNoOpRecommitRef = useRef(false);
  const isHoldingForCommit = holdLoadingDuringCommit && isCommitPending;

  /**
   * Clear the `Loading` override once its amount update settles, handing the
   * stage back to the derive path. The override bridges the commit→fetch window
   * that no reactive input yet reflects.
   *
   * Arm (first `Loading` render): snapshot the quote timestamp and read whether
   * the commit repeats the last successful one — a no-op re-commit fetches
   * nothing, so clear at once. Amounts compare as numbers, so `10.` repeats
   * `10`.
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
      isNoOpCommitRef.current = undefined;
      isHeldNoOpRecommitRef.current = false;
      return;
    }

    if (!wasLoadingRef.current) {
      // Max enters `Loading` before its commit starts, so no snapshot exists
      // yet and nothing has been written for this amount.
      const isNoOpRecommit =
        isNoOpCommitRef.current ??
        isSameAmount(lastSuccessfulCommitRef.current, amountHuman);

      wasLoadingRef.current = true;
      loadingBaselineRef.current = quotesLastUpdated;
      quoteErrorAtArmRef.current = quoteError;

      if (
        isNoOpRecommit &&
        holdLoadingDuringCommit &&
        isCommitPendingRef.current
      ) {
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
    if (isHoldingForCommit) {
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
    amountHuman,
    disablePay,
    hasAmount,
    hasPrefetchedQuote,
    hasQuotes,
    holdLoadingDuringCommit,
    isCommitPending,
    isHoldingForCommit,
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

  return { isAmountUpdating, runCommit, setStage, stage };
}

function isSameAmount(previous: string | undefined, next: string): boolean {
  if (previous === undefined) {
    return false;
  }
  const previousAmount = new BigNumber(previous);
  return previousAmount.isFinite() && previousAmount.eq(next);
}
