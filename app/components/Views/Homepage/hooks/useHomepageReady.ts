import { useEffect, useRef, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import {
  useIsFocused,
  useNavigation,
  useRoute,
} from '@react-navigation/native';
import {
  endHomepageReadyTrace,
  resolveColdHomepageReadyTrace,
  startHomepageReadyTrace,
  type HomepageReadyContentState,
} from '../../../../core/Performance/HomepageReady';
import {
  dropUnlockToHomepageReady,
  finishUnlockToHomepageReady,
  markUnlockHomeFocused,
} from '../../../../core/Performance/unlockToHomepageReady';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import type { HomepageDeviceCapability } from '../types';

interface UseHomepageReadyOptions extends Partial<HomepageDeviceCapability> {
  contentReady: boolean;
  contentState: HomepageReadyContentState;
}

/**
 * True while `routeKey` is still the top route of its navigator. A root overlay
 * (for example the push-notification sheet) blurs Home without changing the
 * navigator's routes, so this stays true for it.
 */
const isRouteStillOnTop = (
  navigation: AppNavigationProp,
  routeKey: string,
): boolean => {
  const state = navigation.getState();
  return state?.routes[state.index]?.key === routeKey;
};

/**
 * Completes the Homepage Ready CUF when the focused homepage has usable token
 * content. It also measures warm app opens that return directly to Home.
 */
export const useHomepageReady = ({
  contentReady,
  contentState,
  hardwareTier,
  networkTier,
  networkTierResolved,
}: UseHomepageReadyOptions) => {
  const isFocused = useIsFocused();
  const navigation = useNavigation<AppNavigationProp>();
  const { key: routeKey } = useRoute();
  const lastAppStateRef = useRef<AppStateStatus>(AppState.currentState);
  const [foregroundSequence, setForegroundSequence] = useState(0);
  const hasResolvedColdTraceRef = useRef(false);

  useEffect(() => {
    if (hasResolvedColdTraceRef.current) {
      return;
    }

    hasResolvedColdTraceRef.current = true;
    resolveColdHomepageReadyTrace({ isHomepageFocused: isFocused });
  }, [isFocused]);

  // Before the effect below, so a homepage that is ready on mount is marked
  // focused before the unlock is sent.
  useEffect(() => {
    if (!isFocused) {
      return undefined;
    }
    const unlockToken = markUnlockHomeFocused();
    return () => {
      // Home blurred under a root overlay, so the user has not left it.
      if (isRouteStillOnTop(navigation, routeKey)) {
        return;
      }
      dropUnlockToHomepageReady('navigated_away', unlockToken);
    };
  }, [isFocused, navigation, routeKey]);

  useEffect(() => {
    if (isFocused && contentReady && networkTierResolved !== false) {
      endHomepageReadyTrace({
        contentState,
        ...(hardwareTier === undefined ? {} : { hardwareTier }),
        ...(networkTier === undefined ? {} : { networkTier }),
      });
      // After Homepage Ready ends, so sending the unlock is not part of it.
      finishUnlockToHomepageReady({ contentState });
    }
  }, [
    contentReady,
    contentState,
    foregroundSequence,
    hardwareTier,
    isFocused,
    networkTier,
    networkTierResolved,
  ]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextAppState) => {
      const previousAppState = lastAppStateRef.current;

      if (
        nextAppState === 'active' &&
        previousAppState === 'background' &&
        isFocused
      ) {
        startHomepageReadyTrace({
          source: 'app_open',
          appStartType: 'warm',
        });
        // Force a post-foreground commit before ending an already-ready CUF.
        setForegroundSequence((sequence) => sequence + 1);
      }

      if (!(nextAppState === 'inactive' && previousAppState === 'background')) {
        lastAppStateRef.current = nextAppState;
      }
    });

    return () => subscription.remove();
  }, [isFocused]);
};
