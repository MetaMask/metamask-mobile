import BigNumber from 'bignumber.js';
import I18n from '../../../../../../locales/i18n';
import { getIntlNumberFormatter } from '../../../../../util/intl';
import { MUSD_DECIMALS } from '../../../Earn/constants/musd';

/** Decimals the user can type, in either currency. */
export const ENTRY_DECIMALS = 2;

/** What the typed amount is in: the payout currency, or mUSD. */
export type AmountEntry = 'fiat' | 'musd';

/** MoonPay's answer for an amount. */
export type AmountCheck = 'ok' | 'too_low';

export type AmountProblem = 'over_balance' | 'too_low';

interface TypedAmount {
  /** As typed on the keypad, with `.` before the decimals. */
  value: string;
  entry: AmountEntry;
  /** Payout currency per mUSD, from MoonPay. */
  rate: string | undefined;
}

const readRate = (rate: string | undefined): BigNumber | undefined => {
  const parsed = new BigNumber(rate ?? Number.NaN);
  return parsed.isFinite() && parsed.gt(0) ? parsed : undefined;
};

/**
 * The mUSD to withdraw, rounded down to what the token can hold.
 *
 * @param amount - The typed amount.
 * @returns The mUSD, or undefined when it needs a rate that is not known.
 */
export const toMusdAmount = ({
  value,
  entry,
  rate,
}: TypedAmount): BigNumber | undefined => {
  const typed = new BigNumber(value);
  if (entry === 'musd' || typed.isZero()) {
    return typed;
  }
  const parsedRate = readRate(rate);
  return parsedRate
    ? typed.div(parsedRate).decimalPlaces(MUSD_DECIMALS, BigNumber.ROUND_DOWN)
    : undefined;
};

/**
 * The typed amount in the other currency, ready for the keypad.
 *
 * @param amount - The typed amount.
 * @returns The keypad value, or undefined when the rate is not known.
 */
export const convertEntry = (amount: TypedAmount): string | undefined => {
  if (new BigNumber(amount.value).isZero()) {
    return '0';
  }
  const rate = readRate(amount.rate);
  if (!rate) {
    return undefined;
  }
  const converted =
    amount.entry === 'fiat'
      ? new BigNumber(amount.value).div(rate)
      : new BigNumber(amount.value).times(rate);
  return converted
    .decimalPlaces(ENTRY_DECIMALS, BigNumber.ROUND_DOWN)
    .toFixed();
};

/**
 * Why an amount cannot be withdrawn, if it cannot.
 *
 * @param options - The amount and what it is checked against.
 * @param options.musd - The mUSD to withdraw.
 * @param options.balance - The mUSD that can be withdrawn.
 * @param options.check - MoonPay's answer, once there is one.
 * @returns The problem, if any.
 */
export const getAmountProblem = ({
  musd,
  balance,
  check,
}: {
  musd: BigNumber;
  balance: BigNumber;
  check: AmountCheck | undefined;
}): AmountProblem | undefined => {
  if (musd.gt(balance)) {
    return 'over_balance';
  }
  return check === 'too_low' ? 'too_low' : undefined;
};

/**
 * Formats mUSD to cents, rounded down so it never shows more than there is.
 *
 * @param musd - The mUSD to format.
 * @returns The number, without the token name.
 */
export const formatMusd = (musd: BigNumber): string =>
  getIntlNumberFormatter(I18n.locale, {
    minimumFractionDigits: ENTRY_DECIMALS,
    maximumFractionDigits: ENTRY_DECIMALS,
  }).format(
    musd.decimalPlaces(ENTRY_DECIMALS, BigNumber.ROUND_DOWN).toNumber(),
  );
