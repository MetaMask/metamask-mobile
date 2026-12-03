import type { CompleteEnrollmentRequest } from '@metamask/profile-sync-controller/sdk';
import Engine from '../Engine';
import Logger from '../../util/Logger';

/**
 * Records a passkey Auth just enrolled as trusted in MFA recovery, on a
 * best-effort basis: a failure is logged and never thrown, so the enrollment
 * the user completed stands. Recovery accepts only trusted passkeys, so one
 * that fails here is not accepted until it is trusted again. Requests that are
 * not for a passkey do nothing.
 *
 * @param request - The credential enrollment request Auth accepted.
 */
export async function trustPasskeyBestEffort(
  request: CompleteEnrollmentRequest,
): Promise<void> {
  if (request.proof.type !== 'passkey') {
    return;
  }
  try {
    await Engine.context.MfaRecoveryController.trustIdentifier({
      type: 'passkey',
      attestationObject: request.proof.attestation.response.attestationObject,
    });
  } catch (error) {
    Logger.error(
      error instanceof Error
        ? error
        : new Error('Failed to trust passkey in MFA recovery'),
      { tags: { feature: 'mfa', operation: request.reason.operation } },
    );
  }
}
