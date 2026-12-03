import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getMfaErrorCode } from '@metamask/profile-sync-controller/sdk';
import { strings } from '../../../../locales/i18n';
import Authentication from '../../../core/Authentication';
import type { AuthData } from '../../../core/Authentication/Authentication';
import type useAuthentication from '../../../core/Authentication/hooks/useAuthentication';
import Engine from '../../../core/Engine';
import { getSocialIdentifierIssuer } from '../../../core/Engine/controllers/mfa-recovery-controller/auth/social-issuers';
import { getMfaRecoveryService } from '../../../core/MfaRecovery/engineBindings';
import AUTHENTICATION_TYPE from '../../../constants/userProperties';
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
import { runLockedRecoveryAfterMfa } from './lockedRecoveryAfterMfa';

/** Screens of the locked social wallet recovery. `password` is also the legacy unlock. */
export type WalletRecoveryStep = 'loading' | 'verify' | 'password';

/** How long to wait for the social auth connection before giving up on locked MFA. */
const SOCIAL_AUTH_CONNECTION_WAIT_MS = 10_000;

type RecoveryAuthActions = Pick<
  ReturnType<typeof useAuthentication>,
  | 'rehydrateRecoveredWallet'
  | 'componentAuthenticationType'
  | 'requestBiometricsAccessControlForIOS'
>;

export interface UseLockedSocialRecoveryParams extends RecoveryAuthActions {
  /** Whether the MFA feature flags allow the locked social MFA check. */
  canAttemptSocialMfaVerify: boolean;
  /** Seedless auth connection of the social account, or an empty string. */
  authConnection: string;
  setError: (message: string | null) => void;
  setPassword: (password: string) => void;
}

const errorMessageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/**
 * Pairs the social identifier with the auth server before locked MFA verify.
 * Failure is non-fatal: verify can still proceed.
 */
const exchangeSocialTokenForLockedMfa = async () => {
  try {
    await Engine.context.AuthenticationController.exchangeSocialAccessToken();
  } catch (exchangeError) {
    Logger.log('OAuthRehydration: social login exchange failed', {
      message: errorMessageOf(exchangeError),
    });
  }
};

