import { DEFAULT_DEPOSIT_AMOUNT_POLICY } from '../../../funding/deposit/checkDepositPlan';
import {
  meetsUsdMinimum,
  toUsdcBaseUnits,
} from '../../../funding/deposit/usdcTransfer';
import type { PredictAmount } from '../../../types';

const USDC_BASE_UNITS_PER_CENT = BigInt(10_000);
const CENTS_PER_DOLLAR = BigInt(100);

/** A trailing point is incomplete, even if the amount otherwise meets the floor. */
export const isCompleteDepositAmount = (
  amount: string,
  amountDecimals = 2,
): boolean =>
  /^\d{1,9}(\.\d+)?$/u.test(amount) &&
  (amount.split('.')[1]?.length ?? 0) <= amountDecimals;

/** Keypad input as USDC base units, or undefined while it is incomplete. */
export const depositInputBaseUnits = (
  input: string,
  amountDecimals = 2,
): bigint | undefined =>
  isCompleteDepositAmount(input, amountDecimals)
    ? toUsdcBaseUnits(input)
    : undefined;

/** Whether complete keypad input reaches the catalog minimum. */
export const meetsDepositMinimum = (
  input: string,
  policy = DEFAULT_DEPOSIT_AMOUNT_POLICY,
): boolean =>
  isCompleteDepositAmount(input, policy.amountDecimals) &&
  meetsUsdMinimum(input, policy.minimumAmount);

/** Complete keypad input as the funding routes carry it: USD with two
 * decimals, `'25'` as `'25.00'`. */
export const toDepositAmount = (input: string): PredictAmount => {
  const [whole, decimals = ''] = input.split('.');
  return `${whole || '0'}.${decimals.padEnd(2, '0')}` as PredictAmount;
};

/** USDC base units as a USD figure, rounded down to the cent: never shows
 * more than the wallet holds. */
export const formatUsdcBalance = (baseUnits: bigint): string => {
  const cents = baseUnits / USDC_BASE_UNITS_PER_CENT;
  const dollars = cents / CENTS_PER_DOLLAR;
  const remainder = (cents % CENTS_PER_DOLLAR).toString().padStart(2, '0');
  const grouped = dollars.toString().replace(/\B(?=(\d{3})+(?!\d))/gu, ',');
  return `${grouped}.${remainder}`;
};
