import {
  SeedlessOnboardingControllerErrorMessage,
  type SecretMetadata,
} from '@metamask/seedless-onboarding-controller';
import Authentication from '../Authentication';
import type { AuthData } from '../Authentication/Authentication';
import { syncAndCompleteKeyringEncryptionKey } from '../Authentication/seedlessPasswordSync';
import Logger from '../../util/Logger';
import { endTrace, TraceName } from '../../util/trace';
import { getMfaRecoveryService } from './engineBindings';

/**
 * Short-lived handoff from locked MFA rehydration → Create Password.
 * Keeps the verification token out of navigation params.
 */
export interface MfaForgotPasswordSession {
  verificationAccessToken: string | null;
  authPreference: AuthData | null;
}

let forgotPasswordSession: MfaForgotPasswordSession | null = null;

/**
 * Set when Create Password reset fails for aal2/recovery so rehydration can
 * reopen Verify it's you on focus without another Forgot tap.
 */
let forgotPasswordResumeReverify = false;

/**
 * Stores the locked-MFA verification context before navigating to Create Password.
 */
export function beginMfaForgotPasswordSession(
  session: MfaForgotPasswordSession,
): void {
  forgotPasswordSession = session;
}

/**
 * Reads the handoff without clearing it (submit may retry after a soft failure).
 */
export function peekMfaForgotPasswordSession(): MfaForgotPasswordSession | null {
  return forgotPasswordSession;
}

/** Clears the handoff after success or when abandoning Create Password. */
export function clearMfaForgotPasswordSession(): void {
  forgotPasswordSession = null;
}

/** Test-only reset for the module session. */
export function resetMfaForgotPasswordSessionForTests(): void {
  forgotPasswordSession = null;
  forgotPasswordResumeReverify = false;
}

/**
 * True when Seedless reports a password-change / operation lifecycle is already
 * open. A prior Create Password attempt may have promoted the global password
 * and then failed before key sync / rehydrate finished.
 */
export function isPasswordChangeInProgressError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return (
    message ===
      SeedlessOnboardingControllerErrorMessage.PasswordChangeInProgress ||
    message === SeedlessOnboardingControllerErrorMessage.OperationInProgress ||
    /password change is already in progress|Another Seedless Onboarding operation is already in progress/i.test(
      message,
    )
  );
}

/**
 * True when Seedless reset failed because recovery / aal2 is missing or expired,
 * or the in-progress reset cannot be finished without a fresh verify session.
 * Callers should send the user back through Verify it's you.
 */
export function isMfaForgotPasswordReverifyError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /aal2|Aal2Required|PasswordResetRequiresRecovery|requires recovery|authenticateForRecovery|No account data found after password reset/i.test(
    message,
  );
}

export function markForgotPasswordResumeReverify(): void {
  clearMfaForgotPasswordSession();
  forgotPasswordResumeReverify = true;
}

export function consumeForgotPasswordResumeReverify(): boolean {
  const shouldResume = forgotPasswordResumeReverify;
  forgotPasswordResumeReverify = false;
  return shouldResume;
}

/**
 * Forgot-password reset for a locked social vault that already has (or can
 * obtain) recovery state:
 * 1. recover under the new password when a verification token is available
 * 2. promote to the global password (`resetPasswordWithVaultKeys`)
 * 3. fetch secrets and rehydrate into the wallet (unlocks Keyring)
 * 4. complete key sync while Keyring is unlocked, before navigating home
 *
 * Key sync must not run while Keyring is locked — `exportEncryptionKey` fails
 * and leaves Seedless stuck in a password-change lifecycle.
 *
 * @param password - New MetaMask password chosen on Create Password.
 * @param options.onBeforeNavigate - Optional hook after key sync and before
 * home navigation (e.g. stop the Create Password fox Rive loader).
 */
export async function completeMfaForgotPasswordReset(
  password: string,
  options?: {
    onBeforeNavigate?: () => void | Promise<void>;
  },
): Promise<void> {
  const session = peekMfaForgotPasswordSession();
  const service = getMfaRecoveryService();

  // Establish / refresh local vault + aal2 when this attempt still has a token.
  // If recover cannot start (null), reset may still succeed when a prior
  // recover left the vault in `isLocalPassword` state.
  let recoveredSecrets: SecretMetadata[] | null = null;
  if (session?.verificationAccessToken) {
    recoveredSecrets = await service.recoverLockedVault({
      password,
      verificationAccessToken: session.verificationAccessToken,
    });
  }

  try {
    await service.resetGlobalPassword(password);
  } catch (error) {
    // Prior attempt already opened the password-change lifecycle (often after
    // recover + reset succeeded, then sync failed on a locked Keyring). Skip
    // starting a new change and finish rehydrate + key sync instead.
    if (!isPasswordChangeInProgressError(error)) {
      throw error;
    }
    Logger.log(
      'MFA forgot-password: password change already in progress; finishing rehydrate and key sync',
    );
  }

  // Prefer a fresh fetch after global reset; fall back to recover's result
  // only when fetch returns nothing (should be rare).
  const fetchedSecrets = await service.fetchSecretsWithCachedKey();
  const secrets =
    fetchedSecrets.length > 0 ? fetchedSecrets : (recoveredSecrets ?? []);

  if (secrets.length === 0) {
    throw new Error('No account data found after password reset');
  }

  const authPreference =
    session?.authPreference ??
    (await Authentication.componentAuthenticationType(true, false));

  await Authentication.rehydrateRecoveredWallet({
    password,
    authPreference,
    recoveredSecrets: secrets,
    onBeforeNavigate: async () => {
      // loginVaultCreation has unlocked Keyring; finish Seedless lifecycle
      // before home so exportEncryptionKey succeeds and the latch clears.
      await syncAndCompleteKeyringEncryptionKey();
      endTrace({ name: TraceName.OnboardingExistingSocialLogin });
      endTrace({ name: TraceName.OnboardingJourneyOverall });
      await options?.onBeforeNavigate?.();
    },
  });

  clearMfaForgotPasswordSession();
  Logger.log('MFA forgot-password reset completed');
}
