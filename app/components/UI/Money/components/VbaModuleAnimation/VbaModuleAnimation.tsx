import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Image,
  Platform,
  StyleSheet,
  type DimensionValue,
  type ImageSourcePropType,
} from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { Box } from '@metamask/design-system-react-native';
import {
  Alignment,
  Fit,
  RiveView,
  useRiveFile,
  useViewModelInstance,
  type RiveError,
  type RiveViewRef,
  type ViewModelInstance,
} from '@rive-app/react-native';
import { createProjectLogger } from '@metamask/utils';
import { useReduceMotionState } from '../../hooks/useReduceMotion';
import {
  setParallaxRestPose,
  useRiveParallaxTilt,
} from '../../hooks/useRiveParallaxTilt';
import {
  RIVE_LOAD_TIMEOUT_MS,
  useMountedRiveView,
} from '../../hooks/useMountedRiveView';
import { useSmoothedTiltShaper } from '../../hooks/useSmoothedTiltShaper';
import { shapeCardTilt } from '../../utils/parallax';
import { getHardwareTier } from '../../../../../util/deviceCapability';
import VbaModuleRive from '../../../../../animations/vbas_module_v1.riv';
import {
  VBA_MODULE_ARTBOARD_HEIGHT,
  VBA_MODULE_ARTBOARD_INTRO,
  VBA_MODULE_ARTBOARD_PARALLAX,
  VBA_MODULE_ARTBOARD_WIDTH,
  VBA_MODULE_ASPECT_RATIO,
  VBA_MODULE_INTRO_REVEAL_DELAY_MS,
  VBA_MODULE_STATE_MACHINE,
  VBA_MODULE_TRIGGER_INTRO,
  VBA_MODULE_VIEW_MODEL_INTRO,
} from './vbaModuleRiveConstants';
import { VbaModuleAnimationTestIds } from './VbaModuleAnimation.testIds';

const log = createProjectLogger('vba-module-animation');

const styles = StyleSheet.create({
  hidden: {
    opacity: 0,
  },
  centeredLayer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});

/**
 * `banner` plays the `ParallaxInteraction` artboard, which opens with the
 * entrance and then follows the device tilt. `splash` plays the standalone
 * `Intro` artboard and holds its last pose.
 */
export type VbaModuleAnimationMode = 'banner' | 'splash';

interface VbaModuleAnimationProps {
  mode: VbaModuleAnimationMode;
  /**
   * Static art shown when Reduce Motion is on, the hardware tier is LOW, Rive
   * errors or is not ready in time, and while the animation is not drawing yet.
   * It is not shown while Reduce Motion is still being read.
   */
  fallback: ImageSourcePropType;
  /**
   * Size of the static fallback, centered in the animation box. Defaults to
   * filling the box.
   */
  fallbackSize?: { width: number; height: number };
  /** Rendered width. Defaults to the full width of the parent. */
  width?: DimensionValue;
  /**
   * Rendered height. Defaults to the artboard aspect ratio of the width. The
   * artboard does not clip, so a box larger than the artboard lets art that
   * sits past the artboard edge draw, because `Fit.Contain` scales to the
   * shorter side.
   */
  height?: DimensionValue;
  /**
   * Points per artboard unit. When set, the artboard is drawn at that scale
   * and centered in the box instead of being fitted to it, so it can extend
   * past the box. The host decides what to crop.
   */
  artboardScale?: number;
  /**
   * Wait before the animation starts, for example while a screen fades in.
   * Delays the `intro` trigger in `splash` mode. In `banner` mode the entrance
   * starts when the view mounts, so this only delays the tilt and the reveal.
   */
  playDelayMs?: number;
  testID?: string;
}

const VBA_ARTBOARD_BY_MODE: Record<VbaModuleAnimationMode, string> = {
  banner: VBA_MODULE_ARTBOARD_PARALLAX,
  splash: VBA_MODULE_ARTBOARD_INTRO,
};

