import { createSelector } from 'reselect';
import { selectRemoteFeatureFlags } from '..';
import type { FeatureFlagNames } from '../../../constants/featureFlags';
import { validatedVersionGatedFeatureFlag } from '../../../util/remoteFeatureFlag';

/**
 * Version-gated MFA remote flag. Hidden unless the remote flag is valid and
 * enabled. Used by `mfaUiKit` / `mfaRecovery` so the gate stays in sync.
 *
 * @param flagName - Remote feature-flag key (`FeatureFlagNames.mfaUiKit`, etc.).
 * @returns Selector that resolves to whether that MFA surface is enabled.
 */
export const createMfaVersionGatedFlagSelector = (flagName: FeatureFlagNames) =>
  createSelector(
    selectRemoteFeatureFlags,
    (remoteFeatureFlags): boolean =>
      validatedVersionGatedFeatureFlag(remoteFeatureFlags?.[flagName]) ?? false,
  );
