/**
 * PROTOTYPE: VBA splash shown after "Get started" on the
 * "Convert to digital dollars" Money home card. Mirrors the Money MFA splash
 * (title, body, coin-stack animation, pill CTA + "Not now").
 * The animation is a placeholder (MFA coin stack) until the VBA Rive file lands.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  StatusBar,
  StyleSheet,
  TouchableOpacity,
  useWindowDimensions,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import {
  Box,
  ButtonBase,
  ButtonSize,
  FontWeight,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import { strings } from '../../../../../../locales/i18n';
import MoneyVbaRiveHero, {
  VBA_RIVE_ASPECT,
} from '../../components/MoneyVbaHomeCard/MoneyVbaRiveHero';
import moneyVbaGetStartedArt from '../../../../../images/money-vba-get-started-art.png';
import {
  ACTIVE_VBA_SPLASH_THEME,
  VBA_SPLASH_THEMES,
  type VbaSplashTheme,
} from './vbaSplashTheme';
import {
  clearVbaSplashContinue,
  runVbaSplashContinue,
} from './vbaSplashBridge';

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 24,
    minHeight: 0,
  },
  textContainer: { alignItems: 'center' },
  title: { marginTop: 8, textAlign: 'center' },
  titleNextLine: { marginTop: 0 },
  description: {
    maxWidth: 336,
    marginTop: 10,
    textAlign: 'center',
    lineHeight: 24,
  },
  // Full screen width (cancels the content padding) and all the free height
  // between the text and the buttons. No clipping: the Rive view gets the
  // whole area so art past the 658x370 artboard (e.g. the euro coin) shows.
  artworkContainer: {
    flex: 1,
    alignSelf: 'stretch',
    marginHorizontal: -24,
    minHeight: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Hero sits 24px above centre (design tweak); nothing clips it.
  heroOffset: { transform: [{ translateY: -24 }] },
  footer: { paddingHorizontal: 16, paddingTop: 8 },
  buttonContainer: { width: '100%' },
  button: { borderRadius: 28 },
  notNowButton: {
    width: '100%',
    height: 40,
    marginTop: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

// Animation comes in alongside the title/body (MFA used 680ms; too slow here).
// The Rive intro trigger fires at the same moment.
const ARTWORK_DELAY_MS = 220;
const TEXT_DURATION_MS = 700;
const TEXT_RISE_PX = 48;

const MoneyVbaSplashView = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const insets = useSafeAreaInsets();
  const { height: screenHeight } = useWindowDimensions();
  const theme: VbaSplashTheme = VBA_SPLASH_THEMES[ACTIVE_VBA_SPLASH_THEME];
  // Line 1 / line 2 from the \n in money.vba_splash.title (2nd+ lines share line 2's timing).
  const titleLines = [
    strings('money.vba_splash.title').split('\n')[0],
    strings('money.vba_splash.title').split('\n').slice(1).join(' '),
  ].filter(Boolean);
  const titleSize = screenHeight < 750 ? 40 : 45;
  const [artworkArea, setArtworkArea] = useState({ width: 0, height: 0 });

  const titleIn = useSharedValue(0);
  const titleLine2In = useSharedValue(0);
  const descriptionIn = useSharedValue(0);
  const buttonsIn = useSharedValue(0);
  const artworkIn = useSharedValue(0);

  useEffect(() => {
    const ease = (
      delay: number,
      duration = 500,
      easing = Easing.out(Easing.cubic),
    ) => withDelay(delay, withTiming(1, { duration, easing }));
    // Text: stronger ease-out (quart) so each step lands decisively.
    const textEasing = Easing.out(Easing.poly(4));
    // Wider, deeper stagger than MFA so each step reads with the early art.
    // Title lines come in one after the other, then body, then buttons.
    titleIn.value = ease(100, TEXT_DURATION_MS, textEasing);
    titleLine2In.value = ease(280, TEXT_DURATION_MS, textEasing);
    descriptionIn.value = ease(550, TEXT_DURATION_MS, textEasing);
    buttonsIn.value = ease(830, TEXT_DURATION_MS, textEasing);
    // Softer, longer fade so the early art doesn't mask the text stagger.
    artworkIn.value = ease(ARTWORK_DELAY_MS, 1000);
    return () => {
      cancelAnimation(titleIn);
      cancelAnimation(titleLine2In);
      cancelAnimation(descriptionIn);
      cancelAnimation(buttonsIn);
      cancelAnimation(artworkIn);
    };
  }, [artworkIn, buttonsIn, descriptionIn, titleIn, titleLine2In]);

  const titleLine2Style = useAnimatedStyle(() => ({
    opacity: titleLine2In.value,
    transform: [
      {
        translateY: interpolate(titleLine2In.value, [0, 1], [TEXT_RISE_PX, 0]),
      },
      { scale: interpolate(titleLine2In.value, [0, 1], [0.95, 1]) },
    ],
  }));
  const titleStyle = useAnimatedStyle(() => ({
    opacity: titleIn.value,
    transform: [
      { translateY: interpolate(titleIn.value, [0, 1], [TEXT_RISE_PX, 0]) },
      { scale: interpolate(titleIn.value, [0, 1], [0.95, 1]) },
    ],
  }));
  const descriptionStyle = useAnimatedStyle(() => ({
    opacity: descriptionIn.value,
    transform: [
      {
        translateY: interpolate(descriptionIn.value, [0, 1], [TEXT_RISE_PX, 0]),
      },
    ],
  }));
  const buttonsStyle = useAnimatedStyle(() => ({
    opacity: buttonsIn.value,
    transform: [
      { translateY: interpolate(buttonsIn.value, [0, 1], [TEXT_RISE_PX, 0]) },
    ],
  }));
  const artworkStyle = useAnimatedStyle(() => ({
    opacity: artworkIn.value,
    transform: [{ translateY: interpolate(artworkIn.value, [0, 1], [12, 0]) }],
  }));

  const handleNotNow = useCallback(() => {
    clearVbaSplashContinue();
    navigation.goBack();
  }, [navigation]);

  const [isStarting, setIsStarting] = useState(false);
  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);
  const handleGetStarted = useCallback(() => {
    if (isStarting) return;
    // Open the flow straight over the splash. The onboarding reset drops the
    // splash from the stack in the same transition, so it never closes first.
    setIsStarting(true);
    runVbaSplashContinue().finally(() => {
      if (isMountedRef.current) setIsStarting(false);
    });
  }, [isStarting]);

  return (
    <LinearGradient
      colors={
        theme.backgroundMid
          ? [theme.backgroundTop, theme.backgroundMid, theme.backgroundBottom]
          : [theme.backgroundTop, theme.backgroundBottom]
      }
      locations={theme.backgroundLocations}
      start={{ x: 0.5, y: 0 }}
      end={{ x: 0.5, y: 1 }}
      style={styles.root}
      testID="money-vba-splash"
    >
      <StatusBar barStyle={theme.statusBar} />
      <Box style={[styles.content, { paddingTop: insets.top + 56 }]}>
        {/* Each title line animates on its own for a clearer stagger. */}
        {titleLines.map((line, index) => (
          <Animated.View
            key={`title-${index}`}
            style={[
              styles.textContainer,
              index === 0 ? titleStyle : titleLine2Style,
            ]}
          >
            <Text
              variant={TextVariant.HeadingLg}
              fontWeight={FontWeight.Bold}
              style={[
                styles.title,
                index > 0 && styles.titleNextLine,
                {
                  color: theme.title,
                  fontSize: titleSize,
                  lineHeight: titleSize,
                  fontFamily: 'GrotzecCond-Bold',
                },
              ]}
            >
              {line}
            </Text>
          </Animated.View>
        ))}
        <Animated.View style={[styles.textContainer, descriptionStyle]}>
          <Text
            variant={TextVariant.BodyMd}
            fontWeight={FontWeight.Medium}
            style={[styles.description, { color: theme.body }]}
          >
            {strings('money.vba_splash.description')}
          </Text>
        </Animated.View>
        <Animated.View
          style={[styles.artworkContainer, artworkStyle]}
          onLayout={(e) =>
            setArtworkArea({
              width: e.nativeEvent.layout.width,
              height: e.nativeEvent.layout.height,
            })
          }
        >
          {/* VBA Rive Intro artboard only: plays once, holds final pose. */}
          {artworkArea.width > 0 && (
            <Box style={styles.heroOffset}>
              <MoneyVbaRiveHero
                mode="splash"
                width={artworkArea.width}
                height={artworkArea.height}
                fallback={{
                  source: moneyVbaGetStartedArt,
                  width: 106.5,
                  height: 88,
                }}
                playDelayMs={ARTWORK_DELAY_MS}
              />
            </Box>
          )}
        </Animated.View>
      </Box>
      <Box
        style={[
          styles.footer,
          { paddingBottom: Math.max(insets.bottom, 16) + 12 },
        ]}
      >
        <Animated.View style={[styles.buttonContainer, buttonsStyle]}>
          <ButtonBase
            size={ButtonSize.Lg}
            isFullWidth
            onPress={handleGetStarted}
            isLoading={isStarting}
            style={[styles.button, { backgroundColor: theme.buttonBackground }]}
            testID="money-vba-splash-get-started"
          >
            <Text
              variant={TextVariant.BodyMd}
              fontWeight={FontWeight.Medium}
              style={{ color: theme.buttonText }}
            >
              {strings('money.vba_splash.cta')}
            </Text>
          </ButtonBase>
        </Animated.View>
        <Animated.View style={[styles.buttonContainer, buttonsStyle]}>
          <TouchableOpacity
            accessibilityRole="button"
            onPress={handleNotNow}
            style={styles.notNowButton}
            testID="money-vba-splash-not-now"
          >
            <Text
              variant={TextVariant.BodyMd}
              fontWeight={FontWeight.Medium}
              style={{ color: theme.secondaryText }}
            >
              {strings('money.vba_splash.not_now')}
            </Text>
          </TouchableOpacity>
        </Animated.View>
      </Box>
    </LinearGradient>
  );
};

export default MoneyVbaSplashView;
