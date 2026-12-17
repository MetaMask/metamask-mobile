import { createSelector } from 'reselect';
import { hasProperty } from '@metamask/utils';
import { selectRemoteFeatureFlags } from '..';
import { FeatureFlagNames } from '../../../constants/featureFlags';
import {
  validatedVersionGatedFeatureFlag,
  type VersionGatedFeatureFlag,
} from '../../../util/remoteFeatureFlag';

const DEFAULT_PULL_TO_REFRESH_FOX_KILL_SWITCH = false;

/**
 * Select whether the Rive Fox pull-to-refresh kill switch is active.
 * When true, `PullToRefresh` falls back to the native `RefreshControl`.
 * Supports version-gated `{ enabled, minimumVersion }` and boolean overrides.
 * Defaults to false (Rive Fox enabled) when the flag is absent or invalid.
 */
export const selectPullToRefreshFoxKillSwitch = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags): boolean => {
    if (
      !hasProperty(
        remoteFeatureFlags,
        FeatureFlagNames.pullToRefreshFoxKillSwitch,
      )
    ) {
      return DEFAULT_PULL_TO_REFRESH_FOX_KILL_SWITCH;
    }

    const rawFlag =
      remoteFeatureFlags[FeatureFlagNames.pullToRefreshFoxKillSwitch];

    if (typeof rawFlag === 'boolean') {
      return rawFlag;
    }

    const remoteFlag = rawFlag as unknown as VersionGatedFeatureFlag;
    return (
      validatedVersionGatedFeatureFlag(remoteFlag) ??
      DEFAULT_PULL_TO_REFRESH_FOX_KILL_SWITCH
    );
  },
);
