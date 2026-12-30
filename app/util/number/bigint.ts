/**
 * Collection of utility functions for consistent formatting and conversion
 */

import { utils as ethersUtils } from 'ethers';
import {
  unitMap,
  fromWei as fromWeiUtil,
  numberToString,
  toWei as toWeiUtil,
} from '@metamask/utils';
import { add0x } from '@metamask/byte-utils';
import BigNumber from 'bignumber.js';

import currencySymbols from '../currency-symbols.json';
import { isZero } from '../lodash';
import { regex } from '../regex';
import { stripHexPrefix } from '../address';
import { formatSubscriptNotation } from './subscriptNotation';

type EthereumUnit = keyof typeof unitMap;
type SignedHex = `0x${string}` | `-0x${string}`;

const currencySymbolByCode = currencySymbols as Record<string, string>;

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

const MAX_DECIMALS_FOR_TOKENS = 36;
// File-scoped subclass with 36 d.p. — does not mutate the shared BigNumber global default (20 d.p.)
const ScopedBigNumber = BigNumber.clone({
  DECIMAL_PLACES: MAX_DECIMALS_FOR_TOKENS,
});

// Big Number Constants
const BIG_NUMBER_WEI_MULTIPLIER = new ScopedBigNumber('1000000000000000000');
const BIG_NUMBER_GWEI_MULTIPLIER = new ScopedBigNumber('1000000000');
const BIG_NUMBER_ETH_MULTIPLIER = new ScopedBigNumber('1');

export const hexToBigInt = (inputHex: string | number | bigint): bigint => {
  if (typeof inputHex !== 'string') {
    return BigInt(inputHex);
  }
  // not an empty string
  if (inputHex) {
    const signedHex: string = addHexPrefix(inputHex);
    if (signedHex.startsWith('-0x')) {
      // BigInt cannot handle -0x prefix directly; negate the positive conversion to preserve full precision
      return -BigInt(signedHex.slice(1));
    }
    return BigInt(signedHex);
  }
  return BigInt(0);
};

export const bigIntToHex = (value: bigint): string =>
  value < 0n ? `-0x${(-value).toString(16)}` : `0x${value.toString(16)}`;

// Setter Maps
export const toBigInt = {
  hex: (n: string): bigint => BigInt(add0x(n)),
  dec: (n: string | number): bigint => BigInt(String(n)),
};
export const toBigNumber = {
  hex: (n: string): BigNumber => new ScopedBigNumber(stripHexPrefix(n), 16),
  dec: (n: string | number): BigNumber => new ScopedBigNumber(String(n), 10),
  BN: (n: bigint | BigNumber | string | number): BigNumber =>
    new ScopedBigNumber(n.toString(16), 16),
};
type NumericBase = keyof typeof toBigNumber;

const toNormalizedDenomination = {
  WEI: (bigNumber: BigNumber): BigNumber =>
    bigNumber.div(BIG_NUMBER_WEI_MULTIPLIER),
  GWEI: (bigNumber: BigNumber): BigNumber =>
    bigNumber.div(BIG_NUMBER_GWEI_MULTIPLIER),
  ETH: (bigNumber: BigNumber): BigNumber =>
    bigNumber.div(BIG_NUMBER_ETH_MULTIPLIER),
};
type NormalizedDenomination = keyof typeof toNormalizedDenomination;

const toSpecifiedDenomination = {
  WEI: (bigNumber: BigNumber): BigNumber =>
    bigNumber.times(BIG_NUMBER_WEI_MULTIPLIER).decimalPlaces(0),
  GWEI: (bigNumber: BigNumber): BigNumber =>
    bigNumber.times(BIG_NUMBER_GWEI_MULTIPLIER).decimalPlaces(9),
  ETH: (bigNumber: BigNumber): BigNumber =>
    bigNumber.times(BIG_NUMBER_ETH_MULTIPLIER).decimalPlaces(9),
};
type SpecifiedDenomination = keyof typeof toSpecifiedDenomination;

const baseChange = {
  hex: (n: bigint | BigNumber): string => n.toString(16),
  dec: (n: bigint | BigNumber): string => n.toString(10),
  BN: (n: bigint | BigNumber): string => n.toString(16), // Returns hex string that can be used to create BigInt
};

function roundToDecimalString(value: number, decimals: number): string {
  const base = Math.pow(10, decimals);
  return (Math.round(value * base) / base).toString();
}

