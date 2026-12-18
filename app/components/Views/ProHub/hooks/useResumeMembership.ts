import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { useSelector } from 'react-redux';
import Engine from '../../../../core/Engine';
import { selectMoneyAccountPlusSubscription } from '../../../../selectors/subscriptionController';
import { ensureError } from '../../../../util/errorUtils';
import Logger from '../../../../util/Logger';
import { strings } from '../../../../../locales/i18n';
import { canResumeMembership } from '../ProHub.utils';

export interface UseResumeMembershipResult {
  resumeMembership: () => Promise<void>;
  isResuming: boolean;
  errorMessage: string | null;
  isResumedSheetVisible: boolean;
  dismissResumedSheet: () => void;
}

/**
 * Reverses a pending Money Account Plus cancellation.
 *
 * Shared by Membership and any later Pro Hub entry point. The callback
 * returns early unless `canResumeMembership` is true.
 *
 * @returns Resume callback, in-flight state, localized failure message, and
 * confirmation sheet state.
 */
export function useResumeMembership(): UseResumeMembershipResult {
  const subscription = useSelector(selectMoneyAccountPlusSubscription);
  const [isResuming, setIsResuming] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isResumedSheetVisible, setIsResumedSheetVisible] = useState(false);
  const isResumingRef = useRef(false);

  const dismissResumedSheet = useCallback(() => {
    setIsResumedSheetVisible(false);
  }, []);

  // Live regions miss users whose focus stays on the action that started the
  // resume. Announce both states so VoiceOver and TalkBack hear them
  // (WCAG 4.1.3 status messages, 3.3.1 error identification).
  useEffect(() => {
    if (!isResuming) {
      return;
    }
    AccessibilityInfo.announceForAccessibility(
      strings('pro_hub.membership.resume_in_progress'),
    );
  }, [isResuming]);

  useEffect(() => {
    if (!errorMessage) {
      return;
    }
    AccessibilityInfo.announceForAccessibility(errorMessage);
  }, [errorMessage]);

  const resumeMembership = useCallback(async () => {
    if (
      isResumingRef.current ||
      !subscription ||
      !canResumeMembership(subscription)
    ) {
      return;
    }

    isResumingRef.current = true;
    setIsResuming(true);
    setErrorMessage(null);

    try {
      await Engine.context.SubscriptionController.unCancelSubscription({
        subscriptionId: subscription.id,
      });
      setIsResumedSheetVisible(true);
    } catch (error) {
      Logger.error(
        ensureError(error, 'useResumeMembership.unCancelSubscription'),
        {
          tags: {
            feature: 'money_account_plus',
            operation: 'uncancel_subscription',
          },
        },
      );
      setErrorMessage(strings('pro_hub.membership.resume_failed'));
    } finally {
      isResumingRef.current = false;
      setIsResuming(false);
    }
  }, [subscription]);

  return {
    resumeMembership,
    isResuming,
    errorMessage,
    isResumedSheetVisible,
    dismissResumedSheet,
  };
}
