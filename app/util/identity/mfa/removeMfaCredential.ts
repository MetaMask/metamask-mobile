import type {
  EnrolledCredential,
  TokenReason,
} from '@metamask/profile-sync-controller/sdk';
import Engine from '../../../core/Engine';

/**
 * Removes one of the profile's methods and caches the ones left. It needs a
 * verification from `verifyOrEnroll` with another of the profile's methods;
 * the server decides which it accepts, and refuses to remove the last one.
 *
 * A passkey is untrusted in MFA recovery before Auth removes it, so a later
 * approval cannot add it back. If untrusting fails, the removal stops and the
 * passkey stays.
 *
 * @param credential - The method to remove.
 * @param reason - The operation, for tracing.
 */
export const removeMfaCredential = async (
  credential: EnrolledCredential,
  reason: TokenReason,
): Promise<void> => {
  if (credential.type === 'passkey') {
    await Engine.context.MfaRecoveryController.untrustPasskey(credential.id);
  }
  await Engine.context.AuthenticationController.removeCredential({
    credentialId: credential.id,
    reason,
  });
};