function floorToDecimals(value: number, decimals: number): number {
  const base = Math.pow(10, decimals);
  const result = Math.floor(value * base) / base;
  return isNaN(result) ? 0 : result;
}

/**
 * Prefixes a hex string with '0x' or '-0x' and returns it. Idempotent.
 *
 * @param str - The string to prefix.
 * @returns The prefixed string.
 */
export function addHexPrefix(str: string): SignedHex {
  if (typeof str !== 'string') {
    return str as SignedHex;
  }

  if (str.match(regex.hexPrefix)) {
    return str as SignedHex;
  }

  if (str.match(/^-?0X/u)) {
    return str.replace('0X', '0x') as SignedHex;
  }

  if (str.startsWith('-')) {
    return `-0x${str.slice(1)}` as SignedHex;
  }

  return `0x${str}`;
}

/**
 * Converts wei to a different unit
 *
 * @param {number|string|Object} value - Wei to convert
 * @param {string} unit - Unit to convert to, ether by default
 * @returns {string} - String containing the new number
 */
export function fromWei(
  value: number | string | bigint = 0,
  unit: EthereumUnit = 'ether',
): string {
  return fromWeiUtil(value, unit);
}

/**
 * Converts token minimal unit to readable string value
 *
 * @param {number|string|Object} minimalInput - Token minimal unit to convert
 * @param {number|string} decimals - Token decimals to convert
 * @param {boolean} [isRounding=true] - If true, minimalInput is converted to number and rounded for large numbers.
 * @returns {string} - String containing the new number
 */

export function fromTokenMinimalUnit(
  minimalInput: number | string | bigint,
  decimals: number,
  isRounding = true,
): string {
  if (isRounding) {
    minimalInput = Number(minimalInput);
  } else if (typeof minimalInput === 'string') {
    minimalInput = BigInt(minimalInput);
  }
  const prefixedInput = addHexPrefix(minimalInput.toString(16));
  let minimal = safeNumberToBigInt(prefixedInput);
  const negative = minimal < 0n;
  const base = 10n ** BigInt(decimals);

  if (negative) {
    minimal = bigIntAbs(minimal); // Use absolute value
  }
  let fraction = (minimal % base).toString(10);
  while (fraction.length < decimals) {
    fraction = '0' + fraction;
  }
  fraction = fraction.match(regex.fractions)?.[1] || '0';
  const whole = (minimal / base).toString(10);
  let value = '' + whole + (fraction === '0' ? '' : '.' + fraction);
  if (negative) {
    value = '-' + value;
  }
  return value;
}

/**
 * Converts token minimal unit to readable string value
 *
 * @param {string} minimalInput - Token minimal unit to convert
 * @param {number} decimals - Token decimals to convert
 * @returns {string} - String containing the new number
 */
export function fromTokenMinimalUnitString(
  minimalInput: string,
  decimals: number,
) {
  if (typeof minimalInput !== 'string') {
    throw new TypeError('minimalInput must be a string');
  }

  const tokenFormat = ethersUtils.formatUnits(minimalInput, decimals);
  const isInteger = Boolean(regex.integer.exec(tokenFormat));

  const [integerPart, decimalPart] = tokenFormat.split('.');
  if (isInteger) {
    return integerPart;
  }
  return `${integerPart}.${decimalPart}`;
}

/**
 * Converts some unit to token minimal unit
 *
 * @param tokenValue - Value to convert
 * @param decimals - Unit to convert from, ether by default
 * @returns - BigInt instance containing the new number
 */
export function toTokenMinimalUnit(
  tokenValue: number | string | bigint,
  decimals: number,
): bigint {
  const base = 10n ** BigInt(decimals);
  let value = numberToString(tokenValue);
  const negative = value.substring(0, 1) === '-';
  if (negative) {
    value = value.substring(1);
  }
  if (value === '.') {
    throw new Error(
      '[number] while converting number ' +
        tokenValue +
        ' to token minimal util, invalid value',
    );
  }
  // Split it into a whole and fractional part
  const comps = value.split('.');
  if (comps.length > 2) {
    throw new Error(
      '[number] while converting number ' +
        tokenValue +
        ' to token minimal util, too many decimal points',
    );
  }
  let whole = comps[0],
    fraction = comps[1];
  if (!whole) {
    whole = '0';
  }
  if (!fraction) {
    fraction = '';
  }
  if (fraction.length > decimals) {
    throw new Error(
      '[number] while converting number ' +
        tokenValue +
        ' to token minimal util, too many decimal places',
    );
  }
  while (fraction.length < decimals) {
    fraction += '0';
  }
  const wholeBigInt = BigInt(whole);
  const fractionBigInt = BigInt(fraction);
  let tokenMinimal = wholeBigInt * base + fractionBigInt;
  if (negative) {
    tokenMinimal *= -1n;
  }
  return tokenMinimal;
}

