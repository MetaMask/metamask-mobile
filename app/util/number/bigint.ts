import {
  balanceToFiatNumber,
  isNumberScientificNotationWhenString,
  regex,
  renderSmallNumber,
  weiToFiatNumber,
} from '@metamask/utils';

import currencySymbols from '../currency-symbols.json';
import { formatSubscriptNotation } from './subscriptNotation';

const currencySymbolByCode: Record<string, string | undefined> =
  currencySymbols;

function currencySymbol(currencyCode: string | undefined): string | undefined {
  return currencyCode ? currencySymbolByCode[currencyCode] : undefined;
}

function currencySymbolIgnoreCase(
  currencyCode: string | undefined,
): string | undefined {
  return (
    currencySymbol(currencyCode) ?? currencySymbol(currencyCode?.toLowerCase())
  );
}

function roundToDecimalString(value: number, decimals: number): string {
  const base = Math.pow(10, decimals);
  return (Math.round(value * base) / base).toString();
}

/**
 * Converts two fiat amounts into one with their respective currency, showing up to 5 decimals
 *
 * @param {number} transferFiat - Number representing fiat value of a transfer
 * @param {number} feeFiat - Number representing fiat value of transaction fee
 * @param {string} currentCurrency - Currency
 * @param {number} decimalsToShow - Defaults to 5
 * @returns {string} - Formatted fiat value of the addition, in render format
 * If value is less than 5 precision decimals will show '< 0.00001'
 */
export function renderFiatAddition(
  transferFiat: number,
  feeFiat: number,
  currentCurrency: string,
  decimalsToShow = 5,
): string {
  const formattedSum = renderSmallNumber(
    transferFiat + feeFiat,
    decimalsToShow,
  );
  const symbol = currencySymbol(currentCurrency);
  if (symbol) {
    return `${symbol}${formattedSum}`;
  }
  return `${formattedSum} ${currentCurrency}`;
}

/**
 * Converts wei expressed as a BigInt instance into a human-readable fiat string
 *
 * @param {number | bigint} wei - BigInt corresponding to an amount of wei
 * @param {number | null} conversionRate - ETH to current currency conversion rate
 * @param {string} currencyCode - Current currency code to display
 * @returns {string | undefined} - Currency-formatted string
 */
export function weiToFiat(
  wei: number | bigint,
  conversionRate: number | null,
  currencyCode: string,
): string | undefined {
  if (!conversionRate) {
    return;
  }
  if (typeof wei === 'number' && !Number.isFinite(wei)) {
    return addCurrencySymbol(0, currencyCode);
  }
  const weiBigInt = typeof wei === 'number' ? BigInt(Math.trunc(wei)) : wei;
  if (!weiBigInt) {
    return addCurrencySymbol(0, currencyCode);
  }
  const decimalsToShow = (currencyCode === 'usd' && 2) || undefined;
  const value = weiToFiatNumber(weiBigInt, conversionRate, decimalsToShow);
  return addCurrencySymbol(value, currencyCode);
}

/**
 * Renders fiat amount with currency symbol if exists
 *
 * @param {number|string} amountInput - Number corresponding to a currency amount
 * @param {string} currencyCode - Current currency code to display
 * @param {boolean} extendDecimals - Whether to keep more decimal places
 * @param {boolean} useSubscriptNotation - Whether to use subscript notation for very small values
 * @returns {string} - Currency-formatted string
 */
