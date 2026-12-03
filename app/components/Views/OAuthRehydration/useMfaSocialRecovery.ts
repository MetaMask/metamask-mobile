import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getMfaErrorCode } from '@metamask/profile-sync-controller/sdk';
import { strings } from '../../../../locales/i18n';
import Authentication from '../../../core/Authentication';
import type { AuthData } from '../../../core/Authentication/Authentication';
import type useAuthentication from '../../../core/Authentication/hooks/useAuthentication';
import Engine from '../../../core/Engine';
import { getSocialIdentifierIssuer } from '../../../core/Engine/controllers/mfa-recovery-controller/auth/social-issuers';
import { getMfaRecoveryService } from '../../../core/MfaRecovery/engineBindings';
import Logger from '../../../util/Logger';
import { endTrace, TraceName } from '../../../util/trace';
import { useMfa } from '../../../util/identity/mfa';
import type {
  MfaMethod,
  MfaReason,
} from '../../../util/identity/mfa/engine/types';
import type { WalletRecoveryMethod } from './WalletRecovery/WalletRecoveryVerify';
import { reportIncident1745Shape1IfNeeded } from '../../../core/Authentication/incident1745';
import { promptPostMfaDeviceBiometrics } from './promptPostMfaDeviceBiometrics';
import { runMfaRecovery, type MfaRecoveryOutcome } from './mfaRecovery';

/** Screens of the social wallet recovery. `password` is also the legacy unlock. */
export type WalletRecoveryStep = 'loading' | 'verify' | 'password';

/** How long to wait for the social auth connection before giving up on social MFA. */
const SOCIAL_AUTH_CONNECTION_WAIT_MS = 10_000;

type RecoveryAuthActions = Pick<
  ReturnType<typeof useAuthentication>,
  | 'rehydrateRecoveredWallet'
  | 'componentAuthenticationType'
  | 'requestBiometricsAccessControlForIOS'
>;

export interface UseMfaSocialRecoveryParams extends RecoveryAuthActions {
  /** Whether the MFA feature flags allow the social MFA check. */
  canAttemptSocialMfaVerify: boolean;
  /** Seedless auth connection of the social account, or an empty string. */
  authConnection: string;
  setError: (message: string | null) => void;
  setPassword: (password: string) => void;
}

const errorMessageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/**
 * Pairs the social identifier with the auth server before social MFA verify.
 * Failure is non-fatal: verify can still proceed.
 */
const exchangeSocialTokenForMfa = async () => {
  try {
    await Engine.context.AuthenticationController.exchangeSocialAccessToken();
  } catch (exchangeError) {
    Logger.log('OAuthRehydration: social login exchange failed', {
      message: errorMessageOf(exchangeError),
    });
  }
};

/**
 * Owns the social wallet MFA recovery: lists the enrolled MFA factors, runs
 * the verify, recovers the vault without a password when biometrics were
 * chosen, and tells the screen which step to show.
 *
 * Runs only while the wallet is locked during social login rehydration. Every
 * failure falls back to the existing password step.
 *
 * @param params - Feature gate, social auth connection, auth actions, and the
 * screen's error and password setters.
 * @returns The recovery step state and handlers the screen renders from.
 */
