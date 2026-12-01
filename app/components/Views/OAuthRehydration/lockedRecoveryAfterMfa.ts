import type { SecretMetadata } from '@metamask/seedless-onboarding-controller';
import AUTHENTICATION_TYPE from '../../../constants/userProperties';
import type { AuthData } from '../../../core/Authentication/Authentication';
import Logger from '../../../util/Logger';

/** Length of the generated recovery password, in random bytes. */
const GENERATED_PASSWORD_BYTES = 32;

export interface LockedRecoveryDeps {
  /** Runs the recovery with the cached session and the verification token; `null` when it cannot start. */
  recoverLockedVault: (params: {
    password: string;
    verificationAccessToken: string | null;
  }) => Promise<SecretMetadata[] | null>;
  /** Stores the generated password in the biometric keychain. */
  storePassword: (password: string) => Promise<void>;
  /** Clears the biometric keychain entry written by `storePassword`. */
  resetPassword: () => Promise<void>;
  /** Rebuilds the wallet from the recovered secrets and unlocks it with the generated password. */
  unlock: (params: {
    password: string;
    authPreference: AuthData;
    recoveredSecrets: SecretMetadata[];
  }) => Promise<void>;
}

/**
 * `unlocked`: recovery and unlock succeeded; navigation is handled by unlock.
 * `failed`: recovery was attempted and did not finish; show the password step.
 * `skipped`: biometrics were not chosen or there is no verification token, so
 * recovery did not run and the keychain was not touched.
 */
export type LockedRecoveryOutcome = 'unlocked' | 'failed' | 'skipped';

/** Returns a fresh random password: 32 random bytes as 64 lowercase hex chars. */
export function generateLockedRecoveryPassword(): string {
  return Array.from(
    globalThis.crypto.getRandomValues(new Uint8Array(GENERATED_PASSWORD_BYTES)),
    (byte) => byte.toString(16).padStart(2, '0'),
  ).join('');
}

/**
 * After locked social MFA verifies, recovers the vault without the user's
 * password when biometric unlock was chosen and the verification token is
 * available. Stores a generated password in the biometric keychain first,
 * recovers under it, then unlocks with it. On any failure the keychain entry is
 * cleared and the caller shows the password step. Never throws.
 *
 * @param deps - Side-effect dependencies (recovery, keychain, unlock).
 * @param options - Options for the run.
 * @param options.authPreference - Auth chosen right after MFA.
 * @param options.verificationAccessToken - Verification token from the locked MFA flow, or null.
 * @param options.generatePassword - Password source; defaults to a random hex password.
 * @returns The outcome, see `LockedRecoveryOutcome`.
 */
export async function runLockedRecoveryAfterMfa(
  deps: LockedRecoveryDeps,
  {
    authPreference,
    verificationAccessToken,
    generatePassword = generateLockedRecoveryPassword,
  }: {
    authPreference: AuthData;
    verificationAccessToken: string | null;
    generatePassword?: () => string;
  },
): Promise<LockedRecoveryOutcome> {
  // BIOMETRIC is still the stored value for biometric unlock, so it stays in the check.
  const usesBiometrics =
    // oxlint-disable-next-line typescript/no-deprecated
    authPreference.currentAuthType === AUTHENTICATION_TYPE.BIOMETRIC ||
    authPreference.currentAuthType ===
      AUTHENTICATION_TYPE.DEVICE_AUTHENTICATION;
  if (!usesBiometrics || !verificationAccessToken) {
    return 'skipped';
  }

  const password = generatePassword();
  try {
    await deps.storePassword(password);
    const recovered = await deps.recoverLockedVault({
      password,
      verificationAccessToken,
    });
    if (recovered) {
      await deps.unlock({
        password,
        authPreference,
        recoveredSecrets: recovered,
      });
      return 'unlocked';
    }
  } catch (error) {
    Logger.log('OAuthRehydration: locked recovery failed', {
      message: error instanceof Error ? error.message : String(error),
    });
  }

  try {
    await deps.resetPassword();
  } catch (resetError) {
    Logger.log('OAuthRehydration: locked recovery reset failed', {
      message:
        resetError instanceof Error ? resetError.message : String(resetError),
    });
  }
  return 'failed';
}