/**
 * Normalizes a localized numeric string to dot-decimal with no grouping.
 * Examples: "9,336822" -> "9.336822", "1.234,56" -> "1234.56", "1,234.56" -> "1234.56"
 *
 * @param {string | number} value - The value to normalize.
 * @returns {string} - The normalized value.
 */
export function normalizeToDotDecimal(value: string | number): string {
  const s = String(value ?? '0').trim();

  // keep only digits, separators, and sign
  const cleaned = s.replace(/[^\d.,-]/g, '');

  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');

  if (lastComma === -1 && lastDot === -1) {
    return cleaned;
  }

  if (lastComma > lastDot) {
    // comma is decimal separator: remove all dots (grouping), turn comma into dot
    return cleaned.replace(/\./g, '').replace(',', '.');
  }

  // dot is decimal separator: remove all commas (grouping)
  return cleaned.replace(/,/g, '');
}

/**
 * Rounds a number to the given decimal places, returning '< 0.00001' for
 * tiny positive values that would otherwise display as zero.
 *
 * @param value - The numeric value to format
 * @param decimalsToShow - Maximum decimal places (default 5)
 * @returns Formatted string
 */
export function renderSmallNumber(value: number, decimalsToShow = 5): string {
  if (value < 0.00001 && value > 0) {
    return '< 0.00001';
  }
  return roundToDecimalString(value, decimalsToShow);
}

/**
 * Converts some token minimal unit to render format string, showing 5 decimals
 *
 * @param {Number|String|bigint} tokenValue - Token value to convert
 * @param {Number} decimals - Token decimals to convert
 * @param {Number} decimalsToShow - Decimals to 5
 * @returns {String} - Number of token minimal unit, in render format
 * If value is less than 5 precision decimals will show '< 0.00001'
 */
export function renderFromTokenMinimalUnit(
  tokenValue: number | string | bigint,
  decimals: number,
  decimalsToShow = 5,
): string {
  const minimalUnit = fromTokenMinimalUnit(tokenValue || 0, decimals);
  return renderSmallNumber(parseFloat(minimalUnit), decimalsToShow);
}

/**
 * Converts two fiat amounts into one with their respective currency, showing up to 5 decimals
 *
 * @param {number} transferFiat - Number representing fiat value of a transfer
 * @param {number} feeFiat - Number representing fiat value of transaction fee
 * @param {string} currentCurrency - Currency
 * @param {number} decimalsToShow - Defaults to 5
 * @returns {String} - Formatted fiat value of the addition, in render format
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
 * Limits a number to a max decimal places.
 *
 * Matches the legacy `index.js` behavior: when `num` (or `maxDecimalPlaces`)
 * is `NaN`, the raw `num` is returned unchanged. This preserves callers that
 * rely on `typeof result === 'number'` or `isNaN(result)` checks downstream
 * (e.g. via `formatAmountWithThreshold`).
 *
 * @param {number} num
 * @param {number} maxDecimalPlaces
 * @returns {string | number} Formatted string, or the original `num` when NaN.
 */
export function limitToMaximumDecimalPlaces(
  num: number,
  maxDecimalPlaces = 5,
): string | number {
  if (isNaN(num) || isNaN(maxDecimalPlaces)) {
    return num;
  }
  return roundToDecimalString(num, maxDecimalPlaces);
}

/**
 * Minimum display threshold for small values
 */
export const MINIMUM_DISPLAY_THRESHOLD = 0.00001;

/**
 * Formats a number with decimal capping and threshold handling.
 * Shows "< 0.00001" for very small positive values, otherwise caps at maxDecimalPlaces.
 *
 * For `NaN` input the raw `NaN` is returned (delegated to
 * `limitToMaximumDecimalPlaces`), matching the legacy implementation.
 *
 * @param {number} num - The number to format
 * @param {number} maxDecimalPlaces - Maximum decimal places to show (default 5)
 * @returns {string | number} - Formatted number string, or `NaN` for NaN input.
 */
