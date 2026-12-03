/**
 * PROTOTYPE: VBA Rive hero (VBAs_module, artboards 728x516, no clipping in
 * Rive; the host card crops and rounds corners).
 *
 * - Banner mode: `ParallaxInteraction` artboard only (view model `Main`). It
 *   plays its own intro, then eases (300ms, in Rive) into the live tilt.
 *   `xValue` / `yValue` (0-100, rest 50) are fed from the start: device tilt
 *   via `useRiveParallaxTilt`, or the demo sway below. Remounts on every
 *   focus so the intro replays each visit to Money.
 * - Splash mode: standalone `Intro` artboard (view model `Intro`, trigger
 *   `intro`); plays once and holds the final pose.
 * - Static PNG fallback only on Rive errors and with Reduce Motion.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, type ImageSourcePropType } from 'react-native';
import { Box } from '@metamask/design-system-react-native';
import { useIsFocused } from '@react-navigation/native';
import {
  Alignment,
  Fit,
  RiveView,
  useRive,
  useRiveFile,
  useRiveTrigger,
  useViewModelInstance,
  type RiveError,
  type RiveFile,
} from '@rive-app/react-native';
import Logger from '../../../../../util/Logger';
import { useReduceMotion } from '../../hooks/useReduceMotion';
import { useRiveParallaxTilt } from '../../hooks/useRiveParallaxTilt';
import { shapeParallaxTilt, smoothParallaxTilt } from '../../utils/parallax';
import vbaGetStartedAnimation from '../../../../../animations/money_vba_get_started.riv';

/** Artboard size of both `Intro` and `ParallaxInteraction`. */
const ARTBOARD_WIDTH = 728;
const ARTBOARD_HEIGHT = 516;
export const VBA_RIVE_ASPECT = ARTBOARD_WIDTH / ARTBOARD_HEIGHT;
/**
 * The artwork keeps the scale it had in the old 658x370 artboard; the new one
 * only adds margin around it. Sizing by that old frame keeps the art as large
 * as before, and the extra margin overflows into the host (which crops).
 */
const ART_FRAME_WIDTH = 658;
const ART_FRAME_HEIGHT = 370;

const STATE_MACHINE = 'State Machine 1';
const INTRO_ARTBOARD = 'Intro';
const INTRO_VIEW_MODEL = 'Intro';
const INTRO_TRIGGER = 'intro';
const PARALLAX_ARTBOARD = 'ParallaxInteraction';
/** Frames to let the state machine leave its design-time pose first. */
const REVEAL_DELAY_MS = 50;

/**
 * DEMO: sway the banner tilt automatically so it moves on the simulator / a
 * still device. Set to false to use the real device tilt.
 */
const DEMO_AUTO_TILT = true;
const DEMO_TILT_AMPLITUDE = 28;
const DEMO_TILT_PERIOD_S = 3.5;
const DEMO_TILT_FPS = 30;

