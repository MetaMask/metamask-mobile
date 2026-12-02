import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Image,
  TouchableOpacity,
  View,
  useColorScheme,
  ScrollView,
} from 'react-native';
import {
  useRoute,
  StackActions,
  type RouteProp,
} from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ScrollableTabView from '@tommasini/react-native-scrollable-tab-view';
import { strings } from '../../../../../../locales/i18n';
import {
  Button,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useStyles } from '../../../../../component-library/hooks';
import Routes from '../../../../../constants/navigation/Routes';
import NavigationService from '../../../../../core/NavigationService';
import { EXTERNAL_LINK_TYPE } from '../../../../../constants/browser';
import { PERPS_LEARN_MORE_URL } from '../../../../../constants/urls';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import {
  PERPS_EVENT_PROPERTY,
  PERPS_EVENT_VALUE,
  type PerpsProviderType,
} from '@metamask/perps-controller';

import type { PerpsNavigationParamList } from '../../types/navigation';
import { usePerpsFirstTimeUser } from '../../hooks';
import { usePerpsEventTracking } from '../../hooks/usePerpsEventTracking';
import { PerpsStreamProvider } from '../../providers/PerpsStreamManager';
import { PerpsConnectionManager } from '../../services/PerpsConnectionManager';
import { PERPS_CONNECTION_SOURCE } from '../../constants/perpsConfig';
import { useGetPerpsHomeNavigationTarget } from '../../utils/perpsModeSwitch';
import createStyles from './PerpsTutorialCarousel.styles';
import { Alignment, Fit, RiveView, useRiveFile } from '@rive-app/react-native';
// eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-var-requires, import-x/no-commonjs
const PerpsOnboardingAnimationLight = require('../../animations/perps-onboarding-carousel-light.riv');
// eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-var-requires, import-x/no-commonjs
const PerpsOnboardingAnimationDark = require('../../animations/perps-onboarding-carousel-dark.riv');
// eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-var-requires, import-x/no-commonjs
import Character from '../../../../../images/character_3x.png';
import { PerpsTutorialSelectorsIDs } from '../../Perps.testIds';
import {
  selectPerpsDefaultProvider,
  selectPerpsEligibility,
  selectPerpsHasExplicitDefaultProviderSelection,
} from '../../selectors/perpsController';
import { selectPerpsLighterProviderEnabledFlag } from '../../selectors/featureFlags';
import { displayedDefaultExchange } from '../../utils/displayedDefaultExchange';
import { useSetPerpsDefaultExchange } from '../../hooks/useSetPerpsDefaultExchange';
import PerpsDefaultExchangeSheet from '../PerpsDefaultExchangeSheet';
import { useSelector } from 'react-redux';
import DevLogger from '../../../../../core/SDKConnect/utils/DevLogger';

export enum PERPS_RIVE_ARTBOARD_NAMES {
  SHORT_LONG = '01_Short_Long',
  LEVERAGE = '02_Leverage',
  LIQUIDATION = '03_Liquidation',
  CLOSE = '04_Close',
  READY = '05_Ready',
}

export interface TutorialScreen {
  id: string;
  title: string;
  description: string;
  subtitle?: string;
  footerText?: string;
  content?: React.ReactNode;
  riveArtboardName?: PERPS_RIVE_ARTBOARD_NAMES;
}

const getTutorialScreens = (isEligible: boolean): TutorialScreen[] => {
  const defaultScreens = [
    {
      id: 'what_are_perps',
      title: strings('perps.tutorial.what_are_perps.title'),
      description: strings('perps.tutorial.what_are_perps.description'),
      subtitle: strings('perps.tutorial.what_are_perps.subtitle'),
      content: (
        <Image
          source={Character}
          // eslint-disable-next-line react-native/no-inline-styles
          style={{
            width: '100%',
            height: 350,
            marginTop: 'auto',
          }}
          resizeMode="contain"
          testID={PerpsTutorialSelectorsIDs.CHARACTER_IMAGE}
        />
      ),
    },
    {
      id: 'go_long_or_short',
      title: strings('perps.tutorial.go_long_or_short.title'),
      description: strings('perps.tutorial.go_long_or_short.description'),
      subtitle: strings('perps.tutorial.go_long_or_short.subtitle'),
      riveArtboardName: PERPS_RIVE_ARTBOARD_NAMES.SHORT_LONG,
    },
    {
      id: 'choose_leverage',
      title: strings('perps.tutorial.choose_leverage.title'),
      description: strings('perps.tutorial.choose_leverage.description'),
      riveArtboardName: PERPS_RIVE_ARTBOARD_NAMES.LEVERAGE,
    },
    {
      id: 'watch_liquidation',
      title: strings('perps.tutorial.watch_liquidation.title'),
      description: strings('perps.tutorial.watch_liquidation.description'),
      riveArtboardName: PERPS_RIVE_ARTBOARD_NAMES.LIQUIDATION,
    },
    {
      id: 'close_anytime',
      title: strings('perps.tutorial.close_anytime.title'),
      description: strings('perps.tutorial.close_anytime.description'),
      riveArtboardName: PERPS_RIVE_ARTBOARD_NAMES.CLOSE,
    },
  ];

  const readyToTradeScreen = {
    id: 'ready_to_trade',
    title: strings('perps.tutorial.ready_to_trade.title'),
    description: strings('perps.tutorial.ready_to_trade.description'),
    riveArtboardName: PERPS_RIVE_ARTBOARD_NAMES.READY,
  };

  if (!isEligible) {
    return defaultScreens;
  }

  return [...defaultScreens, readyToTradeScreen];
};

