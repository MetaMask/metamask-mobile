import { createSelector } from 'reselect';
import { selectSocialLeaderboardEnabled } from '../socialLeaderboard';

/**
 * Social V1 access follows the single Social kill switch
 * (`aiSocialLeaderboardEnabled`). The TSA-1122 A/B flag was removed.
 */
export const selectHasSocialV1Access = createSelector(
  selectSocialLeaderboardEnabled,
  (isSocialLeaderboardEnabled) => isSocialLeaderboardEnabled,
);

/** Social V1 surfaces that follow the leaderboard kill switch. */
export const selectIsSocialV1Enabled = createSelector(
  selectSocialLeaderboardEnabled,
  (isSocialLeaderboardEnabled) => isSocialLeaderboardEnabled,
);
