import { strings } from '../../../../../../locales/i18n';
import { formatPredictUnrealizedPnLStringParts } from '../../utils/format';
import type { PredictHomepageUnrealizedPnlRowState } from '../predictionsSectionTypes';

export function getPredictHomepageUnrealizedPnlRowState(input: {
  hasPositions: boolean;
  privacyMode: boolean;
  isPnlLoading: boolean;
  pnl: { amount: number; percent?: number } | null | undefined;
}): PredictHomepageUnrealizedPnlRowState {
  const { hasPositions, privacyMode, isPnlLoading, pnl } = input;

  if (!hasPositions || privacyMode) {
    return { show: false, isLoading: false, tone: 'neutral' };
  }
  if (isPnlLoading) {
    return { show: true, isLoading: true, tone: 'neutral' };
  }
  if (!pnl) {
    return { show: false, isLoading: false, tone: 'neutral' };
  }

  // Snap to the displayed precision first (as getPredictPositionDisplay does
  // for rows), so a sub-cent loss never shows as a red "-$0.00".
  const cashUpnl = Math.round(pnl.amount * 100) / 100 || 0;
  const percentUpnl =
    pnl.percent === undefined ? 0 : Number(pnl.percent.toFixed(2)) || 0;
  const parts = formatPredictUnrealizedPnLStringParts({
    cashUpnl,
    percentUpnl,
  });
  // No cost basis means no meaningful percent: show the amount only, like the
  // Predict portfolio headers.
  const valueText =
    pnl.percent === undefined
      ? parts.amount
      : strings('predict.unrealized_pnl_value', parts);

  return {
    show: true,
    isLoading: false,
    valueText,
    // A loss in either displayed number reads as a loss.
    tone:
      cashUpnl < 0 || percentUpnl < 0
        ? 'negative'
        : cashUpnl > 0
          ? 'positive'
          : 'neutral',
  };
}
