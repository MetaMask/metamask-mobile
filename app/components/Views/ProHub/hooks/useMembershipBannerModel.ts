import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import type { Subscription } from '@metamask/subscription-controller';
import { selectDisplayedMoneyAccountPlusSubscription } from '../../../../selectors/subscriptionController';
import { useSubscriptionRefund } from './useSubscriptionRefund';
import {
  getMembershipBannerModel,
  type MembershipBannerModel,
} from '../components/MembershipBanner/MembershipBanner.utils';

export interface MembershipBannerControllerState {
  model: MembershipBannerModel;
  /** Subscription the banner describes. Current wins over the last one. */
  subscription: Subscription | undefined;
}

/**
 * Reads the Money Account Plus subscription and maps it to the membership card.
 *
 * @returns The banner model and the subscription it was derived from.
 */
export function useMembershipBannerModel(): MembershipBannerControllerState {
  const subscription = useSelector(selectDisplayedMoneyAccountPlusSubscription);
  const { data: refund } = useSubscriptionRefund();
  const model = useMemo(
    () => getMembershipBannerModel(subscription, refund),
    [subscription, refund],
  );

  return { model, subscription };
}