export function formatAmountWithThreshold(
  num: number,
  maxDecimalPlaces = 5,
): string | number {
  if (num < MINIMUM_DISPLAY_THRESHOLD && num > 0) {
    return `< ${MINIMUM_DISPLAY_THRESHOLD}`;
  }
  return limitToMaximumDecimalPlaces(num, maxDecimalPlaces);
}

/**
 * Converts fiat number as human-readable fiat string to token miniml unit expressed as a BN
 *
 * @param {number|string} fiat - Fiat number
 * @param {number} conversionRate - ETH to current currency conversion rate
 * @param {number} exchangeRate - Asset to ETH conversion rate
 * @param {number} decimals - Asset decimals
 * @returns {bigint} - The converted balance as bigint instance
 */
export function fiatNumberToTokenMinimalUnit(
  fiat: number | string,
  conversionRate: number,
  exchangeRate: number,
  decimals: number,
): bigint {
  const fiatNumber = typeof fiat === 'string' ? parseFloat(fiat) : fiat;
  const floatFiatConverted = fiatNumber / (conversionRate * exchangeRate);
  const base = Math.pow(10, decimals);
  const weiNumber = floatFiatConverted * base;
  // avoid decimals
  const weiNumberLocale = weiNumber.toLocaleString('fullwide', {
    useGrouping: false,
  });
  const weiBN = safeNumberToBigInt(weiNumberLocale);
  return weiBN;
}

/**
 * Converts wei to render format string, showing 5 decimals
 *
 * @param value - Wei to convert
 * @param decimalsToShow - Decimals to 5
 * @returns Number of token minimal unit, in render format
 * If value is less than 5 precision decimals will show '< 0.00001'
 */
export function renderFromWei(
  value: number | string | bigint,
  decimalsToShow = 5,
): string {
  if (!value) return '0';
  return renderSmallNumber(parseFloat(fromWei(value)), decimalsToShow);
}

/**
 * Checks if a value is a BigInt instance
 *
 * @param {object|string} value - Value to check
 * @returns {boolean} - True if the value is a BigInt instance
 */
export function isBigInt(value: number | string | bigint): boolean {
  return typeof value === 'bigint';
}

/**
 * Determines if a string is a valid decimal
 *
 * @param {number | string} value - String to check
 * @returns {boolean} - True if the string is a valid decimal
 */
export function isDecimal(valueInput: number | string): boolean {
  const value =
    typeof valueInput === 'string' ? valueInput : valueInput.toString();
  return (
    Number.isFinite(parseFloat(value)) &&
    !Number.isNaN(parseFloat(value)) &&
    !isNaN(+value)
  );
}

/**
 * Determines if a string is a valid number
 *
 * @param {*} str - Number string
 * @returns {boolean} - True if the string  is a valid number
 */
export function isNumber(str?: string | null): boolean {
  if (str === null || str === undefined) {
    return false;
  }
  return regex.number.test(str);
}

/**
 * Determines if a value is a number
 *
 * @param {number | string | null | undefined} value - Value to check
 * @returns {boolean} - True if the value is a valid number
 */
export function isNumberValue(
  value: number | string | null | undefined,
): boolean {
  if (value === null || value === undefined) {
    return false;
  }

  if (typeof value === 'number') {
    return !Number.isNaN(value) && Number.isFinite(value);
  }

  return isDecimal(value);
}

export const dotAndCommaDecimalFormatter = (value: number | string): string => {
  const valueStr = String(value);

  const formattedValue = valueStr.replace(',', '.');

  return formattedValue;
};

/**
 * Determines whether the given number is going to be
 * displalyed in scientific notation after being converted to a string.
 *
 * @param {number} value - The value to check.
 * @returns {boolean} True if the value is a number in scientific notation, false otherwise.
 * @see https://262.ecma-international.org/5.1/#sec-9.8.1
 */

export const isNumberScientificNotationWhenString = (
  value: number | string | bigint,
): value is number => {
  if (typeof value !== 'number') {
    return false;
  }
  // toLowerCase is needed since E is also valid
  return value.toString().toLowerCase().includes('e');
};

/**
 * Converts a numeric string that may be in scientific notation (e.g. "1e+21")
 * to a plain decimal string suitable for BigInt parsing, without going through
 * a JS float (which loses precision beyond 2^53).
 *
 * @param value - Numeric string, potentially in scientific notation.
 * @returns Plain decimal string.
 */
