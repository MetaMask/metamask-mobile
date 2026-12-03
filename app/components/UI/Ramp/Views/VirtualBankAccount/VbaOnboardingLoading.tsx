import React, { useCallback, useEffect, useRef, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import {
  Box,
  BoxAlignItems,
  BoxJustifyContent,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import Logger from '../../../../../util/Logger';
import { selectIsUnlocked } from '../../../../../selectors/keyringController';
import VbaFoxLoader from './VbaFoxLoader';
import VbaSplash from './VbaSplash';
import VbaOnboardingStub from './VbaOnboardingStub';
import {
  navigateToVbaOnboardingDestination,
  openAsOnlyOnboardingRoute,
  resolveVbaOnboarding,
  shouldShowVbaSplash,
  type ResolvedVbaOnboarding,
} from './hooks/useVbaOnboardingRouting';
import { VbaOnboardingRoutes, type VbaOnboardingParamList } from './routes';
import { endVbaCufJourney, startVbaCufJourney } from './vbaCufTrace';
import { VBA_CUF_END_REASON } from './vbaCufTags';
import { useSelector } from 'react-redux';
import HeaderStandardGlass from '../../../../../component-library/components-temp/HeaderStandardGlass';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';
import { useScreenPerformance } from '../../../../../hooks/useScreenPerformance';
import {
  VBA_SCREEN_ID,
  VBA_SCREEN_PERFORMANCE_CONFIG,
} from './vbaScreenPerformance';

const VBA_LOADING_SOURCE = 'money-add-money-bank-account';

interface VbaOnboardingLoadingProps {
  /** Optional so tests can render the screen without a navigator. */
  route?: {
    params?: NonNullable<VbaOnboardingParamList['VbaOnboardingLoading']>;
  };
}

export const VbaOnboardingLoadingSelectorsIDs = {
  CONTAINER: 'vba-onboarding-loading-container',
  BACK_BUTTON: 'vba-onboarding-loading-back-button',
  SPINNER: 'vba-onboarding-loading-spinner',
} as const;

/**
 * Cold-entry screen for VBA onboarding. It is shown before hydrate so the
 * user is not left on the previous screen while status loads. Success
 * replaces this route with the resolved destination. Failure stays here.
 *
 * `source` is the calling surface, used for error telemetry.
 */
const VbaOnboardingLoading = ({ route }: VbaOnboardingLoadingProps) => {
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const navigation = useNavigation<AppNavigationProp>();
  const tw = useTailwind();
  const source = route?.params?.source ?? VBA_LOADING_SOURCE;
  const [attempt, setAttempt] = useState(0);
  const [hasError, setHasError] = useState(false);
  // Users with no local onboarding record see the splash from the first frame,
  // with status resolving behind it. Read once, so hydrate reattaching a KYC
  // session does not swap the splash for the fox. A reinstalled customer also
  // has no local record: they see the splash until they tap Get started.
  const [showSplash] = useState(shouldShowVbaSplash);
  useScreenPerformance({
    config: VBA_SCREEN_PERFORMANCE_CONFIG,
    screenId: showSplash
      ? VBA_SCREEN_ID.SPLASH
      : VBA_SCREEN_ID.ONBOARDING_LOADING,
    contentReady: true,
  });
  // While the splash shows, every destination is held until Get started.
  const [heldResolution, setHeldResolution] = useState<Extract<
    ResolvedVbaOnboarding,
    { status: 'ready' }
  > | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  // Right after a cold-start unlock the store can still hold the locked
  // keyring, and hydrate would find no wallet.
  const isUnlocked = useSelector(selectIsUnlocked);
  // Blocks late resolve callbacks or a pending Get started tap once the user
  // leaves, even while the native pop transition has not unmounted the screen.
  const isDismissedRef = useRef(false);
  const navigationRef = useRef(navigation);
  navigationRef.current = navigation;

  const isScreenActive = useCallback((): boolean => {
    const currentNavigation = navigationRef.current;
    const focused =
      typeof currentNavigation.isFocused === 'function'
        ? currentNavigation.isFocused()
        : true;
    return !isDismissedRef.current && focused;
  }, []);

  const handleBack = useCallback(() => {
    isDismissedRef.current = true;
    setIsStarting(false);
    endVbaCufJourney(false, VBA_CUF_END_REASON.BAILED);
    navigation.goBack();
  }, [navigation]);

  const handleGetStarted = useCallback(() => {
    if (isDismissedRef.current) {
      return;
    }
    setIsStarting(true);
  }, []);

  const handleRetry = useCallback(() => {
    const entrySurface = source.startsWith('vba-home-card-')
      ? 'home_card'
      : source === 'vba-action-row-details'
        ? 'money_action_row'
        : 'add_money_sheet';
    startVbaCufJourney(entrySurface);
    isDismissedRef.current = false;
    setHasError(false);
    setIsStarting(false);
    setAttempt((count) => count + 1);
  }, [source]);

  useEffect(() => {
    if (!isUnlocked) {
      return undefined;
    }
    let active = true;

    resolveVbaOnboarding(source)
      .then((resolved) => {
        if (!active || !isScreenActive()) {
          return;
        }
        if (resolved.status === 'error') {
          setHasError(true);
          return;
        }

        if (showSplash) {
          setHeldResolution(resolved);
          return;
        }

        Logger.log('[vba-onboarding] resume', {
          source,
          snapshot: resolved.snapshot,
          destinationId: resolved.destinationId,
        });
        navigateToVbaOnboardingDestination(
          navigationRef.current,
          resolved.destinationId,
          resolved.snapshot,
        );
      })
      .catch((error: unknown) => {
        Logger.error(error as Error, {
          tags: { feature: 'vba-onboarding' },
          context: {
            name: 'VbaOnboardingLoading',
            data: { source },
          },
        });
        if (active && isScreenActive()) {
          setHasError(true);
        }
      });

    return (): void => {
      active = false;
    };
  }, [attempt, isScreenActive, isUnlocked, showSplash, source]);

  useEffect(() => {
    if (!isStarting || !heldResolution || !isScreenActive()) {
      return;
    }
    Logger.log('[vba-onboarding] resume', {
      source,
      snapshot: heldResolution.snapshot,
      destinationId: heldResolution.destinationId,
    });
    if (heldResolution.destinationId !== 'vendorTerms') {
      navigateToVbaOnboardingDestination(
        navigationRef.current,
        heldResolution.destinationId,
        heldResolution.snapshot,
      );
      return;
    }
    // The splash is not marked seen until vendor terms are accepted, so the
    // splash gate in navigateToVbaOnboardingDestination would open it again.
    openAsOnlyOnboardingRoute(
      navigationRef.current,
      VbaOnboardingRoutes.VENDOR_TERMS,
    );
  }, [heldResolution, isScreenActive, isStarting, source]);

  useEffect(() => {
    if (hasError) {
      endVbaCufJourney(false, VBA_CUF_END_REASON.ERROR);
    }
  }, [hasError]);

  if (hasError) {
    return <VbaOnboardingStub variant="error" onContinue={handleRetry} />;
  }

  if (showSplash) {
    return (
      <VbaSplash
        onGetStarted={handleGetStarted}
        onNotNow={handleBack}
        isLoading={isStarting}
      />
    );
  }

  return (
    <SafeAreaView
      edges={['right', 'bottom', 'left']}
      style={tw.style('flex-1 bg-default')}
      testID={VbaOnboardingLoadingSelectorsIDs.CONTAINER}
    >
      <HeaderStandardGlass
        isGlass={isGlassHeader}
        isFloating={false}
        onBack={handleBack}
        backButtonProps={{
          testID: VbaOnboardingLoadingSelectorsIDs.BACK_BUTTON,
        }}
        includesTopInset
      />
      <Box
        className="flex-1"
        alignItems={BoxAlignItems.Center}
        justifyContent={BoxJustifyContent.Center}
      >
        <VbaFoxLoader testID={VbaOnboardingLoadingSelectorsIDs.SPINNER} />
      </Box>
    </SafeAreaView>
  );
};

export default VbaOnboardingLoading;
