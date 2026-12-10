import { createSelector } from 'reselect';
import { selectRemoteFeatureFlags } from '..';
import {
  VersionGatedFeatureFlag,
  validatedVersionGatedFeatureFlag,
} from '../../../util/remoteFeatureFlag';

/**
 * Whether Token Details renders from the SDUI backend spec via json-render:
 * the `sduiTokenDetailsEnabled` remote flag, version-gated.
 */
export const selectSduiTokenDetailsEnabled = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags) => {
    // TODO: re-enable remote feature flag before shipping
    if (__DEV__ && process.env.NODE_ENV !== 'test') {
      return true;
    }

    const remoteFlag =
      remoteFeatureFlags?.sduiTokenDetailsEnabled as unknown as VersionGatedFeatureFlag;

    return validatedVersionGatedFeatureFlag(remoteFlag) ?? false;
  },
);
