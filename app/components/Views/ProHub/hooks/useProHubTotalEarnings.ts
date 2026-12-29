import { useMemo } from 'react';
import { useMoneyAccountSinceInceptionInterest } from '../../../UI/Money/hooks/useMoneyAccountInterest';
import useMoneyPremiumAccountInterest from '../../../UI/Money/hooks/useMoneyPremiumAccountInterest';
import { formatCombinedSinceInceptionInterest } from '../../../UI/Money/utils/formatCombinedSinceInceptionInterest';

export interface ProHubTotalEarnings {
  /** Formatted amount, such as `$192.34`, with no leading plus. */
  amount: string;
  /** True while either interest query is loading. */
  isLoading: boolean;
}

/**
 * Lifetime interest earned on the Money account, premium and base combined.
 */
export const useProHubTotalEarnings = (): ProHubTotalEarnings => {
  const { sinceInceptionQuery: premiumSinceInceptionQuery } =
    useMoneyPremiumAccountInterest();
  const baseSinceInceptionQuery = useMoneyAccountSinceInceptionInterest();

  const amount = useMemo(
    () =>
      formatCombinedSinceInceptionInterest({
        premium: {
          usd: premiumSinceInceptionQuery.data?.interest_earned_usd,
          failed: premiumSinceInceptionQuery.isError,
        },
        base: {
          usd: baseSinceInceptionQuery.data?.interest_earned_usd,
          failed: baseSinceInceptionQuery.isError,
        },
      }),
    [
      baseSinceInceptionQuery.data?.interest_earned_usd,
      baseSinceInceptionQuery.isError,
      premiumSinceInceptionQuery.data?.interest_earned_usd,
      premiumSinceInceptionQuery.isError,
    ],
  );

  return {
    amount,
    isLoading:
      premiumSinceInceptionQuery.isLoading || baseSinceInceptionQuery.isLoading,
  };
};