const VBA_TEST_ID_BY_MODE: Record<VbaModuleAnimationMode, string> = {
  banner: VbaModuleAnimationTestIds.PARALLAX,
  splash: VbaModuleAnimationTestIds.INTRO,
};

const getVbaPlaybackState = ({
  shouldLoadRiveFile,
  riveFile,
  riveFileError,
  hasRiveError,
  hasLoadTimedOut,
  isBanner,
  isFocused,
  isBound,
}: {
  shouldLoadRiveFile: boolean;
  riveFile: ReturnType<typeof useRiveFile>['riveFile'];
  riveFileError: ReturnType<typeof useRiveFile>['error'];
  hasRiveError: boolean;
  hasLoadTimedOut: boolean;
  isBanner: boolean;
  isFocused: boolean;
  isBound: boolean;
}): {
  hasRiveFileError: boolean;
  animate: boolean;
  activeRiveFile: ReturnType<typeof useRiveFile>['riveFile'] | null;
  tiltFile: ReturnType<typeof useRiveFile>['riveFile'] | null;
  introFile: ReturnType<typeof useRiveFile>['riveFile'] | null;
  wantsTilt: boolean;
} => {
  const hasRiveFileError = shouldLoadRiveFile && Boolean(riveFileError);
  const animate =
    shouldLoadRiveFile &&
    !hasRiveError &&
    !hasLoadTimedOut &&
    !hasRiveFileError;
  const activeRiveFile = animate && riveFile ? riveFile : null;
  return {
    hasRiveFileError,
    animate,
    activeRiveFile,
    tiltFile: isBanner ? activeRiveFile : null,
    introFile: isBanner ? null : activeRiveFile,
    wantsTilt: animate && isBanner && isFocused && isBound,
  };
};

const startVbaIntro = (
  viewRef: RiveViewRef,
  instance: ViewModelInstance,
): void => {
  const trigger = instance.triggerProperty(VBA_MODULE_TRIGGER_INTRO);
  if (trigger) {
    trigger.trigger();
  } else {
    log('Intro skipped: trigger property not found');
  }
  // Wakes a state machine that settled while waiting for the trigger.
  // playIfNeeded() reads isPlaying off the main thread and can skip it.
  viewRef.play().catch((error: unknown): void => {
    log(`Intro play failed: ${String(error)}`);
  });
};

/**
 * Bank-and-coins hero from `vbas_module_v1.riv`.
 *
 * The instance is bound by `RiveView` itself (`dataBind` with `autoPlay`)
 * when the native view is configured, so the state machine starts bound.
 * There is no reset-bind-play sequence: on Android `reset()` reloads the
 * first artboard with no state machine and drops the binding. A replay
 * remounts the view instead. The view stays invisible until a few frames
 * after it starts, so the design-time pose (the finished entrance) never
 * flashes.
 *
 * The view mounts only once the host screen has been focused, so a screen
 * that mounts covered does not play the entrance offscreen. Each later focus
 * remounts it to replay the entrance; the first focus does not.
 *
 * `banner` runs `ParallaxInteraction` alone. Its state machine plays the
 * entrance as soon as the view mounts and then eases into the live
 * `xValue` / `yValue` pose, so there is no trigger to fire and nothing to
 * hand over. The instance is put at the rest pose before each mount, and tilt
 * writes begin after `playDelayMs`. `splash` runs `Intro`, whose entrance
 * starts when the `intro` trigger fires after `playDelayMs`.
 */
