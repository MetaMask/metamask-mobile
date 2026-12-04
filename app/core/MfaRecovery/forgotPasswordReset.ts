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

function cancelForgotPasswordEscrowPrefetch(): void {
  try {
    getMfaRecoveryService().cancelLockedVaultRecoveryPrefetch();
  } catch {
    // Engine may be unavailable in tests that only mock reset helpers.
  }
}

function startForgotPasswordEscrowPrefetch(
  verificationAccessToken: string | null,
): void {
  if (!verificationAccessToken) {
    return;
  }
  try {
    getMfaRecoveryService().prefetchLockedVaultRecovery(
      verificationAccessToken,
    );
  } catch (error) {
    Logger.log('MFA forgot-password: escrow prefetch failed to start', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * Stores the locked-MFA verification context before navigating to Create Password.
 * Also starts escrow Recovery Secret prefetch so Create Password submit waits
 * less on the fox loader.
 */
export function beginMfaForgotPasswordSession(
  session: MfaForgotPasswordSession,
): void {
  forgotPasswordSession = session;
  startForgotPasswordEscrowPrefetch(session.verificationAccessToken);
}

/**
 * Reads the handoff without clearing it (submit may retry after a soft failure).
 */
export function peekMfaForgotPasswordSession(): MfaForgotPasswordSession | null {
  return forgotPasswordSession;
}

/**
 * Re-arms escrow prefetch for the current forgot-password session (e.g. Create
 * Password mount). No-op without a verification token.
 */
export function ensureMfaForgotPasswordEscrowPrefetch(): void {
  startForgotPasswordEscrowPrefetch(
    forgotPasswordSession?.verificationAccessToken ?? null,
  );
}

/**
 * Zeroes any held escrow Recovery Secret without clearing the Create Password
 * session (used when abandoning the screen so a later Forgot can re-verify).
 */
export function cancelMfaForgotPasswordEscrowPrefetch(): void {
  cancelForgotPasswordEscrowPrefetch();
}

/** Clears the handoff after success or when abandoning Create Password. */
export function clearMfaForgotPasswordSession(): void {
  cancelForgotPasswordEscrowPrefetch();
  forgotPasswordSession = null;
}

/** Test-only reset for the module session. */
export function resetMfaForgotPasswordSessionForTests(): void {
  cancelForgotPasswordEscrowPrefetch();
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
 * (escrow may already be prefetched from Create Password)
 * 2. promote to the global password (`resetPasswordWithVaultKeys`)
 * 3. rehydrate into the wallet (unlocks Keyring); fetch secrets only when
 * recover did not return them
 * 4. complete key sync while Keyring is unlocked, before navigating home
 *
 * Key sync must not run while Keyring is locked — `exportEncryptionKey` fails
 * and leaves Seedless stuck in a password-change lifecycle.
 *
 * @param password - New MetaMask password chosen on Create Password.
 */
export async function completeMfaForgotPasswordReset(
  password: string,
): Promise<void> {
  const session = peekMfaForgotPasswordSession();
  const service = getMfaRecoveryService();
  const startedAt = Date.now();

  // Establish / refresh local vault + aal2 when this attempt still has a token.
  // If recover cannot start (null), reset may still succeed when a prior
  // recover left the vault in `isLocalPassword` state.
  let recoveredSecrets: SecretMetadata[] | null = null;
  if (session?.verificationAccessToken) {
    const recoverStartedAt = Date.now();
    recoveredSecrets = await service.recoverLockedVault({
      password,
      verificationAccessToken: session.verificationAccessToken,
    });
    Logger.log('MFA forgot-password: recoverLockedVault finished', {
      ms: Date.now() - recoverStartedAt,
      hasSecrets: Boolean(recoveredSecrets?.length),
    });
  }

  try {
    const resetStartedAt = Date.now();
    await service.resetGlobalPassword(password);
    Logger.log('MFA forgot-password: resetGlobalPassword finished', {
      ms: Date.now() - resetStartedAt,
    });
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

  // Prefer secrets from recover — fetchAllSecretData is usually redundant after
  // recoverWithRecoverySecret and adds another remote round to the fox loader.
  let secrets: SecretMetadata[] = recoveredSecrets ?? [];
  if (secrets.length === 0) {
    const fetchStartedAt = Date.now();
    secrets = await service.fetchSecretsWithCachedKey();
    Logger.log('MFA forgot-password: fetchSecretsWithCachedKey finished', {
      ms: Date.now() - fetchStartedAt,
      count: secrets.length,
    });
  } else {
    Logger.log(
      'MFA forgot-password: skipping fetchSecretsWithCachedKey; using recover secrets',
      { count: secrets.length },
    );
  }

  if (secrets.length === 0) {
    throw new Error('No account data found after password reset');
  }

  const authPreference =
    session?.authPreference ??
    (await Authentication.componentAuthenticationType(true, false));

  const rehydrateStartedAt = Date.now();
  await Authentication.rehydrateRecoveredWallet({
    password,
    authPreference,
    recoveredSecrets: secrets,
    onBeforeNavigate: async () => {
      // loginVaultCreation has unlocked Keyring; finish Seedless lifecycle
      // before home so exportEncryptionKey succeeds and the latch clears.
      const syncStartedAt = Date.now();
      await syncAndCompleteKeyringEncryptionKey();
      Logger.log(
        'MFA forgot-password: syncAndCompleteKeyringEncryptionKey finished',
        { ms: Date.now() - syncStartedAt },
      );
      endTrace({ name: TraceName.OnboardingExistingSocialLogin });
      endTrace({ name: TraceName.OnboardingJourneyOverall });
    },
  });
  Logger.log('MFA forgot-password: rehydrateRecoveredWallet finished', {
    ms: Date.now() - rehydrateStartedAt,
  });

  clearMfaForgotPasswordSession();
  Logger.log('MFA forgot-password reset completed', {
    totalMs: Date.now() - startedAt,
  });
}
