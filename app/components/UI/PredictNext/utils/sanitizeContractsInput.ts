const MAX_WHOLE_DIGITS = 9;
const MAX_DECIMALS = 2;

/**
 * Keypad input as a contract count: digits and one point, at most nine whole
 * digits and two decimals. Extra keys are dropped, never rounded into the
 * count. A trailing point is kept so the next key types a decimal.
 *
 * A leading zero is only ever the start of a fraction: a digit typed after
 * it is dropped, so `0` then `5` stays `0` rather than becoming a five-share
 * sell when the point was meant.
 */
export const sanitizeContractsInput = (next: string): string => {
  const cleaned = next.replace(/[^0-9.]/gu, '');
  const dotIndex = cleaned.indexOf('.');
  const typedWhole = dotIndex === -1 ? cleaned : cleaned.slice(0, dotIndex);
  const whole = typedWhole.startsWith('0')
    ? '0'
    : typedWhole.slice(0, MAX_WHOLE_DIGITS);
  if (dotIndex === -1) {
    return whole;
  }
  const decimals = cleaned
    .slice(dotIndex + 1)
    .replace(/\./gu, '')
    .slice(0, MAX_DECIMALS);
  return `${whole.length > 0 ? whole : '0'}.${decimals}`;
};
