import { FeatureFlagNames } from '../../../constants/featureFlags';
import { createMfaVersionGatedFlagSelector } from '../mfa/createMfaVersionGatedFlagSelector';

/**
 * Whether passwordless social recovery is offered: true only when the
 * `mfaRecovery` remote flag (`{ enabled, minimumVersion }`) is valid and enabled.
 */
export const selectMfaRecoveryEnabled = createMfaVersionGatedFlagSelector(
  FeatureFlagNames.mfaRecovery,
);
