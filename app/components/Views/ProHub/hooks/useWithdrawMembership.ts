import { useCallback, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { CancellationReasonCode } from '@metamask/subscription-controller';
import Engine from '../../../../core/Engine';
import Logger from '../../../../util/Logger';
import { ensureError } from '../../../../util/errorUtils';
import {
  getSubscriptionApiErrorCode,
  SUBSCRIPTION_API_ERROR_CODES,
} from '../../../../util/subscription/subscriptionApiError';
import { clearMoneyAccountPlusTrialEligibilityCache } from '../../../hooks/moneyAccountPlusTrialEligibility';
import { REFUND_ELIGIBILITY_QUERY_KEY } from './useRefundEligibility';
import { SUBSCRIPTION_REFUND_QUERY_KEY } from './useSubscriptionRefund';

export const WITHDRAW_RESULTS = {
  SUCCESS: 'success',
  /** The refund amount changed (E706). Show the new amount and ask again. */
  AMOUNT_CHANGED: 'amount_changed',
  /** The subscription can no longer be withdrawn (E700, E702, E703, E704). */
  NOT_ELIGIBLE: 'not_eligible',
  FAILED: 'failed',
  /** A request is already running. Nothing was sent. */
  BUSY: 'busy',
} as const;

export type WithdrawResult =
  (typeof WITHDRAW_RESULTS)[keyof typeof WITHDRAW_RESULTS];

export interface WithdrawArgs {
  subscriptionId: string;
  /** Refund amount the user saw, in the smallest currency unit. */
  expectedRefundAmount: number;
  cancellationReason?: CancellationReasonCode;
}

export interface UseWithdrawMembershipResult {
  withdraw: (args: WithdrawArgs) => Promise<{
    result: WithdrawResult;
    errorCode?: string;
  }>;
  isSubmitting: boolean;
}

const NOT_ELIGIBLE_CODES: ReadonlySet<string> = new Set([
  SUBSCRIPTION_API_ERROR_CODES.REFUND_NOT_ALLOWED,
  SUBSCRIPTION_API_ERROR_CODES.REFUND_NO_PAID_INVOICE,
  SUBSCRIPTION_API_ERROR_CODES.REFUND_WINDOW_EXPIRED,
  SUBSCRIPTION_API_ERROR_CODES.REFUND_LIMIT_REACHED,
]);

/**
 * Withdraws from the Plus subscription: cancels now and requests a refund.
 *
 * The request never sets `cancelAtPeriodEnd`. A repeat request is safe,
 * because the API returns the same refund.
 *
 * @returns `withdraw` and the in-flight state.
 */
export function useWithdrawMembership(): UseWithdrawMembershipResult {
  const queryClient = useQueryClient();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);

  const withdraw = useCallback(
    async ({
      subscriptionId,
      expectedRefundAmount,
      cancellationReason,
    }: WithdrawArgs) => {
      if (isSubmittingRef.current) {
        return { result: WITHDRAW_RESULTS.BUSY };
      }
      isSubmittingRef.current = true;
      setIsSubmitting(true);

      try {
        await Engine.context.SubscriptionController.cancelSubscription({
          subscriptionId,
          requestRefund: true,
          expectedRefundAmount,
          ...(cancellationReason ? { cancellationReason } : {}),
        });

        clearMoneyAccountPlusTrialEligibilityCache(queryClient);
        await Promise.all([
          queryClient.invalidateQueries({
            queryKey: REFUND_ELIGIBILITY_QUERY_KEY,
          }),
          queryClient.invalidateQueries({
            queryKey: SUBSCRIPTION_REFUND_QUERY_KEY,
          }),
        ]);
        return { result: WITHDRAW_RESULTS.SUCCESS };
      } catch (error) {
        const errorCode = getSubscriptionApiErrorCode(error);
        Logger.error(ensureError(error, 'useWithdrawMembership'), {
          tags: {
            feature: 'money_account_plus',
            operation: 'withdraw_subscription',
          },
        });

        if (errorCode === SUBSCRIPTION_API_ERROR_CODES.REFUND_AMOUNT_CHANGED) {
          await queryClient.invalidateQueries({
            queryKey: REFUND_ELIGIBILITY_QUERY_KEY,
          });
          return { result: WITHDRAW_RESULTS.AMOUNT_CHANGED, errorCode };
        }
        if (errorCode && NOT_ELIGIBLE_CODES.has(errorCode)) {
          await queryClient.invalidateQueries({
            queryKey: REFUND_ELIGIBILITY_QUERY_KEY,
          });
          return { result: WITHDRAW_RESULTS.NOT_ELIGIBLE, errorCode };
        }
        return { result: WITHDRAW_RESULTS.FAILED, errorCode };
      } finally {
        isSubmittingRef.current = false;
        setIsSubmitting(false);
      }
    },
    [queryClient],
  );

  return { withdraw, isSubmitting };
}
