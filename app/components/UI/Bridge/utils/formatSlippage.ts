import { BigNumber } from 'bignumber.js';
import { getFormatters } from '../../../hooks/useFormatters';

// The highest `maximumFractionDigits` Hermes accepts.
const MAX_FRACTION_DIGITS = 20;

/**
 * Formats a stored slippage ("0.125" for 0.125%) as a percent in the app
 * language, keeping every decimal so the label matches the value the swap uses.
 */
export function formatSlippage(slippage: string): string {
  const decimals = new BigNumber(slippage).decimalPlaces();
  if (decimals === null) {
    return `${slippage}%`;
  }

  return getFormatters().formatNumber(Number(slippage) / 100, {
    style: 'percent',
    maximumFractionDigits: Math.min(decimals, MAX_FRACTION_DIGITS),
  });
}
