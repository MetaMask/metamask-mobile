import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { BackHandler, Image, ImageBackground } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import {
  RouteProp,
  useFocusEffect,
  useNavigation,
  useRoute,
} from '@react-navigation/native';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { useSelector } from 'react-redux';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  Box,
  ButtonSize,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
  TitleStandard,
  ToastSeverity,
  toast,
} from '@metamask/design-system-react-native';
import HeaderStandardGlass from '../../../component-library/components-temp/HeaderStandardGlass';
import FooterGlass from '../../../component-library/components-temp/FooterGlass';
import { useHeaderGlassInset } from '../../../component-library/components-temp/HeaderGlass';
import BoxGlass from '../../../component-library/components-temp/BoxGlass/BoxGlass';
import { strings } from '../../../../locales/i18n';
import Routes from '../../../constants/navigation/Routes';
import type {
  AppNavigationProp,
  RootStackParamList,
} from '../../../core/NavigationService/types';
import { getHardwareTier } from '../../../util/deviceCapability';
import { useNetworkTier } from '../../../hooks/useNetworkTier';
import { isNotificationsFeatureEnabled } from '../../../util/notifications/constants';
import { selectBasicFunctionalityEnabled } from '../../../selectors/settings';
import { setPushPrePromptAnswered } from '../../../util/notifications/constants/notification-storage-keys';
import { resolveNativePushPermissionStatus } from '../../../util/notifications/utils/push-notification-status';
import { requestPushPermissionWithAnalytics } from '../../../util/notifications/utils/request-push-permission-with-analytics';
import { usePushPermissionNotificationSetup } from '../../../util/notifications/hooks/usePushPermissionNotificationSetup';
import NotificationService, {
  canOsPromptForPushPermission,
  isPushPermissionGranted,
} from '../../../util/notifications/services/NotificationService';
import { selectDataCollectionForMarketingEnabled } from '../../../selectors/engagement';
import { usePushPrePromptAnalytics } from '../../../util/notifications/hooks/usePushPrePromptAnalytics';
import { selectIsUnlocked } from '../../../selectors/keyringController';
import { selectIsUpdatingMetamaskNotifications } from '../../../selectors/notifications';
import Logger from '../../../util/Logger';
import { colorWithOpacity } from '../../../util/colors/colorWithOpacity';
import { ensureError } from '../../../util/errorUtils';
import { useTheme } from '../../../util/theme';
import { AppThemeKey } from '../../../util/theme/models';
import LightBackgroundImage from '../../../images/notification-onboarding-background-light.png';
import BackgroundImage from '../../../images/notification-onboarding-background.png';
import FoxImage from '../../../images/notification-onboarding-fox.png';
import { OnboardingNotificationPermissionTestIds } from './OnboardingNotificationPermission.testIds';

const METRICS_OPT_IN_LOCATION = 'onboarding_push_permission';
const RESOLVE_TIMEOUT_MS = 5000;

interface NotificationPreview {
  title: string;
  message: string;
  timestamp: string;
}

interface NotificationCardProps extends NotificationPreview {
  isGlass: boolean;
}

const NotificationCard = ({
  isGlass,
  message,
  timestamp,
  title,
}: NotificationCardProps): React.ReactElement => {
  const tw = useTailwind();
  const { colors, shadows } = useTheme();

  return (
    <BoxGlass
      accessible
      isGlass={isGlass}
      tintColor={colorWithOpacity(colors.background.default, 0.4)}
      radiusClassName="rounded-xl"
      containerStyle={[tw.style('border border-muted'), shadows.size.sm]}
      style={tw.style('h-[72px] flex-row items-center px-4')}
      accessibilityLabel={`${title}. ${message}. ${timestamp}`}
    >
      <Image
        source={FoxImage}
        style={tw.style(
          'mr-4 h-12 w-12 shrink-0 rounded-lg border border-muted',
        )}
      />
      <Box twClassName="min-w-0 flex-1">
        <Text
          variant={TextVariant.BodySm}
          fontWeight={FontWeight.Medium}
          numberOfLines={1}
          twClassName="pr-12"
        >
          {title}
        </Text>
        <Text
          variant={TextVariant.BodyXs}
          color={TextColor.TextAlternative}
          numberOfLines={1}
        >
          {message}
        </Text>
      </Box>
      <Text
        variant={TextVariant.BodyXs}
        color={TextColor.TextAlternative}
        twClassName="absolute right-3 top-2"
      >
        {timestamp}
      </Text>
    </BoxGlass>
  );
};

