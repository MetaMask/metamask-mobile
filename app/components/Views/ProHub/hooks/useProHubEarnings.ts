import { useMemo } from 'react';
import { MOCK_BENEFIT_EARNINGS } from '../ProHub.constants';
import { useProHubCardEarnings } from './useProHubCardEarnings';
import { useProHubTotalEarnings } from './useProHubTotalEarnings';

export interface ProHubEarnings {
  money: string;
  card: string;
  swaps: string;
  perps: string;
  predict: string;
}

/**
 * Lifetime earnings by product, as formatted amounts with no leading plus.
 *
 * Money comes from the live interest query and Card from Rewards
 * `GET /earnings/card/summary`. The other products use mock values until the
 * membership endpoint reports them.
 */
export const useProHubEarnings = (): ProHubEarnings => {
  const { amount: money } = useProHubTotalEarnings();
  const { amount: card } = useProHubCardEarnings();

  return useMemo(
    () => ({ money, card, ...MOCK_BENEFIT_EARNINGS }),
    [money, card],
  );
};
