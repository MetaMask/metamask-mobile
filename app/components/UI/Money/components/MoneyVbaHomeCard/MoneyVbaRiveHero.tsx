/**
 * PROTOTYPE: VBA "Convert to digital dollars" Rive hero (VBAs_module, 658x370).
 *
 * - `Intro` artboard: view model `Intro`, trigger `intro` fired once the file,
 *   view model and native view are ready. 1.5s, plays once, holds final pose.
 * - Banner mode: after the intro, switches to the `ParallaxInteraction`
 *   artboard (view model `Main`), whose `xValue` / `yValue` (0-100, rest 50)
 *   follow device tilt via `useRiveParallaxTilt` (react-native-sensors,
 *   smoothed + clamped). No sensor (e.g. simulator) = stays at 50/50.
 * - Splash mode: Intro only.
 * - Static PNG fallback while loading, on Rive errors and with Reduce Motion.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, type ImageSourcePropType } from 'react-native';
import { Box } from '@metamask/design-system-react-native';
import { useIsFocused } from '@react-navigation/native';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import {
  Alignment,
  Fit,
  RiveView,
  useRive,
  useRiveFile,
  useRiveTrigger,
  useViewModelInstance,
  type RiveError,
} from '@rive-app/react-native';
import Logger from '../../../../../util/Logger';
import { useReduceMotion } from '../../hooks/useReduceMotion';
import { useRiveParallaxTilt } from '../../hooks/useRiveParallaxTilt';
import { shapeParallaxTilt, smoothParallaxTilt } from '../../utils/parallax';
import vbaGetStartedAnimation from '../../../../../animations/money_vba_get_started.riv';

export const VBA_RIVE_ASPECT = 658 / 370;
const STATE_MACHINE = 'State Machine 1';
const INTRO_ARTBOARD = 'Intro';
const INTRO_VIEW_MODEL = 'Intro';
const INTRO_TRIGGER = 'intro';
const PARALLAX_ARTBOARD = 'ParallaxInteraction';
const INTRO_DURATION_MS = 1500;
/** Frames to let the state machine leave its design-time pose after the trigger. */
const INTRO_REVEAL_DELAY_MS = 50;

/**
 * DEMO: sway the banner tilt automatically after the intro, so it moves on
 * the simulator / a still device. Set to false to use the real device tilt.
 */
const DEMO_AUTO_TILT = true;
const DEMO_TILT_AMPLITUDE = 28;
const DEMO_TILT_PERIOD_S = 3.5;
const DEMO_TILT_FPS = 30;
/**
 * Tilt starts at its rest pose (50/50) and blends into the sway. The intro's
 * last frame and the ParallaxInteraction poses differ in the Rive file, so no
 * input value matches it exactly; a longer crossfade softens the jump.
 */
const INTRO_END_TILT = 50;
const DEMO_BLEND_IN_S = 1.5;
/** Wait after the tilt view is ready (a few frames) before crossfading. */
const HANDOFF_SETTLE_MS = 100;
const HANDOFF_FADE_MS = 350;

