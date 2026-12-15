import { useMemo } from 'react';
import { type OrdinaryOrderType } from '@metamask/perps-controller';
import { getLimitPriceTooFarMessage } from '../../utils/triggerOrderValidation';

interface UsePerpsClosePositionSheetErrorsParams {
  effectiveOrderType: OrdinaryOrderType;
  isEditingLimitPrice: boolean;
  filteredErrors: readonly string[];
  exceedsMaxDeviation: boolean;
  directionWarning: string;
}

interface UsePerpsClosePositionSheetErrorsResult {
  /** Blocking errors that also tint the close amount display. */
  displayedErrors: string[];
  /** Blocking errors plus non-blocking limit-price direction warnings for the footer. */
  footerErrors: string[];
}

/**
 * Gates and classifies close-sheet validation messages.
 *
 * Limit-price messages only apply to limit closes and stay hidden while the
 * limit-price keypad is open so the close amount does not flash red on each
 * digit. "Too far from market" is blocking (`displayedErrors`); direction
 * warnings are non-blocking and only appear in `footerErrors` above Close.
 */
export function usePerpsClosePositionSheetErrors({
  effectiveOrderType,
  isEditingLimitPrice,
  filteredErrors,
  exceedsMaxDeviation,
  directionWarning,
}: UsePerpsClosePositionSheetErrorsParams): UsePerpsClosePositionSheetErrorsResult {
  const isLimitOrder = effectiveOrderType === 'limit';
  const bandError =
    isLimitOrder && !isEditingLimitPrice && exceedsMaxDeviation
      ? getLimitPriceTooFarMessage()
      : '';
  const directionError =
    isLimitOrder && !isEditingLimitPrice && !exceedsMaxDeviation
      ? directionWarning
      : '';

  const displayedErrors = useMemo(() => {
    const tooFarMessage = getLimitPriceTooFarMessage();
    const withoutLimitPriceWhileEditing = isEditingLimitPrice
      ? filteredErrors.filter((error) => error !== tooFarMessage)
      : [...filteredErrors];

    if (bandError && !withoutLimitPriceWhileEditing.includes(bandError)) {
      return [...withoutLimitPriceWhileEditing, bandError];
    }

    return withoutLimitPriceWhileEditing;
  }, [bandError, filteredErrors, isEditingLimitPrice]);

  const footerErrors = useMemo(
    () =>
      directionError && !displayedErrors.includes(directionError)
        ? [...displayedErrors, directionError]
        : displayedErrors,
    [displayedErrors, directionError],
  );

  return { displayedErrors, footerErrors };
}
