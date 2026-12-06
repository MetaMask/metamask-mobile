import { selectMfaRecoveryEnabled } from '../../selectors/featureFlagController/mfaRecovery';
import { isMfaRecoveryConfigured } from '../Engine/controllers/mfa-recovery-controller/config';
import ReduxService from '../redux';

/**
 * Whether passwordless recovery is on: the `mfaRecovery` flag is enabled, or
 * missing or invalid on a dev build (the selector's `isMfaDevBuild()`
 * fallback), and a recovery escrow is configured. Reads the flag through the app selector,
 * which returns no flags while Basic Functionality is off, so every consumer
 * (the controller's escrow calls, the seedless `mfaFlag`, and the enrollment
 * sync) agrees. Read lazily on each call, never cached.
 *
 * @returns `true` when recovery may run.
 */
export function isMfaRecoveryEnabled(): boolean {
  return (
    selectMfaRecoveryEnabled(ReduxService.store.getState()) &&
    isMfaRecoveryConfigured()
  );
}
