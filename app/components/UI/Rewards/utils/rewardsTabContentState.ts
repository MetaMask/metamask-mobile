/**
 * Shared readiness rules for Rewards tab time-to-content and RewardsHome routing.
 *
 * Mirrors RewardsHome's skeleton gate:
 * - version blocked → update-required screen is content
 * - Money enabled, referral-me not yet settled → hold the tab (no home)
 * - Money enabled and settled → the Money dashboard is content, whatever the
 * persona: referrer, referee, plain, or no profile / a failed fetch (the
 * dashboard shows its own error banner with retry). The Money dashboard
 * holds its own skeleton until the subscription is known, so the candidate
 * lookup does not gate it here.
 * - Money disabled → the points dashboard is content, with or without a
 * subscription. Candidate still pending/retry → the tab waits, because
 * Campaigns and Benefits depend on the subscription.
 */
export type RewardsTabContentVariant =
  | 'dashboard'
  | 'update_required'
  | 'money_dashboard';

export type RewardsTabPendingReason =
  | 'money_referral'
  | 'candidate_subscription';

export type RewardsTabContentState =
  | { status: 'pending'; reason: RewardsTabPendingReason }
  | { status: 'ready'; variant: RewardsTabContentVariant };

export type CandidateSubscriptionId =
  | string
  | 'pending'
  | 'error'
  | 'retry'
  | null;

export function getRewardsTabContentState({
  isVersionBlocked,
  subscriptionId,
  candidateSubscriptionId,
  moneyEnabled,
  moneyReferralResolved,
}: {
  isVersionBlocked: boolean;
  subscriptionId: string | null;
  candidateSubscriptionId: CandidateSubscriptionId;
  /** Rewards Money remote flag. Its own routing inputs only apply when true. */
  moneyEnabled: boolean;
  /**
   * Whether profile resolution plus the first referral-me fetch have settled.
   *
   * Redux alone cannot tell an unresolved persona from a plain user — a
   * signed-out session never writes an entry at all — so the caller settles
   * this once and leaves it settled. Later refetches must not re-open the
   * gate, or the tab would tear down a home screen the user is already on.
   */
  moneyReferralResolved: boolean;
}): RewardsTabContentState {
  if (isVersionBlocked) {
    return { status: 'ready', variant: 'update_required' };
  }

  if (moneyEnabled) {
    if (!moneyReferralResolved) {
      return { status: 'pending', reason: 'money_referral' };
    }
    return { status: 'ready', variant: 'money_dashboard' };
  }

  const candidateLoading =
    candidateSubscriptionId === 'pending' ||
    candidateSubscriptionId === 'retry';

  if (!subscriptionId && candidateLoading) {
    return { status: 'pending', reason: 'candidate_subscription' };
  }

  return { status: 'ready', variant: 'dashboard' };
}
