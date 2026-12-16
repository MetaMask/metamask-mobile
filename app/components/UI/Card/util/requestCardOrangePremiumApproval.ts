import type { SubscriptionStatus } from '@metamask/subscription-controller';

import Engine from '../../../../core/Engine';
import { CardOrangeWork } from '../../../../core/Engine/controllers/card-controller/cardOrangeWork';
import { isConfirmedSubscriptionStatus } from '../../../../util/subscription/moneyAccountPlusStatus';

const startedApprovals = new Set<string>();
const inFlightApprovals = new Set<string>();

/**
 * Asks Card whether a confirmed checkout may approve the missing premium
 * token. Checkout itself does not wait on the answer.
 *
 * A refusal is not remembered, so the next cold start or a later confirmed
 * status can try again. An approval that card-api admits is remembered for
 * this session so the immediate and delayed paths do not both start it.
 */
export function requestCardOrangePremiumApproval(params: {
  subscriptionId: string | undefined;
  status: SubscriptionStatus | undefined;
}): void {
  if (!isConfirmedSubscriptionStatus(params.status)) {
    return;
  }
  const subscriptionId = params.subscriptionId;
  if (!subscriptionId) {
    return;
  }
  if (
    startedApprovals.has(subscriptionId) ||
    inFlightApprovals.has(subscriptionId)
  ) {
    return;
  }
  const controller = Engine.context.CardController;
  if (typeof controller?.resolveCardOrangeWork !== 'function') {
    return;
  }

  inFlightApprovals.add(subscriptionId);
  const approval = controller.resolveCardOrangeWork({
    work: CardOrangeWork.PremiumApproval,
    subscriptionStatus: params.status,
  });
  approval
    .then((allowed) => {
      if (allowed) {
        startedApprovals.add(subscriptionId);
      }
    })
    .catch(() => undefined)
    .finally(() => {
      inFlightApprovals.delete(subscriptionId);
    });
}

/** Clears the session dedupe. Tests only. */
export function resetCardOrangePremiumApprovalRequestsForTests(): void {
  startedApprovals.clear();
  inFlightApprovals.clear();
}