const PerpsTutorialCarousel: React.FC = () => {
  const route =
    useRoute<RouteProp<PerpsNavigationParamList, 'PerpsTutorial'>>();
  const tutorialSource =
    route.params?.source ?? PERPS_EVENT_VALUE.SOURCE.MAIN_ACTION_BUTTON;
  const redirectScreen = route.params?.redirectScreen;
  const redirectParams = route.params?.redirectParams;
  const getPerpsHomeNavigationTarget = useGetPerpsHomeNavigationTarget();
  const { markTutorialCompleted } = usePerpsFirstTimeUser();
  const { track } = usePerpsEventTracking();
  const [currentTab, setCurrentTab] = useState(0);
  const safeAreaInsets = useSafeAreaInsets();

  const scrollableTabViewRef = useRef<
    typeof ScrollableTabView & { goToPage: (pageNumber: number) => void }
  >(null);
  const hasTrackedViewed = useRef(false);
  const hasTrackedStarted = useRef(false);
  const tutorialStartTime = useRef(Date.now());
  const continueDebounceRef = useRef<NodeJS.Timeout | null>(null);
  const previousTabRef = useRef(0);
  const isProgrammaticNavigationRef = useRef(false);

  const isEligible = useSelector(selectPerpsEligibility);
  const isLighterEnabled = useSelector(selectPerpsLighterProviderEnabledFlag);
  const defaultProvider = useSelector(selectPerpsDefaultProvider);
  const hasExplicitDefault = useSelector(
    selectPerpsHasExplicitDefaultProviderSelection,
  );
  const setDefaultExchange = useSetPerpsDefaultExchange();
  const [isDefaultExchangeOpen, setIsDefaultExchangeOpen] = useState(false);

  const isDarkMode = useColorScheme() === 'dark';

  const tutorialScreens = useMemo(
    () => getTutorialScreens(isEligible),
    [isEligible],
  );

  const isLastScreen = useMemo(
    () => currentTab === tutorialScreens.length - 1,
    [currentTab, tutorialScreens.length],
  );

  const shouldShowSkipButton = useMemo(() => !isLastScreen, [isLastScreen]);

  const { styles } = useStyles(createStyles, {
    shouldShowSkipButton,
  });

  const perpsOnboardingAnimationSource = useMemo(
    () =>
      isDarkMode ? PerpsOnboardingAnimationDark : PerpsOnboardingAnimationLight,
    [isDarkMode],
  );
  const { riveFile: perpsOnboardingRiveFile } = useRiveFile(
    perpsOnboardingAnimationSource,
  );

  // Track tutorial screen viewed on mount
  useEffect(() => {
    if (!hasTrackedViewed.current) {
      track(MetaMetricsEvents.PERPS_SCREEN_VIEWED, {
        [PERPS_EVENT_PROPERTY.SCREEN_TYPE]:
          PERPS_EVENT_VALUE.SCREEN_TYPE.TUTORIAL,
        [PERPS_EVENT_PROPERTY.SOURCE]: tutorialSource,
      });
      hasTrackedViewed.current = true;
    }
  }, [track, tutorialSource]);

  // Initialize connection in background while user views tutorial
  useEffect(() => {
    PerpsConnectionManager.connect({
      source: PERPS_CONNECTION_SOURCE.TUTORIAL_PRELOAD,
      suppressError: true,
    }).catch((error) => {
      DevLogger.log(
        'Background connection initialization during tutorial:',
        error,
      );
    });
  }, []);

  // Cleanup timeouts on unmount
  useEffect(
    () => () => {
      if (continueDebounceRef.current) {
        clearTimeout(continueDebounceRef.current);
        continueDebounceRef.current = null;
      }
    },
    [],
  );

  const handleTabChange = useCallback(
    // The next tab to change to
    (obj: { i: number }) => {
      const newTab = obj.i;
      const previousTab = previousTabRef.current;

      // Skip tracking if this is programmatic navigation (from button click)
      if (isProgrammaticNavigationRef.current) {
        isProgrammaticNavigationRef.current = false; // Reset flag
        previousTabRef.current = newTab;
        setCurrentTab(newTab);
        return; // Don't track programmatic navigation
      }

      // Only track if tab actually changed (user swipe)
      if (newTab !== previousTab) {
        track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
          [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
            PERPS_EVENT_VALUE.INTERACTION_TYPE.TUTORIAL_NAVIGATION,
          [PERPS_EVENT_PROPERTY.PREVIOUS_SCREEN]:
            tutorialScreens[previousTab]?.id || 'unknown',
          [PERPS_EVENT_PROPERTY.CURRENT_SCREEN]:
            tutorialScreens[newTab]?.id || 'unknown',
          [PERPS_EVENT_PROPERTY.SCREEN_POSITION]: newTab + 1,
          [PERPS_EVENT_PROPERTY.TOTAL_SCREENS]: tutorialScreens.length,
          [PERPS_EVENT_PROPERTY.NAVIGATION_METHOD]:
            PERPS_EVENT_VALUE.NAVIGATION_METHOD.SWIPE,
        });

        previousTabRef.current = newTab;
      }

      setCurrentTab(newTab);

      // Track tutorial started when user moves to second screen
      if (newTab === 1 && !hasTrackedStarted.current) {
        track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
          [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
            PERPS_EVENT_VALUE.INTERACTION_TYPE.TUTORIAL_STARTED,
          [PERPS_EVENT_PROPERTY.SOURCE]: tutorialSource,
        });
        hasTrackedStarted.current = true;
      }
    },
    [track, tutorialScreens, tutorialSource],
  );

  const navigateAfterTutorial = useCallback(() => {
    // No explicit redirect was requested by the caller: fall back to the
    // Pro-aware default (TAT-3612) so Perps Home is never shown while Pro
    // mode is active, e.g. after the user switched to Pro mode but hadn't
    // completed onboarding yet.
    const { screen, params } = redirectScreen
      ? { screen: redirectScreen, params: redirectParams }
      : getPerpsHomeNavigationTarget();

    const navParams: Record<string, unknown> = { screen };
    if (params && Object.keys(params).length > 0) {
      navParams.params = params;
    }
    NavigationService.navigation.dispatch(
      StackActions.replace(Routes.PERPS.ROOT, navParams),
    );
  }, [redirectScreen, redirectParams, getPerpsHomeNavigationTarget]);

  const handleContinue = useCallback(async () => {
    // Prevent double-tap on Android - if timeout exists, we're still debouncing
    if (continueDebounceRef.current) {
      return;
    }

    // Set debounce timeout
    continueDebounceRef.current = setTimeout(() => {
      continueDebounceRef.current = null;
    }, 100);

    if (isLastScreen) {
      // Track tutorial completed
      const completionDuration = Date.now() - tutorialStartTime.current;
      track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
        [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
          PERPS_EVENT_VALUE.INTERACTION_TYPE.TUTORIAL_COMPLETED,
        [PERPS_EVENT_PROPERTY.SOURCE]: tutorialSource,
        [PERPS_EVENT_PROPERTY.COMPLETION_DURATION_TUTORIAL]: completionDuration,
        [PERPS_EVENT_PROPERTY.STEPS_VIEWED]: currentTab + 1,
        [PERPS_EVENT_PROPERTY.VIEW_OCCURRENCES]: 1,
      });

      // Mark tutorial as completed
      markTutorialCompleted();
      navigateAfterTutorial();
    } else {
      // Go to next screen using the ref
      const nextTab = Math.min(currentTab + 1, tutorialScreens.length - 1);

      // Track carousel navigation via continue button (immediate, no debounce needed for button clicks)
      if (nextTab !== currentTab) {
        track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
          [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
            PERPS_EVENT_VALUE.INTERACTION_TYPE.TUTORIAL_NAVIGATION,
          [PERPS_EVENT_PROPERTY.PREVIOUS_SCREEN]:
            tutorialScreens[currentTab]?.id || 'unknown',
          [PERPS_EVENT_PROPERTY.CURRENT_SCREEN]:
            tutorialScreens[nextTab]?.id || 'unknown',
          [PERPS_EVENT_PROPERTY.SCREEN_POSITION]: nextTab + 1,
          [PERPS_EVENT_PROPERTY.TOTAL_SCREENS]: tutorialScreens.length,
          [PERPS_EVENT_PROPERTY.NAVIGATION_METHOD]:
            PERPS_EVENT_VALUE.NAVIGATION_METHOD.CONTINUE_BUTTON,
        });
      }

      // Set flag to indicate this is programmatic navigation
      isProgrammaticNavigationRef.current = true;
      scrollableTabViewRef.current?.goToPage(nextTab);

      // Track tutorial started on first continue
      if (currentTab === 0 && !hasTrackedStarted.current) {
        track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
          [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
            PERPS_EVENT_VALUE.INTERACTION_TYPE.TUTORIAL_STARTED,
          [PERPS_EVENT_PROPERTY.SOURCE]: tutorialSource,
        });
        hasTrackedStarted.current = true;
      }
    }
  }, [
    isLastScreen,
    track,
    currentTab,
    tutorialScreens,
    markTutorialCompleted,
    navigateAfterTutorial,
    tutorialSource,
  ]);

  const handleSkip = useCallback(() => {
    if (isLastScreen) {
      // Track tutorial completed when skipping from last screen
      const completionDuration = Date.now() - tutorialStartTime.current;
      track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
        [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
          PERPS_EVENT_VALUE.INTERACTION_TYPE.TUTORIAL_COMPLETED,
        [PERPS_EVENT_PROPERTY.SOURCE]: tutorialSource,
        [PERPS_EVENT_PROPERTY.COMPLETION_DURATION_TUTORIAL]: completionDuration,
        [PERPS_EVENT_PROPERTY.STEPS_VIEWED]: currentTab + 1,
        [PERPS_EVENT_PROPERTY.VIEW_OCCURRENCES]: 1,
      });
    }

    // Mark tutorial as completed
    markTutorialCompleted();
    navigateAfterTutorial();
  }, [
    isLastScreen,
    markTutorialCompleted,
    currentTab,
    tutorialSource,
    track,
    navigateAfterTutorial,
  ]);

  const handleLearnMore = useCallback(() => {
    NavigationService.navigation.navigate(Routes.BROWSER.HOME, {
      screen: Routes.BROWSER.VIEW,
      params: {
        newTabUrl: PERPS_LEARN_MORE_URL,
        linkType: EXTERNAL_LINK_TYPE,
        timestamp: Date.now(),
        fromPerps: true,
      },
    });
  }, []);

  const showDefaultExchangeChoice = isLastScreen && isLighterEnabled;

  const handleContinuePress = useCallback(() => {
    handleContinue().catch(() => undefined);
  }, [handleContinue]);

  const handleSaveDefaultExchange = useCallback(
    (providerId: PerpsProviderType) => {
      const saved = setDefaultExchange(providerId);
      if (saved) {
        handleContinuePress();
      }
      return saved;
    },
    [handleContinuePress, setDefaultExchange],
  );

  const renderTabBar = () => <View />;

  const buttonLabel = useMemo(() => {
    if (isLastScreen) {
      return strings('perps.tutorial.lets_go');
    }

    return strings('perps.tutorial.continue');
  }, [isLastScreen]);

  return (
    <View style={[styles.container, { paddingTop: safeAreaInsets.top }]}>
      {/* Progress Dots */}
      <View style={styles.progressContainer}>
        {tutorialScreens.map((screen, index) => (
          <View
            key={screen.id}
            style={[
              styles.progressDot,
              currentTab === index && styles.progressDotActive,
            ]}
          />
        ))}
      </View>

      {/* Tutorial Content */}
      <View style={styles.carouselWrapper}>
        <ScrollableTabView
          ref={scrollableTabViewRef}
          renderTabBar={renderTabBar}
          onChangeTab={handleTabChange}
          initialPage={0}
        >
          {tutorialScreens.map((screen, index) => (
            <View key={screen.id} style={styles.fullScreenContainer}>
              <ScrollView
                style={styles.scrollableContent}
                contentContainerStyle={styles.scrollContentContainer}
                showsVerticalScrollIndicator={false}
              >
                <View style={styles.screenContainer}>
                  {/* Header Section - Now flexible height */}
                  <View>
                    <Text
                      variant={TextVariant.HeadingLg}
                      color={TextColor.TextDefault}
                      style={styles.title}
                    >
                      {screen.title}
                    </Text>
                    <Text
                      variant={TextVariant.BodyMd}
                      color={TextColor.TextAlternative}
                      style={styles.description}
                    >
                      {screen.description}
                    </Text>
                    {screen.subtitle && (
                      <Text
                        variant={TextVariant.BodyMd}
                        color={TextColor.TextAlternative}
                        style={styles.subtitle}
                      >
                        {screen.subtitle}
                      </Text>
                    )}
                  </View>

                  {/* Content Section */}
                  {screen?.content && (
                    <View style={styles.contentSection}>{screen.content}</View>
                  )}

                  {screen?.riveArtboardName &&
                    currentTab === index &&
                    perpsOnboardingRiveFile && (
                      <View style={styles.animationContainer}>
                        <RiveView
                          key={screen.id}
                          style={styles.animation}
                          artboardName={screen.riveArtboardName}
                          file={perpsOnboardingRiveFile}
                          fit={Fit.FitWidth}
                          alignment={Alignment.Center}
                          autoPlay
                        />
                      </View>
                    )}
                </View>
                {screen.footerText && (
                  <View style={styles.footerTextContainer}>
                    <Text
                      variant={TextVariant.BodySm}
                      color={TextColor.TextAlternative}
                      style={styles.footerText}
                    >
                      {screen.footerText}
                    </Text>
                  </View>
                )}
              </ScrollView>
            </View>
          ))}
        </ScrollableTabView>
      </View>

      {/* Footer */}
      <View style={[styles.footer, { paddingBottom: safeAreaInsets.bottom }]}>
        <View style={styles.buttonRow}>
          {showDefaultExchangeChoice ? (
            <>
              <Button
                variant={ButtonVariant.Primary}
                onPress={() => setIsDefaultExchangeOpen(true)}
                size={ButtonSize.Lg}
                style={styles.continueButton}
                testID={PerpsTutorialSelectorsIDs.SELECT_DEFAULT_EXCHANGE}
              >
                {strings('perps.settings.select_default_exchange')}
              </Button>
              <Button
                variant={ButtonVariant.Secondary}
                onPress={handleContinuePress}
                size={ButtonSize.Lg}
                style={styles.continueButton}
                testID={PerpsTutorialSelectorsIDs.NOT_NOW}
              >
                {strings('perps.settings.not_now')}
              </Button>
              <Text
                variant={TextVariant.BodyXs}
                color={TextColor.TextAlternative}
                className="text-center"
              >
                {strings('perps.settings.not_now_default_hint')}
              </Text>
            </>
          ) : (
            <Button
              variant={ButtonVariant.Primary}
              onPress={handleContinuePress}
              size={ButtonSize.Lg}
              testID={PerpsTutorialSelectorsIDs.CONTINUE_BUTTON}
              style={styles.continueButton}
            >
              {buttonLabel}
            </Button>
          )}
          {isLastScreen && !showDefaultExchangeChoice && (
            <Button
              variant={ButtonVariant.Secondary}
              onPress={handleLearnMore}
              size={ButtonSize.Lg}
              style={styles.continueButton}
              testID={PerpsTutorialSelectorsIDs.LEARN_MORE_BUTTON}
            >
              {strings('perps.tutorial.learn_more')}
            </Button>
          )}
          {!isLastScreen && (
            <View style={styles.skipButton}>
              <TouchableOpacity
                onPress={handleSkip}
                disabled={isLastScreen && !isEligible}
                testID={PerpsTutorialSelectorsIDs.SKIP_BUTTON}
              >
                <Text
                  variant={TextVariant.BodyMd}
                  fontWeight={FontWeight.Medium}
                  color={TextColor.TextAlternative}
                >
                  {strings('perps.tutorial.skip')}
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </View>
      {isDefaultExchangeOpen ? (
        <PerpsStreamProvider>
          <PerpsDefaultExchangeSheet
            selectedProviderId={displayedDefaultExchange(
              defaultProvider,
              hasExplicitDefault,
            )}
            onClose={() => setIsDefaultExchangeOpen(false)}
            onSave={handleSaveDefaultExchange}
          />
        </PerpsStreamProvider>
      ) : null}
    </View>
  );
};

export default PerpsTutorialCarousel;
