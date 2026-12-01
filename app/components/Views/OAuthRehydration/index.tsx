import React, {
  useEffect,
  useState,
  useMemo,
  useCallback,
  useContext,
  useRef,
} from 'react';
import { Alert, BackHandler, TouchableOpacity } from 'react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { colors as importedColors } from '../../../styles/common';
import { strings } from '../../../../locales/i18n';
import {
  OnboardingActionTypes,
  saveOnboardingEvent as saveEvent,
} from '../../../actions/onboarding';
import { connect, useSelector } from 'react-redux';
import { Dispatch } from 'redux';
import Routes from '../../../constants/navigation/Routes';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import ErrorBoundary from '../ErrorBoundary';
import { MetaMetricsEvents } from '../../../core/Analytics/MetaMetrics.events';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { LoginViewSelectors } from '../Login/LoginView.testIds';
import { downloadStateLogs } from '../../../util/logs';
import {
  trace,
  TraceName,
  TraceOperation,
  TraceContext,
  endTrace,
  getTraceContext,
} from '../../../util/trace';
import { captureException } from '@sentry/react-native';
import { captureExceptionForced } from '../../../util/sentry/utils';
import Logger from '../../../util/Logger';
import trackErrorAsAnalytics from '../../../util/metrics/TrackError/trackErrorAsAnalytics';
import {
  PASSCODE_NOT_SET_ERROR,
  WRONG_PASSWORD_ERROR,
  WRONG_PASSWORD_ERROR_ANDROID,
  WRONG_PASSWORD_ERROR_ANDROID_2,
  // eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
} from '../Login/constants';
import {
  isAndroidKeychainBiometricLockout,
  isBiometricUnlockCancelledByUser,
} from '../../../core/Authentication/utils';
import {
  SeedlessOnboardingControllerErrorMessage,
  RecoveryError as SeedlessOnboardingControllerRecoveryError,
} from '@metamask/seedless-onboarding-controller';
import {
  SeedlessOnboardingControllerError,
  SeedlessOnboardingControllerErrorType,
} from '../../../core/Engine/controllers/seedless-onboarding-controller/error';
import {
  cancelUnlockTraces,
  startUnlockTraces,
  type UnlockTraceTokens,
} from '../../../core/Performance/unlockTraces';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { getLoginAppStartType } from '../Login/loginPerformanceTags';
import { useNetInfo } from '@react-native-community/netinfo';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { SuccessErrorSheetParams } from '../SuccessErrorSheet/interface';
import { usePromptSeedlessRelogin } from '../../hooks/SeedlessHooks';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../core/NavigationService/types';
import ReduxService from '../../../core/redux';
import OAuthService from '../../../core/OAuthService/OAuthService';
import trackOnboarding from '../../../util/metrics/TrackOnboarding/trackOnboarding';
import { useOnboardingLoadingStallTracker } from '../../../util/onboarding/hooks/useOnboardingLoadingStallTracker';
import { ONBOARDING_LOADING_STALL_SCREEN } from '../../../util/onboarding/onboardingLoadingStallTracking';
import {
  IMetaMetricsEvent,
  ITrackingEvent,
} from '../../../core/Analytics/MetaMetrics.types';
import { AnalyticsEventBuilder } from '../../../util/analytics/AnalyticsEventBuilder';
import { useAnalytics } from '../../hooks/useAnalytics/useAnalytics';
import { OnboardingScreenIds } from '../../../hooks/performance/onboardingPerformanceIds';
import { useNavigationPerformance } from '../../../hooks/performance/useNavigationPerformance';
import { useScreenPerformance } from '../../../hooks/performance/useScreenPerformance';
import {
  Box,
  BoxFlexDirection,
  Button,
  ButtonSize,
  ButtonVariant,
  TextField,
} from '@metamask/design-system-react-native';
import HelpText, {
  HelpTextSeverity,
} from '../../../component-library/components/Form/HelpText';
import useAuthentication from '../../../core/Authentication/hooks/useAuthentication';
import Engine from '../../../core/Engine';
import { containsErrorMessage } from '../../../util/errorHandling';
import { ensureError } from '../../../util/errorUtils';
import AUTHENTICATION_TYPE from '../../../constants/userProperties';
import type { AuthData } from '../../../core/Authentication/Authentication';
import { selectOnboardingAccountType } from '../../../selectors/onboarding';
import { selectMfaRecoveryEnabled } from '../../../selectors/featureFlagController/mfaRecovery';
import { selectMfaUiKitEnabled } from '../../../selectors/featureFlagController/mfaUiKit';
import { selectSeedlessOnboardingAuthConnection } from '../../../selectors/seedlessOnboardingController';
import { selectAnalyticsId } from '../../../selectors/analyticsController';
import { ThemeContext } from '../../../util/theme';
import Device from '../../../util/device';
import OnboardingLoginCanvas from '../../UI/OnboardingAnimation/OnboardingLoginCanvas';
import { getMfaErrorCode } from '@metamask/profile-sync-controller/sdk';
import { useMfa } from '../../../util/identity/mfa';
import type {
  MfaMethod,
  MfaReason,
} from '../../../util/identity/mfa/engine/types';
import type { OAuthRehydrationRouteParams } from './OAuthRehydration.types';
import {
  WalletRecoveryLoading,
  WalletRecoveryPassword,
  WalletRecoveryVerify,
} from './WalletRecovery';
import type { WalletRecoveryMethod } from './WalletRecovery/WalletRecoveryVerify';
import { promptPostMfaDeviceBiometrics } from './promptPostMfaDeviceBiometrics';
import { runLockedRecoveryAfterMfa } from './lockedRecoveryAfterMfa';
import Authentication from '../../../core/Authentication';
import { getMfaRecoveryService } from '../../../core/MfaRecovery/engineBindings';