export function addCurrencySymbol(
  amountInput: number | string,
  currencyCode: string,
  extendDecimals = false,
  useSubscriptNotation = false,
): string {
  let amount: number | string =
    typeof amountInput === 'string'
      ? Number.parseFloat(amountInput)
      : amountInput;
  const prefix = amount < 0 ? '-' : '';

  if (useSubscriptNotation) {
    const absNum = Math.abs(Number(amount));
    const formatted = formatSubscriptNotation(absNum);

    if (formatted) {
      const symbol = currencySymbolIgnoreCase(currencyCode);

      return symbol
        ? `${prefix}${symbol}${formatted}`
        : `${prefix}${formatted} ${currencyCode}`;
    }
  }

  if (extendDecimals) {
    if (isNumberScientificNotationWhenString(amount)) {
      amount = amount.toFixed(18);
    }

    // if bigger than 0.01, show 2 decimals
    if (Number(amount) >= 0.01 || Number(amount) <= -0.01) {
      amount = Number.parseFloat(String(amount)).toFixed(2);
    }

    // if less than 0.01, show all the decimals that are zero except the trailing zeros, and 3 decimals for the rest that are not zero
    if (
      (Number(amount) < 0.01 && Number(amount) > 0) ||
      (Number(amount) > -0.01 && Number(amount) < 0)
    ) {
      const decimalString = amount.toString().split('.')[1];
      if (decimalString && decimalString.length > 1) {
        const firstNonZeroDecimal = decimalString.indexOf(
          // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
          decimalString.match(regex.decimalString)![0],
        );
        if (firstNonZeroDecimal > 0) {
          amount = Number.parseFloat(String(amount)).toFixed(
            firstNonZeroDecimal + 3,
          );
          // remove trailing zeros
          amount = amount.replace(regex.trailingZero, '');
        }
      }
    }
  }

  if (currencyCode === 'usd' && !extendDecimals) {
    amount = Number(amount).toFixed(2);
  }

  const amountString = amount.toString();
  const absAmountStr = amountString.startsWith('-')
    ? amountString.slice(1) // Remove the first character if it's a '-'
    : amountString;

  const symbol = currencySymbolIgnoreCase(currencyCode);
  if (symbol) {
    return `${prefix}${symbol}${absAmountStr}`;
  }

  return `${prefix}${absAmountStr} ${currencyCode}`;
}

/**
 * Calculates fiat balance of an asset
 *
 * @param {number|string|bigint} balance - Number corresponding to a balance of an asset
 * @param {number|null|undefined} conversionRate - ETH to current currency conversion rate
 * @param {number|undefined} exchangeRate - Asset to ETH conversion rate
 * @param {string} currencyCode - Current currency code to display
 * @returns {string | undefined} - Currency-formatted string
 */
export function balanceToFiat(
  balance: number | string | bigint,
  conversionRate: number | null | undefined,
  exchangeRate: number | undefined,
  currencyCode: string,
): string | undefined {
  if (
    balance === undefined ||
    balance === null ||
    exchangeRate === undefined ||
    conversionRate === undefined ||
    exchangeRate === 0
  ) {
    return undefined;
  }
  const fiatFixed = balanceToFiatNumber(
    balance,
    conversionRate ?? 0,
    exchangeRate,
  );
  return addCurrencySymbol(fiatFixed, currencyCode);
}

export function getCurrencySymbol(currencyCode: string): string {
  return currencySymbol(currencyCode) ?? currencyCode;
}

/**
 * Formats a fiat value into a string ready to be rendered
 *
 * @param {number | string} value - number corresponding to a balance of an asset
 * @param {string} currencyCode - Current currency code to display
 * @param {number} decimalsToShow - Decimals to 5
 * @returns {string} - The converted balance
 */
export function renderFiat(
  value: number | string,
  currencyCode: string,
  decimalsToShow: number = 5,
): string {
  const amount = Number(value);
  const fiatFixed = Number.isNaN(amount)
    ? 0
    : Number.parseFloat(roundToDecimalString(amount, decimalsToShow));
  const symbol = currencySymbol(currencyCode);
  if (symbol) {
    const isNegative = fiatFixed < 0;
    const absValue = Math.abs(fiatFixed);
    const sign = isNegative ? '-' : '';
    return `${sign}${symbol}${absValue}`;
  }
  return `${fiatFixed} ${currencyCode.toUpperCase()}`;
}
