import { FeatureFlagNames } from '../../../constants/featureFlags';
import {
  createMfaVersionGatedFlagSelector,
  isMfaVersionGatedFlagEnabled,
} from '../mfa/createMfaVersionGatedFlagSelector';

/**
 * Whether passwordless social recovery is offered: the `mfaRecovery` remote
 * flag (`{ enabled, minimumVersion }`) when valid, otherwise the build check,
 * which hides it in production and beta builds.
 */
export const selectMfaRecoveryEnabled = createMfaVersionGatedFlagSelector(
  FeatureFlagNames.mfaRecovery,
);

/**
 * Same value as {@link selectMfaRecoveryEnabled} for callers without Redux
 * state (Engine init reads the flags from `RemoteFeatureFlagController`).
 *
 * @param remoteFeatureFlags - The remote feature flags object.
 * @returns Whether passwordless social recovery is offered.
 */
export const isMfaRecoveryEnabled = (
  remoteFeatureFlags: Record<string, unknown> | undefined,
): boolean =>
  isMfaVersionGatedFlagEnabled(
    remoteFeatureFlags,
    FeatureFlagNames.mfaRecovery,
  );
