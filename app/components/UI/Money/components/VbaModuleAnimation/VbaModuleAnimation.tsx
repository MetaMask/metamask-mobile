import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Image,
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
  /** Wait before the animation starts, for example while a screen fades in. */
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

const prepareVbaRiveView = async ({
  viewRef,
  instance,
  isBanner,
}: {
  viewRef: RiveViewRef;
  instance: ViewModelInstance;
  isBanner: boolean;
}): Promise<void> => {
  await viewRef.awaitViewReady();
  await viewRef.reset();
  viewRef.bindViewModelInstance(instance);
  if (isBanner) {
    setParallaxRestPose(instance);
  }
  await viewRef.play();
};

const activatePreparedVbaRiveView = ({
  instance,
  isBanner,
  setIsBound,
}: {
  instance: ViewModelInstance;
  isBanner: boolean;
  setIsBound: (bound: boolean) => void;
}): void => {
  if (isBanner) {
    setIsBound(true);
    return;
  }
  const trigger = instance.triggerProperty(VBA_MODULE_TRIGGER_INTRO);
  if (trigger) {
    trigger.trigger();
  } else {
    log('Intro skipped: trigger property not found');
  }
};

/**
 * Bank-and-coins hero from `vbas_module_v1.riv`.
 *
 * A state machine only advances once it is bound to its view model, and
 * `reset()` drops the binding, so the sequence is: wait for the native view,
 * reset, bind the instance again, play. The view stays invisible until a few
 * frames after that, so the design-time pose (the finished entrance) never
 * flashes.
 *
 * `banner` runs `ParallaxInteraction` alone. Its state machine plays the
 * entrance when it starts and then eases into the live `xValue` / `yValue`
 * pose, so there is no trigger to fire and nothing to hand over. Tilt writes
 * begin as soon as the instance is bound. `splash` runs `Intro`, whose entrance
 * starts when the `intro` trigger fires on the bound instance. Both replay each
 * time the screen regains focus.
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
  // True once the instance is bound to a playing state machine.
  const [isBound, setIsBound] = useState(false);
  const [replayKey, setReplayKey] = useState(0);

  const isBanner = mode === 'banner';
  const isLowHardware = useMemo(() => getHardwareTier() === 'LOW', []);
  // Latched when the view stays pending past RIVE_LOAD_TIMEOUT_MS.
  const [hasLoadTimedOut, setHasLoadTimedOut] = useState(false);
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
  });
  const { instance: introInstance } = useViewModelInstance(introFile, {
    viewModelName: VBA_MODULE_VIEW_MODEL_INTRO,
    async: true,
  });
  const instance = isBanner ? tiltInstance : introInstance;

  const isViewMounted = Boolean(activeRiveFile && instance);
  // Non-null only once the mounted native view resolves awaitViewReady.
  const view = useMountedRiveView({ isMounted: isViewMounted });
  const isViewReady = Boolean(isViewMounted && view.riveViewRef);

  const isLoadPending = animate && !isViewReady;
  useEffect(() => {
    if (!isLoadPending) {
      return undefined;
    }
    const timeout = setTimeout(
      () => setHasLoadTimedOut(true),
      RIVE_LOAD_TIMEOUT_MS,
    );
    return (): void => clearTimeout(timeout);
  }, [isLoadPending]);

  // Back to the start each time the host screen gains focus (the banner on
  // every visit to Money, the splash each time it opens).
  useEffect(() => {
    if (!isFocused) {
      return;
    }
    setIntroStarted(false);
    setReplayKey((key) => key + 1);
  }, [isFocused]);

  const viewRef = view.riveViewRef;
  useEffect(() => {
    if (!isViewReady || !isFocused || !viewRef || !instance) {
      return undefined;
    }
    let cancelled = false;
    let revealTimer: ReturnType<typeof setTimeout> | undefined;
    setIntroStarted(false);

    const startTimer = setTimeout(() => {
      const run = async (): Promise<void> => {
        try {
          await prepareVbaRiveView({ viewRef, instance, isBanner });
        } catch (error) {
          log(`Animation preparation failed: ${String(error)}`);
          // Revealing a view that is not bound and playing would show the
          // design-time pose.
          if (!cancelled) {
            setHasRiveError(true);
          }
          return;
        }
        if (cancelled) {
          return;
        }
        activatePreparedVbaRiveView({ instance, isBanner, setIsBound });
        revealTimer = setTimeout(
          () => setIntroStarted(true),
          VBA_MODULE_INTRO_REVEAL_DELAY_MS,
        );
      };
      run().catch((error: unknown): void => {
        log(`Animation run failed: ${String(error)}`);
      });
    }, playDelayMs);

    return (): void => {
      cancelled = true;
      setIsBound(false);
      clearTimeout(startTimer);
      if (revealTimer) {
        clearTimeout(revealTimer);
      }
    };
    // replayKey: replay on every focus.
  }, [
    instance,
    isBanner,
    isFocused,
    isViewReady,
    playDelayMs,
    replayKey,
    viewRef,
  ]);

  const handleError = useCallback((riveError: RiveError) => {
    log(`Rive error: ${riveError.message}`);
    setHasRiveError(true);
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
