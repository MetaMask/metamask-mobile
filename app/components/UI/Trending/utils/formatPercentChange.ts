import { TextColor } from '@metamask/design-system-react-native';
import { formatSignedPercent } from '../../AssetOverview/Price/liveBalanceFormat';

interface PercentChangeResult {
  changeLabel: string | undefined;
  changeTextColor: TextColor;
}

const getChangeTextColor = (n: number): TextColor => {
  if (n === 0) {
    return TextColor.TextAlternative;
  }
  return n > 0 ? TextColor.SuccessDefault : TextColor.ErrorDefault;
};

/**
 * Formats a raw percent-change value into a display label and semantic color.
 * Returns `undefined` label for null / undefined / NaN inputs.
 */
export function formatPercentChange(
  raw: number | string | null | undefined,
): PercentChangeResult {
  const n =
    raw !== undefined && raw !== null && raw !== ''
      ? parseFloat(String(raw))
      : NaN;

  if (Number.isNaN(n)) {
    return {
      changeLabel: undefined,
      changeTextColor: TextColor.TextAlternative,
    };
  }

  return {
    changeLabel: formatSignedPercent(n),
    changeTextColor: getChangeTextColor(n),
  };
}
