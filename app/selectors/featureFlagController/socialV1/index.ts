import { createSelector } from 'reselect';
import { selectRemoteFeatureFlags, selectFeatureFlagThresholdGroups } from '..';
import { selectSocialLeaderboardEnabled } from '../socialLeaderboard';
import { SOCIAL_V1_AB_KEY, SocialV1Variant } from '../../../constants/socialV1';
import { resolveABTestAssignment } from '../../../util/abTest';

/** The user's TSA-1122 bucket. Removed together with the A/B flag. */
export const selectIsSocialV1Treatment = createSelector(
  selectRemoteFeatureFlags,
  selectFeatureFlagThresholdGroups,
  (remoteFeatureFlags, thresholdGroups) =>
    resolveABTestAssignment(
      remoteFeatureFlags,
      SOCIAL_V1_AB_KEY,
      Object.values(SocialV1Variant),
      thresholdGroups,
    ).variantName === SocialV1Variant.Treatment,
);

/** Social V1 bundle access: the treatment bucket. */
export const selectHasSocialV1Access = selectIsSocialV1Treatment;

/**
 * Social V1 surfaces that also respect the leaderboard kill switch
 * (`aiSocialLeaderboardEnabled`).
 */
export const selectIsSocialV1Enabled = createSelector(
  selectSocialLeaderboardEnabled,
  selectIsSocialV1Treatment,
  (isSocialLeaderboardEnabled, isTreatment) =>
    isSocialLeaderboardEnabled && isTreatment,
);
