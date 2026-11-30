import { getMfaRecoveryErrorCode } from '../Engine/controllers/mfa-recovery-controller/errors';
import { IdentifierNotApprovedError } from './services/mfa-recovery-service';
import { LinkSocialLoginError } from './social-login/link-social-login';
import { createMfaRecoveryService } from './engineBindings';
import { redactForDisplay } from './redactForDisplay';

/** Operation named on the Auth approvals this setup requests. */
export const PASSWORDLESS_RECOVERY_SETUP_OPERATION =
  'wallet.passwordless_recovery_setup';

export type PasswordlessRecoverySetupResult = 'already_enabled' | 'enabled';

/** A failed setup. Carries no token, secret, or password. */
export class PasswordlessRecoverySetupError extends Error {
  readonly code: string;

  /** Non-secret hint, such as which identifier kinds Auth approved. */
  readonly detail?: string;

  constructor(code: string, detail?: string) {
    super(`Passwordless recovery setup failed: ${code}`);
    this.name = 'PasswordlessRecoverySetupError';
    this.code = code;
    this.detail = detail;
  }
}

/**
 * Prepares the unlocked social wallet so passwordless recovery can open it.
 *
 * Registers one recovery secret at Cubist for the primary SRP (SIWE), the
 * social login and the enrolled passkey, then seals the seed phrases so that
 * secret can open them. That sealed share is what locked social login later
 * checks (`hasRecoveryShare` → passkey/2FA → getRecoverySecret → TOPRF).
 * The current password still unlocks the wallet. Does nothing when the vault
 * is already sealed.
 *
 * Requires a trusted passkey (`requirePasskey: true`) so the login recovery
 * path can prompt passkey / enrolled 2FA as in the social recovery flow.
 *
 * @param verifyMfa - Proves a factor so the setup approvals are accepted.
 * @returns Whether setup ran or the vault was already prepared.
 */
export async function setupPasswordlessRecovery(
  verifyMfa: () => Promise<void>,
): Promise<PasswordlessRecoverySetupResult> {
  const service = createMfaRecoveryService();
  if (service.getStatus() === 'Enabled') {
    return 'already_enabled';
  }

  try {
    await verifyMfa();
    // `setUp` finds SIWE / social / passkey identifiers, registers the
    // recovery secret, and seals the vault. Do not pass Identifier[].
    return await service.setUp({
      approvalOperation: PASSWORDLESS_RECOVERY_SETUP_OPERATION,
      requirePasskey: true,
    });
  } catch (error) {
    throw toSetupError(error);
  }
}

function toSetupError(error: unknown): PasswordlessRecoverySetupError {
  if (error instanceof PasswordlessRecoverySetupError) {
    return error;
  }
  const passkeyNotApproved =
    error instanceof IdentifierNotApprovedError &&
    error.identifierType === 'passkey';
  return new PasswordlessRecoverySetupError(
    passkeyNotApproved
      ? 'passkey_not_enrolled'
      : getMfaRecoveryErrorCode(error),
    error instanceof LinkSocialLoginError
      ? error.detail
      : describeFailure(error),
  );
}

/** Names the error, with secrets removed. */
function describeFailure(error: unknown): string {
  const name = error instanceof Error ? error.name : typeof error;
  const message = error instanceof Error ? error.message : '';
  return message ? `${name}: ${redactForDisplay(message)}` : name;
}