/**
 * Owns the locked social wallet recovery: lists the enrolled MFA factors, runs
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
export function useLockedSocialRecovery({
  canAttemptSocialMfaVerify,
  authConnection,
  rehydrateRecoveredWallet,
  componentAuthenticationType,
  requestBiometricsAccessControlForIOS,
  setError,
  setPassword,
}: UseLockedSocialRecoveryParams) {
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
  const lockedVerifyInFlightRef = useRef(false);
  /** Locked recovery unlocked the vault; keep the loader instead of the password step. */
  const lockedRecoveryUnlockedRef = useRef(false);
  /** Verification token from the last locked social MFA verify; the recovery's approval bearer. */
  const lockedVerificationAccessTokenRef = useRef<string | null>(null);
  const hasOfferedLockedSocialMfa = useRef(false);

  const lockedMfaReason = useMemo(
    (): MfaReason => ({
      operation: 'settings.social_mfa_verify',
      presentation: 'modal',
      verifyDescription: strings('wallet_recovery_mfa.verify_description'),
    }),
    [],
  );

  /**
   * After MFA verified: prompt device biometrics, then try the locked recovery.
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
    try {
      const authPreference = await promptPostMfaDeviceBiometrics(
        {
          componentAuthenticationType,
          requestBiometricsAccessControlForIOS,
        },
        lastVerifiedMfaMethodRef.current === 'passkey',
      );
      postMfaAuthPreferenceRef.current = authPreference;

      // Locked recovery: recover the vault with the cached social session and
      // a generated password kept in the biometric keychain. Any failure falls
      // through to the password step below.
      const outcome = await runLockedRecoveryAfterMfa(
        {
          recoverLockedVault: async (params) => {
            try {
              return await getMfaRecoveryService().recoverLockedVault(params);
            } catch (error) {
              // Report Shape A even if the user never proceeds with password
              // fallback after locked recovery fails.
              reportIncident1745Shape1IfNeeded(error, 'recoverLockedVault');
              throw error;
            }
          },
          storePassword: async (generatedPassword) => {
            await Authentication.storePassword(
              generatedPassword,
              // oxlint-disable-next-line typescript/no-deprecated -- stored legacy auth type, still read from keychain
              AUTHENTICATION_TYPE.BIOMETRIC,
            );
          },
          resetPassword: async () => {
            await Authentication.resetPassword();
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
          verificationAccessToken: lockedVerificationAccessTokenRef.current,
        },
      );
      // 'failed' keeps the chosen biometric preference for the password unlock
      // below; the keychain entry was already cleared by the helper.
      if (outcome === 'unlocked') {
        lockedRecoveryUnlockedRef.current = true;
        return;
      }
    } finally {
      continueAfterVerifiedInFlightRef.current = false;
    }

    // Existing MetaMask password unlock.
    // Ideal Figma end state is Wallet; password is still required to unlock today.
    setWalletRecoveryStep('password');
  }, [
    componentAuthenticationType,
    requestBiometricsAccessControlForIOS,
    rehydrateRecoveredWallet,
    setError,
    setPassword,
  ]);

  /**
   * Pre-password locked social MFA via `useMfa`.
   * Lists enrolled factors once, verifies the highest allowed one, and on
   * cancel opens the full-screen methods list.
   */
  const offerLockedSocialMfaVerify = useCallback(async () => {
    if (!canAttemptSocialMfaVerify) {
      setIsListingSocialMfaFactors(false);
      setHasEnrolledSocialMfaFactor(false);
      return;
    }

    setIsListingSocialMfaFactors(true);
    setError(null);
    setVerifyError(null);
    setPasswordFromVerify(false);
    lockedVerifyInFlightRef.current = true;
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
      await exchangeSocialTokenForLockedMfa();
      const verified = await verifyForSocialLogin({
        reason: lockedMfaReason,
        method: highestMethod,
      });
      lockedVerificationAccessTokenRef.current =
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
      lockedVerifyInFlightRef.current = false;
      setIsListingSocialMfaFactors(false);
      setWalletRecoveryStep((step) =>
        step === 'loading' && !lockedRecoveryUnlockedRef.current
          ? 'password'
          : step,
      );
    }
  }, [
    canAttemptSocialMfaVerify,
    isEmailOtpAllowed,
    lockedMfaReason,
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
        await exchangeSocialTokenForLockedMfa();
        const verified = await verifyForSocialLogin({
          reason: lockedMfaReason,
          method: mfaMethod,
        });
        lockedVerificationAccessTokenRef.current =
          verified.token?.accessToken ?? null;
        Logger.log('OAuthRehydration: locked social MFA', {
          status: 'verified',
          method: mfaMethod,
        });
        lastVerifiedMfaMethodRef.current = mfaMethod;
        await continueAfterVerified();
      } catch (mfaError) {
        const code = getMfaErrorCode(mfaError);
        Logger.log('OAuthRehydration: locked social MFA factor', {
          status: 'failed',
          method: mfaMethod,
          code,
        });
        if (code === 'flow_cancelled') {
          // Stay on full-screen verify; no error line.
          return;
        }
        setVerifyError(strings('wallet_recovery_mfa.method_failed'));
      } finally {
        setVerifyBusy(false);
      }
    },
    [
      isEmailOtpAllowed,
      lockedMfaReason,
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

  // Wait for the social auth connection before locked MFA, because OAuth can
  // land here before the social state is written.
  useEffect(() => {
    if (
      !canAttemptSocialMfaVerify ||
      !isSocialAuthConnection ||
      hasOfferedLockedSocialMfa.current
    ) {
      return;
    }
    hasOfferedLockedSocialMfa.current = true;
    void offerLockedSocialMfaVerify();
  }, [
    canAttemptSocialMfaVerify,
    isSocialAuthConnection,
    offerLockedSocialMfaVerify,
  ]);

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
      hasOfferedLockedSocialMfa.current = true;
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
    lockedVerifyInFlightRef,
    continueAfterVerifiedInFlightRef,
  };
}
