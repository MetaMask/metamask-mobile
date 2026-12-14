import { BigNumber } from 'bignumber.js';
import { getAppLocale, getFormatters } from '../components/hooks/useFormatters';

// Intl accepts any three-letter code. The shared formatters drop the code for anything else, so those are handled here.
const INTL_CURRENCY_CODE = /^[A-Za-z]{3}$/u;

const isNumericString = (value: string): value is `${number}` =>
  Number.isFinite(Number(value));

/**
 * Resolves the fraction-digit options passed to Intl.
 *
 * By default the decimals follow the value: integers render bare ("$1") and
 * everything else gets two decimals ("$1.23"). When `fractionDigits` is given
 * the amount always renders with exactly that many decimals, which callers use
 * to keep a screen consistent regardless of the values it happens to receive.
 * Both bounds are pinned because currencies whose Intl default is zero decimals
 * (e.g. JPY) reject a minimum above their maximum.
 */
const getFractionDigitOptions = (
  hasDecimals: boolean,
  fractionDigits?: number,
) => {
  if (fractionDigits === undefined) {
    return { minimumFractionDigits: hasDecimals ? 2 : 0 };
  }

  return {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  };
};

/**
 * @deprecated Use `formatCurrency` from `useFormatters()` in components or `getFormatters()` in utils (`app/components/hooks/useFormatters`). Unlike this helper it always shows 2 decimals (`$1.00`, not `$1`), so pass `minimumFractionDigits` if a screen relies on that. See TMCU-386.
 * Formats a fiat amount as a localized string.
 *
 * Example usage:
 *
 * ```
 * const formattedAmount = formatFiat(new BigNumber(1000), 'usd');
 * ```
 *
 * @returns A formatted string.
 */
const formatFiat = (
  fiatAmount: BigNumber,
  currency?: string,
  fractionDigits?: number,
) => {
  if (!fiatAmount.isFinite()) {
    return '';
  }

  const hasDecimals = !fiatAmount.isInteger();

  const isSmall =
    fiatAmount.abs().toFixed(2, BigNumber.ROUND_DOWN) === '0.00' &&
    !fiatAmount.isZero();

  const value = isSmall ? '0.01' : fiatAmount.toFixed();
  const fallback = currency ? `${value} ${currency}` : value;
  let result = fallback;

  if (currency && INTL_CURRENCY_CODE.test(currency) && isNumericString(value)) {
    try {
      const localized = getFormatters(getAppLocale()).formatCurrency(
        value,
        currency,
        {
          currencyDisplay: 'narrowSymbol',
          ...getFractionDigitOptions(hasDecimals, fractionDigits),
        },
      );
      // USD always puts "$" before the number, with no space, whatever the app language.
      result =
        currency.toUpperCase() === 'USD'
          ? localized.replace(
              /^([-\u2212]?)(\D*)(\d.*\d|\d)(\D*)$/u,
              (
                _,
                sign: string,
                before: string,
                amount: string,
                after: string,
              ) => `${sign}${(before + after).replace(/\s/gu, '')}${amount}`,
            )
          : localized;
    } catch {
      result = fallback;
    }
  }

  return isSmall ? `<${result}` : result;
};

export default formatFiat;