const styles = StyleSheet.create({
  hidden: { opacity: 0 },
  layer: { position: 'absolute', top: 0, left: 0 },
  fallbackWrap: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

interface MoneyVbaRiveHeroProps {
  mode: 'banner' | 'splash';
  width: number;
  height: number;
  fallback: { source: ImageSourcePropType; width: number; height: number };
  /** Wait before firing the intro (e.g. while a screen fades in). */
  playDelayMs?: number;
}

const MoneyVbaRiveHero = ({
  mode,
  width,
  height,
  fallback,
  playDelayMs = 0,
}: MoneyVbaRiveHeroProps) => {
  const reduceMotion = useReduceMotion();
  const isFocused = useIsFocused();
  const [hasRiveError, setHasRiveError] = useState(false);
  const [phase, setPhase] = useState<'intro' | 'parallax'>('intro');
  const animate = !reduceMotion && !hasRiveError;

  const { riveFile, error: riveFileError } = useRiveFile(
    vbaGetStartedAnimation,
  );

  // Intro
  const { instance: introInstance } = useViewModelInstance(riveFile, {
    viewModelName: INTRO_VIEW_MODEL,
    async: true,
  });
  const { trigger: fireIntro } = useRiveTrigger(INTRO_TRIGGER, introInstance);
  const { riveViewRef: introViewRef, setHybridRef: setIntroHybridRef } =
    useRive();
  const isIntroReady =
    animate && Boolean(riveFile && introInstance && introViewRef);

  // Every time the host screen gains focus (banner: each visit to Money;
  // splash: each time it opens) go back to the intro. On the banner this
  // remounts the Intro view, which was unmounted once the tilt view took over.
  const [replayKey, setReplayKey] = useState(0);
  // The Intro view stays invisible until the trigger has fired and the state
  // machine has advanced a frame, so its design-time (final) pose never
  // flashes before the bank comes in.
  const [introStarted, setIntroStarted] = useState(false);
  useEffect(() => {
    if (!isFocused) return;
    setIntroStarted(false);
    setPhase('intro');
    setReplayKey((k) => k + 1);
  }, [isFocused]);

  // Play the intro. Root cause of the missing "bank coming in": the trigger
  // was fired at a view whose view model binding wasn't live yet (and
  // `reset()` drops the binding), so the state machine never saw it and the
  // artboard sat on its design-time final pose. Wait for the view, reset,
  // re-bind the `Intro` instance explicitly, play, then fire `intro`.
  useEffect(() => {
    if (!isIntroReady || !isFocused || phase !== 'intro' || !introViewRef) {
      return undefined;
    }
    let cancelled = false;
    let parallaxTimer: ReturnType<typeof setTimeout> | undefined;
    let revealTimer: ReturnType<typeof setTimeout> | undefined;
    setIntroStarted(false);
    const fireTimer = setTimeout(() => {
      const run = async () => {
        try {
          await introViewRef.awaitViewReady();
          await introViewRef.reset();
          if (introInstance) introViewRef.bindViewModelInstance(introInstance);
          await introViewRef.play();
        } catch (e) {
          Logger.log('[MoneyVbaRiveHero] intro prep failed', String(e));
        }
        if (cancelled) return;
        fireIntro();
        revealTimer = setTimeout(
          () => setIntroStarted(true),
          INTRO_REVEAL_DELAY_MS,
        );
        if (mode === 'banner') {
          parallaxTimer = setTimeout(
            () => setPhase('parallax'),
            INTRO_DURATION_MS,
          );
        }
      };
      run();
    }, playDelayMs);
    return () => {
      cancelled = true;
      clearTimeout(fireTimer);
      if (parallaxTimer) clearTimeout(parallaxTimer);
      if (revealTimer) clearTimeout(revealTimer);
    };
    // replayKey: replay on every focus.
  }, [
    fireIntro,
    introInstance,
    introViewRef,
    isFocused,
    isIntroReady,
    mode,
    phase,
    playDelayMs,
    replayKey,
  ]);

  // Parallax (banner only, after the intro)
  const smoothedTilt = useRef({ x: 0, y: 0 });
  const shapeTilt = useCallback((x: number, y: number, hz: number) => {
    smoothedTilt.current = {
      x: smoothParallaxTilt(smoothedTilt.current.x, shapeParallaxTilt(x), hz),
      y: smoothParallaxTilt(smoothedTilt.current.y, shapeParallaxTilt(y), hz),
    };
    return smoothedTilt.current;
  }, []);
  const wantsParallax =
    animate && isFocused && mode === 'banner' && phase === 'parallax';
  const parallaxInstance = useRiveParallaxTilt(
    mode === 'banner' ? riveFile : undefined,
    {
      artboardName: PARALLAX_ARTBOARD,
      enabled: wantsParallax && !DEMO_AUTO_TILT,
      shapeTilt,
    },
  );
  const { riveViewRef: parallaxViewRef, setHybridRef: setParallaxHybridRef } =
    useRive();
  const isParallaxReady =
    wantsParallax && Boolean(parallaxInstance && parallaxViewRef);

  // Start the tilt at the intro's end pose as soon as it exists (before its
  // first frame), so the handoff matches.
  useEffect(() => {
    if (!DEMO_AUTO_TILT || !wantsParallax || !parallaxInstance) return;
    parallaxInstance.numberProperty('xValue')?.set(INTRO_END_TILT);
    parallaxInstance.numberProperty('yValue')?.set(INTRO_END_TILT);
  }, [parallaxInstance, wantsParallax]);

  // Seamless handoff: the intro stays on its final pose until the tilt view is
  // ready and has drawn a few frames, then the tilt fades in on top (150ms)
  // and only then is the intro removed.
  const parallaxOpacity = useSharedValue(0);
  const [handoffDone, setHandoffDone] = useState(false);
  useEffect(() => {
    if (!isParallaxReady) {
      parallaxOpacity.value = 0;
      setHandoffDone(false);
      return undefined;
    }
    const settle = setTimeout(() => {
      parallaxOpacity.value = withTiming(
        1,
        { duration: HANDOFF_FADE_MS },
        (finished) => {
          if (finished) runOnJS(setHandoffDone)(true);
        },
      );
    }, HANDOFF_SETTLE_MS);
    return () => clearTimeout(settle);
  }, [isParallaxReady, parallaxOpacity]);
  const parallaxFadeStyle = useAnimatedStyle(() => ({
    opacity: parallaxOpacity.value,
  }));

  // DEMO: automatic sway so the tilt shows without moving the device.
  useEffect(() => {
    if (!DEMO_AUTO_TILT || !isParallaxReady || !parallaxInstance) {
      return undefined;
    }
    const xProp = parallaxInstance.numberProperty('xValue');
    const yProp = parallaxInstance.numberProperty('yValue');
    if (!xProp || !yProp) return undefined;
    const startedAt = Date.now();
    const interval = setInterval(() => {
      const t = (Date.now() - startedAt) / 1000;
      const angle = (2 * Math.PI * t) / DEMO_TILT_PERIOD_S;
      // Blend from the intro's end pose into the sway (smoothstep).
      const k = Math.min(1, t / DEMO_BLEND_IN_S);
      const blend = k * k * (3 - 2 * k);
      const swayX = 50 + DEMO_TILT_AMPLITUDE * Math.sin(angle);
      const swayY = 50 + DEMO_TILT_AMPLITUDE * 0.6 * Math.sin(angle * 2);
      xProp.set(INTRO_END_TILT + (swayX - INTRO_END_TILT) * blend);
      yProp.set(INTRO_END_TILT + (swayY - INTRO_END_TILT) * blend);
    }, 1000 / DEMO_TILT_FPS);
    return () => {
      clearInterval(interval);
    };
  }, [isParallaxReady, parallaxInstance]);

  const handleError = useCallback((riveError: RiveError) => {
    Logger.error(new Error(riveError.message), {
      tags: { feature: 'money-home' },
      context: { name: 'MoneyVbaRiveHero' },
    });
    setHasRiveError(true);
  }, []);

  const size = { width, height };
  const canRender = animate && !riveFileError && Boolean(riveFile);

  return (
    <Box style={size} accessible={false}>
      {(!animate || Boolean(riveFileError)) && (
        <Box style={styles.fallbackWrap}>
          <Image
            source={fallback.source}
            style={{ width: fallback.width, height: fallback.height }}
            resizeMode="contain"
          />
        </Box>
      )}
      {canRender && riveFile && introInstance && !handoffDone && (
        <RiveView
          key="vba-intro"
          hybridRef={setIntroHybridRef}
          file={riveFile}
          artboardName={INTRO_ARTBOARD}
          stateMachineName={STATE_MACHINE}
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
          testID="money-vba-rive-intro"
        />
      )}
      {canRender && riveFile && wantsParallax && parallaxInstance && (
        <Animated.View style={[size, styles.layer, parallaxFadeStyle]}>
          <RiveView
            key="vba-parallax"
            hybridRef={setParallaxHybridRef}
            file={riveFile}
            artboardName={PARALLAX_ARTBOARD}
            stateMachineName={STATE_MACHINE}
            dataBind={parallaxInstance}
            autoPlay
            fit={Fit.Contain}
            alignment={Alignment.Center}
            style={size}
            onError={handleError}
            testID="money-vba-rive-parallax"
          />
        </Animated.View>
      )}
    </Box>
  );
};

export default MoneyVbaRiveHero;
