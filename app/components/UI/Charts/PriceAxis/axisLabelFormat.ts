/** Below this, price formatters switch to subscript notation (`0.0₅345`). */
export const SUBSCRIPT_THRESHOLD = 0.0001;
/** Digits formatters keep after `0.0ₙ` by default. */
const DEFAULT_SUBSCRIPT_DIGITS = 4;

/**
 * Digits to keep after `0.0ₙ` so neighboring sub-cent ticks stay distinct.
 * Subscript formatters ignore `maximumFractionDigits`, so the tail is sized
 * from the tick step: its fraction digits minus the leading zeros.
 */
export function subscriptDigitsForStep(
  value: number,
  fractionDigits: number,
): number {
  const leadingZeros = -Math.floor(Math.log10(value)) - 1;
  return Math.max(DEFAULT_SUBSCRIPT_DIGITS, fractionDigits - leadingZeros);
}

/**
 * Drops trailing zeros so round levels stay short: `$1,710.00` → `$1,710`,
 * `$1.20M` → `$1.2M`, `$0.0₅3450` → `$0.0₅345`. Never touches the `0.0ₙ`.
 */
export function trimTrailingZeros(label: string): string {
  if (/[₀-₉]/.test(label)) {
    return label.replace(/([₀-₉]\d*?)0+(?!\d)/, '$1');
  }
  return label.replace(/\.(\d*?)0+(?!\d)/, (_, kept: string) =>
    kept ? `.${kept}` : '',
  );
}
