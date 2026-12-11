import { MfaRecoveryController } from '@metamask/mfa-recovery-controller';

/**
 * `MfaRecoveryController` with a `clearState()` method for wallet reset.
 *
 * `lockId` and `pendingOperation` are persisted, and the package (0.2.0) has
 * no public way to clear them. A pending operation from the previous profile
 * would otherwise fail every later operation for a new profile with
 * `invalid_pending_operation`, and `abort()` cannot clear it either.
 *
 * The remote lease is not released here. It is per-profile, so it does not
 * apply to the new profile.
 *
 * This subclass can be removed once `@metamask/mfa-recovery-controller`
 * ships its own `clearState()`.
 */
export class MobileMfaRecoveryController extends MfaRecoveryController {
  clearState(): void {
    this.update((state) => {
      state.lockId = null;
      state.pendingOperation = null;
    });
  }
}
