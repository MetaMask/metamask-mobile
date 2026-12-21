import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useSelector } from 'react-redux';
import {
  PRODUCT_TYPES,
  SUBSCRIPTION_STATUSES,
  type RefundEligibilityResponse,
} from '@metamask/subscription-controller';
import Engine from '../../../../core/Engine';
import { selectMoneyAccountRefundEnabled } from '../../../../selectors/featureFlagController/moneyAccount';
import { selectDisplayedMoneyAccountPlusSubscription } from '../../../../selectors/subscriptionController';
import Logger from '../../../../util/Logger';
import { ensureError } from '../../../../util/errorUtils';

export const REFUND_ELIGIBILITY_QUERY_KEY = [
  'subscription',
  'refundEligibility',
] as const;

const REFUND_ELIGIBILITY_STALE_TIME_MS = 30_000;

export const getRefundEligibilityQueryKey = (subscriptionId?: string) =>
  [...REFUND_ELIGIBILITY_QUERY_KEY, subscriptionId] as const;

/**
 * Previews whether the Plus subscription can be withdrawn with a refund.
 *
 * The query runs only when the remote flag is on and the subscription has
 * no withdrawal yet. A failed request is logged and counts as "not
 * eligible", so the entry point stays hidden.
 *
 * @returns The query result. `data.eligible` is the gate for the UI.
 */
export function useRefundEligibility(): UseQueryResult<RefundEligibilityResponse> {
  const isRefundEnabled = useSelector(selectMoneyAccountRefundEnabled);
  const subscription = useSelector(selectDisplayedMoneyAccountPlusSubscription);

  const isWithdrawable =
    subscription !== undefined &&
    subscription.status !== SUBSCRIPTION_STATUSES.canceled &&
    !subscription.refund &&
    subscription.products.some(
      (product) => product.name === PRODUCT_TYPES.MONEY_ACCOUNT_PLUS,
    );

  return useQuery({
    queryKey: getRefundEligibilityQueryKey(subscription?.id),
    enabled: isRefundEnabled && isWithdrawable,
    staleTime: REFUND_ELIGIBILITY_STALE_TIME_MS,
    retry: false,
    queryFn: async () => {
      try {
        return await Engine.context.SubscriptionController.getRefundEligibility(
          { subscriptionId: subscription?.id as string },
        );
      } catch (error) {
        Logger.error(ensureError(error, 'useRefundEligibility'), {
          tags: {
            feature: 'money_account_plus',
            operation: 'refund_eligibility',
          },
        });
        throw error;
      }
    },
  });
}
