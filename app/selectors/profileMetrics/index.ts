import { createSelector } from 'reselect';
import {
  getProfileMetricsOptInBlockReason,
  type ProfileMetricsOptInBlockReason,
} from '../../util/profileMetrics/getProfileMetricsOptInBlockReason';
import { selectAnalyticsEnabled } from '../analyticsController';
import { selectIsBasicFunctionalityConsolidationEnabled } from '../featureFlagController/basicFunctionalityConsolidation';
import { selectIsPna25Acknowledged } from '../legalNotices';
import { selectBasicFunctionalityEnabled } from '../settings';

/** Why profile metrics sync is blocked, or `null`. Same check as the controller. */
export const selectProfileMetricsOptInBlockReason = createSelector(
  [
    selectIsPna25Acknowledged,
    selectBasicFunctionalityEnabled,
    selectIsBasicFunctionalityConsolidationEnabled,
    selectAnalyticsEnabled,
  ],
  (
    isPna25Acknowledged,
    isBasicFunctionalityEnabled,
    isBasicFunctionalityConsolidationEnabled,
    isAnalyticsEnabled,
  ): ProfileMetricsOptInBlockReason | null =>
    getProfileMetricsOptInBlockReason({
      isPna25Acknowledged,
      isBasicFunctionalityEnabled,
      isBasicFunctionalityConsolidationEnabled,
      isAnalyticsEnabled,
    }),
);
