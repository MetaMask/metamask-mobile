import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useSelector } from 'react-redux';
import type { SubscriptionRefund } from '@metamask/subscription-controller';
import Engine from '../../../../core/Engine';
import { selectDisplayedMoneyAccountPlusSubscription } from '../../../../selectors/subscriptionController';
import Logger from '../../../../util/Logger';
import { ensureError } from '../../../../util/errorUtils';

export const SUBSCRIPTION_REFUND_QUERY_KEY = [
  'subscription',
  'refund',
] as const;

const SUBSCRIPTION_REFUND_STALE_TIME_MS = 30_000;

export const getSubscriptionRefundQueryKey = (subscriptionId?: string) =>
  [...SUBSCRIPTION_REFUND_QUERY_KEY, subscriptionId] as const;

/**
 * Gets the refund of a withdrawn Plus subscription.
 *
 * The controller state holds only `refundRequestedAt`. The details change
 * over time and the file URL expires, so the controller does not store them.
 * The query runs only when a refund was requested.
 *
 * @returns The query result. `data` is the latest refund.
 */
export function useSubscriptionRefund(): UseQueryResult<SubscriptionRefund> {
  const subscription = useSelector(selectDisplayedMoneyAccountPlusSubscription);
  const subscriptionId = subscription?.id;

  return useQuery({
    queryKey: getSubscriptionRefundQueryKey(subscriptionId),
    enabled: Boolean(subscriptionId && subscription?.refundRequestedAt),
    staleTime: SUBSCRIPTION_REFUND_STALE_TIME_MS,
    retry: false,
    queryFn: async () => {
      try {
        return await Engine.context.SubscriptionController.getSubscriptionRefund(
          { subscriptionId: subscriptionId as string },
        );
      } catch (error) {
        Logger.error(ensureError(error, 'useSubscriptionRefund'), {
          tags: {
            feature: 'money_account_plus',
            operation: 'subscription_refund',
          },
        });
        throw error;
      }
    },
  });
}
