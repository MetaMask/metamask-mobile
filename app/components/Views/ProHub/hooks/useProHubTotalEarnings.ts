import { useMemo } from 'react';
import { useMoneyAccountSinceInceptionInterest } from '../../../UI/Money/hooks/useMoneyAccountInterest';
import useMoneyPremiumAccountInterest from '../../../UI/Money/hooks/useMoneyPremiumAccountInterest';
import { formatCombinedSinceInceptionInterest } from '../../../UI/Money/utils/formatCombinedSinceInceptionInterest';

/**
 * Lifetime interest earned on the Money account, premium and base combined.
 *
 * @returns The formatted amount, such as `$192.34`, with no leading plus.
 */
export const useProHubTotalEarnings = (): string => {
  const { sinceInceptionQuery: premiumSinceInceptionQuery } =
    useMoneyPremiumAccountInterest();
  const baseSinceInceptionQuery = useMoneyAccountSinceInceptionInterest();

  return useMemo(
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
};
