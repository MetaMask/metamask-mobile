import { selectMfaRecoveryEnabled } from '../../selectors/featureFlagController/mfaRecovery';
import { isMfaRecoveryConfigured } from '../Engine/controllers/mfa-recovery-controller/config';
import ReduxService from '../redux';

/**
 * Whether passwordless recovery is on: the `mfaRecovery` remote flag is valid
 * and enabled, and a recovery escrow is configured. Reads the flag through the
 * app selector, which returns no flags while Basic Functionality is off, so the
 * seedless `mfaFlag` option and the recovery identifier sync agree. Read lazily
 * on each call, never cached.
 *
 * @returns `true` when recovery may run.
 */
export function isMfaRecoveryEnabled(): boolean {
  return (
    selectMfaRecoveryEnabled(ReduxService.store.getState()) &&
    isMfaRecoveryConfigured()
  );
}
