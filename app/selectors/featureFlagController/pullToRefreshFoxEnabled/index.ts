import { createSelector } from 'reselect';
import { hasProperty } from '@metamask/utils';
import { selectRemoteFeatureFlags } from '..';
import { FeatureFlagNames } from '../../../constants/featureFlags';
import {
  validatedVersionGatedFeatureFlag,
  type VersionGatedFeatureFlag,
} from '../../../util/remoteFeatureFlag';

const DEFAULT_PULL_TO_REFRESH_FOX_ENABLED = false;

/**
 * Select whether the Rive Fox pull-to-refresh animation is enabled.
 * Defaults to false (native `RefreshControl` fallback) when absent or invalid.
 * Supports version-gated `{ enabled, minimumVersion }` and boolean overrides.
 */
export const selectPullToRefreshFoxEnabled = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags): boolean => {
    if (
      !hasProperty(remoteFeatureFlags, FeatureFlagNames.pullToRefreshFoxEnabled)
    ) {
      return DEFAULT_PULL_TO_REFRESH_FOX_ENABLED;
    }

    const rawFlag =
      remoteFeatureFlags[FeatureFlagNames.pullToRefreshFoxEnabled];

    if (typeof rawFlag === 'boolean') {
      return rawFlag;
    }

    const remoteFlag = rawFlag as unknown as VersionGatedFeatureFlag;
    return (
      validatedVersionGatedFeatureFlag(remoteFlag) ??
      DEFAULT_PULL_TO_REFRESH_FOX_ENABLED
    );
  },
);
