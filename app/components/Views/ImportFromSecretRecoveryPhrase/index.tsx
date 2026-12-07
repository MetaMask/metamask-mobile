import React, {
  useEffect,
  useState,
  useCallback,
  useRef,
  useContext,
  useMemo,
} from 'react';
import { Alert, Animated, Dimensions, Keyboard, TextInput } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSelector, useDispatch } from 'react-redux';
import {
  KeyboardAwareScrollView,
  KeyboardStickyView,
  useKeyboardState,
} from 'react-native-keyboard-controller';
import {
  CommonActions,
  ParamListBase,
  RouteProp,
  useNavigation,
  useRoute,
} from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { isTestEnvironment } from '../../../util/test/utils';
import AppConstants from '../../../core/AppConstants';
import {
  failedSeedPhraseRequirements,
  isValidMnemonic,
  parseSeedPhrase,
  parseVaultValue,
} from '../../../util/validators';
import { captureException } from '@sentry/react-native';
import {
  passwordRequirementsMet,
  MIN_PASSWORD_LENGTH,
  shouldShowPasswordMismatchError,
} from '../../../util/password';
import { MetaMetricsEvents } from '../../../core/Analytics';
import type {
  IMetaMetricsEvent,
  ITrackingEvent,
  JsonMap,
} from '../../../core/Analytics/MetaMetrics.types';
import { useTheme } from '../../../util/theme';
import { saveOnboardingEvent as saveEvent } from '../../../actions/onboarding';
import { passwordSet, seedphraseBackedUp } from '../../../actions/user';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { QRTabSwitcherScreens } from '../../../components/Views/QRTabSwitcher';
import { setLockTime } from '../../../actions/settings';
import { strings } from '../../../../locales/i18n';
import HeaderStandardGlass from '../../../component-library/components-temp/HeaderStandardGlass';
import FooterGlass from '../../../component-library/components-temp/FooterGlass';
import { ScreenshotDeterrent } from '../../UI/ScreenshotDeterrent';
import Routes from '../../../constants/navigation/Routes';
import { PREVIOUS_SCREEN, ONBOARDING } from '../../../constants/navigation';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  ButtonIcon,
  ButtonSize,
  FontWeight,
  HelpText,
  HelpTextSeverity,
  IconName,
  IconColor,
  Label,
  Text,
  TextColor,
  TextField,
  TextVariant,
  TitleStandard,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { Authentication } from '../../../core';
import type { AuthData } from '../../../core/Authentication/Authentication';
import AUTHENTICATION_TYPE from '../../../constants/userProperties';
import { passcodeType } from '../../../util/authentication';
import { ImportFromSeedSelectorsIDs } from './ImportFromSeed.testIds';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { ChoosePasswordSelectorsIDs } from '../ChoosePassword/ChoosePassword.testIds';
import PasswordResetWarningSheet from '../shared/PasswordResetWarningSheet/PasswordResetWarningSheet';
import trackOnboarding from '../../../util/metrics/TrackOnboarding/trackOnboarding';
import { useOnboardingLoadingStallTracker } from '../../../util/onboarding/hooks/useOnboardingLoadingStallTracker';
import { ONBOARDING_LOADING_STALL_SCREEN } from '../../../util/onboarding/onboardingLoadingStallTracking';
import { AnalyticsEventBuilder } from '../../../util/analytics/AnalyticsEventBuilder';
import { selectWalletSetupCompletedAttributionAnalyticsProps } from '../../../selectors/attribution';
import { ToastContext } from '../../../component-library/components/Toast/Toast.context';
import { ToastVariants } from '../../../component-library/components/Toast/Toast.types';
import {
  IconName as ToastIconName,
  IconColor as ToastIconColor,
} from '../../../component-library/components/Icons/Icon';
import { SRP_LENGTHS, SPACE_CHAR, PASSCODE_NOT_SET_ERROR } from './constant';
import { useAnalytics } from '../../hooks/useAnalytics/useAnalytics';
import {
  AccountType,
  ONBOARDING_SUCCESS_FLOW,
} from '../../../constants/onboarding';
import { useAccountsWithNetworkActivitySync } from '../../hooks/useAccountsWithNetworkActivitySync';
import { useMessenger } from '../../../hooks/useMessenger';
import { RouteMessengerInstance } from './messenger';
import {
  TraceName,
  endTrace,
  trace,
  TraceOperation,
  TraceContext,
  getTraceContext,
} from '../../../util/trace';
import { v4 as uuidv4 } from 'uuid';
import SrpInputGrid, { SrpInputGridRef } from '../../UI/SrpInputGrid';
import SrpWordSuggestions from '../../UI/SrpWordSuggestions';
import { selectAddDeviceSyncEnabled } from '../../../selectors/featureFlagController/addDeviceSync';
import {
  selectQrSyncImportMnemonic,
  selectQrSyncImportSummary,
} from '../../../selectors/qrSyncController';
import { fetchImportedWalletFundingAmountRange } from '../../../util/analytics/fundingAmountRange';
import { OnboardingScreenIds } from '../../../hooks/performance/onboardingPerformanceIds';
import { useNavigationPerformance } from '../../../hooks/performance/useNavigationPerformance';
import { useScreenPerformance } from '../../../hooks/performance/useScreenPerformance';
import QrSyncImportSummary from './QrSyncImportSummary';

