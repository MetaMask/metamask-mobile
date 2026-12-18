import BigNumber from 'bignumber.js';
import { safeParseBigNumber } from '../../../../../util/number/bignumber';
import { REDEEM_AMOUNT_DECIMALS } from '../../../../../core/Engine/controllers/card-controller/utils/redeemAmount';
import { getAppLocale, getFormatters } from '../../../../hooks/useFormatters';

const CURRENCY_DISPLAY_MAP: Record<string, string> = {
  musd: 'mUSD',
  usdc: 'USDC',
  usdt: 'USDT',
};

export const DISPLAY_PRECISION = REDEEM_AMOUNT_DECIMALS;
const ZERO = new BigNumber(0);

export const formatCurrency = (raw: string): string =>
  CURRENCY_DISPLAY_MAP[raw.toLowerCase()] ?? raw.toUpperCase();

/** Truncates to DISPLAY_PRECISION and shows 2 to DISPLAY_PRECISION decimals with the symbol in the app language ("1.20 mUSD", German "1,20 mUSD"). */
export const formatAmount = (
  value: string | number,
  symbol: string,
): string => {
  const parsedValue = safeParseBigNumber(value);
  const truncated = parsedValue.isFinite()
    ? parsedValue.decimalPlaces(DISPLAY_PRECISION, BigNumber.ROUND_FLOOR)
    : ZERO;
  return getFormatters(getAppLocale()).formatToken(
    truncated.toNumber(),
    symbol,
    {
      minimumFractionDigits: DISPLAY_PRECISION - 2,
      maximumFractionDigits: DISPLAY_PRECISION,
      useGrouping: false,
    },
  );
};

const roundFeeUpToDisplayPrecision = (fee: string | number): BigNumber => {
  const parsedFee = safeParseBigNumber(fee);
  if (!parsedFee.isFinite() || parsedFee.lte(0)) {
    return ZERO;
  }
  return parsedFee.decimalPlaces(DISPLAY_PRECISION, BigNumber.ROUND_CEIL);
};

export interface RedeemWithdrawalAmounts {
  roundedFeeNum: number;
  expectedToReceiveNumber: number;
  hasInsufficientBalance: boolean;
}

export const getRedeemWithdrawalAmounts = (
  balance: string,
  feePrice: string,
): RedeemWithdrawalAmounts => {
  const parsedBalance = safeParseBigNumber(balance);
  const safeBalance =
    parsedBalance.isFinite() && parsedBalance.gt(0) ? parsedBalance : ZERO;
  const roundedFee = roundFeeUpToDisplayPrecision(feePrice);
  const roundedFeeNum = roundedFee.toNumber();
  const expectedToReceive = safeBalance.minus(roundedFee);
  const expectedToReceiveNumber = expectedToReceive.gt(0)
    ? expectedToReceive
        .decimalPlaces(DISPLAY_PRECISION, BigNumber.ROUND_FLOOR)
        .toNumber()
    : 0;
  const hasInsufficientBalance =
    safeBalance.lte(0) ||
    safeBalance.lte(roundedFee) ||
    expectedToReceiveNumber <= 0;

  return {
    roundedFeeNum,
    expectedToReceiveNumber,
    hasInsufficientBalance,
  };
};
