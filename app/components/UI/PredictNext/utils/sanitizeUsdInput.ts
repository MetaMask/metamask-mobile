const MAX_WHOLE_DIGITS = 9;

/**
 * Keypad input as a USD amount: digits and one point, at most nine whole
 * digits and the requested number of decimals, no leading zeros. Extra keys are dropped, never
 * rounded into the amount. A trailing point is kept so the next key types a
 * decimal.
 */
export const sanitizeUsdInput = (next: string, amountDecimals = 2): string => {
  const cleaned = next.replace(/[^0-9.]/gu, '');
  const dotIndex = cleaned.indexOf('.');
  const whole = (dotIndex === -1 ? cleaned : cleaned.slice(0, dotIndex))
    .slice(0, MAX_WHOLE_DIGITS)
    .replace(/^0+(?=\d)/u, '');
  if (dotIndex === -1 || amountDecimals === 0) {
    return whole;
  }
  const decimals = cleaned
    .slice(dotIndex + 1)
    .replace(/\./gu, '')
    .slice(0, amountDecimals);
  return `${whole.length > 0 ? whole : '0'}.${decimals}`;
};
