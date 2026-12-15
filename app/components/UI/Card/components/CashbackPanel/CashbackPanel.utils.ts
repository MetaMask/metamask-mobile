import BigNumber from 'bignumber.js';
import { safeParseBigNumber } from '../../../../../util/number/bignumber';

/**
 * The accrued cashback balance as a number. A claim always pays out the full
 * balance (no minimum and no fixed steps). The backend is the source of truth
 * for whether a payout is allowed (`isWithdrawable` on the reward wallet);
 * this only shapes the UI. Missing, invalid or negative balances read as 0.
 */
export const getCashbackBalance = (
  balance: string | number | undefined,
): number => {
  const parsed = safeParseBigNumber(balance ?? 0);
  return parsed.isFinite() && parsed.gt(0) ? parsed.toNumber() : 0;
};

/** Amount string for the claim call: two decimals, never above the balance. */
export const formatClaimAmount = (amount: number): string =>
  new BigNumber(amount).decimalPlaces(2, BigNumber.ROUND_FLOOR).toFixed(2);
