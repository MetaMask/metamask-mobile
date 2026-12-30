import React, {
  createContext,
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
  View,
  type NativeSyntheticEvent,
  type ScrollViewProps,
} from 'react-native';
import Animated, {
  useReducedMotion,
  useSharedValue,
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
  PULL_REFRESH_THRESHOLD,
  REFRESH_OUTRO_DURATION_MS,
  REFRESH_OUTRO_LEAD_IN_DURATION_MS,
} from './pullToRefreshConstants';
import FoxRefreshControl, {
  type PullProgressEvent,
  type PullStateChangeEvent,
} from './specs/FoxRefreshControlNativeComponent';
import { usePullToRefreshFoxKillSwitch } from './usePullToRefreshFoxKillSwitch';
import { usePullToRefreshRive } from './usePullToRefreshRive';

const FallbackNavigationContext = createContext<
  NavigationProp<ParamListBase> | undefined
>(undefined);
const SafeNavigationContext = NavigationContext ?? FallbackNavigationContext;

const renderDirectScrollComponent = (
  props: ScrollViewProps & { ref?: React.Ref<ScrollView> },
): React.JSX.Element => <ScrollView {...props} />;

const renderDirectAnimatedScrollComponent = (
  props: ScrollViewProps & { ref?: React.Ref<ScrollView> },
): React.JSX.Element => <Animated.ScrollView {...props} />;

interface RefreshAttempt {
  mode: 'rive' | 'native';
}

