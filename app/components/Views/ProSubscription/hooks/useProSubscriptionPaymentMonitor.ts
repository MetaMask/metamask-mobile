import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useSelector } from 'react-redux';
import {
  SUBSCRIPTION_STATUSES,
  type SubscriptionStatus,
} from '@metamask/subscription-controller';
import { useQuery } from '@tanstack/react-query';
import Engine from '../../../../core/Engine';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import { selectIsSignedIn } from '../../../../selectors/identity';
import { selectIsUnlocked } from '../../../../selectors/keyringController';
import { selectMoneyAccountPlusSubscription } from '../../../../selectors/subscriptionController';
import { getHardwareTier } from '../../../../util/deviceCapability';
import { SUBSCRIPTIONS_QUERY_KEY } from '../../../hooks/useSubscriptions';
import {
  clearActivationToastDebt,
  getActivationToastOwed,
  subscribeActivationToastDebt,
} from '../utils/activationToastDebt';
import { requestCardOrangePremiumApproval } from '../../../UI/Card/util/requestCardOrangePremiumApproval';
import {
  selectCardActiveProviderId,
  selectIsCardAuthenticated,
  selectIsMoneyAccountDelegatedForCard,
} from '../../../../selectors/cardController';
import { selectCardOrangeEnabledByProvider } from '../../../../selectors/featureFlagController/card';
import {
  isConfirmedSubscriptionStatus,
  isFundingSubscriptionStatus,
} from '../../../../util/subscription/moneyAccountPlusStatus';
import {
  ProvisionalPaymentTransition,
  getProvisionalSubscriptionPollIntervalMs,
  resolveProvisionalPaymentTransition,
  type PaymentFailedSheetTransition,
} from '../utils/proSubscriptionPaymentStatus';
import { useProSubscriptionPaymentToasts } from './useProSubscriptionPaymentToasts';

const UNSEEN_STATUS = Symbol('unseen-subscription-status');

/**
 * Watches an in-flight Money Account Plus payment from anywhere in the app.
 *
 * The first observed status is recorded and not announced, so opening the
 * app onto an already active or awaiting-funds plan does not toast.
 * Awaiting-funds on its own is an existing membership with a low balance.
 * This session owns the checkout once it has seen provisional, or once the
 * processing toaster was shown, which covers a top-up that starts in
 * awaiting-funds. A later change from provisional, or from awaiting-funds
 * of an owned checkout, to active or trialing shows the membership toast.
 * The processing toaster also owes that toast once, including when Redux is
 * already active before this effect records provisional. A later change out
 * of provisional, or out of awaiting-funds of an owned checkout, opens the
 * payment-failed sheet. A plan that was already canceled when the
 * processing toaster was shown is not that checkout.
 * A hop between those two funding statuses stays quiet and keeps watching.
 *
 * While that checkout is still funding, subscriptions refresh faster than
 * the five-minute access poll. The interval follows the device and network
 * tiers in `getProvisionalSubscriptionPollIntervalMs`. No usable network
 * skips this extra poll. The query and the Orange admission request stay
 * gated on sign-in and unlock, same as `useSubscriptions`.
 *
 * @returns The open sheet's transition, if any, and how to close it.
 */
