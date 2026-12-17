import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import type { RootState } from '../../../../reducers';
import {
  selectCommissionMechanisms,
  selectEarningsSummaryEntry,
  selectReferralMeLocalizedText,
} from '../../../../reducers/rewardsMoney/selectors';
import { selectRewardsMoneyControllerEnabled } from '../../../../selectors/featureFlagController/rewardsMoneyController';
import { selectSessionProfileId } from '../../../../selectors/identity';
import type { EarningsSummaryDto } from '../../../../core/Engine/controllers/rewards-money-controller/types';
import {
  claimRouteOptions,
  displayClaimTotals,
  showEarningsIndicator,
  type ClaimRouteOptions,
} from '../utils/claimEarnings';
import { useClaimMechanisms } from './useFollowTradeClaimOpen';
import { useEarningsSummary } from './useEarningsSummary';

export interface RewardsEarningsStatus {
  /**
   * The Earnings tab in Rewards shows Claim: an open route reaches the claim
   * minimum, or an open income route is held for tax documentation.
   */
  showClaimIndicator: boolean;
  /**
   * The Claimable amount the Earnings tab shows, in mUSD base units: what a
   * claim would pay now, without what is already claimed, still pending, held
   * or blocked. Undefined when there is no summary to read.
   */
  claimableBaseUnits: string | undefined;
}

const NO_REWARDS_EARNINGS: RewardsEarningsStatus = {
  showClaimIndicator: false,
  claimableBaseUnits: undefined,
};

/**
 * Reduces an earnings summary to what surfaces outside Rewards show. The
 * indicator is the Earnings tab's own, so the two never disagree. No summary
 * means nothing to show.
 */
export function rewardsEarningsStatus(
  summary: EarningsSummaryDto | null | undefined,
  options?: ClaimRouteOptions,
): RewardsEarningsStatus {
  if (!summary) {
    return NO_REWARDS_EARNINGS;
  }
  return {
    showClaimIndicator: showEarningsIndicator(summary, options),
    claimableBaseUnits: displayClaimTotals(summary).claimable,
  };
}

/**
 * The earnings status for surfaces outside Rewards, such as the wallet home.
 *
 * It reads the `rewardsMoney` slice and loads it: the earnings summary and the
 * claim routes are requested for the session profile, the way the Rewards
 * screen requests them. The controller caches both per profile and shares a
 * request already in flight, so several mounted readers cost one request.
 *
 * Like the Earnings tab's dot, it reads whatever the slice holds. A failed or
 * stale refresh leaves the stored summary in place, and nothing is shown until
 * one exists. The income routes need the tax form link from `referral/me`;
 * until that is stored, only cashback can light the indicator.
 *
 * With the Rewards Money flag off, which also covers basic functionality
 * being off, nothing is requested and nothing is shown, even if the persisted
 * slice still holds a summary.
 */
export function useRewardsEarningsStatus(): RewardsEarningsStatus {
  const enabled = useSelector(selectRewardsMoneyControllerEnabled);
  const sessionProfileId = useSelector(selectSessionProfileId);
  const fetchProfileId = enabled ? sessionProfileId : undefined;

  useEarningsSummary(fetchProfileId);
  useClaimMechanisms(fetchProfileId);

  const summary = useSelector(
    (state: RootState) =>
      selectEarningsSummaryEntry(state, sessionProfileId)?.data,
  );
  const taxFormUrl = useSelector(
    (state: RootState) =>
      selectReferralMeLocalizedText(state, sessionProfileId)?.taxFormUrl,
  );
  const mechanisms = useSelector((state: RootState) =>
    selectCommissionMechanisms(state, sessionProfileId),
  );
  const followTradeClaimOpen =
    mechanisms?.SOCIAL_FOLLOW_TRADE?.claim_open === true;
  const revShareClaimOpen = mechanisms?.REFERRAL_REV_SHARE?.claim_open === true;

  return useMemo(
    () =>
      enabled
        ? rewardsEarningsStatus(
            summary,
            claimRouteOptions(
              taxFormUrl,
              followTradeClaimOpen,
              revShareClaimOpen,
            ),
          )
        : NO_REWARDS_EARNINGS,
    [enabled, followTradeClaimOpen, revShareClaimOpen, summary, taxFormUrl],
  );
}
