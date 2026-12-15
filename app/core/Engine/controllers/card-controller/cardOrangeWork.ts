import type { SubscriptionStatus } from '@metamask/subscription-controller';

import { isConfirmedSubscriptionStatus } from '../../../../util/subscription/moneyAccountPlusStatus';

/**
 * Kinds of new Orange behavior. Existing card servicing, history, refunds
 * and an already-migrated funding source are not in this list.
 */
export const CardOrangeWork = {
  NewLink: 'new-link',
  PremiumApproval: 'premium-approval',
  Promotion: 'promotion',
  PhysicalOrder: 'physical-order',
  BoostOptIn: 'boost-opt-in',
} as const;

export type CardOrangeWork =
  (typeof CardOrangeWork)[keyof typeof CardOrangeWork];

/** card-api closes all three decisions for an unsupported client version. */
export interface CardOrangeServerAdmission {
  admitNewIntegrations: boolean;
  executeSwitches: boolean;
  acceptBoostOptIns: boolean;
}

/**
 * Whether one Orange action may start after the remote flags have already
 * allowed the provider.
 *
 * Premium approval also needs a confirmed active or trialing checkout.
 * Provisional and failed payments do not. Boost opt-in uses its own server
 * switch so the campaign can close without closing card linking.
 *
 * @param params.work - The action about to start.
 * @param params.subscriptionStatus - Checkout status, for premium approval.
 * @param params.server - Fresh card-api admission, or null when it is unknown.
 * @returns True when that action may start.
 */
export function mayStartCardOrangeWork(params: {
  work: CardOrangeWork;
  subscriptionStatus?: SubscriptionStatus;
  server: CardOrangeServerAdmission | null;
}): boolean {
  const { server, work, subscriptionStatus } = params;
  if (!server) {
    return false;
  }

  if (work === CardOrangeWork.BoostOptIn) {
    return server.acceptBoostOptIns;
  }

  if (!server.admitNewIntegrations) {
    return false;
  }

  if (work === CardOrangeWork.PremiumApproval) {
    return isConfirmedSubscriptionStatus(subscriptionStatus);
  }

  return (
    work === CardOrangeWork.NewLink ||
    work === CardOrangeWork.Promotion ||
    work === CardOrangeWork.PhysicalOrder
  );
}