export const toDecimalString = (value: string): string => {
  if (!/e/i.test(value)) return value;

  const [mantissa, rawExp] = value.toLowerCase().split('e');
  const exponent = parseInt(rawExp, 10);

  if (isNaN(exponent) || exponent < 0) return value;

  const [intPart, decPart = ''] = mantissa.split('.');
  const digits = intPart + decPart;
  const totalShift = intPart.length + exponent;

  return digits.padEnd(totalShift, '0').slice(0, totalShift);
};

/**
 * Converts some unit to wei
 *
 * @param {number|string|bigint} value - Value to convert
 * @param {string} unit - Unit to convert from, ether by default
 * @returns {bigint} - BigInt instance containing the new number
 */
export function toWei(
  value: number | string | bigint,
  unit: EthereumUnit = 'ether',
): bigint {
  // check the posibilty to convert to BigInt
  // directly on the swaps screen
  if (isNumberScientificNotationWhenString(value)) {
    value = value.toFixed(18);
  }
  return toWeiUtil(value, unit);
}

/**
 * Converts some unit to Gwei
 *
 * @param {number|string|bigint} value - Value to convert
 * @param {string} unit - Unit to convert from, ether by default
 * @returns {bigint} - BigInt instance containing the new number
 */
export function toGwei(
  value: number | string | bigint,
  unit: EthereumUnit = 'ether',
): bigint {
  const etherStr = fromWei(value, unit);
  const negative = etherStr.startsWith('-');
  const absStr = negative ? etherStr.slice(1) : etherStr;
  const [intPart, fracPart = ''] = absStr.split('.');
  const paddedFrac = fracPart.padEnd(9, '0').slice(0, 9);
  const result = BigInt(intPart) * 1000000000n + BigInt(paddedFrac);
  return negative ? -result : result;
}

/**
 * Converts some unit to Gwei and return it in render format
 *
 * @param {number|string|bigint} value - Value to convert
 * @param {string} unit - Unit to convert from, ether by default
 * @returns {string} - String instance containing the renderable number
 */
export function renderToGwei(
  value: number | string | bigint,
  unit: EthereumUnit = 'ether',
): number {
  const gwei = parseFloat(fromWei(value, unit)) * 1000000000;
  const gweiFixed = Math.round(gwei);
  return isNaN(gweiFixed) ? 0 : gweiFixed;
}

/**
 * Converts wei expressed as a BigInt instance into a human-readable fiat string
 * TODO: wei should be a BigInt instance, but we're not sure if it's always the case
//
 * @param {number | bigint} wei - BigInt corresponding to an amount of wei
 * @param {number | null} conversionRate - ETH to current currency conversion rate
 * @param {string} currencyCode - Current currency code to display
 * @returns {string} - Currency-formatted string
 */