/**
 * Container-agnostic pull-to-refresh primitive backed by the custom Fabric
 * `FoxRefreshControl` native component. Preserves native scroll bounce /
 * overscroll on both platforms while hosting the Fox Rive animation and its
 * outro, and falls back to the platform `RefreshControl` when Rive is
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
  const isIos = Platform.OS === 'ios';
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
  const [nativeHolding, setNativeHolding] = useState(false);
  const [isRefreshLocked, setIsRefreshLocked] = useState(false);
  const outroTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const pullDistance = useSharedValue(0);
  const pullProgress = useSharedValue(0);
  const refreshingShared = useSharedValue(refreshing);
  const refreshLock = useSharedValue(false);
  const indicatorOutroActive = useSharedValue(false);
  const refreshCommitRequested = useSharedValue(false);

  const {
    canRenderRive,
    bindingReady,
    hasRiveError,
    instance,
    riveFile,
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

  const unlockAfterOutro = useCallback(() => {
    cancelOutroTimer();
    refreshLock.value = false;
    indicatorOutroActive.value = false;
    pullDistance.value = 0;
    pullProgress.value = 0;
    setIsRefreshLocked(false);
  }, [
    cancelOutroTimer,
    indicatorOutroActive,
    pullDistance,
    pullProgress,
    refreshLock,
  ]);

  const startOutroLock = useCallback(() => {
    refreshLock.value = true;
    indicatorOutroActive.value = true;
    refreshCommitRequested.value = false;
    setIsRefreshLocked(true);
    cancelOutroTimer();
    outroTimerRef.current = setTimeout(() => {
      // Release native hold inset/translation after the Fox outro lead-in.
      // Native retracts in a single spring and emits `idle` when settled.
      setNativeHolding(false);
      outroTimerRef.current = setTimeout(() => {
        unlockAfterOutro();
      }, REFRESH_OUTRO_DURATION_MS);
    }, REFRESH_OUTRO_LEAD_IN_DURATION_MS);
  }, [
    cancelOutroTimer,
    indicatorOutroActive,
    refreshCommitRequested,
    refreshLock,
    unlockAfterOutro,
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
    pullDistance.value = 0;
    pullProgress.value = 0;
  }, [pullDistance, pullProgress, writeRiveProgress, writeRivePulling]);

  const finishRiveRefresh = useCallback(() => {
    refreshingShared.value = false;
    writeRiveRefreshing(false);
    writeRiveProgress(0);
    if (riveViewRef || refreshCommitRequested.value) {
      startOutroLock();
    } else {
      setNativeHolding(false);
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
        refreshCommitRequested.value = true;
        setNativeHolding(true);
        writeRiveRefreshing(true);
        writeRivePulling(false);
      }
      fireImpact(ImpactMoment.PullToRefresh);

      try {
        const result = onRefresh();
        if (result) {
          announceRefreshStart();
          const finish = (): void => {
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
      refreshCommitRequested,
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
      setIsRefreshLocked(false);
      setNativeHolding(true);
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
    refreshCommitRequested,
    refreshingShared,
    riveViewRef,
    refreshLock,
    writeRiveProgress,
    writeRivePulling,
    writeRiveRefreshing,
  ]);

  const handleNativePullProgress = useCallback(
    (event: NativeSyntheticEvent<PullProgressEvent>): void => {
      const { progress, distance, isPulling } = event.nativeEvent;
      pullProgress.value = progress;
      pullDistance.value = distance;
      if (isPulling) {
        writeRiveProgress(progress);
      }
    },
    [pullDistance, pullProgress, writeRiveProgress],
  );

  const handleNativePullStateChange = useCallback(
    (event: NativeSyntheticEvent<PullStateChangeEvent>) => {
      const { state } = event.nativeEvent;
      if (state === 'pulling') {
        indicatorOutroActive.value = false;
        writeRivePulling(true);
      } else if (state === 'threshold') {
        fireImpact(ImpactMoment.PullToRefreshEngage);
      } else if (state === 'cancelled') {
        resetRivePull();
      } else if (state === 'idle' && refreshLock.value) {
        unlockAfterOutro();
      }
    },
    [
      indicatorOutroActive,
      refreshLock,
      resetRivePull,
      unlockAfterOutro,
      writeRivePulling,
    ],
  );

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
      tintColor={colors.icon.default}
      colors={[colors.primary.default]}
      testID={nativeRefreshEnabled ? PullToRefreshTestIds.FALLBACK : undefined}
    />
  );

  const renderScrollComponent = externalScrollY
    ? renderDirectAnimatedScrollComponent
    : renderDirectScrollComponent;

  const scrollProps: PullToRefreshScrollProps = {
    ...((isFoxKillSwitchActive || !externalScrollY) && onScroll
      ? { onScroll, scrollEventThrottle: 16 }
      : {}),
    ...(!isIos && !isFoxKillSwitchActive && !nativeRefreshEnabled
      ? { nestedScrollEnabled: true }
      : {}),
    bounces,
    overScrollMode,
    accessibilityActions,
    accessibilityState,
    onAccessibilityAction: handleAccessibilityAction,
  };

  if (isFoxKillSwitchActive) {
    return (
      <>
        {children({
          scrollProps,
          refreshControl: fallbackRefreshControl,
          isCustomGestureActive: false,
          renderScrollComponent,
        })}
      </>
    );
  }

  const indicatorNode =
    canRenderRive && riveFile && instance ? (
      <PullToRefreshIndicator
        riveFile={riveFile}
        instance={instance}
        setHybridRef={setHybridRef}
        onError={handleRiveError}
        pullProgress={pullProgress}
        refreshingShared={refreshingShared}
        indicatorOutroActive={indicatorOutroActive}
        refreshCommitRequested={refreshCommitRequested}
        indicatorBottomInset={indicatorBottomInset}
      />
    ) : null;

  if (nativeRefreshEnabled) {
    return (
      <>
        {children({
          scrollProps,
          refreshControl: fallbackRefreshControl,
          isCustomGestureActive: false,
          renderScrollComponent,
        })}
      </>
    );
  }

  const nativeControlRefreshing = refreshing || nativeHolding;
  const nativeControlEnabled =
    isActive && isScreenFocused && useCustomGesture && !isRefreshLocked;

  if (isIos) {
    const iosFoxRefreshControl = (
      <FoxRefreshControl
        style={tw.style('absolute top-0 left-0 right-0 h-0 overflow-visible')}
        refreshing={nativeControlRefreshing}
        enabled={nativeControlEnabled}
        pullThreshold={PULL_REFRESH_THRESHOLD}
        holdHeight={refreshHoldDistance}
        indicatorTopInset={refreshControlTopInset}
        onPullProgress={handleNativePullProgress}
        onRefresh={commitRefresh}
        onPullStateChange={handleNativePullStateChange}
      >
        {indicatorNode}
      </FoxRefreshControl>
    );

    return (
      <>
        {children({
          scrollProps,
          refreshControl: iosFoxRefreshControl,
          isCustomGestureActive: useCustomGesture,
          renderScrollComponent,
        })}
      </>
    );
  }

  // Android: ScrollView clones `refreshControl` and replaces its children with
  // the inner ScrollView, so we wrap [scrollable, indicator] directly in
  // FoxRefreshControl (a NestedScrollingParent3 container). Rendering the
  // indicator second guarantees it paints above the ScrollView background
  // without relying on `zIndex` (which reorders Fabric native child indices).
  // `collapsable={false}` prevents Fabric view-flattening from collapsing
  // either wrapper.
  return (
    <FoxRefreshControl
      style={tw.style('flex-1')}
      refreshing={nativeControlRefreshing}
      enabled={nativeControlEnabled}
      pullThreshold={PULL_REFRESH_THRESHOLD}
      holdHeight={refreshHoldDistance}
      indicatorTopInset={indicatorTopInset}
      onPullProgress={handleNativePullProgress}
      onRefresh={commitRefresh}
      onPullStateChange={handleNativePullStateChange}
    >
      <View collapsable={false} style={tw.style('flex-1')}>
        {children({
          scrollProps,
          refreshControl: undefined,
          isCustomGestureActive: useCustomGesture,
          renderScrollComponent,
        })}
      </View>
      <View
        collapsable={false}
        pointerEvents="none"
        style={[
          tw.style('absolute left-0 right-0'),
          {
            top: indicatorTopInset,
            height: refreshHoldDistance,
          },
        ]}
      >
        {indicatorNode}
      </View>
    </FoxRefreshControl>
  );
};

PullToRefresh.displayName = 'PullToRefresh';

export default PullToRefresh;