const styles = StyleSheet.create({
  root: { overflow: 'visible', alignItems: 'center', justifyContent: 'center' },
  hidden: { opacity: 0 },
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

/** Artboard view size (and centring offset) for a host box. */
const getArtboardLayout = (width: number, height: number) => {
  const scale = Math.min(width / ART_FRAME_WIDTH, height / ART_FRAME_HEIGHT);
  const w = ARTBOARD_WIDTH * scale;
  const h = ARTBOARD_HEIGHT * scale;
  return {
    position: 'absolute' as const,
    width: w,
    height: h,
    left: (width - w) / 2,
    top: (height - h) / 2,
  };
};

interface MoneyVbaRiveHeroProps {
  mode: 'banner' | 'splash';
  width: number;
  height: number;
  fallback: { source: ImageSourcePropType; width: number; height: number };
  /** Splash: wait before firing the intro (e.g. while the screen fades in). */
  playDelayMs?: number;
}

interface ArtboardProps {
  riveFile: RiveFile;
  artboardStyle: ReturnType<typeof getArtboardLayout>;
  onError: (error: RiveError) => void;
  isFocused: boolean;
}

/** Banner: single ParallaxInteraction artboard (intro + tilt in Rive). */
const BannerArtboard = ({
  riveFile,
  artboardStyle,
  onError,
  isFocused,
}: ArtboardProps) => {
  const smoothedTilt = useRef({ x: 0, y: 0 });
  const shapeTilt = useCallback((x: number, y: number, hz: number) => {
    smoothedTilt.current = {
      x: smoothParallaxTilt(smoothedTilt.current.x, shapeParallaxTilt(x), hz),
      y: smoothParallaxTilt(smoothedTilt.current.y, shapeParallaxTilt(y), hz),
    };
    return smoothedTilt.current;
  }, []);
  const instance = useRiveParallaxTilt(riveFile, {
    artboardName: PARALLAX_ARTBOARD,
    enabled: isFocused && !DEMO_AUTO_TILT,
    shapeTilt,
  });
  const { riveViewRef, setHybridRef } = useRive();

  // Remount on every focus so the built-in intro replays each visit.
  const [replayKey, setReplayKey] = useState(0);
  const [revealed, setRevealed] = useState(false);
  useEffect(() => {
    if (!isFocused) return;
    setRevealed(false);
    setReplayKey((k) => k + 1);
  }, [isFocused]);
  useEffect(() => {
    if (!riveViewRef || !isFocused) return undefined;
    const timer = setTimeout(() => setRevealed(true), REVEAL_DELAY_MS);
    return () => clearTimeout(timer);
  }, [isFocused, riveViewRef]);

  // DEMO: sway x/y from the start (Rive eases the intro into it).
  useEffect(() => {
    if (!DEMO_AUTO_TILT || !instance || !isFocused) return undefined;
    const xProp = instance.numberProperty('xValue');
    const yProp = instance.numberProperty('yValue');
    if (!xProp || !yProp) return undefined;
    const startedAt = Date.now();
    const interval = setInterval(() => {
      const angle =
        (2 * Math.PI * ((Date.now() - startedAt) / 1000)) / DEMO_TILT_PERIOD_S;
      xProp.set(50 + DEMO_TILT_AMPLITUDE * Math.sin(angle));
      yProp.set(50 + DEMO_TILT_AMPLITUDE * 0.6 * Math.sin(angle * 2));
    }, 1000 / DEMO_TILT_FPS);
    return () => clearInterval(interval);
  }, [instance, isFocused, replayKey]);

  if (!instance || !isFocused) return null;
  return (
    <RiveView
      key={`vba-parallax-${replayKey}`}
      hybridRef={setHybridRef}
      file={riveFile}
      artboardName={PARALLAX_ARTBOARD}
      stateMachineName={STATE_MACHINE}
      dataBind={instance}
      autoPlay
      fit={Fit.Contain}
      alignment={Alignment.Center}
      style={[artboardStyle, !revealed && styles.hidden]}
      onError={onError}
      testID="money-vba-rive-parallax"
    />
  );
};

/** Splash: standalone Intro artboard, fired by its `intro` trigger. */
const SplashArtboard = ({
  riveFile,
  artboardStyle,
  onError,
  isFocused,
  playDelayMs,
  mountedAt,
}: ArtboardProps & { playDelayMs: number; mountedAt: number }) => {
  const { instance } = useViewModelInstance(riveFile, {
    viewModelName: INTRO_VIEW_MODEL,
    async: true,
  });
  const { trigger: fireIntro } = useRiveTrigger(INTRO_TRIGGER, instance);
  const { riveViewRef, setHybridRef } = useRive();
  // Invisible until the trigger has fired, so the design-time pose never
  // flashes before the bank comes in.
  const [started, setStarted] = useState(false);

  // Wait for the view, reset, re-bind (reset drops the binding), play, then
  // fire `intro`.
  useEffect(() => {
    if (!riveViewRef || !instance || !isFocused) return undefined;
    let cancelled = false;
    let revealTimer: ReturnType<typeof setTimeout> | undefined;
    setStarted(false);
    const remainingDelay = Math.max(0, playDelayMs - (Date.now() - mountedAt));
    const fireTimer = setTimeout(() => {
      const run = async () => {
        try {
          await riveViewRef.awaitViewReady();
          // Fresh view on each splash mount: no reset needed (it only added
          // delay). Bind so the trigger reaches the state machine.
          riveViewRef.bindViewModelInstance(instance);
        } catch (e) {
          Logger.log('[MoneyVbaRiveHero] intro prep failed', String(e));
        }
        if (cancelled) return;
        fireIntro();
        revealTimer = setTimeout(() => setStarted(true), REVEAL_DELAY_MS);
      };
      run();
    }, remainingDelay);
    return () => {
      cancelled = true;
      clearTimeout(fireTimer);
      if (revealTimer) clearTimeout(revealTimer);
    };
  }, [fireIntro, instance, isFocused, mountedAt, playDelayMs, riveViewRef]);

  if (!instance) return null;
  return (
    <RiveView
      key="vba-intro"
      hybridRef={setHybridRef}
      file={riveFile}
      artboardName={INTRO_ARTBOARD}
      stateMachineName={STATE_MACHINE}
      dataBind={instance}
      autoPlay
      fit={Fit.Contain}
      alignment={Alignment.Center}
      style={[artboardStyle, !started && styles.hidden]}
      onError={onError}
      testID="money-vba-rive-intro"
    />
  );
};

const MoneyVbaRiveHero = ({
  mode,
  width,
  height,
  fallback,
  playDelayMs = 0,
}: MoneyVbaRiveHeroProps) => {
  const reduceMotion = useReduceMotion();
  const isFocused = useIsFocused();
  // Splash play delay counts from here (hero mount), not from when Rive has
  // loaded, so load time doesn't stack on top of the delay.
  const [mountedAt] = useState(() => Date.now());
  const [hasRiveError, setHasRiveError] = useState(false);
  const animate = !reduceMotion && !hasRiveError;
  const { riveFile, error: riveFileError } = useRiveFile(
    vbaGetStartedAnimation,
  );

  const handleError = useCallback((riveError: RiveError) => {
    Logger.error(new Error(riveError.message), {
      tags: { feature: 'money-home' },
      context: { name: 'MoneyVbaRiveHero' },
    });
    setHasRiveError(true);
  }, []);

  const showFallback = !animate || Boolean(riveFileError);
  const artboardStyle = getArtboardLayout(width, height);

  return (
    <Box style={[styles.root, { width, height }]} accessible={false}>
      {showFallback && mode === 'banner' && (
        <Box style={styles.fallbackWrap}>
          <Image
            source={fallback.source}
            style={{ width: fallback.width, height: fallback.height }}
            resizeMode="contain"
          />
        </Box>
      )}
      {!showFallback && riveFile && mode === 'banner' && (
        <BannerArtboard
          riveFile={riveFile}
          artboardStyle={artboardStyle}
          onError={handleError}
          isFocused={isFocused}
        />
      )}
      {!showFallback && riveFile && mode === 'splash' && (
        <SplashArtboard
          riveFile={riveFile}
          artboardStyle={artboardStyle}
          onError={handleError}
          isFocused={isFocused}
          playDelayMs={playDelayMs}
          mountedAt={mountedAt}
        />
      )}
    </Box>
  );
};

export default MoneyVbaRiveHero;