export function useMfaSocialRecovery({
  canAttemptSocialMfaVerify,
  authConnection,
  rehydrateRecoveredWallet,
  componentAuthenticationType,
  requestBiometricsAccessControlForIOS,
  setError,
  setPassword,
}: UseMfaSocialRecoveryParams) {
  const { listActiveSocialLoginMethods, verifyForSocialLogin } = useMfa();

  // Google and Apple sign-in email is never a recovery factor, so only Telegram
  // offers email OTP.
  const isEmailOtpAllowed = authConnection === 'telegram';
  const isSocialAuthConnection = Boolean(
    getSocialIdentifierIssuer(authConnection),
  );

  const [hasEnrolledSocialMfaFactor, setHasEnrolledSocialMfaFactor] =
    useState(false);
  const [isListingSocialMfaFactors, setIsListingSocialMfaFactors] = useState(
    () => canAttemptSocialMfaVerify,
  );
  const canOfferSocialMfaVerify =
    canAttemptSocialMfaVerify && hasEnrolledSocialMfaFactor;

  const [walletRecoveryStep, setWalletRecoveryStep] =
    useState<WalletRecoveryStep>(
      canOfferSocialMfaVerify ? 'loading' : 'password',
    );
  /** Active MFA factors from `refreshSocialLoginCredentials`. */
  const [fallbackMethods, setFallbackMethods] = useState<MfaMethod[]>([]);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  /** Password opened from verify, so back returns to the picker. */
  const [passwordFromVerify, setPasswordFromVerify] = useState(false);

  /**
   * Auth preference chosen right after MFA (device biometrics prompt).
   * Reused when unlocking the vault so we do not prompt twice.
   */
  const postMfaAuthPreferenceRef = useRef<AuthData | null>(null);
  /**
   * Last MFA factor that just succeeded. Passkey already showed an OS biometric
   * sheet, so do not prompt again in continueAfterVerified.
   */
  const lastVerifiedMfaMethodRef = useRef<MfaMethod | null>(null);
  /** Prevent overlapping post-MFA biometric prompts. */
  const continueAfterVerifiedInFlightRef = useRef(false);
  /** Arrival verify (OS sheet) is in flight. Hardware back must not leave it. */
  const mfaVerifyInFlightRef = useRef(false);
  /** MFA recovery unlocked the vault; keep the loader instead of the password step. */
  const mfaRecoveryUnlockedRef = useRef(false);
  /** Verification token from the last social MFA verify; the recovery's approval bearer. */
  const mfaVerificationAccessTokenRef = useRef<string | null>(null);
  const hasOfferedSocialMfa = useRef(false);

  const socialMfaReason = useMemo(
    (): MfaReason => ({
      operation: 'settings.social_mfa_verify',
      presentation: 'modal',
      verifyDescription: strings('wallet_recovery_mfa.verify_description'),
    }),
    [],
  );

  /**
   * After MFA verified: prompt device biometrics, then try MFA recovery.
   * Falls through to the password step when the recovery does not unlock.
   */
  const continueAfterVerified = useCallback(async () => {
    if (continueAfterVerifiedInFlightRef.current) {
      return;
    }
    continueAfterVerifiedInFlightRef.current = true;

    setError(null);
    setVerifyError(null);
    setPasswordFromVerify(false);
    setPassword('');
    // Stay on loader while the OS biometrics sheet is up.
    setWalletRecoveryStep('loading');

    // Post-MFA device biometrics (Figma): separate from passkey MFA.
    // 1) Passkey / SMS / etc. = identity MFA
    // 2) This prompt = enable device unlock biometrics
    //    Accept or reject → existing password unlock (wallet needs a password today)
    let outcome: MfaRecoveryOutcome | null = null;
    try {
      const authPreference = await promptPostMfaDeviceBiometrics(
        {
          componentAuthenticationType,
          requestBiometricsAccessControlForIOS,
        },
        lastVerifiedMfaMethodRef.current === 'passkey',
      );
      postMfaAuthPreferenceRef.current = authPreference;

      // MFA recovery: recover the vault with the cached social session under a
      // generated password, then unlock. The biometric keychain write happens
      // inside unlock, after the keyring vault is created, and is kept if unlock
      // fails later so the generated password is not lost. Any failure falls
      // through to the password step below.
      outcome = await runMfaRecovery(
        {
          recoverLockedVault: async (params) => {
            try {
              return await getMfaRecoveryService().recoverLockedVault(params);
            } catch (error) {
              // Report Shape A even if the user never proceeds with password
              // fallback after MFA recovery fails.
              reportIncident1745Shape1IfNeeded(error, 'recoverLockedVault');
              throw error;
            }
          },
          unlock: async (unlockParams) => {
            await rehydrateRecoveredWallet({
              password: unlockParams.password,
              authPreference: unlockParams.authPreference,
              recoveredSecrets: unlockParams.recoveredSecrets,
              onBeforeNavigate: async () => {
                endTrace({ name: TraceName.OnboardingExistingSocialLogin });
                endTrace({ name: TraceName.OnboardingJourneyOverall });
              },
            });
          },
        },
        {
          authPreference,
          verificationAccessToken: mfaVerificationAccessTokenRef.current,
        },
      );
      // 'failed' keeps the chosen biometric preference for the password unlock
      // below, which overwrites any keychain entry the failed unlock wrote.
      if (outcome === 'unlocked') {
        mfaRecoveryUnlockedRef.current = true;
        return;
      }
    } finally {
      continueAfterVerifiedInFlightRef.current = false;
    }

    // Existing MetaMask password unlock. Ideal Figma end state is Wallet;
    // password is still required to unlock today. Explain only when recovery
    // was attempted and did not finish — skipped (no biometrics / no token)
    // is the normal password path.
    if (outcome === 'failed') {
      Logger.log('OAuthRehydration: locked recovery', { status: 'failed' });
      setError(strings('wallet_recovery_mfa.recovery_failed'));
    }
    setWalletRecoveryStep('password');
  }, [
    componentAuthenticationType,
    requestBiometricsAccessControlForIOS,
    rehydrateRecoveredWallet,
    setError,
    setPassword,
  ]);

  /**
   * Pre-password social MFA via `useMfa`.
   * Lists enrolled factors once, verifies the highest allowed one, and on
   * cancel opens the full-screen methods list.
   */
  const offerSocialMfaVerify = useCallback(async () => {
    if (!canAttemptSocialMfaVerify) {
      setIsListingSocialMfaFactors(false);
      setHasEnrolledSocialMfaFactor(false);
      return;
    }

    setIsListingSocialMfaFactors(true);
    setError(null);
    setVerifyError(null);
    setPasswordFromVerify(false);
    mfaVerifyInFlightRef.current = true;
    let allowedMethods: MfaMethod[] = [];
    try {
      try {
        const methods = await listActiveSocialLoginMethods();
        allowedMethods = isEmailOtpAllowed
          ? methods
          : methods.filter((method) => method !== 'email_otp');
      } catch (listError) {
        Logger.log('OAuthRehydration: locked MFA list failed', {
          code: getMfaErrorCode(listError),
          message: errorMessageOf(listError),
        });
        setHasEnrolledSocialMfaFactor(false);
        return;
      }
      if (allowedMethods.length === 0) {
        setHasEnrolledSocialMfaFactor(false);
        return;
      }
      // Factors found: open WalletRecovery (loader covers the OS MFA sheet).
      setHasEnrolledSocialMfaFactor(true);
      setFallbackMethods(allowedMethods);
      setWalletRecoveryStep('loading');
      setIsListingSocialMfaFactors(false);

      const highestMethod = allowedMethods[0];
      await exchangeSocialTokenForMfa();
      const verified = await verifyForSocialLogin({
        reason: socialMfaReason,
        method: highestMethod,
      });
      mfaVerificationAccessTokenRef.current =
        verified.token?.accessToken ?? null;
      Logger.log('OAuthRehydration: locked social MFA', {
        status: 'verified',
        method: highestMethod,
      });
      lastVerifiedMfaMethodRef.current = highestMethod;
      await continueAfterVerified();
    } catch (mfaError) {
      const code = getMfaErrorCode(mfaError);
      // OS passkey cancel before any kit screen, or back from kit retry:
      // show the full-page methods list.
      if (code === 'flow_cancelled') {
        Logger.log('OAuthRehydration: locked social MFA', {
          status: 'fallback_verify',
          code,
          message: errorMessageOf(mfaError),
        });
        if (allowedMethods.length === 0) {
          setHasEnrolledSocialMfaFactor(false);
          return;
        }
        setHasEnrolledSocialMfaFactor(true);
        setFallbackMethods(allowedMethods);
        setWalletRecoveryStep('verify');
        return;
      }
      Logger.log('OAuthRehydration: locked social MFA', {
        status: 'failed',
        code,
        message: errorMessageOf(mfaError),
      });
    } finally {
      mfaVerifyInFlightRef.current = false;
      setIsListingSocialMfaFactors(false);
      // A concurrent continueAfterVerified returns early while the first run is
      // still recovering. Do not demote the loader until that run finishes (or
      // until unlocked navigation takes over).
      setWalletRecoveryStep((step) =>
        step === 'loading' &&
        !mfaRecoveryUnlockedRef.current &&
        !continueAfterVerifiedInFlightRef.current
          ? 'password'
          : step,
      );
    }
  }, [
    canAttemptSocialMfaVerify,
    isEmailOtpAllowed,
    socialMfaReason,
    listActiveSocialLoginMethods,
    verifyForSocialLogin,
    continueAfterVerified,
    setError,
  ]);

  /** Verifies one factor picked on the full-page verify screen. */
  const handleRecoveryMethodSelect = useCallback(
    async (method: WalletRecoveryMethod) => {
      // Email OTP only for Telegram, never Google/Apple sign-in email.
      if (method === 'email' && !isEmailOtpAllowed) {
        return;
      }

      if (method === 'password') {
        setVerifyError(null);
        setPasswordFromVerify(true);
        // Picker password is existing unlock, not the post-MFA biometric path.
        postMfaAuthPreferenceRef.current = null;
        setWalletRecoveryStep('password');
        return;
      }

      const mfaMethod: MfaMethod = method === 'email' ? 'email_otp' : method;
      setVerifyBusy(true);
      setVerifyError(null);
      setError(null);
      try {
        try {
          await exchangeSocialTokenForMfa();
          const verified = await verifyForSocialLogin({
            reason: socialMfaReason,
            method: mfaMethod,
          });
          mfaVerificationAccessTokenRef.current =
            verified.token?.accessToken ?? null;
          Logger.log('OAuthRehydration: locked social MFA', {
            status: 'verified',
            method: mfaMethod,
          });
          lastVerifiedMfaMethodRef.current = mfaMethod;
        } catch (mfaError) {
          const code = getMfaErrorCode(mfaError);
          Logger.log('OAuthRehydration: locked social MFA factor', {
            status: 'failed',
            method: mfaMethod,
            code,
          });
          if (code !== 'flow_cancelled') {
            setVerifyError(strings('wallet_recovery_mfa.method_failed'));
          }
          // Stay on full-screen verify for cancel and verify failures.
          return;
        }

        // Post-verify recovery failures are not MFA method failures:
        // continueAfterVerified shows them on the password step.
        await continueAfterVerified();
      } finally {
        setVerifyBusy(false);
      }
    },
    [
      isEmailOtpAllowed,
      socialMfaReason,
      verifyForSocialLogin,
      continueAfterVerified,
      setError,
    ],
  );

  const onRecoveryMethodSelect = useCallback(
    (method: WalletRecoveryMethod) => {
      handleRecoveryMethodSelect(method).catch(() => undefined);
    },
    [handleRecoveryMethodSelect],
  );

  // Wait for the social auth connection before social MFA, because OAuth can
  // land here before the social state is written.
  useEffect(() => {
    if (
      !canAttemptSocialMfaVerify ||
      !isSocialAuthConnection ||
      hasOfferedSocialMfa.current
    ) {
      return;
    }
    hasOfferedSocialMfa.current = true;
    void offerSocialMfaVerify();
  }, [canAttemptSocialMfaVerify, isSocialAuthConnection, offerSocialMfaVerify]);

  // Safety: give up waiting for the social state, so a late connection cannot
  // start MFA after we have already settled on legacy unlock.
  useEffect(() => {
    if (!canAttemptSocialMfaVerify || isSocialAuthConnection) {
      return;
    }
    const timer = setTimeout(() => {
      Logger.log(
        'OAuthRehydration: locked MFA gate timed out waiting for social auth',
      );
      hasOfferedSocialMfa.current = true;
      setHasEnrolledSocialMfaFactor(false);
      setIsListingSocialMfaFactors(false);
    }, SOCIAL_AUTH_CONNECTION_WAIT_MS);
    return () => clearTimeout(timer);
  }, [canAttemptSocialMfaVerify, isSocialAuthConnection]);

  return {
    walletRecoveryStep,
    setWalletRecoveryStep,
    canOfferSocialMfaVerify,
    isListingSocialMfaFactors,
    isEmailOtpAllowed,
    fallbackMethods,
    verifyBusy,
    verifyError,
    passwordFromVerify,
    onRecoveryMethodSelect,
    postMfaAuthPreferenceRef,
    mfaVerifyInFlightRef,
    continueAfterVerifiedInFlightRef,
  };
}
