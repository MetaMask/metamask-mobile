import type { PredictDepositAmountPolicy } from '../../types';
import { toUsdcBaseUnits } from './usdcTransfer';

export const DEFAULT_DEPOSIT_AMOUNT_POLICY: PredictDepositAmountPolicy = {
  minimumAmount: '1',
  amountCurrency: 'USD',
  amountDecimals: 2,
};

/** Compare request amounts exactly at USDC settlement precision. */
export const depositInputUnits = toUsdcBaseUnits;

export const meetsDepositAmountMinimum = (
  amount: string,
  policy = DEFAULT_DEPOSIT_AMOUNT_POLICY,
): boolean => {
  const units = depositInputUnits(amount);
  const floor = depositInputUnits(policy.minimumAmount);
  return units !== undefined && floor !== undefined && units >= floor;
};