/**
 * Best-effort social identifier pairing before locked MFA verify.
 * Failure is non-fatal — verify can still proceed.
 */
const exchangeSocialTokenForLockedMfa = async () => {
  try {
    await Engine.context.AuthenticationController.exchangeSocialAccessToken();
  } catch (exchangeError) {
    Logger.log('OAuthRehydration: social login exchange failed', {
      message:
        exchangeError instanceof Error
          ? exchangeError.message
          : String(exchangeError),
    });
  }
};

type WalletRecoveryStep = 'loading' | 'verify' | 'password'; // existing password — only from custom picker (or no-MFA fallback)

interface OAuthRehydrationProps {
  saveOnboardingEvent: (...eventArgs: [ITrackingEvent]) => void;
}

const OAuthRehydration: React.FC<OAuthRehydrationProps> = ({
  saveOnboardingEvent,
}) => {
  const { isEnabled: isMetricsEnabled } = useAnalytics();
  const accountType = useSelector(selectOnboardingAccountType) ?? 'social';
  const isMfaUiKitEnabled = useSelector(selectMfaUiKitEnabled);
  const isMfaRecoveryEnabled = useSelector(selectMfaRecoveryEnabled);
  const route =
    useRoute<RouteProp<{ params: OAuthRehydrationRouteParams }, 'params'>>();
  const isSeedlessPasswordOutdated = route?.params?.isSeedlessPasswordOutdated;
  const isComingFromOauthOnboarding = route?.params?.oauthLoginSuccess;
  // WalletRecovery MFA is only for true social-login rehydration
  // (`oauthLoginSuccess` from onboarding). App lock / password-outdated /
  // Login→REHYDRATE handoffs omit that flag and must keep legacy unlock.
  // While the locked list runs, show the WalletRecovery loader (not legacy)
  // so we do not flash fox unlock before MFA.
  const canAttemptSocialMfaVerify =
    Boolean(isComingFromOauthOnboarding) &&
    isMfaUiKitEnabled &&
    isMfaRecoveryEnabled;
  const [hasEnrolledSocialMfaFactor, setHasEnrolledSocialMfaFactor] =
    useState(false);
  const [isListingSocialMfaFactors, setIsListingSocialMfaFactors] = useState(
    () => canAttemptSocialMfaVerify,
  );
  const canOfferSocialMfaVerify =
    canAttemptSocialMfaVerify && hasEnrolledSocialMfaFactor;
  const authConnection =
    useSelector(selectSeedlessOnboardingAuthConnection) ?? '';
  const analyticsId = useSelector(selectAnalyticsId);
  const tw = useTailwind();
  const { colors, themeAppearance } = useContext(ThemeContext);
  const canvasColor =
    themeAppearance === 'dark'
      ? colors.background.default
      : importedColors.gettingStartedPageBackgroundColorLightMode;
  const [startFoxAnimation, setStartFoxAnimation] = useState<
    undefined | 'Start'
  >(undefined);

  const [password, setPassword] = useState('');
  const [errorToThrow, setErrorToThrow] = useState<Error | null>(null);
  const [rehydrationFailedAttempts, setRehydrationFailedAttempts] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(
    isSeedlessPasswordOutdated
      ? strings('login.seedless_password_outdated')
      : null,
  );
  const [disabledInput, setDisabledInput] = useState(false);

  const { isDeletingInProgress, promptSeedlessRelogin } =
    usePromptSeedlessRelogin();
  const netInfo = useNetInfo();
  const isMountedRef = useRef(true);

  const finalLoading = useMemo(
    () => loading || isDeletingInProgress,
    [loading, isDeletingInProgress],
  );

  useOnboardingLoadingStallTracker({
    isLoading: finalLoading,
    screen: ONBOARDING_LOADING_STALL_SCREEN.REHYDRATION,
    properties: {
      account_type: accountType,
    },
    saveOnboardingEvent,
  });

  const navigation = useNavigation<AppNavigationProp>();

  useNavigationPerformance({
    destinationScreenId: OnboardingScreenIds.SOCIAL_REHYDRATE,
    destinationReady: true,
  });

  // TTC only — do not pass finalLoading as isLoading. That flag is password
  // submit / delete-in-progress, not an initial data-fetch cycle, and would
  // emit misleading OnboardingScreenDataFetch success/unmount spans.
  useScreenPerformance({
    screenId: OnboardingScreenIds.SOCIAL_REHYDRATE,
    contentReady: true,
    isEmpty: false,
  });

  const passwordLoginAttemptTraceCtxRef = useRef<TraceContext | null>(null);

  const {
    unlockWallet,
    getAuthType,
    componentAuthenticationType,
    requestBiometricsAccessControlForIOS,
    updateAuthPreference,
  } = useAuthentication();

  /**
   * After a successful password unlock, offer device auth / biometrics for keychain storage.
   */
  const upgradeKeychainAuthAfterSuccessfulUnlock = useCallback(
    async (unlockPassword: string) => {
      try {
        const upgradeAuthType = await requestBiometricsAccessControlForIOS(
          AUTHENTICATION_TYPE.DEVICE_AUTHENTICATION,
        );
        if (upgradeAuthType !== AUTHENTICATION_TYPE.PASSWORD) {
          await updateAuthPreference({
            authType: upgradeAuthType,
            password: unlockPassword,
            fallbackToPassword: true,
          });
        }
      } catch (postUnlockAuthErr) {
        Logger.error(
          ensureError(
            postUnlockAuthErr,
            'Post-unlock auth preference update failed',
          ),
          'OAuthRehydration: post-unlock biometric preference',
        );
      }
    },
    [requestBiometricsAccessControlForIOS, updateAuthPreference],
  );

  const track = useCallback(
    (
      event: IMetaMetricsEvent,
      properties: Record<string, string | boolean | number>,
    ) => {
      trackOnboarding(
        AnalyticsEventBuilder.createEventBuilder(event)
          .addProperties(properties)
          .build(),
        saveOnboardingEvent,
      );
    },
    [saveOnboardingEvent],
  );

  const [biometryChoice, setBiometryChoice] = useState(true);

  const promptBiometricFailedAlert = useCallback(async () => {
    let authData: AuthData;
    try {
      authData = await getAuthType();
    } catch (err) {
      throw ensureError(err, 'Get auth type failed');
    }
    if (
      authData.currentAuthType === AUTHENTICATION_TYPE.PASSWORD &&
      authData.availableBiometryType
    ) {
      Alert.alert(
        strings('login.biometric_authentication_cancelled_title'),
        strings('login.biometric_authentication_cancelled_description'),
        [
          {
            text: strings('login.biometric_authentication_cancelled_button'),
          },
        ],
      );
    }
  }, [getAuthType]);

  const tooManyAttemptsError = useCallback(
    async (initialRemainingTime: number) => {
      const lockEnd = Date.now() + initialRemainingTime * 1000;

      setDisabledInput(true);
      while (Date.now() < lockEnd) {
        const remainingTime = Math.floor((lockEnd - Date.now()) / 1000);
        if (remainingTime <= 0) {
          break;
        }

        if (!isMountedRef.current) {
          setError(null);
          setDisabledInput(false);
          return;
        }

        const remainingHours = Math.floor(remainingTime / 3600);
        const remainingMinutes = Math.floor((remainingTime % 3600) / 60);
        const remainingSeconds = remainingTime % 60;
        const displayRemainingTime = `${remainingHours}:${remainingMinutes
          .toString()
          .padStart(2, '0')}:${remainingSeconds.toString().padStart(2, '0')}`;

        setError(
          strings('login.too_many_attempts', {
            remainingTime: displayRemainingTime,
          }),
        );
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
      if (isMountedRef.current) {
        setError(null);
        setDisabledInput(false);
      }
    },
    [],
  );

  const handleSeedlessOnboardingControllerError = useCallback(
    (
      seedlessError:
        | Error
        | SeedlessOnboardingControllerRecoveryError
        | SeedlessOnboardingControllerError,
    ) => {
      setLoading(false);

      if (!netInfo.isConnected || !netInfo.isInternetReachable) {
        const params: SuccessErrorSheetParams = {
          title: strings(`error_sheet.no_internet_connection_title`),
          description: strings(
            `error_sheet.no_internet_connection_description`,
          ),
          descriptionAlign: 'left',
          primaryButtonLabel: strings(
            `error_sheet.no_internet_connection_button`,
          ),
          closeOnPrimaryButtonPress: true,
          type: 'error',
        };
        navigation.navigate(Routes.MODAL.ROOT_MODAL_FLOW, {
          screen: Routes.SHEET.SUCCESS_ERROR_SHEET,
          params,
        });
        return;
      }

      // Prefer message match — unlockWallet may wrap the controller error.
      if (
        containsErrorMessage(
          seedlessError,
          SeedlessOnboardingControllerErrorMessage.IncorrectPassword,
        )
      ) {
        if (isComingFromOauthOnboarding) {
          track(MetaMetricsEvents.REHYDRATION_PASSWORD_FAILED, {
            account_type: accountType,
            failed_attempts: rehydrationFailedAttempts,
            error_type: 'incorrect_password',
          });
        }
        setError(strings('login.invalid_password'));
        return;
      }

      if (seedlessError instanceof SeedlessOnboardingControllerRecoveryError) {
        if (
          seedlessError.message ===
          SeedlessOnboardingControllerErrorMessage.TooManyLoginAttempts
        ) {
          // Synchronize rehydrationFailedAttempts with numberOfAttempts from the error data
          if (seedlessError.data?.numberOfAttempts !== undefined) {
            setRehydrationFailedAttempts(seedlessError.data.numberOfAttempts);
          }
          if (isComingFromOauthOnboarding) {
            track(MetaMetricsEvents.REHYDRATION_PASSWORD_FAILED, {
              account_type: accountType,
              failed_attempts:
                seedlessError.data?.numberOfAttempts ??
                rehydrationFailedAttempts,
              error_type: 'incorrect_password',
            });
          }
          if (typeof seedlessError.data?.remainingTime === 'number') {
            tooManyAttemptsError(seedlessError.data?.remainingTime).catch(
              () => null,
            );
          }
          return;
        }
      } else if (seedlessError instanceof SeedlessOnboardingControllerError) {
        if (
          seedlessError.code ===
          SeedlessOnboardingControllerErrorType.PasswordRecentlyUpdated
        ) {
          if (isComingFromOauthOnboarding) {
            track(MetaMetricsEvents.REHYDRATION_PASSWORD_FAILED, {
              account_type: accountType,
              failed_attempts: rehydrationFailedAttempts,
              error_type: 'unknown_error',
            });
          }
          setError(strings('login.seedless_password_outdated'));
          return;
        }
      } else if (!isComingFromOauthOnboarding) {
        // new password relogin failed
        // for non oauth login (rehydration) failure, prompt user to reset and rehydrate.
        // Force-report so opted-out users still appear in Sentry.
        // Authentication.ts owns confirmed incident_1745 Shape 1 tagging.
        captureExceptionForced(seedlessError, {
          view: 'Re-login',
          context: 'seedless flow unlock wallet failed',
          profile_id: analyticsId ?? 'unknown',
        }).catch(() => undefined);
        Logger.error(seedlessError, 'Error in Unlock Screen');
        promptSeedlessRelogin();
        return;
      }

      const errMessage = seedlessError.message.replace(
        'SeedlessOnboardingController - ',
        '',
      );
      setError(errMessage);

      if (isComingFromOauthOnboarding) {
        track(MetaMetricsEvents.REHYDRATION_PASSWORD_FAILED, {
          account_type: accountType,
          failed_attempts: rehydrationFailedAttempts,
          error_type: 'unknown_error',
        });

        if (isMetricsEnabled()) {
          captureException(seedlessError, {
            tags: {
              view: 'Login',
              context: 'OAuth rehydration failed - user consented to analytics',
            },
          });
        } else {
          setErrorToThrow(
            new Error(`OAuth rehydration failed: ${seedlessError.message}`),
          );
        }
      }
    },
    [
      rehydrationFailedAttempts,
      setRehydrationFailedAttempts,
      track,
      tooManyAttemptsError,
      isMetricsEnabled,
      netInfo,
      navigation,
      setErrorToThrow,
      promptSeedlessRelogin,
      isComingFromOauthOnboarding,
      accountType,
      analyticsId,
    ],
  );

  const handlePasswordError = useCallback((loginErrorMessage: string) => {
    setLoading(false);
    setError(strings('login.invalid_password'));
    void trackErrorAsAnalytics('Login: Invalid Password', loginErrorMessage);
  }, []);

  // Handles login/unlock errors from onRehydrateLogin and newGlobalPasswordLogin.
  // Call chain: onRehydrateLogin/newGlobalPasswordLogin → unlockWallet() →
  // Authentication wraps rethrown errors via ensureError, so loginError is always
  // an Error instance. We still guard against an empty .message with .trim() fallback.
  const handleLoginError = useCallback(
    async (loginError: Error) => {
      const loginErrorMessage =
        loginError.message?.trim() ||
        loginError.name?.trim() ||
        String(loginError);

      // perf_fix: trace-registry-v1 — fetch parent from trace registry instead of route params
      const journeyCtx = getTraceContext({
        name: TraceName.OnboardingJourneyOverall,
      });
      if (journeyCtx) {
        trace({
          name: TraceName.OnboardingPasswordLoginError,
          op: TraceOperation.OnboardingError,
          tags: { errorMessage: loginErrorMessage },
          parentContext: passwordLoginAttemptTraceCtxRef.current ?? journeyCtx,
        });
        endTrace({ name: TraceName.OnboardingPasswordLoginError });
      }

      const isWrongPasswordError =
        containsErrorMessage(
          loginError,
          SeedlessOnboardingControllerErrorMessage.IncorrectPassword,
        ) ||
        containsErrorMessage(loginError, WRONG_PASSWORD_ERROR) ||
        containsErrorMessage(loginError, WRONG_PASSWORD_ERROR_ANDROID) ||
        containsErrorMessage(loginError, WRONG_PASSWORD_ERROR_ANDROID_2);

      if (isWrongPasswordError) {
        if (isComingFromOauthOnboarding) {
          track(MetaMetricsEvents.REHYDRATION_PASSWORD_FAILED, {
            account_type: accountType,
            failed_attempts: rehydrationFailedAttempts,
            error_type: 'incorrect_password',
          });
        }
        handlePasswordError(loginErrorMessage);
        return;
      }

      if (loginErrorMessage.includes('SeedlessOnboardingController')) {
        handleSeedlessOnboardingControllerError(loginError);
        return;
      }

      const isBiometricCancellation =
        isBiometricUnlockCancelledByUser(loginError);

      if (isBiometricCancellation) {
        setBiometryChoice(false);
        setLoading(false);
        return;
      }

      if (isAndroidKeychainBiometricLockout(loginError)) {
        setError(strings('login.biometric_too_many_attempts'));
        setLoading(false);
        return;
      }

      const isPasscodeNotSet = loginErrorMessage === PASSCODE_NOT_SET_ERROR;

      if (isPasscodeNotSet) {
        Alert.alert(
          strings('login.security_alert_title'),
          strings('login.security_alert_desc'),
        );
      } else {
        setError(loginErrorMessage);
      }

      if (isComingFromOauthOnboarding) {
        track(MetaMetricsEvents.REHYDRATION_PASSWORD_FAILED, {
          account_type: accountType,
          failed_attempts: rehydrationFailedAttempts,
          error_type: isPasscodeNotSet ? 'passcode_not_set' : 'unknown_error',
        });
      }

      setLoading(false);
      Logger.error(loginError, 'Failed to rehydrate');
    },
    [
      rehydrationFailedAttempts,
      track,
      handleSeedlessOnboardingControllerError,
      handlePasswordError,
      setBiometryChoice,
      isComingFromOauthOnboarding,
      accountType,
    ],
  );

  // Loader → custom verify (enrolled methods) → password.
  const [walletRecoveryStep, setWalletRecoveryStep] =
    useState<WalletRecoveryStep>(
      canOfferSocialMfaVerify ? 'loading' : 'password',
    );
  /** Active MFA factors from `refreshSocialLoginCredentials`. */
  const [fallbackMethods, setFallbackMethods] = useState<MfaMethod[]>([]);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  /** Password opened from verify → back returns to the picker. */
  const [passwordFromVerify, setPasswordFromVerify] = useState(false);
  /**
   * Auth preference chosen right after MFA (device biometrics prompt).
   * Reused when unlocking the vault so we do not prompt twice.
   */
  const postMfaAuthPreferenceRef = useRef<AuthData | null>(null);
  /**
   * Last MFA factor that just succeeded. Passkey already showed an OS biometric
   * sheet — do not prompt again in continueAfterVerified.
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
  const { listActiveSocialLoginMethods, verifyForSocialLogin } = useMfa();

  const lockedMfaReason = useMemo(
    (): MfaReason => ({
      operation: 'settings.social_mfa_verify',
      presentation: 'modal',
      verifyDescription: strings('wallet_recovery_mfa.verify_description'),
    }),
    [],
  );

  /**
   * After MFA verified: prompt device biometrics, then existing password
   * unlock. A rejected prompt keeps password-only auth for that unlock.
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
          recoverLockedVault: async (params) =>
            getMfaRecoveryService().recoverLockedVault(params),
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
            await unlockWallet({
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
    unlockWallet,
  ]);

  /**
   * Pre-password locked social MFA via `useMfa`.
   * Lists enrolled factors once, verifies the highest allowed one, and on
   * cancel opens the full-screen methods list. Email OTP is only allowed for
   * Telegram (sign-in email is never a Google/Apple recovery factor).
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
        // Google/Apple sign-in email is the first factor, so it is not a
        // recovery factor. Telegram's inbox is separate, so email stays.
        allowedMethods =
          authConnection === 'telegram'
            ? methods
            : methods.filter((method) => method !== 'email_otp');
      } catch (listError) {
        Logger.log('OAuthRehydration: locked MFA list failed', {
          code: getMfaErrorCode(listError),
          message:
            listError instanceof Error ? listError.message : String(listError),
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
      // OS passkey cancel before any kit screen (`!presented`) or back from
      // kit retry → full-page methods list.
      if (code === 'flow_cancelled') {
        Logger.log('OAuthRehydration: locked social MFA', {
          status: 'fallback_verify',
          code,
          message:
            mfaError instanceof Error ? mfaError.message : String(mfaError),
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
        message:
          mfaError instanceof Error ? mfaError.message : String(mfaError),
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
    authConnection,
    lockedMfaReason,
    listActiveSocialLoginMethods,
    verifyForSocialLogin,
    continueAfterVerified,
  ]);

  const handleRecoveryMethodSelect = useCallback(
    async (method: WalletRecoveryMethod) => {
      // Email OTP only for Telegram — never Google/Apple sign-in email.
      if (method === 'email' && authConnection !== 'telegram') {
        return;
      }

      if (method === 'password') {
        setVerifyError(null);
        setPasswordFromVerify(true);
        // Picker password is existing unlock — not the post-MFA biometric path.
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
      authConnection,
      lockedMfaReason,
      verifyForSocialLogin,
      continueAfterVerified,
    ],
  );

  const onRehydrateLogin = useCallback(async () => {
    endTrace({ name: TraceName.LoginUserInteraction });
    track(MetaMetricsEvents.REHYDRATION_PASSWORD_ATTEMPTED, {
      account_type: accountType,
      biometrics: biometryChoice,
    });
    let unlockTraceTokens: UnlockTraceTokens | null = null;

    try {
      if (finalLoading) return;

      unlockTraceTokens = startUnlockTraces({
        appStartType: getLoginAppStartType(),
      });
      setLoading(true);

      // perf_fix: trace-registry-v1 — fetch parent from trace registry instead of route params
      // Nest under Existing Social Login when that phase span is open; else journey.
      const journeyCtx = getTraceContext({
        name: TraceName.OnboardingJourneyOverall,
      });
      if (journeyCtx) {
        passwordLoginAttemptTraceCtxRef.current = trace({
          name: TraceName.OnboardingPasswordLoginAttempt,
          op: TraceOperation.OnboardingUserJourney,
          parentContext:
            getTraceContext({
              name: TraceName.OnboardingExistingSocialLogin,
            }) ?? journeyCtx,
        });
      }
      const passwordLoginAttemptCtx = passwordLoginAttemptTraceCtxRef.current;

      // Prefer auth chosen right after MFA; otherwise password unlock then
      // post-unlock biometric upgrade (picker Password / lock-screen path).
      const postMfaAuth = postMfaAuthPreferenceRef.current;
      const authData: AuthData = postMfaAuth ?? {
        currentAuthType: AUTHENTICATION_TYPE.PASSWORD,
        oauth2Login: true,
      };

      await trace(
        {
          name: TraceName.AuthenticateUser,
          op: TraceOperation.Login,
          parentContext: passwordLoginAttemptCtx ?? undefined,
        },
        async () => {
          await unlockWallet({
            password,
            authPreference: authData,
            onBeforeNavigate: async () => {
              // End unlock/journey spans before any biometric wait so human
              // biometric time is excluded from Password Login Attempt (and
              // parent journey) duration. Still must finish before unlockWallet
              // navigates home: navigation unmounts Onboarding, whose cleanup would
              // otherwise end OnboardingJourneyOverall with success:false.
              if (passwordLoginAttemptTraceCtxRef.current) {
                endTrace({ name: TraceName.OnboardingPasswordLoginAttempt });
                passwordLoginAttemptTraceCtxRef.current = null;
              }
              endTrace({ name: TraceName.OnboardingExistingSocialLogin });
              endTrace({ name: TraceName.OnboardingJourneyOverall });
              if (!postMfaAuth) {
                await upgradeKeychainAuthAfterSuccessfulUnlock(password);
              }
            },
            // Nest OnboardingFetchSrps under Password Login Attempt when present.
            parentContext: passwordLoginAttemptCtx ?? journeyCtx,
          });
        },
      );

      // Best-effort post-unlock UX: show biometric cancelled alert if needed.
      // Failure here must not be treated as a login error — unlock already succeeded.
      try {
        await promptBiometricFailedAlert();
      } catch (alertErr) {
        Logger.log(alertErr, 'Failed to prompt biometric alert after unlock');
      }

      track(MetaMetricsEvents.REHYDRATION_COMPLETED, {
        account_type: accountType,
        biometrics: biometryChoice,
        failed_attempts: rehydrationFailedAttempts,
      });

      setLoading(false);
      setError(null);
    } catch (loginErr) {
      if (unlockTraceTokens) {
        cancelUnlockTraces(unlockTraceTokens);
      }
      await handleLoginError(ensureError(loginErr, 'Rehydrate login failed'));
      if (passwordLoginAttemptTraceCtxRef.current) {
        endTrace({
          name: TraceName.OnboardingPasswordLoginAttempt,
          data: { success: false },
        });
        passwordLoginAttemptTraceCtxRef.current = null;
      }
    }
  }, [
    password,
    biometryChoice,
    finalLoading,
    rehydrationFailedAttempts,
    handleLoginError,
    track,
    promptBiometricFailedAlert,
    unlockWallet,
    upgradeKeychainAuthAfterSuccessfulUnlock,
    accountType,
  ]);

  const newGlobalPasswordLogin = useCallback(async () => {
    let unlockTraceTokens: UnlockTraceTokens | null = null;

    try {
      if (finalLoading) return;

      unlockTraceTokens = startUnlockTraces({
        appStartType: getLoginAppStartType(),
      });
      setLoading(true);

      // Keep biometric preference from post-MFA, but never oauth2Login here —
      // that would rehydrate instead of syncPasswordAndUnlockWallet for
      // seedless-outdated unlock.
      const postMfaAuth = postMfaAuthPreferenceRef.current;
      const authData: AuthData = postMfaAuth
        ? { ...postMfaAuth, oauth2Login: false }
        : {
            currentAuthType: AUTHENTICATION_TYPE.PASSWORD,
            oauth2Login: false,
          };

      await trace(
        {
          name: TraceName.AuthenticateUser,
          op: TraceOperation.Login,
        },
        async () => {
          await unlockWallet({
            password,
            authPreference: authData,
            onBeforeNavigate: async () => {
              // Skip when MFA already prompted for device biometrics — same
              // as onRehydrateLogin — so iOS does not show a second sheet.
              if (!postMfaAuth) {
                await upgradeKeychainAuthAfterSuccessfulUnlock(password);
              }
            },
          });
        },
      );

      // Best-effort post-unlock UX: show biometric cancelled alert if needed.
      // Failure here must not be treated as a login error — unlock already succeeded.
      try {
        await promptBiometricFailedAlert();
      } catch (alertErr) {
        Logger.log(alertErr, 'Failed to prompt biometric alert after unlock');
      }

      setLoading(false);
      setError(null);
    } catch (loginErr) {
      if (unlockTraceTokens) {
        cancelUnlockTraces(unlockTraceTokens);
      }
      await handleLoginError(
        ensureError(loginErr, 'Global password login failed'),
      );
    }
  }, [
    password,
    finalLoading,
    handleLoginError,
    promptBiometricFailedAlert,
    unlockWallet,
    upgradeKeychainAuthAfterSuccessfulUnlock,
  ]);

  // Cleanup for isMountedRef tracking
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const hasTrackedScreenView = useRef(false);
  useEffect(() => {
    if (hasTrackedScreenView.current) return;
    hasTrackedScreenView.current = true;
    trace({
      name: TraceName.LoginUserInteraction,
      op: TraceOperation.Login,
    });
    track(MetaMetricsEvents.LOGIN_SCREEN_VIEWED, {});
  }, [track]);

  // Wait for Seedless social authConnection before locked MFA — OAuth can
  // land here before social state is written ("no social login").
  const hasOfferedLockedSocialMfa = useRef(false);
  const hasSocialAuthConnection =
    authConnection === 'google' ||
    authConnection === 'apple' ||
    authConnection === 'telegram';
  useEffect(() => {
    if (
      !canAttemptSocialMfaVerify ||
      !hasSocialAuthConnection ||
      hasOfferedLockedSocialMfa.current
    ) {
      return;
    }
    hasOfferedLockedSocialMfa.current = true;
    void offerLockedSocialMfaVerify();
  }, [
    canAttemptSocialMfaVerify,
    hasSocialAuthConnection,
    offerLockedSocialMfaVerify,
  ]);

  // Safety: give up waiting for social state so a late connection cannot
  // start MFA after we have already settled on legacy unlock.
  useEffect(() => {
    if (!canAttemptSocialMfaVerify || hasSocialAuthConnection) {
      return;
    }
    const timer = setTimeout(() => {
      Logger.log(
        'OAuthRehydration: locked MFA gate timed out waiting for social auth',
      );
      hasOfferedLockedSocialMfa.current = true;
      setHasEnrolledSocialMfaFactor(false);
      setIsListingSocialMfaFactors(false);
    }, 10_000);
    return () => clearTimeout(timer);
  }, [canAttemptSocialMfaVerify, hasSocialAuthConnection]);

  const handleUseOtherMethod = useCallback(() => {
    track(MetaMetricsEvents.USE_DIFFERENT_LOGIN_METHOD_CLICKED, {
      account_type: accountType,
    });
    navigation.goBack();
    OAuthService.resetOauthState();
  }, [accountType, navigation, track]);

  const handlePasswordBack = useCallback(() => {
    // Existing-password unlock opened from the picker → return to picker.
    if (passwordFromVerify && walletRecoveryStep === 'password') {
      setError(null);
      setWalletRecoveryStep('verify');
      return;
    }
    handleUseOtherMethod();
  }, [passwordFromVerify, walletRecoveryStep, handleUseOtherMethod]);

  // Hardware back matches header back on recovery steps.
  const handleBackPress = useCallback(() => {
    const isListingLoader =
      canAttemptSocialMfaVerify && isListingSocialMfaFactors;

    // Listing / social-auth wait shows WalletRecoveryLoading before
    // canOfferSocialMfaVerify flips. Match 'loading': block while MFA is in
    // flight (list → verify), else exit via other method so OAuth resets.
    if (!canOfferSocialMfaVerify) {
      if (isListingLoader) {
        if (lockedVerifyInFlightRef.current) {
          return true;
        }
        handleUseOtherMethod();
        return true;
      }
      navigation.goBack();
      return true;
    }
    if (walletRecoveryStep === 'password') {
      if (finalLoading) {
        return true;
      }
      handlePasswordBack();
      return true;
    }
    if (walletRecoveryStep === 'verify') {
      if (verifyBusy) {
        return true;
      }
      handleUseOtherMethod();
      return true;
    }
    // Loading covers the arrival OS sheet and the post-MFA biometrics sheet.
    // Leaving now would keep that prompt running after navigation.
    if (
      walletRecoveryStep === 'loading' &&
      (lockedVerifyInFlightRef.current ||
        continueAfterVerifiedInFlightRef.current)
    ) {
      return true;
    }
    handleUseOtherMethod();
    return true;
  }, [
    canAttemptSocialMfaVerify,
    canOfferSocialMfaVerify,
    isListingSocialMfaFactors,
    walletRecoveryStep,
    finalLoading,
    verifyBusy,
    handlePasswordBack,
    handleUseOtherMethod,
    navigation,
  ]);

  useEffect(() => {
    const backHandlerSubscription = BackHandler.addEventListener(
      'hardwareBackPress',
      handleBackPress,
    );

    return () => {
      backHandlerSubscription.remove();
    };
  }, [handleBackPress]);

  const handleDownloadStateLogs = () => {
    const fullState = ReduxService.store.getState();
    track(MetaMetricsEvents.LOGIN_DOWNLOAD_LOGS, {});
    void downloadStateLogs(fullState, false);
  };

  const handleStartFoxAnimation = useCallback(() => {
    setStartFoxAnimation('Start');
  }, []);

  const ThrowErrorIfNeeded = () => {
    if (errorToThrow) {
      throw errorToThrow;
    }
    return null;
  };

  const handlePasswordChange = (newPassword: string) => {
    setPassword(newPassword);
    setError(null);
  };

  const handleLogin = async () => {
    // Picker unlock matches Login: Unlock enabled when non-empty;
    // length / wrong-password come from unlock.
    if (walletRecoveryStep === 'password' && password.length === 0) {
      return;
    }
    if (isSeedlessPasswordOutdated) {
      await newGlobalPasswordLogin();
    } else {
      await onRehydrateLogin();
    }
    setPassword('');
  };

  /** Void wrappers for props that must not accept promise-returning handlers. */
  const onLoginPress = () => {
    handleLogin().catch(() => undefined);
  };
  const onRecoveryMethodSelect = (method: WalletRecoveryMethod) => {
    handleRecoveryMethodSelect(method).catch(() => undefined);
  };

  /** Legacy Login reset-wallet (not Figma forgot-password recovery). */
  const toggleWarningModal = () => {
    track(MetaMetricsEvents.FORGOT_PASSWORD_CLICKED, {});

    navigation.navigate(Routes.MODAL.ROOT_MODAL_FLOW, {
      screen: Routes.MODAL.DELETE_WALLET,
      params: {
        oauthLoginSuccess: isComingFromOauthOnboarding,
      },
    });
  };

  const renderWordmark = (wordmark: React.ReactElement) => (
    <TouchableOpacity
      testID={LoginViewSelectors.DOWNLOAD_LOGS_BUTTON}
      delayLongPress={10 * 1000}
      onLongPress={handleDownloadStateLogs}
      activeOpacity={1}
    >
      {wordmark}
    </TouchableOpacity>
  );

  const ctaSize = Device.isMediumDevice() ? ButtonSize.Md : ButtonSize.Lg;

  const renderLegacyUnlock = () => (
    <OnboardingLoginCanvas
      canvasColor={canvasColor}
      containerTestID={LoginViewSelectors.CONTAINER}
      startFoxAnimation={startFoxAnimation}
      setStartFoxAnimation={handleStartFoxAnimation}
      renderWordmark={renderWordmark}
    >
      <Box flexDirection={BoxFlexDirection.Column} gap={2}>
        <TextField
          placeholder={strings('login.password_placeholder')}
          onChangeText={handlePasswordChange}
          value={password}
          isDisabled={disabledInput}
          isError={!!error}
          inputProps={{
            testID: LoginViewSelectors.PASSWORD_INPUT,
            accessibilityLabel: LoginViewSelectors.PASSWORD_INPUT,
            returnKeyType: 'done',
            autoCapitalize: 'none',
            secureTextEntry: true,
            onSubmitEditing: onLoginPress,
            keyboardAppearance: themeAppearance,
          }}
        />
        {!!error && (
          <HelpText
            severity={HelpTextSeverity.Error}
            testID={LoginViewSelectors.PASSWORD_ERROR}
          >
            {error}
          </HelpText>
        )}
      </Box>
      <Button
        variant={ButtonVariant.Primary}
        size={ctaSize}
        onPress={onLoginPress}
        isDisabled={password.length === 0 || disabledInput || finalLoading}
        testID={LoginViewSelectors.LOGIN_BUTTON_ID}
        isLoading={finalLoading}
        isFullWidth
      >
        {strings('login.unlock_button')}
      </Button>
      {isSeedlessPasswordOutdated ? (
        <Button
          variant={ButtonVariant.Tertiary}
          size={ctaSize}
          testID={LoginViewSelectors.RESET_WALLET}
          onPress={toggleWarningModal}
          isDisabled={loading}
          isFullWidth
        >
          {strings('login.forgot_password')}
        </Button>
      ) : (
        <Button
          variant={ButtonVariant.Tertiary}
          size={ctaSize}
          onPress={handleUseOtherMethod}
          isDisabled={finalLoading}
          testID={LoginViewSelectors.OTHER_METHODS_BUTTON}
          isFullWidth
        >
          {strings('login.other_methods')}
        </Button>
      )}
    </OnboardingLoginCanvas>
  );

  // Email OTP only when enrolled and auth is Telegram.
  const showEmailOnVerify =
    authConnection === 'telegram' && fallbackMethods.includes('email_otp');

  const isRecoveryOffline =
    netInfo.isConnected === false || netInfo.isInternetReachable === false;

  const renderWalletRecovery = () => {
    if (walletRecoveryStep === 'loading') {
      return <WalletRecoveryLoading />;
    }
    if (walletRecoveryStep === 'verify') {
      return (
        <WalletRecoveryVerify
          showPasskey={fallbackMethods.includes('passkey')}
          showPassword
          showEmail={showEmailOnVerify}
          showTotp={fallbackMethods.includes('totp')}
          isBusy={verifyBusy}
          isOffline={isRecoveryOffline}
          error={verifyError}
          onBack={handleUseOtherMethod}
          onSelectMethod={onRecoveryMethodSelect}
        />
      );
    }
    // Existing unlock (picker Password / no-MFA / after MFA).
    return (
      <WalletRecoveryPassword
        password={password}
        error={error}
        isLoading={finalLoading}
        isDisabled={disabledInput}
        keyboardAppearance={themeAppearance}
        onChangePassword={handlePasswordChange}
        onSubmit={onLoginPress}
        onBack={handlePasswordBack}
        onForgotPassword={toggleWarningModal}
      />
    );
  };

  return (
    <ErrorBoundary
      navigation={navigation}
      view="OAuthRehydration"
      useOnboardingErrorHandling={!!errorToThrow && !isMetricsEnabled()}
    >
      <ThrowErrorIfNeeded />
      {canOfferSocialMfaVerify ? (
        renderWalletRecovery()
      ) : canAttemptSocialMfaVerify && isListingSocialMfaFactors ? (
        // Loader while listing — avoids legacy flash before MFA.
        <WalletRecoveryLoading />
      ) : (
        renderLegacyUnlock()
      )}
    </ErrorBoundary>
  );
};

const mapDispatchToProps = (dispatch: Dispatch<OnboardingActionTypes>) => ({
  saveOnboardingEvent: (...eventArgs: [ITrackingEvent]) =>
    dispatch(saveEvent(eventArgs)),
});

export default connect(null, mapDispatchToProps)(OAuthRehydration);
