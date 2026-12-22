import React, {
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AccessibilityInfo,
  Platform,
  RefreshControl,
  ScrollView,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewProps,
} from 'react-native';
import { type Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  type SharedValue,
  useAnimatedRef,
  useAnimatedStyle,
  useReducedMotion,
  useScrollOffset,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import {
  NavigationContext,
  type NavigationProp,
  type ParamListBase,
} from '@react-navigation/native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../locales/i18n';
import { useNetworkTier } from '../../../hooks/useNetworkTier';
import { getHardwareTier } from '../../../util/deviceCapability';
import { fireImpact, ImpactMoment } from '../../../util/haptics';
import Logger from '../../../util/Logger';
import { useTheme } from '../../../util/theme';
import PullToRefreshIndicator from './PullToRefreshIndicator';
import { PullToRefreshTestIds } from './PullToRefresh.testIds';
import type {
  PullToRefreshProps,
  PullToRefreshScrollProps,
} from './PullToRefresh.types';
import {
  getRefreshHoldDistance,
  PULL_REFRESH_OUTRO_SPRING,
  REFRESH_OUTRO_DURATION_MS,
  REFRESH_OUTRO_LEAD_IN_DURATION_MS,
} from './pullToRefreshConstants';
import {
  type PullToRefreshGestureState,
  usePullToRefreshGesture,
} from './usePullToRefreshGesture';
import { usePullToRefreshFoxKillSwitch } from './usePullToRefreshFoxKillSwitch';
import { usePullToRefreshRive } from './usePullToRefreshRive';

const FallbackNavigationContext = createContext<
  NavigationProp<ParamListBase> | undefined
>(undefined);
const SafeNavigationContext = NavigationContext ?? FallbackNavigationContext;

interface PullToRefreshScrollContextValue {
  scrollViewNativeGesture?: ReturnType<typeof Gesture.Native>;
  internalScrollY?: SharedValue<number>;
}

const PullToRefreshScrollContext =
  createContext<PullToRefreshScrollContextValue | null>(null);

const PullToRefreshScrollComponent = forwardRef<ScrollView, ScrollViewProps>(
  (props, ref) => {
    const scrollContext = useContext(PullToRefreshScrollContext);
    const animatedScrollRef = useAnimatedRef<ScrollView>();
    // An external scroll value can be driven by a caller's scroll worklet.
    const ScrollComponent =
      scrollContext && !scrollContext.internalScrollY
        ? Animated.ScrollView
        : ScrollView;

    // Track scroll offset directly on the UI thread when the caller does not
    // supply an external Reanimated `scrollY` shared value. This avoids JS
    // `onScroll` throttle lag when scrolling back to the top in one drag.
    useScrollOffset(
      scrollContext?.internalScrollY ? animatedScrollRef : null,
      scrollContext?.internalScrollY,
    );

    const mergedRef = useCallback(
      (node: ScrollView | null) => {
        if (typeof animatedScrollRef === 'function') {
          animatedScrollRef(node);
        }

        if (typeof ref === 'function') {
          ref(node);
        } else if (ref) {
          ref.current = node;
        }
      },
      [animatedScrollRef, ref],
    );

    if (!scrollContext?.scrollViewNativeGesture) {
      return <ScrollComponent ref={mergedRef} {...props} />;
    }

    return (
      <GestureDetector gesture={scrollContext.scrollViewNativeGesture}>
        <ScrollComponent ref={mergedRef} {...props} />
      </GestureDetector>
    );
  },
);

PullToRefreshScrollComponent.displayName = 'PullToRefreshScrollComponent';

const renderPullToRefreshScrollComponent = (
  props: ScrollViewProps & { ref?: React.Ref<ScrollView> },
) => <PullToRefreshScrollComponent {...props} />;

const renderDirectScrollComponent = (
  props: ScrollViewProps & { ref?: React.Ref<ScrollView> },
) => <ScrollView {...props} />;

const renderDirectAnimatedScrollComponent = (
  props: ScrollViewProps & { ref?: React.Ref<ScrollView> },
) => <Animated.ScrollView {...props} />;

interface RefreshAttempt {
  mode: 'rive' | 'native';
}

/**
 * Container-agnostic pull-to-refresh primitive that drives the Fox Rive
 * animation and falls back to the native `RefreshControl` when Rive is
 * inactive, disabled by device/network/accessibility constraints, or fails.
 */
const PullToRefresh = ({
  children,
  refreshing,
  onRefresh,
  indicatorTopInset = 0,
  refreshControlTopInset = indicatorTopInset,
  indicatorBottomInset = 0,
  scrollY: externalScrollY,
  topScrollOffset = 0,
  isActive = true,
  onScroll,
  bounces,
  overScrollMode,
  accessibilityActions: callerAccessibilityActions,
  accessibilityState: callerAccessibilityState,
  onAccessibilityAction: callerOnAccessibilityAction,
  refreshingAnnouncement,
  updatedAnnouncement,
}: PullToRefreshProps): React.JSX.Element => {
  const tw = useTailwind();
  const { colors } = useTheme();
  const refreshHoldDistance = getRefreshHoldDistance(indicatorBottomInset);
  const hardwareTier = useMemo(() => getHardwareTier(), []);
  const networkTier = useNetworkTier();
  const prefersReducedMotion = useReducedMotion();
  const [screenReaderEnabled, setScreenReaderEnabled] = useState(false);
  const navigation = useContext(SafeNavigationContext);
  const [isScreenFocused, setIsScreenFocused] = useState<boolean>(() =>
    typeof navigation?.isFocused === 'function' ? navigation.isFocused() : true,
  );

  useEffect(() => {
    if (!navigation || typeof navigation.addListener !== 'function') {
      setIsScreenFocused(true);
      return undefined;
    }

    setIsScreenFocused(
      typeof navigation.isFocused === 'function'
        ? navigation.isFocused()
        : true,
    );

    const unsubscribeFocus = navigation.addListener('focus', () => {
      setIsScreenFocused(true);
    });
    const unsubscribeBlur = navigation.addListener('blur', () => {
      setIsScreenFocused(false);
    });

    return (): void => {
      unsubscribeFocus?.();
      unsubscribeBlur?.();
    };
  }, [navigation]);

  // Latch on mount so a mid-session flag update never remounts the scroll subtree.
  const liveFoxKillSwitchActive = usePullToRefreshFoxKillSwitch();
  const [isFoxKillSwitchActive] = useState(liveFoxKillSwitchActive);

  const isRiveEligible =
    !isFoxKillSwitchActive &&
    !prefersReducedMotion &&
    !screenReaderEnabled &&
    networkTier !== 'NONE' &&
    !(hardwareTier === 'LOW' && networkTier === 'SLOW_CELLULAR');

  const shouldUseRive = isActive && isScreenFocused && isRiveEligible;

  const previousRefreshingRef = useRef(refreshing);
  const refreshAnnouncementStateRef = useRef<'idle' | 'refreshing'>(
    refreshing ? 'refreshing' : 'idle',
  );
  const screenReaderEnabledRef = useRef(false);
  const activeRefreshRef = useRef<RefreshAttempt | null>(null);
  const [controlledAttempt, setControlledAttempt] =
    useState<RefreshAttempt | null>(null);
  const outroTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previousTopScrollOffsetRef = useRef(topScrollOffset);

  const internalScrollY = useSharedValue(topScrollOffset);
  const topScrollOffsetShared = useSharedValue(topScrollOffset);
  const activeScrollY = externalScrollY ?? internalScrollY;
  const pullDistance = useSharedValue(0);
  const pullProgress = useSharedValue(0);
  const initialTouchY = useSharedValue(0);
  const initialTouchX = useSharedValue(0);
  const activationTranslationY = useSharedValue<number | null>(null);
  const gestureType = useSharedValue<'pending' | 'active' | null>(null);
  const pullingStateSent = useSharedValue(false);
  const refreshingShared = useSharedValue(refreshing);
  const refreshLock = useSharedValue(false);
  const indicatorOutroActive = useSharedValue(false);
  const refreshCommitRequested = useSharedValue(false);
  const thresholdHapticSent = useSharedValue(false);

  useEffect(() => {
    topScrollOffsetShared.value = topScrollOffset;

    if (
      !externalScrollY &&
      internalScrollY.value === previousTopScrollOffsetRef.current
    ) {
      internalScrollY.value = topScrollOffset;
    }
    previousTopScrollOffsetRef.current = topScrollOffset;
  }, [
    externalScrollY,
    internalScrollY,
    previousTopScrollOffsetRef,
    topScrollOffset,
    topScrollOffsetShared,
  ]);

  const {
    canRenderRive,
    bindingReady,
    hasRiveError,
    instance,
    riveFile,
    riveReadyShared,
    riveViewRef,
    setHybridRef,
    handleRiveError,
    writeRivePulling,
    writeRiveProgress,
    writeRiveRefreshing,
  } = usePullToRefreshRive({
    enabled: shouldUseRive,
    pullDistance,
  });

  useEffect(() => {
    let isMounted = true;
    const handleScreenReaderChange = (enabled: boolean): void => {
      if (isMounted && screenReaderEnabledRef.current !== enabled) {
        screenReaderEnabledRef.current = enabled;
        setScreenReaderEnabled(enabled);
      }
    };

    AccessibilityInfo.isScreenReaderEnabled()
      .then(handleScreenReaderChange)
      .catch(() => undefined);

    const subscription = AccessibilityInfo.addEventListener(
      'screenReaderChanged',
      handleScreenReaderChange,
    );

    return (): void => {
      isMounted = false;
      subscription.remove();
    };
  }, []);

  const announceRefreshStart = useCallback(() => {
    if (refreshAnnouncementStateRef.current === 'refreshing') {
      return;
    }

    refreshAnnouncementStateRef.current = 'refreshing';
    AccessibilityInfo.announceForAccessibility(
      refreshingAnnouncement ?? strings('common.refreshing'),
    );
  }, [refreshingAnnouncement]);

  const announceRefreshComplete = useCallback(() => {
    if (refreshAnnouncementStateRef.current === 'idle') {
      return;
    }

    refreshAnnouncementStateRef.current = 'idle';
    AccessibilityInfo.announceForAccessibility(
      updatedAnnouncement ?? strings('common.updated'),
    );
  }, [updatedAnnouncement]);

  const cancelOutroTimer = useCallback(() => {
    if (outroTimerRef.current) {
      clearTimeout(outroTimerRef.current);
      outroTimerRef.current = null;
    }
  }, []);

  const startOutroLock = useCallback(() => {
    refreshLock.value = true;
    indicatorOutroActive.value = true;
    refreshCommitRequested.value = false;
    cancelOutroTimer();
    outroTimerRef.current = setTimeout(() => {
      pullDistance.value = withSpring(0, PULL_REFRESH_OUTRO_SPRING);
      outroTimerRef.current = setTimeout(() => {
        refreshLock.value = false;
        indicatorOutroActive.value = false;
        pullDistance.value = 0;
        outroTimerRef.current = null;
      }, REFRESH_OUTRO_DURATION_MS);
    }, REFRESH_OUTRO_LEAD_IN_DURATION_MS);
  }, [
    cancelOutroTimer,
    indicatorOutroActive,
    pullDistance,
    refreshCommitRequested,
    refreshLock,
  ]);

  useEffect(
    () => () => {
      activeRefreshRef.current = null;
      cancelOutroTimer();
    },
    [cancelOutroTimer],
  );

  const resetRivePull = useCallback(() => {
    writeRivePulling(false);
    writeRiveProgress(0);
  }, [writeRiveProgress, writeRivePulling]);

  const finishRiveRefresh = useCallback(() => {
    refreshingShared.value = false;
    writeRiveRefreshing(false);
    writeRiveProgress(0);
    if (riveViewRef || refreshCommitRequested.value) {
      startOutroLock();
    }
  }, [
    refreshCommitRequested,
    refreshingShared,
    riveViewRef,
    startOutroLock,
    writeRiveProgress,
    writeRiveRefreshing,
  ]);

  const finishAttempt = useCallback(
    (attempt: RefreshAttempt) => {
      if (activeRefreshRef.current !== attempt) {
        return;
      }

      activeRefreshRef.current = null;
      if (previousRefreshingRef.current) {
        // A controlled refresh is still visible. Its falling edge will retract
        // the indicator, but it cannot finish an in-flight handler.
        return;
      }

      if (attempt.mode === 'rive') {
        finishRiveRefresh();
      } else {
        refreshingShared.value = false;
      }
      announceRefreshComplete();
    },
    [announceRefreshComplete, finishRiveRefresh, refreshingShared],
  );

  const startRefresh = useCallback(
    (mode: RefreshAttempt['mode']): void => {
      if (
        activeRefreshRef.current ||
        (mode === 'rive' && (refreshingShared.value || refreshLock.value))
      ) {
        return;
      }

      const attempt: RefreshAttempt = { mode };
      activeRefreshRef.current = attempt;
      refreshingShared.value = true;

      if (mode === 'rive') {
        pullDistance.value = withTiming(refreshHoldDistance, {
          duration: 200,
        });
        writeRiveRefreshing(true);
        writeRivePulling(false);
      }
      fireImpact(ImpactMoment.PullToRefresh);

      try {
        const result = onRefresh();
        if (result) {
          announceRefreshStart();
          const finish = () => {
            if (activeRefreshRef.current !== attempt) {
              return;
            }
            if (previousRefreshingRef.current) {
              finishAttempt(attempt);
            } else {
              // A fast refresh may batch the caller's busy and outcome updates.
              // Reconcile after commit so the announcement sees that outcome.
              setControlledAttempt(attempt);
            }
          };
          result.then(finish, finish);
          return;
        }
        // Reconcile void handlers after React commits the caller's prop update,
        // even if the handler never made refreshing true.
        setControlledAttempt(attempt);
      } catch (error) {
        Logger.error(error as Error, 'PullToRefresh: refresh failed to start');
        finishAttempt(attempt);
      }
    },
    [
      announceRefreshStart,
      finishAttempt,
      onRefresh,
      pullDistance,
      refreshHoldDistance,
      refreshLock,
      refreshingShared,
      writeRivePulling,
      writeRiveRefreshing,
    ],
  );

  const commitRefresh = useCallback(() => {
    startRefresh('rive');
  }, [startRefresh]);

  useEffect(() => {
    const wasRefreshing = previousRefreshingRef.current;
    previousRefreshingRef.current = refreshing;
    const attempt = activeRefreshRef.current;

    if (attempt) {
      if (attempt === controlledAttempt) {
        if (refreshing) {
          announceRefreshStart();
        } else {
          finishAttempt(attempt);
        }
      }
      return;
    }

    refreshingShared.value = refreshing;
    if (refreshing && !wasRefreshing) {
      announceRefreshStart();
    }

    if (refreshing && riveViewRef) {
      cancelOutroTimer();
      refreshLock.value = false;
      indicatorOutroActive.value = false;
      refreshCommitRequested.value = false;
      pullDistance.value = withTiming(refreshHoldDistance, {
        duration: 200,
      });
      writeRivePulling(false);
      writeRiveRefreshing(true);
      writeRiveProgress(0);
    } else if (wasRefreshing && !refreshing) {
      finishRiveRefresh();
      announceRefreshComplete();
    }
  }, [
    refreshing,
    announceRefreshComplete,
    announceRefreshStart,
    cancelOutroTimer,
    controlledAttempt,
    finishAttempt,
    finishRiveRefresh,
    indicatorOutroActive,
    pullDistance,
    refreshCommitRequested,
    refreshHoldDistance,
    refreshingShared,
    riveViewRef,
    refreshLock,
    writeRiveProgress,
    writeRivePulling,
    writeRiveRefreshing,
  ]);

  const cancelPull = useCallback(() => {
    resetRivePull();
  }, [resetRivePull]);

  const triggerThresholdHaptic = useCallback(() => {
    fireImpact(ImpactMoment.PullToRefreshEngage);
  }, []);

  const gestureState: PullToRefreshGestureState = {
    scrollY: activeScrollY,
    pullDistance,
    pullProgress,
    initialTouchY,
    initialTouchX,
    activationTranslationY,
    gestureType,
    pullingStateSent,
    riveReady: riveReadyShared,
    refreshing: refreshingShared,
    refreshLock,
    indicatorOutroActive,
    refreshCommitRequested,
    thresholdHapticSent,
    topScrollOffset: topScrollOffsetShared,
  };

  const { combinedGesture, scrollViewNativeGesture } = usePullToRefreshGesture({
    state: gestureState,
    refreshHoldDistance,
    onCancel: cancelPull,
    onCommit: commitRefresh,
    onThreshold: triggerThresholdHaptic,
    writeRivePulling,
    writeRiveProgress,
  });

  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      internalScrollY.value = event.nativeEvent.contentOffset.y;
      onScroll?.(event);
    },
    [internalScrollY, onScroll],
  );

  const contentAnimatedStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateY: Math.max(pullDistance.value, 0),
      },
    ],
  }));

  const useCustomGesture = canRenderRive && bindingReady;
  const accessibilityActions = useMemo(() => {
    if (!useCustomGesture) {
      return callerAccessibilityActions;
    }

    const actions = callerAccessibilityActions ?? [];
    if (actions.some(({ name }) => name === 'activate')) {
      return actions;
    }

    return [...actions, { name: 'activate' }];
  }, [callerAccessibilityActions, useCustomGesture]);

  const accessibilityState = useCustomGesture
    ? { ...callerAccessibilityState, busy: refreshing }
    : callerAccessibilityState;

  const handleAccessibilityAction = useCallback(
    (
      event: Parameters<
        NonNullable<ScrollViewProps['onAccessibilityAction']>
      >[0],
    ) => {
      callerOnAccessibilityAction?.(event);
      if (useCustomGesture && event.nativeEvent.actionName === 'activate') {
        commitRefresh();
      }
    },
    [callerOnAccessibilityAction, commitRefresh, useCustomGesture],
  );

  // Keep the same ScrollView subtree when fallback eligibility changes. On
  // Android honors `enabled`; iOS needs bouncing disabled whenever the
  // native control is inactive, including before Rive binds and on blur.
  const nativeRefreshEnabled =
    isActive && isScreenFocused && (!isRiveEligible || hasRiveError);

  const handleNativeRefresh = useCallback(() => {
    startRefresh('native');
  }, [startRefresh]);

  const fallbackRefreshControl = (
    <RefreshControl
      enabled={nativeRefreshEnabled}
      progressViewOffset={refreshControlTopInset}
      refreshing={nativeRefreshEnabled && refreshing}
      onRefresh={nativeRefreshEnabled ? handleNativeRefresh : undefined}
      tintColor={nativeRefreshEnabled ? colors.icon.default : 'transparent'}
      colors={[colors.primary.default]}
      testID={nativeRefreshEnabled ? PullToRefreshTestIds.FALLBACK : undefined}
    />
  );

  const scrollProps: PullToRefreshScrollProps = {
    ...(externalScrollY
      ? {}
      : isFoxKillSwitchActive
        ? onScroll
          ? { onScroll, scrollEventThrottle: 16 }
          : {}
        : { onScroll: handleScroll, scrollEventThrottle: 16 }),
    bounces:
      useCustomGesture || (Platform.OS === 'ios' && !nativeRefreshEnabled)
        ? false
        : bounces,
    overScrollMode: useCustomGesture ? 'never' : overScrollMode,
    accessibilityActions,
    accessibilityState,
    onAccessibilityAction: handleAccessibilityAction,
  };

  const scrollComponentContextValue =
    useMemo<PullToRefreshScrollContextValue | null>(
      () =>
        isFoxKillSwitchActive
          ? null
          : {
              scrollViewNativeGesture,
              internalScrollY: externalScrollY ? undefined : internalScrollY,
            },
      [
        externalScrollY,
        internalScrollY,
        isFoxKillSwitchActive,
        scrollViewNativeGesture,
      ],
    );

  if (isFoxKillSwitchActive) {
    return (
      <>
        {children({
          scrollProps,
          refreshControl: fallbackRefreshControl,
          isCustomGestureActive: false,
          renderScrollComponent: externalScrollY
            ? renderDirectAnimatedScrollComponent
            : renderDirectScrollComponent,
        })}
      </>
    );
  }

  return (
    <PullToRefreshScrollContext.Provider value={scrollComponentContextValue}>
      <Animated.View style={tw.style('flex-1')}>
        <Animated.View style={[tw.style('flex-1'), contentAnimatedStyle]}>
          <GestureDetector gesture={combinedGesture}>
            {children({
              scrollProps,
              refreshControl: fallbackRefreshControl,
              isCustomGestureActive: useCustomGesture,
              renderScrollComponent: renderPullToRefreshScrollComponent,
            })}
          </GestureDetector>
        </Animated.View>
        {canRenderRive && riveFile && instance ? (
          <PullToRefreshIndicator
            riveFile={riveFile}
            instance={instance}
            setHybridRef={setHybridRef}
            onError={handleRiveError}
            pullDistance={pullDistance}
            pullProgress={pullProgress}
            refreshingShared={refreshingShared}
            indicatorOutroActive={indicatorOutroActive}
            refreshCommitRequested={refreshCommitRequested}
            indicatorTopInset={indicatorTopInset}
            indicatorBottomInset={indicatorBottomInset}
          />
        ) : null}
      </Animated.View>
    </PullToRefreshScrollContext.Provider>
  );
};

PullToRefresh.displayName = 'PullToRefresh';

export default PullToRefresh;