const VbaModuleAnimation = ({
  mode,
  fallback,
  fallbackSize,
  width = '100%',
  height,
  artboardScale,
  playDelayMs = 0,
  testID,
}: VbaModuleAnimationProps): React.JSX.Element => {
  const reduceMotion = useReduceMotionState();
  const isFocused = useIsFocused();
  const [hasRiveError, setHasRiveError] = useState(false);
  const [introStarted, setIntroStarted] = useState(false);
  const [warmViewKey, setWarmViewKey] = useState<string | null>(null);
  // True once the start delay has passed on a ready view; gates the tilt.
  const [isBound, setIsBound] = useState(false);
  // Used as the RiveView key: bumping it remounts the view to replay.
  const [replayKey, setReplayKey] = useState(0);
  // Set when the view stays pending past RIVE_LOAD_TIMEOUT_MS. Scoped to the
  // replay: the next focus return gets its own attempt.
  const [timedOutReplayKey, setTimedOutReplayKey] = useState<number | null>(
    null,
  );
  const [hasFocusedOnce, setHasFocusedOnce] = useState(isFocused);
  const [wasFocused, setWasFocused] = useState(isFocused);
  // Set on a focus return until the rest pose is written and the view
  // remounted, so the old view is not started again in the meantime.
  const [isReplayPending, setIsReplayPending] = useState(false);
  // The mode is part of the key: an artboard swapped in place keeps the
  // binding made for the previous artboard.
  const viewKey = `${mode}-${replayKey}`;
  // On Android, once the current native RiveView is warm and has revealed its
  // first frame, keep it mounted across focus returns instead of tearing down
  // and recreating the native surface (which causes blank-frame flicker and
  // stall). Scoped to viewKey so remounts or Rive errors always replay cleanly.
  const shouldKeepWarmOnAndroid =
    Platform.OS === 'android' &&
    !hasRiveError &&
    warmViewKey === viewKey &&
    timedOutReplayKey !== replayKey;
  if (isFocused !== wasFocused) {
    setWasFocused(isFocused);
    if (isFocused && hasFocusedOnce) {
      if (!shouldKeepWarmOnAndroid) {
        setIsReplayPending(true);
        setIntroStarted(false);
      }
    } else if (isFocused) {
      setHasFocusedOnce(true);
    }
  }

  const isBanner = mode === 'banner';
  const isLowHardware = useMemo(() => getHardwareTier() === 'LOW', []);
  const hasLoadTimedOut = timedOutReplayKey === replayKey;
  const shouldLoadRiveFile = reduceMotion === false && !isLowHardware;
  // Pass undefined when animation cannot run so the 1.1 MB .riv is not decoded.
  // useRiveFile(undefined) reports a "No Rive file input provided." error, so
  // riveFileError only counts when loading was requested.
  const { riveFile, error: riveFileError } = useRiveFile(
    shouldLoadRiveFile ? VbaModuleRive : undefined,
  );
  const {
    hasRiveFileError,
    animate,
    activeRiveFile,
    tiltFile,
    introFile,
    wantsTilt,
  } = getVbaPlaybackState({
    shouldLoadRiveFile,
    riveFile,
    riveFileError,
    hasRiveError,
    hasLoadTimedOut,
    isBanner,
    isFocused,
    isBound,
  });
  const shapeTilt = useSmoothedTiltShaper(shapeCardTilt, wantsTilt);

  const tiltInstance = useRiveParallaxTilt(tiltFile, {
    artboardName: VBA_MODULE_ARTBOARD_PARALLAX,
    enabled: wantsTilt,
    shapeTilt,
    // RiveView binds the instance when it mounts, before any effect runs.
    onInit: setParallaxRestPose,
  });
  const { instance: introInstance } = useViewModelInstance(introFile, {
    viewModelName: VBA_MODULE_VIEW_MODEL_INTRO,
    async: true,
  });
  const instance = isBanner ? tiltInstance : introInstance;

  const isViewMounted = Boolean(hasFocusedOnce && activeRiveFile && instance);
  // Non-null only once the mounted native view resolves awaitViewReady.
  const view = useMountedRiveView({
    isMounted: isViewMounted,
    viewKey,
  });
  const isViewReady = Boolean(isViewMounted && view.riveViewRef);

  const isLoadPending = animate && isFocused && !isViewReady;
  useEffect(() => {
    if (!isLoadPending) {
      return undefined;
    }
    const timeout = setTimeout(
      () => setTimedOutReplayKey(replayKey),
      RIVE_LOAD_TIMEOUT_MS,
    );
    return (): void => clearTimeout(timeout);
  }, [isLoadPending, replayKey]);

  // Back to the start each time the host screen regains focus (the banner on
  // every return to Money). The banner instance is rebound by the new view
  // as it mounts, so it is put at rest first.
  useEffect(() => {
    if (!isReplayPending) {
      return;
    }
    if (isBanner && instance) {
      setParallaxRestPose(instance);
    }
    setIsReplayPending(false);
    setReplayKey((key) => key + 1);
  }, [instance, isBanner, isReplayPending]);

  const viewRef = view.riveViewRef;
  useEffect(() => {
    if (
      !isViewReady ||
      !isFocused ||
      isReplayPending ||
      !viewRef ||
      !instance
    ) {
      return undefined;
    }
    if (shouldKeepWarmOnAndroid) {
      if (isBanner) {
        setIsBound(true);
      }
      return (): void => {
        setIsBound(false);
      };
    }
    let revealTimer: ReturnType<typeof setTimeout> | undefined;
    setIntroStarted(false);

    const startTimer = setTimeout(() => {
      if (isBanner) {
        setIsBound(true);
      } else {
        startVbaIntro(viewRef, instance);
      }
      revealTimer = setTimeout(() => {
        setIntroStarted(true);
        setWarmViewKey(viewKey);
      }, VBA_MODULE_INTRO_REVEAL_DELAY_MS);
    }, playDelayMs);

    return (): void => {
      setIsBound(false);
      clearTimeout(startTimer);
      if (revealTimer) {
        clearTimeout(revealTimer);
      }
    };
    // replayKey: each replay mounts a new view, started on its own.
  }, [
    instance,
    isBanner,
    isFocused,
    isReplayPending,
    isViewReady,
    playDelayMs,
    replayKey,
    shouldKeepWarmOnAndroid,
    viewKey,
    viewRef,
  ]);

  const handleError = useCallback((riveError: RiveError) => {
    log(`Rive error: ${riveError.message}`);
    setHasRiveError(true);
    setWarmViewKey(null);
  }, []);

  const size = useMemo(
    () =>
      height === undefined
        ? { width, aspectRatio: VBA_MODULE_ASPECT_RATIO }
        : { width, height },
    [height, width],
  );
  const viewSize = useMemo(
    () =>
      artboardScale === undefined
        ? size
        : {
            width: VBA_MODULE_ARTBOARD_WIDTH * artboardScale,
            height: VBA_MODULE_ARTBOARD_HEIGHT * artboardScale,
          },
    [artboardScale, size],
  );

  // Nothing while Reduce Motion is unresolved. Once it is off, the static art
  // stands in whenever the animation is not drawing, so the card is never
  // empty.
  const isVisible = isViewReady && introStarted;
  const showFallback =
    reduceMotion === true ||
    isLowHardware ||
    hasRiveError ||
    hasLoadTimedOut ||
    hasRiveFileError ||
    (animate && !isVisible);

  return (
    <Box
      style={size}
      testID={testID ?? VbaModuleAnimationTestIds.CONTAINER}
      pointerEvents="none"
    >
      {showFallback && (
        <Box style={[StyleSheet.absoluteFill, styles.centeredLayer]}>
          <Image
            source={fallback}
            style={fallbackSize ?? StyleSheet.absoluteFill}
            resizeMode="contain"
            accessible={false}
            testID={VbaModuleAnimationTestIds.FALLBACK}
          />
        </Box>
      )}
      {isViewMounted && activeRiveFile && instance && (
        <Box style={[StyleSheet.absoluteFill, styles.centeredLayer]}>
          <RiveView
            key={viewKey}
            hybridRef={view.hybridRef}
            file={activeRiveFile}
            artboardName={VBA_ARTBOARD_BY_MODE[mode]}
            stateMachineName={VBA_MODULE_STATE_MACHINE}
            dataBind={instance}
            autoPlay
            fit={Fit.Contain}
            alignment={Alignment.Center}
            style={[viewSize, !isVisible && styles.hidden]}
            onError={handleError}
            testID={VBA_TEST_ID_BY_MODE[mode]}
          />
        </Box>
      )}
    </Box>
  );
};

export default VbaModuleAnimation;
