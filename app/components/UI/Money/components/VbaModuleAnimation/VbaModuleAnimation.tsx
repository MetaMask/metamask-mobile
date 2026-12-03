import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Image,
  StyleSheet,
  type DimensionValue,
  type ImageSourcePropType,
} from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { Box } from '@metamask/design-system-react-native';
import {
  Alignment,
  Fit,
  RiveView,
  useRive,
  useRiveFile,
  useViewModelInstance,
  type RiveError,
  type RiveViewRef,
} from '@rive-app/react-native';
import { createProjectLogger } from '@metamask/utils';
import { useReduceMotionState } from '../../hooks/useReduceMotion';
import { useRiveParallaxTilt } from '../../hooks/useRiveParallaxTilt';
import { shapeCardTilt, smoothParallaxTilt } from '../../utils/parallax';
import { getHardwareTier } from '../../../../../util/deviceCapability';
import { RIVE_LOAD_TIMEOUT_MS } from '../MoneyNextBestActionParallax/MoneyNextBestActionParallax';
import VbaModuleRive from '../../../../../animations/vbas_module_v1.riv';
import {
  VBA_MODULE_ARTBOARD_INTRO,
  VBA_MODULE_ARTBOARD_PARALLAX,
  VBA_MODULE_ASPECT_RATIO,
  VBA_MODULE_HANDOFF_FADE_MS,
  VBA_MODULE_HANDOFF_SETTLE_MS,
  VBA_MODULE_INTRO_DURATION_MS,
  VBA_MODULE_INTRO_REVEAL_DELAY_MS,
  VBA_MODULE_STATE_MACHINE,
  VBA_MODULE_TRIGGER_INTRO,
  VBA_MODULE_VIEW_MODEL_INTRO,
} from './vbaModuleRiveConstants';
import { VbaModuleAnimationTestIds } from './VbaModuleAnimation.testIds';

const log = createProjectLogger('vba-module-animation');

const styles = StyleSheet.create({
  layer: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
  hidden: {
    opacity: 0,
  },
  fallbackLayer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});

/**
 * `banner` plays the Intro, then hands over to the device-tilt artboard.
 * `splash` plays the Intro and holds its last pose.
 */
export type VbaModuleAnimationMode = 'banner' | 'splash';

interface VbaModuleAnimationProps {
  mode: VbaModuleAnimationMode;
  /**
   * Static art shown when Reduce Motion is on, the hardware tier is LOW, Rive
   * errors or is not ready in time, and while the Intro is not drawing yet. It
   * is not shown while Reduce Motion is still being read.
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
   * Rendered height. Defaults to the artboard aspect ratio of the width. A
   * larger box than the artboard lets art that sits past the artboard edge
   * draw, because `Fit.Contain` scales to the shorter side and the view does
   * not clip.
   */
  height?: DimensionValue;
  /** Wait before the Intro starts, for example while a screen fades in. */
  playDelayMs?: number;
  testID?: string;
}

type Phase = 'intro' | 'parallax';

/**
 * `useRive` keeps `riveViewRef` pointing at a view that has unmounted and been
 * disposed, until the next view resolves. The ref counts as ready only while
 * the view is mounted and is the node that view reported, so a remounted view
 * is waited for instead of being driven through its predecessor.
 */
const useMountedRive = (
  isMounted: boolean,
): {
  hybridRef: { f: (node: RiveViewRef | null) => void };
  riveViewRef: RiveViewRef | null;
} => {
  const { riveViewRef, setHybridRef } = useRive();
  const [mountedNode, setMountedNode] = useState<RiveViewRef | null>(null);
  const setRiveHybridRef = setHybridRef.f;
  const hybridRef = useMemo(
    () => ({
      f: (node: RiveViewRef | null): void => {
        setMountedNode(node);
        setRiveHybridRef?.(node);
      },
    }),
    [setRiveHybridRef],
  );
  useEffect(() => {
    if (!isMounted) {
      setMountedNode(null);
    }
  }, [isMounted]);
  const isReady =
    isMounted && Boolean(riveViewRef) && riveViewRef === mountedNode;
  return { hybridRef, riveViewRef: isReady ? (riveViewRef ?? null) : null };
};

/**
 * Bank-and-coins hero from `vbas_module_v1.riv`.
 *
 * The Intro only advances when its trigger reaches a state machine that is
 * bound to the `Intro` view model. Firing as soon as the view exists is
 * silently dropped, and `reset()` drops the binding, so the sequence is: wait
 * for the native view, reset, bind the instance again, play, then fire the
 * trigger. The view stays invisible until a few frames after the trigger, so
 * the design-time pose (the finished Intro) never flashes.
 *
 * In `banner` mode the Intro is followed, after its duration, by the tilt
 * artboard. The runtime reports no completion for a state machine, so that is a
 * bounded timer. The tilt view is faded in over the Intro once it has drawn a
 * few frames, and the Intro is removed after the fade. The Intro replays each
 * time the screen regains focus.
 */
