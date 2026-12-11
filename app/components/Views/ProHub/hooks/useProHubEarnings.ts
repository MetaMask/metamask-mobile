import { useMemo } from 'react';
import { MOCK_BENEFIT_EARNINGS } from '../ProHub.constants';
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
 * Money comes from the live interest query. The other products use mock
 * values until the membership endpoint reports them.
 */
export const useProHubEarnings = (): ProHubEarnings => {
  const { amount: money } = useProHubTotalEarnings();

  return useMemo(() => ({ money, ...MOCK_BENEFIT_EARNINGS }), [money]);
};
