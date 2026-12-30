import { selectSeedlessOnboardingLoginFlow } from '../../selectors/seedlessOnboardingController';
import type { MfaMethod } from '../../util/identity/mfa/engine/types';
import ReduxService from '../redux';
import { getMfaRecoveryService } from './engineBindings';
import { isMfaRecoveryEnabled } from './isMfaRecoveryEnabled';

/** Operation named on the Auth approvals recovery setup and updates request. */
export const PASSWORDLESS_RECOVERY_SETUP_OPERATION =
  'wallet.passwordless_recovery_setup';

export interface SyncRecoveryAfterEnrollOptions {
  /** Proves the user so the recovery approvals are accepted. */
  verifyMfa: () => Promise<void>;
}

export type RemovePasskeyFromRecoveryOptions = Pick<
  SyncRecoveryAfterEnrollOptions,
  'verifyMfa'
>;

/**
 * Keeps passwordless recovery in step with a newly enrolled method. Sets
 * recovery up on first enrollment; afterwards, adds each passkey Auth approved
 * that the escrow does not have yet. Does nothing unless recovery is enabled (the
 * `mfaRecovery` flag is on and a recovery escrow is configured) and the wallet uses social login.
 *
 * @param method - The method that was just enrolled.
 * @param options - How to prove the user.
 */
export async function syncRecoveryAfterEnroll(
  method: MfaMethod,
  options: SyncRecoveryAfterEnrollOptions,
): Promise<void> {
  if (
    !isMfaRecoveryEnabled() ||
    !selectSeedlessOnboardingLoginFlow(ReduxService.store.getState())
  ) {
    return;
  }

  const { verifyMfa } = options;
  const service = getMfaRecoveryService();

  if (service.getStatus() === 'NotEnabled') {
    await verifyMfa();
    await service.setup({
      approvalOperation: PASSWORDLESS_RECOVERY_SETUP_OPERATION,
    });
    return;
  }

  if (method !== 'passkey') {
    return;
  }

  const unenrolledPasskeys = await service.getUnenrolledPasskeyIdentifiers();
  if (unenrolledPasskeys.length === 0) {
    return;
  }

  await verifyMfa();
  await service.addIdentifiers(unenrolledPasskeys);
}

/**
 * Removes a passkey from the escrow before it is removed from Auth. The escrow must
 * drop it first: once Auth no longer approves it, escrows reject any later
 * identifier update that still lists it. Does nothing when recovery is not set
 * up or the escrow does not have the passkey.
 *
 * @param credentialId - The WebAuthn credential ID of the passkey.
 * @param options - How to prove the user.
 */
export async function removePasskeyFromRecovery(
  credentialId: string,
  { verifyMfa }: RemovePasskeyFromRecoveryOptions,
): Promise<void> {
  const service = getMfaRecoveryService();

  // Checked even when recovery is not set up: a failed setup can leave the
  // passkey registered in Cubist before the vault is sealed.
  const passkey = await service.findEnrolledPasskeyIdentifier(credentialId);
  if (passkey) {
    await verifyMfa();
    await service.removeIdentifier(passkey);
  }
}
