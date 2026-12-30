import { createSelector } from 'reselect';
import { isCollectiblesBuildEnabled } from '#app/constants/featureFlags';
import { selectRemoteFeatureFlags } from '#app/selectors/featureFlagController';
import { validatedVersionGatedFeatureFlag } from '#app/util/remoteFeatureFlag';

export const selectCollectiblesEnabled = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags) =>
    validatedVersionGatedFeatureFlag(remoteFeatureFlags?.collectiblesEnabled) ??
    (__DEV__ && isCollectiblesBuildEnabled()),
);
