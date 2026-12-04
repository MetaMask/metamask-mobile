import type { VerificationToken } from '@metamask/profile-sync-controller/sdk';
import type { SecretMetadata } from '@metamask/seedless-onboarding-controller';
import AUTHENTICATION_TYPE from '../../../constants/userProperties';
import type { AuthData } from '../../../core/Authentication/Authentication';
import Logger from '../../../util/Logger';

/** Length of the generated recovery password, in random bytes. */
const GENERATED_PASSWORD_BYTES = 32;

export interface MfaRecoveryDeps {
  /** Runs the recovery with the cached session and the verification token; `null` when it cannot start. */
  recoverLockedVault: (params: {
    password: string;
    verificationToken: VerificationToken | null;
  }) => Promise<SecretMetadata[] | null>;
  /**
   * Creates the keyring vault from the recovered secrets, unlocks it with the generated
   * password, and saves that password to the biometric keychain (via the post-unlock
   * auth preference update) before navigation.
   */
  unlock: (params: {
    password: string;
    authPreference: AuthData;
    recoveredSecrets: SecretMetadata[];
  }) => Promise<void>;
}

/**
 * `unlocked`: recovery and unlock succeeded; navigation is handled by unlock.
 * `failed`: recovery was attempted and did not finish; show the password step.
 * The keychain is left as unlock wrote it, see `runMfaRecovery`.
 * `skipped`: biometrics were not chosen, there is no verification token, or
 * recovery could not start (no usable cached session or approved identifier),
 * so recovery did not run and the keychain was not touched.
 */
export type MfaRecoveryOutcome = 'unlocked' | 'failed' | 'skipped';

/** Returns a fresh random password: 32 random bytes as 64 lowercase hex chars. */
export function generateMfaRecoveryPassword(): string {
  return Array.from(
    globalThis.crypto.getRandomValues(new Uint8Array(GENERATED_PASSWORD_BYTES)),
    (byte) => byte.toString(16).padStart(2, '0'),
  ).join('');
}

/**
 * After social MFA verifies, recovers the vault without the user's password
 * when biometric unlock was chosen and the verification token is available.
 * Recovers under a generated password first, then unlocks. The keychain write
 * happens inside unlock, after the keyring vault is created under that same
 * password. If recovery does not start or fails, the keychain is never touched.
 * If unlock fails, the keychain is deliberately not cleared: any entry unlock
 * wrote matches the vault it just created, so the generated password stays the
 * only credential that can still open that vault. Clearing it would leave a
 * vault nobody knows the password to. The caller shows the password step, and a
 * successful password unlock overwrites the entry. Never throws.
 *
 * After a successful run the generated password exists only in the biometric
 * keychain entry. If that entry is lost, local unlock fails and the user
 * recovers via Forgot password → Reset wallet → social login again. Password-
 * gated flows (reveal SRP, change password) are unavailable until then.
 *
 * @param deps - Side-effect dependencies (recovery, unlock).
 * @param options - Options for the run.
 * @param options.authPreference - Auth chosen right after MFA.
 * @param options.verificationToken - Verification token from the social MFA flow, or null.
 * @param options.generatePassword - Password source; defaults to a random hex password.
 * @returns The outcome, see `MfaRecoveryOutcome`.
 */
export async function runMfaRecovery(
  deps: MfaRecoveryDeps,
  {
    authPreference,
    verificationToken,
    generatePassword = generateMfaRecoveryPassword,
  }: {
    authPreference: AuthData;
    verificationToken: VerificationToken | null;
    generatePassword?: () => string;
  },
): Promise<MfaRecoveryOutcome> {
  // BIOMETRIC is still the stored value for biometric unlock, so it stays in the check.
  const usesBiometrics =
    // oxlint-disable-next-line typescript/no-deprecated
    authPreference.currentAuthType === AUTHENTICATION_TYPE.BIOMETRIC ||
    authPreference.currentAuthType ===
      AUTHENTICATION_TYPE.DEVICE_AUTHENTICATION;
  if (!usesBiometrics || !verificationToken) {
    return 'skipped';
  }

  const password = generatePassword();
  try {
    const recovered = await deps.recoverLockedVault({
      password,
      verificationToken,
    });
    if (!recovered) {
      return 'skipped';
    }
    await deps.unlock({
      password,
      authPreference,
      recoveredSecrets: recovered,
    });
    return 'unlocked';
  } catch (error) {
    Logger.log('OAuthRehydration: locked recovery failed', {
      message: error instanceof Error ? error.message : String(error),
    });
  }

  return 'failed';
}
