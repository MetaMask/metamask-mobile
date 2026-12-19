import { hasProperty } from '@metamask/type-utils';
import { createSelector } from 'reselect';
import { selectRemoteFeatureFlags } from '..';
import { FeatureFlagNames } from '../../../constants/featureFlags';
import {
  validatedVersionGatedFeatureFlag,
  type VersionGatedFeatureFlag,
} from '../../../util/remoteFeatureFlag';

const DEFAULT_QR_SYNC_ENABLED = false;

export const selectQrSyncEnabled = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags) => {
    if (!hasProperty(remoteFeatureFlags, FeatureFlagNames.qrSyncEnabled)) {
      return DEFAULT_QR_SYNC_ENABLED;
    }

    const rawFlag = remoteFeatureFlags[FeatureFlagNames.qrSyncEnabled];

    if (typeof rawFlag === 'boolean') {
      return rawFlag;
    }

    const remoteFlag = rawFlag as unknown as VersionGatedFeatureFlag;
    return (
      validatedVersionGatedFeatureFlag(remoteFlag) ?? DEFAULT_QR_SYNC_ENABLED
    );
  },
);