const OnboardingNotificationPermission = (): React.ReactElement => {
  const tw = useTailwind();
  const { themeAppearance, colors } = useTheme();
  const { top: safeAreaTop } = useSafeAreaInsets();
  const [hardwareTier] = useState(getHardwareTier);
  const networkTier = useNetworkTier();
  const shouldBlurBackground = hardwareTier !== 'LOW' && networkTier !== 'NONE';
  const { inset: headerInset, onLayout: onHeaderLayout } = useHeaderGlassInset(
    shouldBlurBackground,
    safeAreaTop,
  );
  const navigation = useNavigation<AppNavigationProp>();
  const route =
    useRoute<
      RouteProp<RootStackParamList, 'OnboardingNotificationPermission'>
    >();
  const { accountType, onComplete, shouldShowQuestionnaire } = route.params;
  const [isResolving, setIsResolving] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const hasNavigatedRef = useRef(false);
  const hasTrackedEnableClickRef = useRef(false);
  const isUnlocked = useSelector(selectIsUnlocked);
  const isUpdating = useSelector(selectIsUpdatingMetamaskNotifications);
  const isReady = isUnlocked && !isUpdating;
  const [nativeOsPermissionEnabled, setNativeOsPermissionEnabled] =
    useState(false);

  const isBasicFunctionalityEnabled = Boolean(
    useSelector(selectBasicFunctionalityEnabled),
  );
  const hasMarketingConsent = Boolean(
    useSelector(selectDataCollectionForMarketingEnabled),
  );
  const { enableNotificationsInBackground, requestPushPermission } =
    usePushPermissionNotificationSetup({ onboarding: true });
  const {
    identifyPushNotificationsEnabled,
    trackOsPromptResponse,
    trackOsPromptShown,
    trackPrePromptButtonClicked,
    trackPrePromptViewed,
  } = usePushPrePromptAnalytics(METRICS_OPT_IN_LOCATION);

  const navigateForward = useCallback(() => {
    if (hasNavigatedRef.current) {
      return;
    }
    hasNavigatedRef.current = true;
    if (shouldShowQuestionnaire) {
      navigation.navigate(Routes.ONBOARDING.INTEREST_QUESTIONNAIRE, {
        onComplete,
        ...(accountType && { accountType }),
      });
      return;
    }
    onComplete();
  }, [accountType, navigation, onComplete, shouldShowQuestionnaire]);

  const navigateForwardRef = useRef(navigateForward);
  navigateForwardRef.current = navigateForward;
  const trackPrePromptViewedRef = useRef(trackPrePromptViewed);
  trackPrePromptViewedRef.current = trackPrePromptViewed;

  useEffect(() => {
    let cancelled = false;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;

    const resolveEligibility = async (): Promise<void> => {
      const isEligible =
        isNotificationsFeatureEnabled() && isBasicFunctionalityEnabled;

      if (!isEligible) {
        if (!cancelled) {
          navigateForwardRef.current();
        }
        return;
      }

      try {
        const status = await Promise.race([
          resolveNativePushPermissionStatus(),
          new Promise<never>((_, reject) => {
            timeoutId = setTimeout(
              () =>
                reject(new Error('Notification permission check timed out')),
              RESOLVE_TIMEOUT_MS,
            );
          }),
        ]);
        if (
          !status.nativeOsPermissionEnabled &&
          !status.nativeOsPermissionPromptable
        ) {
          if (!cancelled) {
            navigateForwardRef.current();
          }
          return;
        }

        if (!cancelled) {
          setNativeOsPermissionEnabled(status.nativeOsPermissionEnabled);
          setIsResolving(false);
          trackPrePromptViewedRef.current('push_permission');
        }
      } catch (error) {
        Logger.error(
          ensureError(error),
          'Failed to resolve onboarding notification permission',
        );
        if (!cancelled) {
          navigateForwardRef.current();
        }
      } finally {
        clearTimeout(timeoutId);
      }
    };

    void resolveEligibility();
    return () => {
      cancelled = true;
      clearTimeout(timeoutId);
    };
  }, [isBasicFunctionalityEnabled]);

  const showSetupErrorToast = useCallback(() => {
    toast({
      title: strings('notifications.push_onboarding.onboarding.setup_error'),
      severity: ToastSeverity.Danger,
      hasNoTimeout: false,
    });
  }, []);

  const recordAnswer = useCallback(async (): Promise<void> => {
    try {
      await setPushPrePromptAnswered();
    } catch (error) {
      Logger.error(
        ensureError(error),
        'Failed to record onboarding notification answer',
      );
    }
  }, []);

  const handleEnableNotifications = useCallback(async (): Promise<void> => {
    if (submittingRef.current || hasNavigatedRef.current || !isReady) {
      return;
    }
    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      if (!hasTrackedEnableClickRef.current) {
        hasTrackedEnableClickRef.current = true;
        trackPrePromptButtonClicked('push_permission', 'yes');
      }
      let permissionEnabled = nativeOsPermissionEnabled;
      if (!permissionEnabled) {
        if (!canOsPromptForPushPermission()) {
          permissionEnabled = await isPushPermissionGranted();
          if (!permissionEnabled) {
            await NotificationService.requestPushNotificationsPermission();
            return;
          }
        } else {
          permissionEnabled = await requestPushPermissionWithAnalytics({
            requestPushPermission,
            trackOsPromptShown,
            trackOsPromptResponse,
          });
        }
        // Remember the grant so a retry after failed setup skips the OS prompt
        // and its analytics instead of reporting them a second time.
        if (permissionEnabled) {
          setNativeOsPermissionEnabled(true);
        }
      }
      await identifyPushNotificationsEnabled(permissionEnabled);
      if (permissionEnabled) {
        const enabled = await enableNotificationsInBackground(
          true,
          hasMarketingConsent,
        );
        if (!enabled) {
          showSetupErrorToast();
          return;
        }
      }
      await recordAnswer();
      // Denial is not consent to in-app notifications or marketing.
      navigateForward();
    } catch (error) {
      showSetupErrorToast();
      Logger.error(
        ensureError(error),
        'Failed to complete onboarding notification setup',
      );
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }, [
    isReady,
    enableNotificationsInBackground,
    hasMarketingConsent,
    identifyPushNotificationsEnabled,
    nativeOsPermissionEnabled,
    navigateForward,
    recordAnswer,
    requestPushPermission,
    showSetupErrorToast,
    trackOsPromptResponse,
    trackOsPromptShown,
    trackPrePromptButtonClicked,
  ]);

  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener(
        'hardwareBackPress',
        () => true,
      );
      return () => subscription.remove();
    }, []),
  );

  const handleSkip = useCallback(async () => {
    if (submittingRef.current || hasNavigatedRef.current) {
      return;
    }
    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      trackPrePromptButtonClicked('push_permission', 'not_now');
      await recordAnswer();
      navigateForward();
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }, [navigateForward, recordAnswer, trackPrePromptButtonClicked]);

  const previews = useMemo<NotificationPreview[]>(
    () => [
      {
        title: strings(
          'notifications.push_onboarding.onboarding.preview_price.title',
        ),
        message: strings(
          'notifications.push_onboarding.onboarding.preview_price.message',
        ),
        timestamp: strings(
          'notifications.push_onboarding.onboarding.preview_price.time',
        ),
      },
      {
        title: strings(
          'notifications.push_onboarding.onboarding.preview_transaction.title',
        ),
        message: strings(
          'notifications.push_onboarding.onboarding.preview_transaction.message',
        ),
        timestamp: strings(
          'notifications.push_onboarding.onboarding.preview_transaction.time',
        ),
      },
      {
        title: strings(
          'notifications.push_onboarding.onboarding.preview_prediction.title',
        ),
        message: strings(
          'notifications.push_onboarding.onboarding.preview_prediction.message',
        ),
        timestamp: strings(
          'notifications.push_onboarding.onboarding.preview_prediction.time',
        ),
      },
    ],
    [],
  );

  if (isResolving) {
    return <SafeAreaView style={tw.style('flex-1 bg-default')} />;
  }

  return (
    <SafeAreaView
      edges={['bottom']}
      style={tw.style('flex-1 bg-default')}
      testID={OnboardingNotificationPermissionTestIds.SCREEN}
    >
      <HeaderStandardGlass
        isGlass={shouldBlurBackground}
        backdrop="static"
        onLayout={onHeaderLayout}
        includesTopInset
      />
      <Box twClassName="flex-1 px-4" style={{ marginTop: headerInset }}>
        <TitleStandard
          title={strings('notifications.push_onboarding.onboarding.title')}
          bottomLabel={strings('notifications.push_onboarding.onboarding.body')}
        />

        <Box twClassName="mt-8 flex-1 overflow-hidden">
          <ImageBackground
            testID={OnboardingNotificationPermissionTestIds.BACKGROUND}
            source={
              themeAppearance === AppThemeKey.dark
                ? BackgroundImage
                : LightBackgroundImage
            }
            resizeMode="contain"
            style={[
              tw.style('absolute left-0 right-0 top-0 bottom-0 opacity-60'),
              {
                transform: [
                  { scale: themeAppearance === AppThemeKey.dark ? 1.08 : 1 },
                ],
              },
            ]}
          />
          {themeAppearance === AppThemeKey.light && (
            <LinearGradient
              pointerEvents="none"
              colors={[
                colorWithOpacity(colors.background.default, 0),
                colors.background.default,
              ]}
              style={tw.style('absolute bottom-0 left-0 right-0 h-24')}
            />
          )}
          <Box twClassName="mt-24 gap-3 px-1">
            {previews.map((preview) => (
              <NotificationCard
                key={preview.title}
                {...preview}
                isGlass={shouldBlurBackground}
              />
            ))}
          </Box>
        </Box>
      </Box>

      <FooterGlass
        twClassName="py-2"
        primaryButtonProps={{
          children: strings('notifications.push_onboarding.onboarding.enable'),
          size: ButtonSize.Lg,
          // Keep the label's native parent stable when loading changes its opacity.
          contentWrapperProps: { collapsable: false },
          isLoading: isSubmitting,
          isDisabled: !isReady || isSubmitting,
          onPress: () => void handleEnableNotifications(),
          testID: OnboardingNotificationPermissionTestIds.ENABLE_BUTTON,
        }}
        tertiaryButtonProps={{
          children: strings('notifications.push_onboarding.onboarding.skip'),
          size: ButtonSize.Lg,
          isDisabled: isSubmitting,
          onPress: () => void handleSkip(),
          testID: OnboardingNotificationPermissionTestIds.SKIP_BUTTON,
        }}
      />
    </SafeAreaView>
  );
};

export default OnboardingNotificationPermission;