const SCREEN_WIDTH = Dimensions.get('window').width;
export const QR_SYNC_IMPORT_SUMMARY_STEP = 2;

type StepTransitionDirection = 'auto' | 'forward' | 'backward';

export const isForwardStepTransition = (
  currentStep: number,
  nextStep: number,
  direction: StepTransitionDirection = 'auto',
) =>
  direction === 'forward' || (direction === 'auto' && nextStep > currentStep);

type TrackFn = (
  event: IMetaMetricsEvent | ITrackingEvent,
  properties?: JsonMap,
) => void;

interface HandleWalletImportFailureParams {
  importError: Error;
  track: TrackFn;
  navigation: NativeStackNavigationProp<ParamListBase>;
  isMetricsEnabled: () => boolean;
}

function handleWalletImportFailure({
  importError,
  track,
  navigation,
  isMetricsEnabled,
}: HandleWalletImportFailureParams) {
  track(MetaMetricsEvents.WALLET_SETUP_FAILURE, {
    wallet_setup_type: 'import',
    error_type: importError.toString(),
  });

  // perf_fix: trace-registry-v1 — fetch parent from trace registry instead of route params
  const journeyCtx = getTraceContext({
    name: TraceName.OnboardingJourneyOverall,
  });
  if (journeyCtx) {
    trace({
      name: TraceName.OnboardingPasswordSetupError,
      op: TraceOperation.OnboardingUserJourney,
      parentContext: journeyCtx,
      tags: { errorMessage: importError.toString() },
    });
    endTrace({ name: TraceName.OnboardingPasswordSetupError });
  }

  if (importError.toString() === PASSCODE_NOT_SET_ERROR) {
    Alert.alert(
      'Security Alert',
      'In order to proceed, you need to turn Passcode on or any biometrics authentication method supported in your device (FaceID, TouchID or Fingerprint)',
    );
    return;
  }

  const metricsEnabled = isMetricsEnabled();

  if (metricsEnabled) {
    captureException(importError, {
      tags: {
        view: 'ImportFromSecretRecoveryPhrase',
        context: 'Wallet import failed - auto reported',
      },
    });
  }

  navigation.reset({
    routes: [
      {
        name: Routes.ONBOARDING.WALLET_CREATION_ERROR,
        params: {
          metricsEnabled,
          error: importError,
        },
      },
    ],
  });
}

interface ImportFromSecretRecoveryPhraseRouteParams {
  qrSyncImport?: boolean;
  oauthLoginSuccess?: boolean;
  previous_screen?: string;
}

interface PasswordVisibilityToggleProps {
  isVisible: boolean;
  onToggle: () => void;
  testID: string;
}

const PasswordVisibilityToggle = ({
  isVisible,
  onToggle,
  testID,
}: PasswordVisibilityToggleProps) => (
  <ButtonIcon
    iconName={isVisible ? IconName.Eye : IconName.EyeSlash}
    iconProps={{
      color: IconColor.IconAlternative,
    }}
    onPress={onToggle}
    testID={testID}
  />
);

/**
 * View where users can set restore their account
 * using a secret recovery phrase (SRP)
 * The SRP was formally called the seed phrase
 */
