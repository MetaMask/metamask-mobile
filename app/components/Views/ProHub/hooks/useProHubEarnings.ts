import { useMemo } from 'react';
import { formatUsd } from '../ProHub.utils';
import { useMoneyAccountPlusBenefits } from './useMoneyAccountPlusBenefits';
import { useProHubCardEarnings } from './useProHubCardEarnings';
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
 * Money comes from the live interest query, Card from Rewards
 * `GET /earnings/card/summary`, and trade savings from benefits.
 */
export const useProHubEarnings = (): ProHubEarnings => {
  const { amount: money } = useProHubTotalEarnings();
  const { amount: card } = useProHubCardEarnings();
  const { lifetimeEarnings } = useMoneyAccountPlusBenefits();
  const { swaps, perps, predict } = lifetimeEarnings;

  return useMemo(
    () => ({
      money,
      card,
      swaps: formatUsd(swaps / MICRO_USD_PER_USD),
      perps: formatUsd(perps / MICRO_USD_PER_USD),
      predict: formatUsd(predict / MICRO_USD_PER_USD),
    }),
    [money, card, swaps, perps, predict],
  );
};
