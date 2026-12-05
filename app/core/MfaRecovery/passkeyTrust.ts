import type { CompleteEnrollmentRequest } from '@metamask/profile-sync-controller/sdk';
import Engine from '../Engine';
import Logger from '../../util/Logger';
import ReduxService from '../redux';
import { selectSeedlessOnboardingLoginFlow } from '../../selectors/seedlessOnboardingController';
import { isMfaRecoveryEnabled } from './isMfaRecoveryEnabled';

/** Wait before the one retry of a failed trust write. */
export const TRUST_RETRY_DELAY_MS = 500;

const TRUST_ATTEMPTS = 2;

const wait = async (ms: number): Promise<void> => {
  await new Promise((resolve) => setTimeout(resolve, ms));
};

/** Whether this wallet relies on passwordless recovery, so a passkey must be trusted. */
const isRecoveryInUse = (): boolean =>
  isMfaRecoveryEnabled() &&
  selectSeedlessOnboardingLoginFlow(ReduxService.store.getState());

/**
 * Records a passkey as trusted in MFA recovery before Auth enrolls it, so a
 * passkey Auth approves is never missing from recovery. The attestation is
 * only available in this request, so the write is retried once.
 *
 * If the write keeps failing and the wallet uses passwordless recovery, this
 * throws and enrollment stops: the user can retry with a new passkey. Other
 * wallets only log the failure, so their enrollment is unaffected.
 *
 * Requests that are not for a passkey do nothing.
 *
 * @param request - The credential enrollment request about to go to Auth.
 * @throws The trust error when recovery is in use and the write failed.
 */
export async function trustPasskeyBeforeEnroll(
  request: CompleteEnrollmentRequest,
): Promise<void> {
  if (request.proof.type !== 'passkey') {
    return;
  }
  const { attestationObject } = request.proof.attestation.response;
  let lastError: unknown;
  for (let attempt = 0; attempt < TRUST_ATTEMPTS; attempt++) {
    if (attempt > 0) {
      await wait(TRUST_RETRY_DELAY_MS);
    }
    try {
      await Engine.context.MfaRecoveryController.trustIdentifier({
        type: 'passkey',
        attestationObject,
      });
      return;
    } catch (error) {
      lastError = error;
    }
  }

  Logger.error(
    lastError instanceof Error
      ? lastError
      : new Error('Failed to trust passkey in MFA recovery'),
    { tags: { feature: 'mfa', operation: request.reason.operation } },
  );
  if (isRecoveryInUse()) {
    throw lastError;
  }
}

/**
 * Stops trusting a passkey whose enrollment Auth rejected, so a later approval
 * cannot add it to recovery. Best-effort: a failure is logged and never thrown,
 * and the original enrollment error is what the user sees.
 *
 * @param request - The enrollment request Auth rejected.
 */
export async function untrustPasskeyBestEffort(
  request: CompleteEnrollmentRequest,
): Promise<void> {
  if (request.proof.type !== 'passkey') {
    return;
  }
  try {
    await Engine.context.MfaRecoveryController.untrustPasskey(
      request.proof.attestation.id,
    );
  } catch (error) {
    Logger.error(
      error instanceof Error
        ? error
        : new Error('Failed to untrust passkey in MFA recovery'),
      { tags: { feature: 'mfa', operation: request.reason.operation } },
    );
  }
}
