import { useMemo } from 'react';
import { Platform } from 'react-native';
import { Gesture } from 'react-native-gesture-handler';
import { type SharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import {
  getResistedPullDistance,
  PULL_MOVE_ACTIVATION,
  PULL_REFRESH_THRESHOLD,
  SCROLL_TOP_THRESHOLD,
} from './pullToRefreshConstants';

export interface UsePullToRefreshGestureOptions {
  state: PullToRefreshGestureState;
  refreshHoldDistance?: number;
  onCancel: () => void;
  onCommit: () => void;
  onThreshold: () => void;
  writeRivePulling: (value: boolean) => void;
  writeRiveProgress: (value: number) => void;
}

export interface PullToRefreshGestureState {
  scrollY: SharedValue<number>;
  pullDistance: SharedValue<number>;
  pullProgress: SharedValue<number>;
  initialTouchY: SharedValue<number>;
  initialTouchX: SharedValue<number>;
  activationTranslationY: SharedValue<number | null>;
  gestureType: SharedValue<'pending' | 'active' | null>;
  pullingStateSent: SharedValue<boolean>;
  riveReady: SharedValue<boolean>;
  refreshing: SharedValue<boolean>;
  refreshLock: SharedValue<boolean>;
  indicatorOutroActive: SharedValue<boolean>;
  refreshCommitRequested: SharedValue<boolean>;
  thresholdHapticSent: SharedValue<boolean>;
  topScrollOffset: SharedValue<number>;
}

export interface UsePullToRefreshGestureResult {
  combinedGesture:
    | ReturnType<typeof Gesture.Simultaneous>
    | ReturnType<typeof Gesture.Pan>;
  scrollViewNativeGesture: ReturnType<typeof Gesture.Native>;
}

export const usePullToRefreshGesture = ({
  state,
  refreshHoldDistance = PULL_REFRESH_THRESHOLD,
  onCancel,
  onCommit,
  onThreshold,
  writeRivePulling,
  writeRiveProgress,
}: UsePullToRefreshGestureOptions): UsePullToRefreshGestureResult => {
  const gestureState = { ...state };
  const scrollViewNativeGesture = useMemo(() => Gesture.Native(), []);
  const isIos = Platform.OS === 'ios';

  // Not wrapped in useMemo: the React Compiler memoizes this gesture, and a
  // manual useMemo could not be preserved because its worklets capture shared
  // values tracked by the compiler.
  //
  // On iOS, UIScrollView + transparent UIRefreshControl handle scrolling,
  // native rubber-band bounce, and refresh commits; fail immediately so the
  // Pan gesture never competes with UIScrollView.
  const pullGesture = Gesture.Pan()
    .manualActivation(true)
    .simultaneousWithExternalGesture(scrollViewNativeGesture)
    .onTouchesDown((event, stateManager) => {
      'worklet';
      if (
        isIos ||
        !gestureState.riveReady.value ||
        gestureState.refreshing.value ||
        gestureState.refreshLock.value
      ) {
        stateManager.fail();
        return;
      }

      const touch = event.allTouches[0];
      if (!touch) {
        stateManager.fail();
        return;
      }

      const isAtTop =
        gestureState.scrollY.value <=
        gestureState.topScrollOffset.value + SCROLL_TOP_THRESHOLD;

      gestureState.gestureType.value = 'pending';
      gestureState.pullingStateSent.value = false;
      gestureState.indicatorOutroActive.value = false;
      gestureState.refreshCommitRequested.value = false;
      gestureState.thresholdHapticSent.value = false;
      gestureState.initialTouchY.value = touch.y;
      gestureState.initialTouchX.value = touch.x;
      gestureState.activationTranslationY.value = isAtTop ? 0 : null;
      gestureState.pullDistance.value = 0;
      gestureState.pullProgress.value = 0;
    })
    .onTouchesMove((event, stateManager) => {
      'worklet';
      if (
        Platform.OS === 'ios' ||
        gestureState.gestureType.value !== 'pending'
      ) {
        return;
      }

      const touch = event.allTouches[0];
      if (!touch) {
        gestureState.gestureType.value = null;
        stateManager.fail();
        return;
      }

      const deltaY = touch.y - gestureState.initialTouchY.value;
      const deltaX = Math.abs(touch.x - gestureState.initialTouchX.value);
      const isAtTop =
        gestureState.scrollY.value <=
        gestureState.topScrollOffset.value + SCROLL_TOP_THRESHOLD;

      if (!isAtTop) {
        if (
          (deltaX > PULL_MOVE_ACTIVATION && deltaX > Math.abs(deltaY)) ||
          deltaY < -PULL_MOVE_ACTIVATION
        ) {
          gestureState.gestureType.value = null;
          gestureState.pullingStateSent.value = false;
          stateManager.fail();
          return;
        }

        // Re-anchor while scrolling back toward the top so pre-top travel is
        // not counted toward pull-to-refresh activation or progress.
        gestureState.initialTouchY.value = touch.y;
        gestureState.initialTouchX.value = touch.x;
        gestureState.activationTranslationY.value = null;
        return;
      }

      // When the drag started below the top (`activationTranslationY === null`),
      // the user is already scrolling downward — activate as soon as the list
      // reaches the top instead of requiring another dead-zone past top.
      const activationThreshold =
        gestureState.activationTranslationY.value === null
          ? 0
          : PULL_MOVE_ACTIVATION;

      if (deltaY > activationThreshold && deltaY > deltaX) {
        gestureState.gestureType.value = 'active';
        gestureState.pullingStateSent.value = false;
        stateManager.activate();
      } else if (
        deltaX > PULL_MOVE_ACTIVATION ||
        deltaY < -PULL_MOVE_ACTIVATION
      ) {
        gestureState.gestureType.value = null;
        gestureState.pullingStateSent.value = false;
        stateManager.fail();
      }
    })
    .onUpdate((event) => {
      'worklet';
      if (gestureState.gestureType.value !== 'active') {
        return;
      }

      // Explicit check: React Compiler cannot lower `??=`, which would bail
      // out of memoizing this hook and recreate Gesture.Pan() on every render.
      let baselineY = gestureState.activationTranslationY.value;
      if (baselineY === null) {
        baselineY = event.translationY;
        gestureState.activationTranslationY.value = baselineY;
      }

      const effectiveTranslationY = event.translationY - baselineY;

      if (effectiveTranslationY < 0) {
        gestureState.gestureType.value = null;
        gestureState.pullingStateSent.value = false;
        gestureState.refreshCommitRequested.value = false;
        gestureState.pullDistance.value = withTiming(0, { duration: 200 });
        gestureState.pullProgress.value = withTiming(0, { duration: 200 });
        scheduleOnRN(onCancel);
        return;
      }

      const nextProgress = Math.min(
        Math.max((effectiveTranslationY / PULL_REFRESH_THRESHOLD) * 100, 0),
        100,
      );
      gestureState.pullDistance.value = getResistedPullDistance(
        effectiveTranslationY,
      );
      gestureState.pullProgress.value = nextProgress;
      if (nextProgress >= 100 && !gestureState.thresholdHapticSent.value) {
        gestureState.thresholdHapticSent.value = true;
        scheduleOnRN(onThreshold);
      }
      if (!gestureState.pullingStateSent.value) {
        gestureState.pullingStateSent.value = true;
        scheduleOnRN(writeRivePulling, true);
      }
      scheduleOnRN(writeRiveProgress, nextProgress);
    })
    .onEnd((event) => {
      'worklet';
      if (gestureState.gestureType.value !== 'active') {
        gestureState.gestureType.value = null;
        gestureState.pullingStateSent.value = false;
        return;
      }

      const effectiveTranslationY =
        gestureState.activationTranslationY.value === null
          ? 0
          : event.translationY - gestureState.activationTranslationY.value;

      if (effectiveTranslationY >= PULL_REFRESH_THRESHOLD) {
        if (!gestureState.thresholdHapticSent.value) {
          gestureState.thresholdHapticSent.value = true;
          scheduleOnRN(onThreshold);
        }
        gestureState.refreshCommitRequested.value = true;
        gestureState.pullDistance.value = withTiming(refreshHoldDistance, {
          duration: 200,
        });
        scheduleOnRN(onCommit);
      } else {
        gestureState.refreshCommitRequested.value = false;
        scheduleOnRN(onCancel);
        gestureState.pullDistance.value = withTiming(0, { duration: 200 });
      }
      gestureState.gestureType.value = null;
      gestureState.pullingStateSent.value = false;
      gestureState.thresholdHapticSent.value = false;
      gestureState.activationTranslationY.value = null;
      gestureState.pullProgress.value = withTiming(0, { duration: 200 });
    })
    .onFinalize(() => {
      'worklet';
      if (isIos) {
        return;
      }
      gestureState.gestureType.value = null;
      gestureState.pullingStateSent.value = false;
      gestureState.thresholdHapticSent.value = false;
      gestureState.activationTranslationY.value = null;
      if (!gestureState.refreshCommitRequested.value) {
        gestureState.pullDistance.value = withTiming(0, { duration: 200 });
      }
      gestureState.pullProgress.value = withTiming(0, { duration: 200 });
    });

  const nativeGesture = useMemo(() => Gesture.Native(), []);
  // On Android, attaching Gesture.Native() to a wrapper ReactViewGroup (such as
  // FlashList v2's CompatView) causes ReactViewGroupHook.onCancel() to call
  // view.dispatchTouchEvent(ACTION_CANCEL) when the inner ReactScrollView calls
  // requestDisallowInterceptTouchEvent(true), aborting every scroll drag.
  // PanGestureHandler alone does not dispatch ACTION_CANCEL on cancel, so
  // scrolling and pull-to-refresh both work cleanly on Android.
  const combinedGesture = useMemo(
    () =>
      Platform.OS === 'ios'
        ? Gesture.Simultaneous(pullGesture, nativeGesture)
        : pullGesture,
    [nativeGesture, pullGesture],
  );

  return { combinedGesture, scrollViewNativeGesture };
};