const ImportFromSecretRecoveryPhrase = () => {
  const navigation = useNavigation<NativeStackNavigationProp<ParamListBase>>();
  const messenger = useMessenger<RouteMessengerInstance>();
  const route =
    useRoute<
      RouteProp<{ params: ImportFromSecretRecoveryPhraseRouteParams }, 'params'>
    >();
  const dispatch = useDispatch();
  const isQrSyncImport = Boolean(route?.params?.qrSyncImport);
  const qrSyncMnemonic = useSelector(selectQrSyncImportMnemonic);
  const qrSyncImportSummary = useSelector(selectQrSyncImportSummary);
  const walletSetupCompletedAttributionProps = useSelector(
    selectWalletSetupCompletedAttributionAnalyticsProps,
  );
  const { themeAppearance } = useTheme();
  const tw = useTailwind();
  const { top: safeAreaTop, bottom: safeAreaBottom } = useSafeAreaInsets();
  const isAddDeviceSyncEnabled = useSelector(selectAddDeviceSyncEnabled);

  const confirmPasswordInputRef = useRef<TextInput | null>(null);

  const { toastRef } = useContext(ToastContext);
  const passwordSetupAttemptTraceCtxRef = useRef<TraceContext | null>(null);

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [biometryType, setBiometryType] = useState<string | null | undefined>(
    null,
  );
  const [loading, setLoading] = useState(false);

  useOnboardingLoadingStallTracker({
    isLoading: loading,
    screen: ONBOARDING_LOADING_STALL_SCREEN.IMPORT_SRP,
    properties: {
      wallet_setup_type: 'import',
    },
    saveOnboardingEvent: (event) => {
      dispatch(saveEvent([event]));
    },
  });

  const [error, setError] = useState('');
  const [hideSeedPhraseInput, setHideSeedPhraseInput] = useState(true);
  // QR sync must not mount on the SRP step (flash) — start on summary and
  // seed from Redux when the mnemonic is already present at navigate time.
  const [seedPhrase, setSeedPhrase] = useState<string[]>(() =>
    isQrSyncImport && qrSyncMnemonic ? qrSyncMnemonic.split(SPACE_CHAR) : [''],
  );
  const [currentStep, setCurrentStep] = useState(() =>
    isQrSyncImport ? QR_SYNC_IMPORT_SUMMARY_STEP : 0,
  );
  const [isWarningSheetVisible, setIsWarningSheetVisible] = useState(false);
  const [showPasswordIndex, setShowPasswordIndex] = useState<number[]>([0, 1]);
  const [isPasswordFieldFocused, setIsPasswordFieldFocused] = useState(false);

  const srpInputGridRef = useRef<SrpInputGridRef>(null);
  const [slideAnim] = useState(() => new Animated.Value(0));
  const [currentInputWord, setCurrentInputWord] = useState('');

  const isKeyboardVisible = useKeyboardState((state) => state.isVisible);

  // Renders synchronously; `loading` is the submit flag, not an initial fetch.
  useScreenPerformance({
    screenId: OnboardingScreenIds.IMPORT_SRP,
    contentReady: true,
    isEmpty: false,
  });

  useNavigationPerformance({
    destinationScreenId: OnboardingScreenIds.IMPORT_SRP,
    destinationReady: true,
  });

  const { fetchAccountsWithActivity } = useAccountsWithNetworkActivitySync({
    onFirstLoad: false,
    onTransactionComplete: false,
  });

  const isSRPContinueButtonDisabled = useMemo(() => {
    const updatedSeedPhraseLength = seedPhrase.filter(
      (word) => word.trim() !== '',
    ).length;
    return !SRP_LENGTHS.includes(updatedSeedPhraseLength);
  }, [seedPhrase]);

  useEffect(() => {
    setError('');
  }, [seedPhrase]);

  // Late-arriving mnemonic (Redux lag behind navigate). Always take the
  // extension payload — do not keep SRP words typed during the lag window.
  useEffect(() => {
    if (!isQrSyncImport || !qrSyncMnemonic) {
      return;
    }
    setSeedPhrase(qrSyncMnemonic.split(SPACE_CHAR));
    setCurrentStep((step) => (step === 0 ? QR_SYNC_IMPORT_SUMMARY_STEP : step));
  }, [isQrSyncImport, qrSyncMnemonic]);

  // Ownership marker: this screen is also reachable outside onboarding (e.g. the QR device-sync
  // flow in AddDeviceToWallet). Onboarding traces must only be ended by the flow that owns them,
  // so gate cleanup on the explicit PREVIOUS_SCREEN === ONBOARDING marker set by
  // Onboarding.onPressImport. Do NOT infer ownership from getTraceContext: buffered tracing
  // (consent not yet decided) legitimately returns undefined for a trace that is still owned
  // by onboarding.
  const isOnboardingFlow = route?.params?.[PREVIOUS_SCREEN] === ONBOARDING;

  // Fix 2: if the user leaves this screen without completing the import, close the spans this
  // import flow opened so they are not left running for 5 minutes.
  //
  // This MUST be an unmount cleanup, NOT useFocusEffect. useFocusEffect's cleanup fires on any
  // blur — including forward navigation to the QR scanner, the seed-phrase modal, the support
  // webview, or OptinMetrics — all of which keep this screen mounted underneath. Ending the spans
  // on those transient blurs would record success:false for a user who then returns and completes
  // the import (the success-path endTrace calls would no-op because the spans are already gone,
  // and OnboardingExistingSrpImport is NOT re-created on return since Onboarding.onPressImport
  // does not re-run). An unmount cleanup fires only when the screen is actually popped
  // (back-out = genuine abandonment) or the stack is reset on success (where the success path has
  // already closed the spans, so this no-ops). Transient sub-route navigation leaves them running.
  //
  // Only OnboardingExistingSrpImport + OnboardingSRPAccountImportTime are ended here (the spans
  // this import flow owns). OnboardingJourneyOverall is intentionally NOT ended: the Onboarding
  // screen stays mounted underneath and is not re-created on re-entry, so its abandonment close is
  // owned by Onboarding's own unmount cleanup.
  useEffect(
    () => () => {
      if (!isOnboardingFlow) {
        return;
      }
      endTrace({
        name: TraceName.OnboardingExistingSrpImport,
        data: { success: false },
      });
      endTrace({
        name: TraceName.OnboardingSRPAccountImportTime,
        data: { success: false },
      });
    },
    [isOnboardingFlow],
  );

  const { isEnabled: isMetricsEnabled } = useAnalytics();

  const track = useCallback<TrackFn>(
    (event, properties) => {
      const eventBuilder = AnalyticsEventBuilder.createEventBuilder(event);
      if (properties) {
        eventBuilder.addProperties(properties);
      }
      trackOnboarding(eventBuilder.build(), (savedEvent: ITrackingEvent) =>
        dispatch(saveEvent([savedEvent])),
      );
    },
    [dispatch],
  );

  const onQrCodePress = useCallback(() => {
    let shouldHideSRP = true;
    if (!hideSeedPhraseInput) {
      shouldHideSRP = false;
    }

    setHideSeedPhraseInput(false);
    navigation.navigate(Routes.QR_TAB_SWITCHER, {
      initialScreen: QRTabSwitcherScreens.Scanner,
      disableTabber: true,
      onScanSuccess: ({ seed }: { seed?: string }) => {
        if (seed) {
          srpInputGridRef.current?.handleSeedPhraseChange(seed);
        } else {
          Alert.alert(
            strings('import_from_seed.invalid_qr_code_title'),
            strings('import_from_seed.invalid_qr_code_message'),
          );
        }
        setHideSeedPhraseInput(shouldHideSRP);
      },
      onScanError: () => {
        setHideSeedPhraseInput(shouldHideSRP);
      },
    });
  }, [hideSeedPhraseInput, navigation]);

  const animateToStep = useCallback(
    (nextStep: number, direction: StepTransitionDirection = 'auto') => {
      if (isTestEnvironment) {
        setCurrentStep(nextStep);
        return;
      }

      const isForward = isForwardStepTransition(
        currentStep,
        nextStep,
        direction,
      );
      const exitValue = isForward ? -SCREEN_WIDTH : SCREEN_WIDTH;
      const enterValue = isForward ? SCREEN_WIDTH : -SCREEN_WIDTH;

      Animated.timing(slideAnim, {
        toValue: exitValue,
        duration: 150,
        useNativeDriver: true,
      }).start(() => {
        setCurrentStep(nextStep);
        slideAnim.setValue(enterValue);
        Animated.timing(slideAnim, {
          toValue: 0,
          duration: 150,
          useNativeDriver: true,
        }).start();
      });
    },
    [currentStep, slideAnim],
  );

  const onBackPress = () => {
    if (isQrSyncImport) {
      if (currentStep === 1) {
        animateToStep(QR_SYNC_IMPORT_SUMMARY_STEP, 'backward');
      }
      return;
    }

    if (currentStep === 0) {
      navigation.goBack();
      return;
    }

    animateToStep(currentStep - 1);
  };

  // QR sync uses the in-screen JS header (`isNativeHeaderEnabled={false}`).
  // Regular SRP import hands the bar to HeaderStandardGlass — do not call
  // setOptions({ headerShown: false }) there or the iOS 26 native bar stays hidden.
  useEffect(() => {
    if (!isQrSyncImport) {
      return;
    }
    navigation.setOptions({ headerShown: false });
  }, [isQrSyncImport, navigation]);

  useEffect(() => {
    let cancelled = false;

    const setBiometricsOption = async () => {
      const authData = await Authentication.getType();
      if (cancelled || !authData) {
        return;
      }
      if (authData.currentAuthType === AUTHENTICATION_TYPE.PASSCODE) {
        setBiometryType(passcodeType(authData.currentAuthType));
      } else if (authData.availableBiometryType) {
        setBiometryType(authData.availableBiometryType);
      }
    };

    setBiometricsOption();

    return () => {
      cancelled = true;
    };
  }, [currentStep]);

  useEffect(
    () => () => {
      if (passwordSetupAttemptTraceCtxRef.current) {
        endTrace({ name: TraceName.OnboardingPasswordSetupAttempt });
        passwordSetupAttemptTraceCtxRef.current = null;
      }
    },
    [],
  );

  const onPasswordChange = (value: string) => {
    setPassword(value);
    if (value === '') {
      setConfirmPassword('');
    }
  };

  const onPasswordConfirmChange = (value: string) => {
    setConfirmPassword(value);
  };

  const jumpToConfirmPassword = () => {
    const { current } = confirmPasswordInputRef;
    current && current.focus();
  };

  const validateSeedPhrase = () => {
    const trimmedWords = seedPhrase
      .map((item) => item.trim())
      .filter((item) => item !== '');
    const phrase = trimmedWords.join(SPACE_CHAR);
    if (!SRP_LENGTHS.includes(trimmedWords.length)) {
      toastRef?.current?.showToast({
        variant: ToastVariants.Icon,
        labelOptions: [
          { label: strings('import_from_seed.seed_phrase_length_error') },
        ],
        hasNoTimeout: false,
        iconName: ToastIconName.Error,
        iconColor: ToastIconColor.Error,
      });
      return false;
    }

    if (!isValidMnemonic(phrase)) {
      setError(strings('import_from_seed.invalid_seed_phrase'));
      return false;
    }

    return true;
  };

  const handleContinueImportFlow = () => {
    if (!validateSeedPhrase()) {
      return;
    }
    animateToStep(currentStep + 1);
    // perf_fix: trace-registry-v1 — fetch parent from trace registry instead of route params
    const journeyCtx = getTraceContext({
      name: TraceName.OnboardingJourneyOverall,
    });
    if (journeyCtx) {
      passwordSetupAttemptTraceCtxRef.current = trace({
        name: TraceName.OnboardingPasswordSetupAttempt,
        op: TraceOperation.OnboardingUserJourney,
        parentContext: journeyCtx,
      });
    }
  };

  const isContinueButtonDisabled = useMemo(
    () =>
      password === '' ||
      confirmPassword === '' ||
      password !== confirmPassword ||
      password.length < MIN_PASSWORD_LENGTH,
    [password, confirmPassword],
  );

  const isPasswordTooShort = useMemo(
    () =>
      !isPasswordFieldFocused &&
      password !== '' &&
      password.length < MIN_PASSWORD_LENGTH,
    [isPasswordFieldFocused, password],
  );

  const toggleShowPassword = (index: number) => {
    setShowPasswordIndex((prev) => {
      if (prev.includes(index)) {
        return prev.filter((item) => item !== index);
      }
      return [...prev, index];
    });
  };

  const getParsedSeedForImport = async (): Promise<string | null> => {
    // Drop blank grid slots before parsing (e.g. trailing empty after Space)
    const trimmedSeedPhrase = seedPhrase
      .map((item) => item.trim())
      .filter((item) => item !== '')
      .join(SPACE_CHAR);
    const vaultSeed = await parseVaultValue(password, trimmedSeedPhrase);
    const parsedSeed = parseSeedPhrase(vaultSeed || trimmedSeedPhrase);

    let setupError: string | null = null;
    if (!passwordRequirementsMet(password)) {
      setupError = strings('import_from_seed.password_length_error');
    } else if (password !== confirmPassword) {
      setupError = strings('import_from_seed.password_dont_match');
    }

    if (failedSeedPhraseRequirements(parsedSeed)) {
      setupError = strings('import_from_seed.seed_phrase_requirements');
    } else if (!isValidMnemonic(parsedSeed)) {
      setupError = strings('import_from_seed.invalid_seed_phrase');
    }

    if (setupError) {
      track(MetaMetricsEvents.WALLET_SETUP_FAILURE, {
        wallet_setup_type: 'import',
        error_type: setupError,
      });
      return null;
    }

    return parsedSeed;
  };

  const runWalletImport = async (parsedSeed: string) => {
    if (loading) return;
    track(MetaMetricsEvents.WALLET_IMPORT_ATTEMPTED);

    setLoading(true);
    // perf_fix: trace-registry-v1 — fetch parent from trace registry instead of route params
    const journeyCtx = getTraceContext({
      name: TraceName.OnboardingJourneyOverall,
    });
    const oauthLoginSuccess = route?.params?.oauthLoginSuccess || false;

    let authData: AuthData;
    try {
      trace({
        name: TraceName.OnboardingSRPAccountImportTime,
        op: TraceOperation.OnboardingUserJourney,
        parentContext: journeyCtx,
        tags: {
          is_social_login: oauthLoginSuccess,
          account_type: oauthLoginSuccess ? 'social_import' : 'srp_import',
          biometrics_enabled: Boolean(biometryType),
        },
      });

      // latest ux changes - we are forcing user to enable biometric by default
      authData = await Authentication.componentAuthenticationType(true, false);

      // Ask user to allow biometrics access control
      authData.currentAuthType =
        await Authentication.requestBiometricsAccessControlForIOS(
          authData.currentAuthType,
        );

      await Authentication.newWalletAndRestore(
        password,
        authData,
        parsedSeed,
        true,
        isQrSyncImport,
      );
    } catch (importError) {
      setLoading(false);
      handleWalletImportFailure({
        importError: importError as Error,
        track,
        navigation,
        isMetricsEnabled,
      });
      return;
    }

    setBiometryType(authData.availableBiometryType);
    setLoading(false);
    dispatch(passwordSet());
    dispatch(setLockTime(AppConstants.DEFAULT_LOCK_TIMEOUT));
    dispatch(seedphraseBackedUp());
    track(MetaMetricsEvents.WALLET_IMPORTED, {
      biometrics_enabled: Boolean(biometryType),
    });
    // Deferred (not awaited) so navigation isn't blocked on the balance
    // fetch; fetchImportedWalletFundingAmountRange never rejects and
    // resolves undefined (prop omitted) on fetch failure or timeout.
    fetchImportedWalletFundingAmountRange().then((fundingAmountRange) => {
      track(MetaMetricsEvents.WALLET_SETUP_COMPLETED, {
        wallet_setup_type: 'import',
        new_wallet: false,
        account_type: AccountType.Imported,
        ...(fundingAmountRange
          ? { funding_amount_range: fundingAmountRange }
          : {}),
        ...walletSetupCompletedAttributionProps,
      });
    });

    fetchAccountsWithActivity();
    const resetAction = CommonActions.reset({
      index: 1,
      routes: [
        {
          name: Routes.ONBOARDING.SUCCESS_FLOW,
          params: {
            screen: Routes.ONBOARDING.SUCCESS,
            params: {
              successFlow: ONBOARDING_SUCCESS_FLOW.IMPORT_FROM_SEED_PHRASE,
            },
          },
        },
      ],
    });
    const optinMetricsParams = {
      accountType: AccountType.Imported,
      successFlow: ONBOARDING_SUCCESS_FLOW.IMPORT_FROM_SEED_PHRASE,
    };
    endTrace({ name: TraceName.OnboardingSRPAccountImportTime });
    endTrace({ name: TraceName.OnboardingExistingSrpImport });
    endTrace({ name: TraceName.OnboardingJourneyOverall });

    // QR sync opens Import SRP on AppFlow (alongside AddDevice / scanner).
    // OptinMetrics and SuccessFlow live under OnboardingNav, so resetting this
    // navigator to those names is a no-op and leaves the password screen up.
    if (isQrSyncImport) {
      navigation.reset({
        index: 0,
        routes: [
          {
            name: Routes.ONBOARDING.ROOT_NAV,
            params: {
              screen: Routes.ONBOARDING.NAV,
              params: isMetricsEnabled()
                ? {
                    screen: Routes.ONBOARDING.SUCCESS_FLOW,
                    params: {
                      screen: Routes.ONBOARDING.SUCCESS,
                      params: {
                        successFlow:
                          ONBOARDING_SUCCESS_FLOW.IMPORT_FROM_SEED_PHRASE,
                      },
                    },
                  }
                : {
                    screen: Routes.ONBOARDING.OPTIN_METRICS,
                    params: optinMetricsParams,
                  },
            },
          },
        ],
      });
    } else if (isMetricsEnabled()) {
      navigation.dispatch(resetAction);
    } else {
      navigation.navigate('OptinMetrics', optinMetricsParams);
    }
  };

  const onPressCreatePassword = async () => {
    if (loading) return;

    const parsedSeed = await getParsedSeedForImport();
    if (!parsedSeed) return;

    Keyboard.dismiss();
    setIsWarningSheetVisible(true);
  };

  const onDismissWarningSheet = () => {
    setIsWarningSheetVisible(false);
  };

  const onConfirmWarningSheet = async () => {
    setIsWarningSheetVisible(false);
    const parsedSeed = await getParsedSeedForImport();
    if (!parsedSeed) return;
    await runWalletImport(parsedSeed);
  };

  const isError = shouldShowPasswordMismatchError(password, confirmPassword);
  const isQrSyncSummaryStep =
    isQrSyncImport && currentStep === QR_SYNC_IMPORT_SUMMARY_STEP;

  const showWhatIsSeedPhrase = () => {
    track(MetaMetricsEvents.SRP_DEFINITION_CLICKED, {
      location: 'import_from_seed',
    });
    navigation.navigate(Routes.MODAL.ROOT_MODAL_FLOW, {
      screen: Routes.SHEET.SEEDPHRASE_MODAL,
    });
  };

  const uniqueId = useMemo(() => uuidv4(), []);

  return (
    <Box className="flex-1 bg-default">
      {!isQrSyncSummaryStep ? (
        <HeaderStandardGlass
          isFloating={false}
          // QR sync mounts this screen immediately after SYNC_READY; native bar
          // setOptions nests with that Redux cascade on iOS 26.
          isNativeHeaderEnabled={!isQrSyncImport}
          includesTopInset
          backButtonProps={{
            accessibilityLabel: strings('navigation.back'),
            onPress: onBackPress,
            testID: ImportFromSeedSelectorsIDs.BACK_BUTTON_ID,
          }}
          endButtonIconProps={
            currentStep === 0
              ? [
                  {
                    iconName: IconName.Scan,
                    accessibilityLabel: strings('qr_tab_switcher.scanner_tab'),
                    onPress: onQrCodePress,
                    testID: ImportFromSeedSelectorsIDs.QR_CODE_BUTTON_ID,
                  },
                ]
              : undefined
          }
        />
      ) : null}
      <KeyboardAwareScrollView
        style={tw.style('flex-1', {
          marginTop: isQrSyncSummaryStep ? safeAreaTop : 0,
        })}
        contentContainerStyle={tw.style(
          currentStep === QR_SYNC_IMPORT_SUMMARY_STEP
            ? 'flex-1 px-4'
            : 'flex-grow px-4',
        )}
        testID={ImportFromSeedSelectorsIDs.CONTAINER_ID}
        keyboardShouldPersistTaps="always"
        keyboardDismissMode="none"
        showsVerticalScrollIndicator={false}
        scrollEnabled={currentStep !== QR_SYNC_IMPORT_SUMMARY_STEP}
        enabled
      >
        <Animated.View
          style={[
            tw.style('flex-1'),
            { transform: [{ translateX: slideAnim }] },
          ]}
        >
          {currentStep === 0 && (
            <Box className="gap-y-6 pt-3">
              <TitleStandard
                title={strings('import_from_seed.title')}
                titleProps={{
                  testID: ImportFromSeedSelectorsIDs.SCREEN_TITLE_ID,
                }}
                bottomAccessory={
                  <Box
                    flexDirection={BoxFlexDirection.Row}
                    alignItems={BoxAlignItems.Center}
                    className="gap-1"
                  >
                    <Text
                      variant={TextVariant.BodyMd}
                      color={TextColor.TextAlternative}
                    >
                      {strings(
                        'import_from_seed.enter_your_secret_recovery_phrase',
                      )}
                    </Text>
                    {!isAddDeviceSyncEnabled && (
                      <ButtonIcon
                        iconName={IconName.Info}
                        iconProps={{
                          color: IconColor.IconAlternative,
                        }}
                        onPress={showWhatIsSeedPhrase}
                        testID={
                          ImportFromSeedSelectorsIDs.WHAT_IS_SEEDPHRASE_LINK_ID
                        }
                      />
                    )}
                  </Box>
                }
              />
              <SrpInputGrid
                ref={srpInputGridRef}
                seedPhrase={seedPhrase}
                onSeedPhraseChange={setSeedPhrase}
                onError={setError}
                externalError={error}
                testIdPrefix={ImportFromSeedSelectorsIDs.SEED_PHRASE_INPUT_ID}
                placeholderText={strings('import_from_seed.srp_placeholder')}
                uniqueId={uniqueId}
                onCurrentWordChange={setCurrentInputWord}
                autoFocus={false}
                includeTopMargin={false}
                showPasteOnlyWithClipboard
              />
            </Box>
          )}

          {currentStep === 1 && (
            <Box className="flex-grow gap-y-4 pt-3">
              <TitleStandard
                title={strings('import_from_seed.metamask_password')}
                titleProps={{
                  testID: ChoosePasswordSelectorsIDs.TITLE_ID,
                }}
                bottomAccessory={
                  <Text
                    variant={TextVariant.BodyMd}
                    color={TextColor.TextAlternative}
                    testID={ChoosePasswordSelectorsIDs.DESCRIPTION_ID}
                  >
                    {strings('import_from_seed.metamask_password_description')}
                  </Text>
                }
              />

              <Box className="relative gap-2">
                <Label
                  variant={TextVariant.BodyMd}
                  fontWeight={FontWeight.Medium}
                  color={TextColor.TextDefault}
                  style={tw.style('-mb-1')}
                >
                  {strings('import_from_seed.create_new_password')}
                </Label>
                <TextField
                  value={password}
                  onChangeText={onPasswordChange}
                  onFocus={() => setIsPasswordFieldFocused(true)}
                  onBlur={() => setIsPasswordFieldFocused(false)}
                  isError={isPasswordTooShort}
                  endAccessory={
                    <PasswordVisibilityToggle
                      isVisible={showPasswordIndex.includes(0)}
                      onToggle={() => toggleShowPassword(0)}
                      testID={
                        ImportFromSeedSelectorsIDs.NEW_PASSWORD_VISIBILITY_ID
                      }
                    />
                  }
                  inputProps={{
                    secureTextEntry: showPasswordIndex.includes(0),
                    testID: ChoosePasswordSelectorsIDs.NEW_PASSWORD_INPUT_ID,
                    accessibilityLabel:
                      ChoosePasswordSelectorsIDs.NEW_PASSWORD_INPUT_ID,
                    onSubmitEditing: jumpToConfirmPassword,
                    autoComplete: 'password-new',
                    returnKeyType: 'next',
                    autoCapitalize: 'none',
                    keyboardAppearance: themeAppearance,
                  }}
                />
                <HelpText
                  severity={
                    isPasswordTooShort ? HelpTextSeverity.Danger : undefined
                  }
                  color={TextColor.TextAlternative}
                >
                  {strings('choose_password.must_be_at_least', {
                    number: MIN_PASSWORD_LENGTH,
                  })}
                </HelpText>
              </Box>

              <Box className="relative gap-2">
                <Label
                  variant={TextVariant.BodyMd}
                  fontWeight={FontWeight.Medium}
                  color={TextColor.TextDefault}
                  style={tw.style('-mb-1')}
                >
                  {strings('import_from_seed.confirm_password')}
                </Label>
                <TextField
                  inputRef={confirmPasswordInputRef}
                  onChangeText={onPasswordConfirmChange}
                  value={confirmPassword}
                  isError={isError}
                  endAccessory={
                    <PasswordVisibilityToggle
                      isVisible={showPasswordIndex.includes(1)}
                      onToggle={() => toggleShowPassword(1)}
                      testID={
                        ImportFromSeedSelectorsIDs.CONFIRM_PASSWORD_VISIBILITY_ID
                      }
                    />
                  }
                  isDisabled={password === ''}
                  inputProps={{
                    secureTextEntry: showPasswordIndex.includes(1),
                    testID:
                      ChoosePasswordSelectorsIDs.CONFIRM_PASSWORD_INPUT_ID,
                    accessibilityLabel:
                      ChoosePasswordSelectorsIDs.CONFIRM_PASSWORD_INPUT_ID,
                    onSubmitEditing: Keyboard.dismiss,
                    autoComplete: 'password-new',
                    returnKeyType: 'done',
                    autoCapitalize: 'none',
                    keyboardAppearance: themeAppearance,
                  }}
                />
                {isError && (
                  <HelpText severity={HelpTextSeverity.Danger}>
                    {strings('import_from_seed.password_error')}
                  </HelpText>
                )}
              </Box>
            </Box>
          )}

          {currentStep === QR_SYNC_IMPORT_SUMMARY_STEP && (
            <QrSyncImportSummary summary={qrSyncImportSummary} />
          )}
        </Animated.View>
      </KeyboardAwareScrollView>
      {/*
        Figma QR-sync import summary: 16px below the CTA, then the home-
        indicator inset (WalletRecoveryPassword uses the same pattern).
      */}
      <Box
        className="w-full bg-default pt-2"
        style={{ paddingBottom: safeAreaBottom + 16 }}
      >
        <FooterGlass
          primaryButtonProps={
            currentStep === 1
              ? {
                  children: strings(
                    'import_from_seed.import_create_password_cta',
                  ),
                  onPress: onPressCreatePassword,
                  isLoading: loading,
                  isDisabled: isContinueButtonDisabled,
                  testID: ChoosePasswordSelectorsIDs.SUBMIT_BUTTON_ID,
                  size: ButtonSize.Lg,
                }
              : currentStep === QR_SYNC_IMPORT_SUMMARY_STEP
                ? {
                    children: strings(
                      'app_settings.add_device.import_summary.create_password',
                    ),
                    onPress: () => animateToStep(1, 'forward'),
                    testID:
                      ImportFromSeedSelectorsIDs.QR_SYNC_SUMMARY_CREATE_PASSWORD_ID,
                    size: ButtonSize.Lg,
                  }
                : {
                    children: strings('import_from_seed.continue'),
                    onPress: handleContinueImportFlow,
                    isDisabled: isSRPContinueButtonDisabled,
                    testID: ImportFromSeedSelectorsIDs.CONTINUE_BUTTON_ID,
                    size: ButtonSize.Lg,
                  }
          }
        />
      </Box>
      {currentStep === 0 && isKeyboardVisible && (
        <KeyboardStickyView
          offset={{ closed: 0, opened: 0 }}
          style={tw.style('absolute bottom-0 left-0 right-0')}
        >
          <SrpWordSuggestions
            currentInputWord={currentInputWord}
            onSuggestionSelect={(word) => {
              srpInputGridRef.current?.handleSuggestionSelect(word);
            }}
          />
        </KeyboardStickyView>
      )}
      <PasswordResetWarningSheet
        isVisible={isWarningSheetVisible}
        onConfirm={onConfirmWarningSheet}
        onDismiss={onDismissWarningSheet}
      />
      <ScreenshotDeterrent enabled isSRP />
    </Box>
  );
};

export default ImportFromSecretRecoveryPhrase;