export function weiToFiat(
  wei: number | bigint,
  conversionRate: number | null,
  currencyCode: string,
) {
  if (!conversionRate) return undefined;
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
 * @param {number|string} amount  Number corresponding to a currency amount
 * @param {string} currencyCode Current currency code to display
 * @returns {string} - Currency-formatted string
 */
export function addCurrencySymbol(
  amountInput: number | string,
  currencyCode: string,
  extendDecimals = false,
  useSubscriptNotation = false,
) {
  let amount: number | string =
    typeof amountInput === 'string' ? parseFloat(amountInput) : amountInput;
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
      amount = parseFloat(amount).toFixed(2);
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
          amount = parseFloat(amount).toFixed(firstNonZeroDecimal + 3);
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
 * Converts wei expressed as a BigInt instance into a human-readable fiat string
 *
 * @param wei - BigInt corresponding to an amount of wei
 * @param conversionRate - ETH to current currency conversion rate
 * @param decimalsToShow - Decimals to 5
 * @returns The converted balance
 */
export function weiToFiatNumber(
  wei: number | string | bigint,
  conversionRate: number,
  decimalsToShow = 5,
) {
  const eth = fromWei(wei, 'ether');
  return floorToDecimals(parseFloat(eth) * conversionRate, decimalsToShow);
}

/**
 * Handles wie input to have less or equal to 18 decimals
 *
 * @param {string} wei - Amount in decimal notation
 * @returns {string} - Number string with less or equal 18 decimals
 */
export function handleWeiNumber(wei: string): string {
  const comps = wei.split('.');
  let fraction = comps[1];
  if (fraction && fraction.length > 18) fraction = fraction.substring(0, 18);
  const finalWei = fraction ? [comps[0], fraction].join('.') : comps[0];
  return finalWei;
}

/**
 * Converts fiat number as human-readable fiat string to wei expressed as a BN
 *
 * @param {number|string} fiat - Fiat number
 * @param {number} conversionRate - ETH to current currency conversion rate
 * @returns {bigint} - The converted balance as BigInt instance
 */
export function fiatNumberToWei(
  fiatInput: number | string,
  conversionRate: number,
) {
  const fiat =
    typeof fiatInput === 'string' ? parseFloat(fiatInput) : fiatInput;
  const floatFiatConverted = fiat / conversionRate;
  if (!Number.isFinite(floatFiatConverted)) {
    return BigInt(0);
  }
  const base = Math.pow(10, 18);
  let weiNumber: number | string = Math.trunc(base * floatFiatConverted);
  // avoid decimals
  weiNumber = weiNumber.toLocaleString('fullwide', { useGrouping: false });
  return safeNumberToBigInt(weiNumber);
}

/**
 * Wraps 'numberToBigInt' method to avoid potential undefined and decimal values
 *
 * @param value -  number
 * @returns - The converted value as BigInt instance
 */
export function safeNumberToBigInt(value: number | string | bigint): bigint {
  if (typeof value === 'bigint') {
    return value;
  }
  const safeValue = fastSplit(value?.toString()) || '0';
  // Nested try/catch because of performance reasons
  try {
    // Try quickly convert number/string which should work in most cases
    return BigInt(safeValue);
  } catch {
    try {
      // Per ECMA-262, BigInt(string) only accepts a leading sign on
      // decimal literals, so `BigInt('-0xff')` and `BigInt('-ff')` both
      // throw and land here. Add the missing prefix; for `-0x…` strip the
      // sign and negate to preserve full precision.
      const signedHex: string = addHexPrefix(safeValue);
      if (signedHex.startsWith('-0x')) {
        return -BigInt(signedHex.slice(1));
      }
      return BigInt(signedHex);
    } catch {
      // In case everything fails return zero
      return BigInt(0);
    }
  }
}

/**
 * Performs a fast string split and returns the first item of the string based on the divider provided
 *
 * @param {number|string} value -  number/string to be splitted
 * @param {string} divider -  string value to use to split the string (default '.')
 * @returns {string} - the selected splitted element
 */

export function fastSplit(valueInput: string | number, divider = '.') {
  const value =
    typeof valueInput === 'string' ? valueInput : valueInput.toString();
  const index = value.indexOf(divider);
  return index === -1 ? value : value.slice(0, index);
}

/**
 * Calculates fiat balance of an asset
 *
 * @param {number|string} balance - Number corresponding to a balance of an asset
 * @param {number|null|undefined} conversionRate - ETH to current currency conversion rate
 * @param {number|undefined} exchangeRate - Asset to ETH conversion rate
 * @param {string} currencyCode - Current currency code to display
 * @returns {string} - Currency-formatted string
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

/**
 * Calculates fiat balance of an asset and returns a number
 *
 * @param {number|string} balance - Number or string corresponding to a balance of an asset
 * @param {number} conversionRate - ETH to current currency conversion rate
 * @param {number} exchangeRate - Asset to ETH conversion rate
 * @param {number} decimalsToShow - Decimals to 5
 * @returns {Number} - The converted balance
 */
export function balanceToFiatNumber(
  balance: number | string | bigint,
  conversionRate: number,
  exchangeRate: number,
  decimalsToShow = 5,
) {
  return floorToDecimals(
    Number(balance) * conversionRate * exchangeRate,
    decimalsToShow,
  );
}

export function getCurrencySymbol(currencyCode: string) {
  return currencySymbol(currencyCode) ?? currencyCode;
}

/**
 * @deprecated Use `formatCurrency` from `useFormatters()` in components or `getFormatters()` in utils (`app/components/hooks/useFormatters`). See TMCU-386.
 * Formats a fiat value into a string ready to be rendered
 *
 * @param {number} value - number corresponding to a balance of an asset
 * @param {string} currencyCode - Current currency code to display
 * @param {number} decimalsToShow - Decimals to 5
 * @returns {string} - The converted balance
 */
export function renderFiat(
  value: number | string,
  currencyCode: string,
  decimalsToShow: number = 5,
) {
  const num = Number(value);
  const fiatFixed = isNaN(num)
    ? 0
    : parseFloat(roundToDecimalString(num, decimalsToShow));
  const symbol = currencySymbol(currencyCode);
  if (symbol) {
    const isNegative = fiatFixed < 0;
    const absValue = Math.abs(fiatFixed);
    const sign = isNegative ? '-' : '';
    return `${sign}${symbol}${absValue}`;
  }
  return `${fiatFixed} ${currencyCode.toUpperCase()}`;
}

/**
 * Converts BN wei value to wei units in string format
 *
 * @param {object} value - Object containing wei value in BN format
 * @returns {string} - Corresponding wei value
 */
export function renderWei(value?: bigint | null): string {
  if (!value) return '0';
  const wei = fromWei(value);
  const weiDisplay = Number(wei) * Math.pow(10, 18);
  return weiDisplay.toString();
}
/**
 * Format a string number into a string number with at most 5 decimal places.
 *
 * Behavior diverges from the legacy `renderNumber` in `index.js` for **integer
 * strings**.
 *
 * @param {string} number - String containing a number
 * @returns {string} - String number with none or at most 5 decimal places
 */
export function renderNumber(number: string): string {
  const index = number.indexOf('.');
  if (index === -1) return number;
  return number.substring(0, index + 6);
}

/**
 * Checks whether the given value is a 0x-prefixed, non-zero, non-zero-padded,
 * hexadecimal string.
 *
 * @param value - The value to check.
 * @returns {boolean} True if the value is a correctly formatted hex string,
 * false otherwise.
 */
export function isPrefixedFormattedHexString(
  value: string | number | bigint,
): boolean {
  if (typeof value !== 'string') {
    return false;
  }
  return regex.prefixedFormattedHexString.test(value);
}

const converter = ({
  value,
  fromNumericBase,
  fromDenomination,
  fromCurrency,
  toNumericBase,
  toDenomination,
  toCurrency,
  numberOfDecimals,
  conversionRate,
  invertConversionRate,
  roundDown,
}: {
  value: number | string | bigint | BigNumber;
  fromNumericBase: NumericBase;
  fromDenomination: NormalizedDenomination;
  fromCurrency?: string | null;
  toNumericBase: NumericBase;
  toDenomination: SpecifiedDenomination;
  toCurrency?: string | null;
  numberOfDecimals?: number;
  conversionRate?: number;
  invertConversionRate?: boolean;
  roundDown?: number;
}) => {
  let convertedValue: BigNumber | string = fromNumericBase
    ? toBigNumber[fromNumericBase](value as unknown as string)
    : new ScopedBigNumber(value as unknown as string);

  if (fromDenomination) {
    convertedValue = toNormalizedDenomination[fromDenomination](convertedValue);
  }

  if (fromCurrency !== toCurrency) {
    if (conversionRate === null || conversionRate === undefined) {
      throw new Error(
        `Converting from ${fromCurrency} to ${toCurrency} requires a conversionRate, but one was not provided`,
      );
    }
    let rate = toBigNumber.dec(conversionRate);
    if (invertConversionRate) {
      rate = new ScopedBigNumber(1.0).div(conversionRate);
    }
    convertedValue = convertedValue.times(rate);
  }

  if (toDenomination) {
    convertedValue = toSpecifiedDenomination[toDenomination](convertedValue);
  }

  if (numberOfDecimals) {
    convertedValue = convertedValue.decimalPlaces(
      numberOfDecimals,
      BigNumber.ROUND_HALF_DOWN,
    );
  }

  if (roundDown) {
    convertedValue = convertedValue.decimalPlaces(
      roundDown,
      BigNumber.ROUND_DOWN,
    );
  }

  if (toNumericBase) {
    convertedValue = baseChange[toNumericBase](convertedValue);
  }
  return convertedValue;
};

export const conversionUtil = (
  value: number | string | bigint | BigNumber,
  {
    fromCurrency = null,
    toCurrency = fromCurrency,
    fromNumericBase,
    toNumericBase,
    fromDenomination,
    toDenomination,
    numberOfDecimals,
    conversionRate,
    invertConversionRate,
  }: {
    fromCurrency?: string | null;
    toCurrency?: string | null;
    fromNumericBase: NumericBase;
    toNumericBase: NumericBase;
    fromDenomination: NormalizedDenomination;
    toDenomination: SpecifiedDenomination;
    numberOfDecimals?: number;
    conversionRate?: number;
    invertConversionRate?: boolean;
  },
) =>
  converter({
    fromCurrency,
    toCurrency,
    fromNumericBase,
    toNumericBase,
    fromDenomination,
    toDenomination,
    numberOfDecimals,
    conversionRate,
    invertConversionRate,
    value: value || '0',
  });

export const toHexadecimal = (
  decimal: number | string | bigint | null,
): string | null => {
  if (decimal == null) return decimal;
  if (typeof decimal === 'bigint') return decimal.toString(16);
  if (typeof decimal !== 'string') decimal = String(decimal);
  if (decimal.startsWith('0x')) return decimal;
  return toBigInt.dec(decimal).toString(16);
};

export const calculateEthFeeForMultiLayer = ({
  multiLayerL1FeeTotal,
  ethFee = 0,
}: {
  multiLayerL1FeeTotal?: number | string | bigint | null;
  ethFee: number | string | bigint;
}) => {
  if (!multiLayerL1FeeTotal) {
    return ethFee;
  }
  const multiLayerL1FeeTotalDecEth = conversionUtil(multiLayerL1FeeTotal, {
    fromNumericBase: 'hex',
    toNumericBase: 'dec',
    fromDenomination: 'WEI',
    toDenomination: 'ETH',
  });
  return new ScopedBigNumber(multiLayerL1FeeTotalDecEth)
    .plus(new ScopedBigNumber(ethFee ?? 0))
    .toString(10);
};

/**
 *
 * @param {number|string|bigint} value - Value to check
 * @returns {boolean} - true if value is zero
 */
export const isZeroValue = (value: number | string | bigint): boolean => {
  if (value === null || value === undefined) {
    return false;
  }
  return value === '0x0' || (isBigInt(value) && value === 0n) || isZero(value);
};

export const formatValueToMatchTokenDecimals = (
  valueInput: number | string | bigint | null | undefined,
  decimal?: number | string | null,
) => {
  if (
    valueInput === null ||
    valueInput === undefined ||
    decimal === null ||
    decimal === undefined ||
    typeof decimal === 'string'
  ) {
    return valueInput;
  }
  let value = valueInput.toString();
  const decimalIndex = value.indexOf('.');
  if (decimalIndex !== -1) {
    const fractionalLength = value.substring(decimalIndex + 1).length;
    if (fractionalLength > decimal) {
      value = parseFloat(value).toFixed(decimal);
    }
  }
  return value;
};

export const safeBigIntToHex = (
  value: bigint | null | undefined,
): string | null | undefined => {
  if (value === null || value === undefined) {
    return value;
  }
  return bigIntToHex(value);
};

/**
 * Formats a potentially large number to the nearest unit.
 * e.g. 1T for trillions, 2.3B for billions, 4.56M for millions, 7.89K for thousands, etc.
 *
 * @param i18n - An I18nContext translator with a `t` method.
 * @param number - The number to format.
 * @param options - Optional formatting options.
 * @param options.decimals - Number of decimal places (default: 2).
 * @param options.includeK - Whether to include K suffix for thousands (default: false for backward compatibility).
 * @returns A localized string of the formatted number + unit.
 */
export const localizeLargeNumber = (
  i18n: { t: (k: string) => string },
  number: number,
  options: { decimals?: number; includeK?: boolean } = {},
): string => {
  const { decimals = 2, includeK = false } = options;
  const oneTrillion = 1000000000000;
  const oneBillion = 1000000000;
  const oneMillion = 1000000;
  const oneThousand = 1000;

  if (number >= oneTrillion) {
    return `${(number / oneTrillion).toFixed(decimals)}${i18n.t(
      'token.trillion_abbreviation',
    )}`;
  } else if (number >= oneBillion) {
    return `${(number / oneBillion).toFixed(decimals)}${i18n.t(
      'token.billion_abbreviation',
    )}`;
  } else if (number >= oneMillion) {
    return `${(number / oneMillion).toFixed(decimals)}${i18n.t(
      'token.million_abbreviation',
    )}`;
  } else if (includeK && number >= oneThousand) {
    return `${(number / oneThousand).toFixed(decimals)}${i18n.t(
      'token.thousand_abbreviation',
    )}`;
  }
  return number.toFixed(decimals);
};

export const convertDecimalToPercentage = (decimal: number): string => {
  if (typeof decimal !== 'number' || isNaN(decimal)) {
    throw new Error('Input must be a valid number');
  }
  return (decimal * 100).toFixed(2) + '%';
};

/**
 * Gets the absolute value of a BigInt
 * @param value - The BigInt value
 * @returns The absolute value as BigInt
 */
export function bigIntAbs(value: bigint): bigint {
  return value < 0n ? -value : value;
}
