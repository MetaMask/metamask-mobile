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
import { Box } from '@metamask/design-system-react-native';
import {
  Alignment,
  Fit,
  RiveView,
  useRive,
  useRiveFile,
  useViewModelInstance,
  type RiveError,
} from '@rive-app/react-native';
import { createProjectLogger } from '@metamask/utils';
import { useReduceMotion } from '../../hooks/useReduceMotion';
import { useRiveParallaxTilt } from '../../hooks/useRiveParallaxTilt';
import { useRiveRevealTrigger } from '../../hooks/useRiveRevealTrigger';
import { shapeParallaxTilt, smoothParallaxTilt } from '../../utils/parallax';
import VbaModuleRive from '../../../../../animations/vbas_module_v1.riv';
import {
  VBA_MODULE_ARTBOARD_INTRO,
  VBA_MODULE_ARTBOARD_PARALLAX,
  VBA_MODULE_ASPECT_RATIO,
  VBA_MODULE_INTRO_DURATION_MS,
  VBA_MODULE_INTRO_HANDOVER_MARGIN_MS,
  VBA_MODULE_STATE_MACHINE,
  VBA_MODULE_TRIGGER_INTRO,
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
 * `banner` plays the Intro once, then hands over to the device-tilt artboard.
 * `splash` plays the Intro once and holds its last pose.
 */
export type VbaModuleAnimationMode = 'banner' | 'splash';

interface VbaModuleAnimationProps {
  mode: VbaModuleAnimationMode;
  /**
   * Static art shown while the Rive view loads, when Reduce Motion is on, and
   * when Rive reports an error.
   */
  fallback: ImageSourcePropType;
  /**
   * Size of the static fallback, centered in the animation box. Defaults to
   * filling the box.
   */
  fallbackSize?: { width: number; height: number };
  /** Rendered width. Defaults to the full width of the parent. */
  width?: DimensionValue;
  testID?: string;
}

/**
 * Bank-and-coins hero from `vbas_module_v1.riv`.
 *
 * Both artboards are 658 x 370 and the height follows from the width. The
 * static fallback stays visible until the Intro view is ready, so there is no
 * blank or first-frame flash, and it is the only thing rendered when Reduce
 * Motion is on or Rive fails.
 *
 * In `banner` mode the tilt artboard is mounted hidden underneath the Intro
 * from the start. After the Intro has had time to finish, and only once the
 * tilt view reports ready, it is revealed in a single step. A tilt view that is
 * still loading at that point would otherwise flash the fallback.
 */
const VbaModuleAnimation = ({
  mode,
  fallback,
  fallbackSize,
  width = '100%',
  testID,
}: VbaModuleAnimationProps) => {
  const reduceMotion = useReduceMotion();
  const isFocused = useIsFocused();
  const [hasRiveError, setHasRiveError] = useState(false);
  const [hasTiltError, setHasTiltError] = useState(false);
  const [hasIntroElapsed, setHasIntroElapsed] = useState(false);
  const { riveFile } = useRiveFile(VbaModuleRive);
  // Non-null only once the native view resolves awaitViewReady.
  const intro = useRive();
  const tilt = useRive();

  const animate = !reduceMotion && !hasRiveError;
  const isBanner = mode === 'banner';
  const isIntroReady =
    animate && Boolean(riveFile) && Boolean(intro.riveViewRef);
  const canTilt = isBanner && animate && !hasTiltError;
  const isTiltViewReady = canTilt && Boolean(tilt.riveViewRef);
  const showTilt = isTiltViewReady && hasIntroElapsed;

  const { instance: introInstance } = useViewModelInstance(
    animate ? riveFile : null,
    { artboardName: VBA_MODULE_ARTBOARD_INTRO, async: true },
  );

  useRiveRevealTrigger({
    instance: introInstance,
    riveViewRef: intro.riveViewRef,
    triggerName: VBA_MODULE_TRIGGER_INTRO,
    enabled: animate,
    artboardName: VBA_MODULE_ARTBOARD_INTRO,
    log,
  });

  // Last values shaped for the artboard, in tilt units (0 = at rest). Kept in
  // a ref rather than state so smoothing costs no re-renders.
  const smoothedTilt = useRef({ x: 0, y: 0 });
  const tiltEnabled = canTilt && showTilt && isFocused;

  // A freshly revealed artboard starts at its own rest pose, and carrying a
  // stale smoothed value across would jump it away from rest on the first
  // sample.
  useEffect(() => {
    smoothedTilt.current = { x: 0, y: 0 };
  }, [tiltEnabled]);

  const shapeTilt = useCallback((x: number, y: number, hz: number) => {
    smoothedTilt.current = {
      x: smoothParallaxTilt(smoothedTilt.current.x, shapeParallaxTilt(x), hz),
      y: smoothParallaxTilt(smoothedTilt.current.y, shapeParallaxTilt(y), hz),
    };
    return smoothedTilt.current;
  }, []);

  const tiltInstance = useRiveParallaxTilt(canTilt ? riveFile : null, {
    artboardName: VBA_MODULE_ARTBOARD_PARALLAX,
    enabled: tiltEnabled,
    shapeTilt,
  });

  // The runtime reports no completion for a state machine, so the hand-over to
  // the tilt artboard is a bounded timer started once the Intro is running.
  useEffect(() => {
    if (!isBanner || !isIntroReady || hasIntroElapsed) {
      return undefined;
    }
    const timeout = setTimeout(
      () => setHasIntroElapsed(true),
      VBA_MODULE_INTRO_DURATION_MS + VBA_MODULE_INTRO_HANDOVER_MARGIN_MS,
    );
    return () => clearTimeout(timeout);
  }, [hasIntroElapsed, isBanner, isIntroReady]);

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
    () => ({ width, aspectRatio: VBA_MODULE_ASPECT_RATIO }),
    [width],
  );

  const showFallback = !animate || (!isIntroReady && !showTilt);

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
      {animate && riveFile && !showTilt && (
        <RiveView
          hybridRef={intro.setHybridRef}
          file={riveFile}
          artboardName={VBA_MODULE_ARTBOARD_INTRO}
          stateMachineName={VBA_MODULE_STATE_MACHINE}
          dataBind={introInstance ?? undefined}
          autoPlay
          fit={Fit.Contain}
          alignment={Alignment.Center}
          style={[size, styles.layer, !isIntroReady && styles.hidden]}
          onError={handleError}
          testID={VbaModuleAnimationTestIds.INTRO}
        />
      )}
      {canTilt && riveFile && tiltInstance && (
        <RiveView
          hybridRef={tilt.setHybridRef}
          file={riveFile}
          artboardName={VBA_MODULE_ARTBOARD_PARALLAX}
          stateMachineName={VBA_MODULE_STATE_MACHINE}
          dataBind={tiltInstance}
          autoPlay
          fit={Fit.Contain}
          alignment={Alignment.Center}
          style={[size, styles.layer, !showTilt && styles.hidden]}
          onError={handleTiltError}
          testID={VbaModuleAnimationTestIds.PARALLAX}
        />
      )}
    </Box>
  );
};

export default VbaModuleAnimation;
