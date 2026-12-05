import React, { useCallback, useEffect, useState } from 'react';
import {
  Image,
  ImageSourcePropType,
  StyleProp,
  StyleSheet,
  ViewStyle,
} from 'react-native';
import { useSelector } from 'react-redux';
import { Box } from '@metamask/design-system-react-native';
import LinearGradient from 'react-native-linear-gradient';
import {
  Fit,
  RiveView,
  useRiveFile,
  type RiveError,
} from '@rive-app/react-native';
import { createProjectLogger } from '@metamask/utils';
import { selectMoneyParallaxAnimationEnabledFlag } from '../../selectors/featureFlags';
import { useReduceMotionState } from '../../hooks/useReduceMotion';
import { useRiveParallaxTilt } from '../../hooks/useRiveParallaxTilt';
import {
  RIVE_LOAD_TIMEOUT_MS,
  useMountedRiveView,
} from '../../hooks/useMountedRiveView';
import { useSmoothedTiltShaper } from '../../hooks/useSmoothedTiltShaper';
import { shapeParallaxTilt } from '../../utils/parallax';
import { getHardwareTier } from '../../../../../util/deviceCapability';
import NextBestActionParallaxAnimation from '../../../../../animations/next_best_action_module_v1.riv';
import styles from './MoneyNextBestActionParallax.styles';
import { MoneyNextBestActionParallaxTestIds } from './MoneyNextBestActionParallax.testIds';

const log = createProjectLogger('money-parallax');

// Artboard name inside next_best_action_module_v1.riv for the fund step.
export const PARALLAX_ARTBOARD_FUND = 'Parallax Block 1';

// The Rive artboard is transparent — the card's gradient background (sampled
// from the design) is rendered behind it.
const PARALLAX_BACKGROUND_COLORS = [
  'rgb(24, 1, 101)',
  'rgb(40, 43, 142)',
  'rgb(57, 93, 191)',
];

interface MoneyNextBestActionParallaxProps {
  /** Rive artboard to render (see PARALLAX_ARTBOARD_* constants). */
  artboardName: string;
  /** Static image shown when the animation is unavailable or disabled. */
  fallbackImage: ImageSourcePropType;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const MoneyNextBestActionParallax = ({
  artboardName,
  fallbackImage,
  style,
  testID,
}: MoneyNextBestActionParallaxProps) => {
  const flagEnabled = useSelector(selectMoneyParallaxAnimationEnabledFlag);
  const reduceMotionState = useReduceMotionState();
  const hardwareTier = getHardwareTier();
  const [erroredArtboard, setErroredArtboard] = useState<string | null>(null);
  // Latched once the file, view model or native view has been pending too
  // long, so a slow or failed load settles on the static image. Scoped to the
  // artboard: a new artboard gets its own attempt.
  const [timedOutArtboard, setTimedOutArtboard] = useState<string | null>(null);
  const hasRiveLoadTimedOut = timedOutArtboard === artboardName;
  const hasRiveError = erroredArtboard === artboardName;

  const { riveFile, error: riveFileError } = useRiveFile(
    NextBestActionParallaxAnimation,
  );

  // `null` (reduce-motion still resolving) must not be treated as "reduce
  // motion on": the animation decision is withheld until it resolves.
  const willAnimate =
    flagEnabled &&
    !hasRiveError &&
    !riveFileError &&
    !hasRiveLoadTimedOut &&
    hardwareTier !== 'LOW';
  const reduceMotionPending = willAnimate && reduceMotionState === null;
  const animate = willAnimate && reduceMotionState === false;

  const shapeTilt = useSmoothedTiltShaper(
    shapeParallaxTilt,
    `${artboardName}\0${String(animate)}`,
  );

  const instance = useRiveParallaxTilt(riveFile, {
    artboardName,
    enabled: animate,
    shapeTilt,
  });

  const view = useMountedRiveView({
    isMounted: Boolean(animate && riveFile && instance),
    viewKey: artboardName,
  });
  const isViewReady = Boolean(view.riveViewRef);

  // Nothing is painted until the file, the view model and the native view are
  // all ready: the gradient and the Rive card are revealed together, so the
  // card never appears statically (or as a bare gradient) first.
  const isRivePending = animate && !(riveFile && instance && isViewReady);

  // A new artboard is a new attempt: let it wait out its own load.
  useEffect(() => {
    if (!isRivePending) return undefined;

    const timeout = setTimeout(
      () => setTimedOutArtboard(artboardName),
      RIVE_LOAD_TIMEOUT_MS,
    );
    return () => clearTimeout(timeout);
  }, [isRivePending, artboardName]);

  const handleError = useCallback(
    (riveError: RiveError) => {
      log(`Rive error: ${riveError.message}`);
      setErroredArtboard(artboardName);
    },
    [artboardName],
  );

  let content: React.ReactNode;
  if (reduceMotionPending) {
    // Withheld until the reduce-motion setting resolves, so the card is never
    // shown statically and then replaced by the Rive view.
    content = null;
  } else if (animate) {
    content = (
      <>
        <LinearGradient
          colors={PARALLAX_BACKGROUND_COLORS}
          style={StyleSheet.absoluteFill}
          testID={MoneyNextBestActionParallaxTestIds.BACKGROUND}
        />
        {riveFile && instance && (
          <RiveView
            // Remount per artboard: swapping `artboardName` in place reloads
            // the artboard but leaves data binding pointing at the previous
            // one.
            key={artboardName}
            hybridRef={view.hybridRef}
            file={riveFile}
            artboardName={artboardName}
            dataBind={instance}
            autoPlay
            fit={Fit.Contain}
            style={styles.media}
            onError={handleError}
            testID={MoneyNextBestActionParallaxTestIds.RIVE}
          />
        )}
      </>
    );
  } else {
    content = (
      <Image
        source={fallbackImage}
        style={styles.media}
        resizeMode="contain"
        testID={MoneyNextBestActionParallaxTestIds.STATIC_IMAGE}
      />
    );
  }

  return (
    <Box
      style={[style, isRivePending ? styles.hidden : undefined]}
      twClassName={
        animate
          ? 'w-full aspect-video overflow-hidden rounded-2xl'
          : 'w-full aspect-video'
      }
      testID={testID ?? MoneyNextBestActionParallaxTestIds.CONTAINER}
    >
      {content}
    </Box>
  );
};

export default MoneyNextBestActionParallax;
