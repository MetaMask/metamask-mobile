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
import { selectBasicFunctionalityEnabled } from '../../../../selectors/settings';
import type { EarningsSummaryDto } from '../../../../core/Engine/controllers/rewards-money-controller/types';
import { getHardwareTier } from '../../../../util/deviceCapability';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import {
  claimRouteOptions,
  displayClaimTotals,
  showEarningsIndicator,
  type ClaimRouteOptions,
} from '../utils/claimEarnings';
import { isPositiveBaseUnits } from '../utils/formatUtils';
import { useClaimMechanisms } from './useFollowTradeClaimOpen';
import { useEarningsSummary } from './useEarningsSummary';

export interface RewardsEarningsStatus {
  /**
   * The Earnings tab in Rewards shows Claim: an open route reaches the claim
   * minimum, or an open income route is held for tax documentation.
   */
  showClaimIndicator: boolean;
  /**
   * Earnings not yet paid out, in mUSD base units: claimable, pending, held
   * and blocked. Claimed and voided amounts are left out. Undefined when
   * there is no summary to read.
   */
  unclaimedBaseUnits: string | undefined;
  /** That amount is positive, or this profile has claimed before. */
  hasUnclaimedOrHasClaimed: boolean;
}

const NO_REWARDS_EARNINGS: RewardsEarningsStatus = {
  showClaimIndicator: false,
  unclaimedBaseUnits: undefined,
  hasUnclaimedOrHasClaimed: false,
};

/** Zero when the value is missing, negative or not an integer string. */
function readBaseUnits(value: string | undefined): bigint {
  if (!value) {
    return 0n;
  }
  try {
    const amount = BigInt(value);
    return amount > 0n ? amount : 0n;
  } catch {
    return 0n;
  }
}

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
  // The display split moves a claimable under the minimum to pending. The
  // sum of the two is the same money either way.
  const display = displayClaimTotals(summary);
  const unclaimedBaseUnits = (
    readBaseUnits(display.claimable) +
    readBaseUnits(display.pending) +
    readBaseUnits(summary.held) +
    readBaseUnits(summary.blocked)
  ).toString();

  return {
    showClaimIndicator: showEarningsIndicator(summary, options),
    unclaimedBaseUnits,
    hasUnclaimedOrHasClaimed:
      isPositiveBaseUnits(unclaimedBaseUnits) ||
      isPositiveBaseUnits(summary.claimed),
  };
}

/** The session profile, or undefined while Rewards Money is unavailable. */
function useRewardsMoneyProfileId(): string | undefined {
  const basicFunctionalityEnabled = useSelector(
    selectBasicFunctionalityEnabled,
  );
  const moneyEnabled = useSelector(selectRewardsMoneyControllerEnabled);
  const profileId = useSelector(selectSessionProfileId);
  return basicFunctionalityEnabled && moneyEnabled ? profileId : undefined;
}

/**
 * Reads the earnings status from the `rewardsMoney` slice the Rewards screen
 * fills. It does not fetch: mount `useRefreshRewardsEarningsOnFocus` once on
 * the screen that shows it.
 */
export function useRewardsEarningsStatus(): RewardsEarningsStatus {
  const profileId = useRewardsMoneyProfileId();
  const summary = useSelector(
    (state: RootState) => selectEarningsSummaryEntry(state, profileId)?.data,
  );
  const taxFormUrl = useSelector(
    (state: RootState) =>
      selectReferralMeLocalizedText(state, profileId)?.taxFormUrl,
  );
  const mechanisms = useSelector((state: RootState) =>
    selectCommissionMechanisms(state, profileId),
  );
  const followTradeClaimOpen =
    mechanisms?.SOCIAL_FOLLOW_TRADE?.claim_open === true;
  const revShareClaimOpen = mechanisms?.REFERRAL_REV_SHARE?.claim_open === true;

  return useMemo(
    () =>
      rewardsEarningsStatus(
        summary,
        claimRouteOptions(taxFormUrl, followTradeClaimOpen, revShareClaimOpen),
      ),
    [followTradeClaimOpen, revShareClaimOpen, summary, taxFormUrl],
  );
}

/**
 * Loads the earnings summary and the claim routes into the `rewardsMoney`
 * slice each time the screen gains focus, so `useRewardsEarningsStatus` has
 * data before Rewards is opened. The controller caches both reads per
 * profile. Without a session profile, or with Rewards Money off, nothing is
 * requested.
 *
 * Device capability: nothing is requested offline, on 2g / 3g, or on
 * low-memory hardware. The stored summary still shows there, and Rewards
 * refreshes it when opened. An unknown tier keeps the default.
 */
export function useRefreshRewardsEarningsOnFocus(): void {
  const profileId = useRewardsMoneyProfileId();
  const networkTier = useNetworkTier();
  const skipRefresh =
    networkTier === 'NONE' ||
    networkTier === 'SLOW_CELLULAR' ||
    getHardwareTier() === 'LOW';
  const refreshProfileId = skipRefresh ? undefined : profileId;
  useEarningsSummary(refreshProfileId);
  useClaimMechanisms(refreshProfileId);
}
