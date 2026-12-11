import { FeatureFlagNames } from '../../../constants/featureFlags';
import { createMfaVersionGatedFlagSelector } from '../mfa/createMfaVersionGatedFlagSelector';

/**
 * Whether passwordless social recovery is offered: the `mfaRecovery` remote
 * flag (`{ enabled, minimumVersion }`) when valid, otherwise `false`.
 */
export const selectMfaRecoveryEnabled = createMfaVersionGatedFlagSelector(
  FeatureFlagNames.mfaRecovery,
);