export function useProSubscriptionPaymentMonitor(): {
  paymentFailedSheetTransition: PaymentFailedSheetTransition | null;
  closePaymentFailedSheet: () => void;
} {
  const subscription = useSelector(selectMoneyAccountPlusSubscription);
  const activeProviderId = useSelector(selectCardActiveProviderId);
  const cardOrangeByProvider = useSelector(selectCardOrangeEnabledByProvider);
  const isCardAuthenticated = useSelector(selectIsCardAuthenticated);
  const isCardLinkedToMoneyAccount = useSelector(
    selectIsMoneyAccountDelegatedForCard,
  );
  const isSignedIn = useSelector(selectIsSignedIn);
  const isUnlocked = Boolean(useSelector(selectIsUnlocked));
  const { showActiveToast, dismissPaymentToast } =
    useProSubscriptionPaymentToasts();
  const [paymentFailedSheetTransition, setPaymentFailedSheetTransition] =
    useState<PaymentFailedSheetTransition | null>(null);
  const [sawProvisionalCheckout, setSawProvisionalCheckout] = useState(false);
  const hardwareTier = getHardwareTier();
  const networkTier = useNetworkTier();
  const status = subscription?.status;
  const isProvisional = status === SUBSCRIPTION_STATUSES.provisional;
  const activationToastOwed = useSyncExternalStore(
    subscribeActivationToastDebt,
    getActivationToastOwed,
    getActivationToastOwed,
  );
  // The processing toaster marks this session's checkout, so a top-up that
  // lands on awaiting_funds without passing provisional is still watched.
  const ownsCheckout = sawProvisionalCheckout || activationToastOwed;
  const isCheckoutInFlight =
    isProvisional ||
    (status === SUBSCRIPTION_STATUSES.awaitingFunds && ownsCheckout);
  const isSessionActive = isSignedIn && isUnlocked;
  const pollInterval = getProvisionalSubscriptionPollIntervalMs(
    hardwareTier,
    networkTier,
  );
  const previousStatusRef = useRef<
    SubscriptionStatus | undefined | typeof UNSEEN_STATUS
  >(UNSEEN_STATUS);

  const closePaymentFailedSheet = useCallback(() => {
    setPaymentFailedSheetTransition(null);
  }, []);

  useQuery({
    queryKey: SUBSCRIPTIONS_QUERY_KEY,
    queryFn: () => Engine.context.SubscriptionController.getSubscriptions(),
    enabled: isCheckoutInFlight && pollInterval !== false && isSessionActive,
    refetchInterval: pollInterval === false ? false : pollInterval,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  useEffect(() => {
    const previousStatus = previousStatusRef.current;
    previousStatusRef.current = status;

    if (isProvisional) {
      setSawProvisionalCheckout(true);
    } else if (!isFundingSubscriptionStatus(status) && sawProvisionalCheckout) {
      setSawProvisionalCheckout(false);
    }

    const observedThisCheckout =
      previousStatus !== UNSEEN_STATUS &&
      (previousStatus === SUBSCRIPTION_STATUSES.provisional ||
        (previousStatus === SUBSCRIPTION_STATUSES.awaitingFunds &&
          ownsCheckout));
    const transition = resolveProvisionalPaymentTransition(status);
    const owesThisCheckout = observedThisCheckout || activationToastOwed;

    if (
      transition === ProvisionalPaymentTransition.Activated &&
      owesThisCheckout
    ) {
      clearActivationToastDebt();
      showActiveToast();
      return;
    }

    if (
      observedThisCheckout &&
      (transition === ProvisionalPaymentTransition.Failed ||
        transition === ProvisionalPaymentTransition.Ended)
    ) {
      clearActivationToastDebt();
      dismissPaymentToast();
      setPaymentFailedSheetTransition(transition);
    } else if (
      paymentFailedSheetTransition === ProvisionalPaymentTransition.Failed &&
      transition === ProvisionalPaymentTransition.Ended
    ) {
      setPaymentFailedSheetTransition(transition);
    }
  }, [
    activationToastOwed,
    dismissPaymentToast,
    isProvisional,
    ownsCheckout,
    paymentFailedSheetTransition,
    sawProvisionalCheckout,
    showActiveToast,
    status,
  ]);

  const cardOrangeOpen = Boolean(
    activeProviderId && cardOrangeByProvider?.[activeProviderId],
  );
  // Turns true after a card login, which resumes a step the login blocked.
  const hasLinkedCard = isCardAuthenticated && isCardLinkedToMoneyAccount;

  useEffect(() => {
    if (
      !isSessionActive ||
      !cardOrangeOpen ||
      !hasLinkedCard ||
      !isConfirmedSubscriptionStatus(status)
    ) {
      return;
    }
    requestCardOrangePremiumApproval({
      subscriptionId: subscription?.id,
      status,
    });
  }, [
    cardOrangeOpen,
    hasLinkedCard,
    isSessionActive,
    status,
    subscription?.id,
  ]);

  return { paymentFailedSheetTransition, closePaymentFailedSheet };
}
