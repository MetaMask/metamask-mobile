import { useMemo } from 'react';
import { MOCK_BENEFIT_EARNINGS } from '../ProHub.constants';
import { formatUsd } from '../ProHub.utils';
import { useMoneyAccountPlusBenefits } from './useMoneyAccountPlusBenefits';
import { useProHubTotalEarnings } from './useProHubTotalEarnings';

export interface ProHubEarnings {
  money: string;
  card: string;
  swaps: string;
  perps: string;
  predict: string;
}

const MICRO_USD_PER_USD = 1_000_000;

/**
 * Lifetime earnings by product, as formatted amounts with no leading plus.
 * Money comes from the interest query; trade savings come from benefits.
 * Card earnings remain mocked until cashback data is available.
 */
export const useProHubEarnings = (): ProHubEarnings => {
  const { amount: money } = useProHubTotalEarnings();
  const { lifetimeEarnings } = useMoneyAccountPlusBenefits();
  const { swaps, perps, predict } = lifetimeEarnings;

  return useMemo(
    () => ({
      money,
      card: MOCK_BENEFIT_EARNINGS.card,
      swaps: formatUsd(swaps / MICRO_USD_PER_USD),
      perps: formatUsd(perps / MICRO_USD_PER_USD),
      predict: formatUsd(predict / MICRO_USD_PER_USD),
    }),
    [money, swaps, perps, predict],
  );
};
