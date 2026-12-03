import React, { useCallback, useEffect, useState } from 'react';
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
import { setVbaSplashSeen } from '../../../../../actions/user';
import VbaOnboardingStub from './VbaOnboardingStub';
import {
  navigateToVbaOnboardingDestination,
  resolveVbaOnboarding,
  shouldShowVbaSplash,
  type ResolvedVbaOnboarding,
} from './hooks/useVbaOnboardingRouting';
import type { VbaOnboardingParamList } from './routes';
import { endVbaCufJourney, startVbaCufJourney } from './vbaCufTrace';
import { VBA_CUF_END_REASON } from './vbaCufTags';
import { useDispatch, useSelector } from 'react-redux';
import HeaderStandardGlass from '../../../../../component-library/components-temp/HeaderStandardGlass';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';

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
  const dispatch = useDispatch();
  const tw = useTailwind();
  const source = route?.params?.source ?? VBA_LOADING_SOURCE;
  const [attempt, setAttempt] = useState(0);
  const [hasError, setHasError] = useState(false);
  // First-time users see the splash in place of the fox loader. Read once, so
  // marking it seen does not swap the screen before navigation lands.
  const [showSplash] = useState(shouldShowVbaSplash);
  // The first-time destination is held until the user taps Get started.
  const [heldResolution, setHeldResolution] = useState<Extract<
    ResolvedVbaOnboarding,
    { status: 'ready' }
  > | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  // Right after a cold-start unlock the store can still hold the locked
  // keyring, and hydrate would find no wallet.
  const isUnlocked = useSelector(selectIsUnlocked);

  const handleBack = useCallback(() => {
    endVbaCufJourney(false, VBA_CUF_END_REASON.BAILED);
    navigation.goBack();
  }, [navigation]);

  // Shown once: marked seen when the splash first appears, so leaving it by
  // any route (Not now, back, a failed load) does not bring it back.
  useEffect(() => {
    if (showSplash) {
      dispatch(setVbaSplashSeen(true));
    }
  }, [dispatch, showSplash]);

  const handleGetStarted = useCallback(() => {
    setIsStarting(true);
  }, []);

  const handleRetry = useCallback(() => {
    const entrySurface = source.startsWith('vba-home-card-')
      ? 'home_card'
      : source === 'vba-action-row-details'
        ? 'money_action_row'
        : 'add_money_sheet';
    startVbaCufJourney(entrySurface);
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
        if (!active) {
          return;
        }
        if (resolved.status === 'error') {
          setHasError(true);
          return;
        }

        if (showSplash && resolved.destinationId === 'vendorTerms') {
          setHeldResolution(resolved);
          return;
        }

        Logger.log('[vba-onboarding] resume', {
          source,
          snapshot: resolved.snapshot,
          destinationId: resolved.destinationId,
        });
        navigateToVbaOnboardingDestination(
          navigation,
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
        if (active) {
          setHasError(true);
        }
      });

    return () => {
      active = false;
    };
  }, [attempt, isUnlocked, navigation, showSplash, source]);

  useEffect(() => {
    if (!isStarting || !heldResolution) {
      return;
    }
    Logger.log('[vba-onboarding] resume', {
      source,
      snapshot: heldResolution.snapshot,
      destinationId: heldResolution.destinationId,
    });
    navigateToVbaOnboardingDestination(
      navigation,
      heldResolution.destinationId,
      heldResolution.snapshot,
    );
  }, [heldResolution, isStarting, navigation, source]);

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