const VbaModuleAnimation = ({
  mode,
  fallback,
  fallbackSize,
  width = '100%',
  height,
  playDelayMs = 0,
  testID,
}: VbaModuleAnimationProps): React.JSX.Element => {
  const reduceMotion = useReduceMotionState();
  const isFocused = useIsFocused();
  const [hasRiveError, setHasRiveError] = useState(false);
  const [hasTiltError, setHasTiltError] = useState(false);
  const [phase, setPhase] = useState<Phase>('intro');
  const [introStarted, setIntroStarted] = useState(false);
  const [replayKey, setReplayKey] = useState(0);
  const [handoffDone, setHandoffDone] = useState(false);
  const { riveFile, error: riveFileError } = useRiveFile(VbaModuleRive);

  const isBanner = mode === 'banner';
  const isLowHardware = getHardwareTier() === 'LOW';
  // Latched when the Intro view stays pending past RIVE_LOAD_TIMEOUT_MS.
  const [hasLoadTimedOut, setHasLoadTimedOut] = useState(false);
  const animate =
    reduceMotion === false &&
    !isLowHardware &&
    !hasRiveError &&
    !hasLoadTimedOut;
  const canRender = animate && !riveFileError && Boolean(riveFile);

  const { instance: introInstance } = useViewModelInstance(
    animate ? riveFile : null,
    { viewModelName: VBA_MODULE_VIEW_MODEL_INTRO, async: true },
  );
  const isIntroMounted = Boolean(
    canRender && riveFile && introInstance && !handoffDone,
  );
  // Non-null only once the mounted native view resolves awaitViewReady.
  const intro = useMountedRive(isIntroMounted);
  const isIntroReady =
    animate && Boolean(riveFile && introInstance && intro.riveViewRef);

  // After the handoff the Intro is unmounted on purpose, not a load failure.
  const isLoadPending = animate && !isIntroReady && !handoffDone;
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

  // Back to the Intro each time the host screen gains focus (the banner on
  // every visit to Money, the splash each time it opens).
  useEffect(() => {
    if (!isFocused) {
      return;
    }
    setIntroStarted(false);
    setPhase('intro');
    setHandoffDone(false);
    // A tilt failure should not rule out the handoff on every later visit.
    setHasTiltError(false);
    setReplayKey((key) => key + 1);
  }, [isFocused]);

  const introViewRef = intro.riveViewRef;
  useEffect(() => {
    if (
      !isIntroReady ||
      !isFocused ||
      phase !== 'intro' ||
      !introViewRef ||
      !introInstance
    ) {
      return undefined;
    }
    let cancelled = false;
    let revealTimer: ReturnType<typeof setTimeout> | undefined;
    let handoverTimer: ReturnType<typeof setTimeout> | undefined;
    setIntroStarted(false);

    const fireTimer = setTimeout(() => {
      const run = async (): Promise<void> => {
        try {
          await introViewRef.awaitViewReady();
          await introViewRef.reset();
          introViewRef.bindViewModelInstance(introInstance);
          await introViewRef.play();
        } catch (error) {
          log(`Intro preparation failed: ${String(error)}`);
          // A trigger fired without a bound, playing state machine is
          // dropped, and revealing the view would show the design-time pose.
          if (!cancelled) {
            setHasRiveError(true);
          }
          return;
        }
        if (cancelled) {
          return;
        }
        const trigger = introInstance.triggerProperty(VBA_MODULE_TRIGGER_INTRO);
        if (trigger) {
          trigger.trigger();
        } else {
          log('Intro skipped: trigger property not found');
        }
        revealTimer = setTimeout(
          () => setIntroStarted(true),
          VBA_MODULE_INTRO_REVEAL_DELAY_MS,
        );
        if (isBanner) {
          handoverTimer = setTimeout(
            () => setPhase('parallax'),
            VBA_MODULE_INTRO_DURATION_MS,
          );
        }
      };
      run().catch((error: unknown): void => {
        log(`Intro run failed: ${String(error)}`);
      });
    }, playDelayMs);

    return (): void => {
      cancelled = true;
      clearTimeout(fireTimer);
      if (revealTimer) {
        clearTimeout(revealTimer);
      }
      if (handoverTimer) {
        clearTimeout(handoverTimer);
      }
    };
    // replayKey: replay on every focus.
  }, [
    introInstance,
    introViewRef,
    isBanner,
    isFocused,
    isIntroReady,
    phase,
    playDelayMs,
    replayKey,
  ]);

  // Last values shaped for the artboard, in tilt units (0 = at rest). Kept in
  // a ref rather than state so smoothing costs no re-renders.
  const smoothedTilt = useRef({ x: 0, y: 0 });
  // After the handoff the tilt view stays mounted while the screen is
  // unfocused, since it can still show under a sheet. Only the sensor stops.
  const showTilt = animate && isBanner && phase === 'parallax' && !hasTiltError;
  const wantsTilt = showTilt && isFocused;

  // A freshly mounted artboard starts at its own rest pose, and carrying a
  // stale smoothed value across would jump it away from rest on the first
  // sample.
  useEffect(() => {
    smoothedTilt.current = { x: 0, y: 0 };
  }, [wantsTilt]);

  const shapeTilt = useCallback((x: number, y: number, hz: number) => {
    smoothedTilt.current = {
      x: smoothParallaxTilt(smoothedTilt.current.x, shapeCardTilt(x), hz),
      y: smoothParallaxTilt(smoothedTilt.current.y, shapeCardTilt(y), hz),
    };
    return smoothedTilt.current;
  }, []);

  const tiltInstance = useRiveParallaxTilt(
    isBanner && animate ? riveFile : null,
    {
      artboardName: VBA_MODULE_ARTBOARD_PARALLAX,
      enabled: wantsTilt,
      shapeTilt,
    },
  );
  const isTiltMounted = Boolean(
    canRender && riveFile && showTilt && tiltInstance,
  );
  const tilt = useMountedRive(isTiltMounted);
  const isTiltReady = showTilt && Boolean(tiltInstance && tilt.riveViewRef);

  // The Intro stays on its last pose until the tilt view is ready and has
  // drawn a few frames. The tilt then fades in on top, and only after that is
  // the Intro removed.
  const tiltOpacity = useSharedValue(0);
  useEffect(() => {
    if (!isTiltReady) {
      tiltOpacity.value = 0;
      setHandoffDone(false);
      return undefined;
    }
    const settleTimer = setTimeout(() => {
      tiltOpacity.value = withTiming(1, {
        duration: VBA_MODULE_HANDOFF_FADE_MS,
      });
    }, VBA_MODULE_HANDOFF_SETTLE_MS);
    const doneTimer = setTimeout(
      () => setHandoffDone(true),
      VBA_MODULE_HANDOFF_SETTLE_MS + VBA_MODULE_HANDOFF_FADE_MS,
    );
    return (): void => {
      clearTimeout(settleTimer);
      clearTimeout(doneTimer);
    };
  }, [isTiltReady, tiltOpacity]);
  const tiltFadeStyle = useAnimatedStyle(() => ({
    opacity: tiltOpacity.value,
  }));

  const handleError = useCallback((riveError: RiveError) => {
    log(`Rive error: ${riveError.message}`);
    setHasRiveError(true);
  }, []);

  const handleTiltError = useCallback((riveError: RiveError) => {
    // The Intro is still a complete result, so keep it on screen.
    log(`Rive tilt error: ${riveError.message}`);
    setHasTiltError(true);
  }, []);

  const size = useMemo(
    () =>
      height === undefined
        ? { width, aspectRatio: VBA_MODULE_ASPECT_RATIO }
        : { width, height },
    [height, width],
  );

  // Nothing while Reduce Motion is unresolved. Once it is off, the static art
  // stands in whenever the Intro is not drawing, so the card is never empty.
  const isIntroVisible = isIntroReady && introStarted;
  const showFallback =
    reduceMotion === true ||
    isLowHardware ||
    hasRiveError ||
    hasLoadTimedOut ||
    Boolean(riveFileError) ||
    (animate && !isIntroVisible && !handoffDone);

  return (
    <Box
      style={size}
      testID={testID ?? VbaModuleAnimationTestIds.CONTAINER}
      pointerEvents="none"
    >
      {showFallback && (
        <Box style={[StyleSheet.absoluteFill, styles.fallbackLayer]}>
          <Image
            source={fallback}
            style={fallbackSize ?? StyleSheet.absoluteFill}
            resizeMode="contain"
            accessible={false}
            testID={VbaModuleAnimationTestIds.FALLBACK}
          />
        </Box>
      )}
      {isIntroMounted && riveFile && introInstance && (
        <RiveView
          key="vba-intro"
          hybridRef={intro.hybridRef}
          file={riveFile}
          artboardName={VBA_MODULE_ARTBOARD_INTRO}
          stateMachineName={VBA_MODULE_STATE_MACHINE}
          dataBind={introInstance}
          autoPlay
          fit={Fit.Contain}
          alignment={Alignment.Center}
          style={[
            size,
            styles.layer,
            !(isIntroReady && introStarted) && styles.hidden,
          ]}
          onError={handleError}
          testID={VbaModuleAnimationTestIds.INTRO}
        />
      )}
      {isTiltMounted && riveFile && tiltInstance && (
        <Animated.View style={[size, styles.layer, tiltFadeStyle]}>
          <RiveView
            key="vba-parallax"
            hybridRef={tilt.hybridRef}
            file={riveFile}
            artboardName={VBA_MODULE_ARTBOARD_PARALLAX}
            stateMachineName={VBA_MODULE_STATE_MACHINE}
            dataBind={tiltInstance}
            autoPlay
            fit={Fit.Contain}
            alignment={Alignment.Center}
            style={size}
            onError={handleTiltError}
            testID={VbaModuleAnimationTestIds.PARALLAX}
          />
        </Animated.View>
      )}
    </Box>
  );
};

export default VbaModuleAnimation;
