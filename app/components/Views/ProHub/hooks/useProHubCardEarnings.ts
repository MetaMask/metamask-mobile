import { useEffect, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSelector } from 'react-redux';
import Engine from '../../../../core/Engine';
import type { CardEarningsSummaryDto } from '../../../../core/Engine/controllers/rewards-money-controller/types';
import { selectIsSignedIn } from '../../../../selectors/identity';
import { selectIsUnlocked } from '../../../../selectors/keyringController';
import { formatMusdBaseUnits } from '../../../UI/Rewards/utils/formatUtils';

export const CARD_EARNINGS_SUMMARY_QUERY_KEY = [
  'RewardsMoneyController:getCardEarningsSummary',
] as const;

const FAILED_EARNINGS_PLACEHOLDER = '—';
const ZERO_EARNINGS = '$0.00';

export interface ProHubCardEarnings {
  /** Formatted amount, such as `$12.50`, or `—` when the read fails. */
  amount: string;
  /** True while the card summary query is loading. */
  isLoading: boolean;
}

/**
 * Lifetime card cashback earned, from Rewards `GET /earnings/card/summary`.
 */
export const useProHubCardEarnings = (): ProHubCardEarnings => {
  const isSignedIn = useSelector(selectIsSignedIn);
  const isUnlocked = Boolean(useSelector(selectIsUnlocked));
  const canFetch = isSignedIn && isUnlocked;
  const queryClient = useQueryClient();

  const { data, isLoading, isError } = useQuery<CardEarningsSummaryDto>({
    queryKey: CARD_EARNINGS_SUMMARY_QUERY_KEY,
    queryFn: async (): Promise<CardEarningsSummaryDto> =>
      Engine.controllerMessenger.call(
        'RewardsMoneyController:getCardEarningsSummary',
      ),
    enabled: canFetch,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  useEffect(() => {
    if (!canFetch) {
      queryClient.removeQueries({ queryKey: CARD_EARNINGS_SUMMARY_QUERY_KEY });
    }
  }, [canFetch, queryClient]);

  const amount = useMemo(() => {
    if (!canFetch) {
      return ZERO_EARNINGS;
    }
    const formatted = formatMusdBaseUnits(data?.lifetime_total, {
      maximumFractionDigits: 2,
    });
    if (formatted !== null) {
      return formatted;
    }
    if (isError || data !== undefined) {
      return FAILED_EARNINGS_PLACEHOLDER;
    }
    return ZERO_EARNINGS;
  }, [canFetch, data, isError]);

  return { amount, isLoading };
};
