import { isEscrowPasskeyChallenge } from '@metamask/mfa-recovery-controller';
import type { VerificationChallenge } from '@metamask/profile-sync-controller/sdk';
import {
  registerMfaCredentialHooks,
  type MfaCredentialHooks,
} from '../../util/identity/mfa/hooks';
import Engine from '../Engine';
import {
  trustPasskeyBeforeEnroll,
  untrustPasskeyBestEffort,
} from './passkeyTrust';

/**
 * The recovery escrow accepts the same passkey assertion as Auth, so a
 * compromised Auth API must not collect a signature over an escrow login
 * challenge through the MFA kit. A challenge that cannot be decoded throws,
 * and the kit refuses it too.
 *
 * @param challenge - The verification challenge Auth issued.
 * @returns Whether the challenge is an escrow login challenge.
 */
const isEscrowLoginChallenge = (challenge: VerificationChallenge): boolean => {
  if (challenge.type !== 'passkey') {
    return false;
  }
  const value: unknown = challenge.publicKey?.challenge;
  if (typeof value !== 'string') {
    return true;
  }
  return isEscrowPasskeyChallenge(value);
};

/**
 * What passwordless recovery does around the MFA kit's credential changes.
 * `recoverySync` is loaded on first use: it reaches the kit's flows, which
 * import Engine, and these hooks are registered while Engine initializes.
 */
export const mfaRecoveryKitHooks: MfaCredentialHooks = {
  beforeCompleteEnrollment: trustPasskeyBeforeEnroll,
  onCompleteEnrollmentFailed: untrustPasskeyBestEffort,
  afterCompleteEnrollment: ({ proof, reason }) => {
    import('./recoverySync')
      .then(({ syncRecoveryInBackground }) =>
        syncRecoveryInBackground(proof.type, reason),
      )
      .catch(() => undefined);
  },
  beforeRemoveCredential: async (credential, reason) => {
    if (credential.type !== 'passkey') {
      return;
    }
    const { removePasskeyFromRecoveryWithProgress } = await import(
      './recoverySync'
    );
    await removePasskeyFromRecoveryWithProgress(credential.id, reason);
    // Untrusted before Auth removes it, so a later approval cannot add it back.
    await Engine.context.MfaRecoveryController.untrustPasskey(credential.id);
  },
  isVerificationChallengeRefused: isEscrowLoginChallenge,
};

export const MFA_RECOVERY_HOOKS_ID = 'mfa-recovery';

let unregister: (() => void) | undefined;

/**
 * Registers the recovery hooks with the MFA kit. Engine may initialize more
 * than once, so a new call replaces only the previous recovery registration.
 */
export const registerMfaRecoveryKitHooks = (): void => {
  unregister?.();
  unregister = registerMfaCredentialHooks(
    MFA_RECOVERY_HOOKS_ID,
    mfaRecoveryKitHooks,
  );
};
