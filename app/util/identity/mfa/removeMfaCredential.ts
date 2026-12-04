import type {
  EnrolledCredential,
  TokenReason,
} from '@metamask/profile-sync-controller/sdk';
import Engine from '../../../core/Engine';
import { runBeforeRemoveCredentialHooks } from './hooks';

/**
 * Removes one of the profile's methods and caches the ones left. It needs a
 * verification from `verifyOrEnroll` with another type of method: the server
 * refuses one with the same type, and the last method.
 *
 * Every feature's `beforeRemoveCredential` hook runs first; if one rejects,
 * the method stays.
 *
 * @param credential - The method to remove.
 * @param reason - The operation, for tracing.
 */
export const removeMfaCredential = async (
  credential: EnrolledCredential,
  reason: TokenReason,
): Promise<void> => {
  await runBeforeRemoveCredentialHooks(credential, reason);
  await Engine.context.AuthenticationController.removeCredential({
    credentialId: credential.id,
    reason,
  });
};
