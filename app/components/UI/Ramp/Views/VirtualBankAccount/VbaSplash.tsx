import React, { useEffect, useState } from 'react';
import { StatusBar, StyleSheet, useWindowDimensions, View } from 'react-native';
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
  type SharedValue,
} from 'react-native-reanimated';
import {
  Box,
  Button,
  ButtonBase,
  ButtonBaseSize,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import MarketingMomentTitle from '../../../MarketingMomentTitle';
import VbaModuleAnimation from '../../../Money/components/VbaModuleAnimation';
import moneyVbaGetStartedArt from '../../../../../images/money-vba-get-started-art.png';
import { useReduceMotionState } from '../../../Money/hooks/useReduceMotion';
import { VbaSplashSelectorsIDs } from './VbaSplash.testIds';
import { VBA_SPLASH_THEME } from './vbaSplashTheme';
import { getAndroidVbaButtonRipple } from './androidPressFeedback';

/** Stagger and motion, from the design preview (#41160). */
const TEXT_DURATION_MS = 700;
const TEXT_RISE_PX = 48;
const TITLE_LINE_ONE_DELAY_MS = 100;
const TITLE_LINE_TWO_DELAY_MS = 280;
const DESCRIPTION_DELAY_MS = 550;
const BUTTONS_DELAY_MS = 830;
const ARTWORK_DELAY_MS = 220;
const ARTWORK_DURATION_MS = 1000;
const ARTWORK_RISE_PX = 12;
const TEXT_EASING = Easing.out(Easing.poly(4));
const ARTWORK_EASING = Easing.out(Easing.cubic);

const FALLBACK_SIZE = { width: 106.5, height: 88 };

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 24,
    minHeight: 0,
  },
  textContainer: { alignItems: 'center' },
  // MarketingMomentTitle adds tight tracking and, on iOS, vertical padding with
  // a matching negative margin. The design preview sets the title at plain
  // 45/45 with no tracking, so those are reset here to keep its line spacing.
  // The padding arrives as paddingTop and paddingBottom, which take precedence
  // over paddingVertical, so each side is reset on its own.
  title: {
    marginTop: 8,
    marginBottom: 0,
    paddingTop: 0,
    paddingBottom: 0,
    letterSpacing: 0,
    textAlign: 'center',
  },
  titleNextLine: { marginTop: 0 },
  description: {
    maxWidth: 336,
    // eslint-disable-next-line @metamask/design-tokens/spacing-grid -- 10px gap under the title is from the design preview
    marginTop: 10,
    textAlign: 'center',
    lineHeight: 24,
  },
  // Full screen width (cancels the content padding) and all the free height
  // between the text and the buttons, with no clipping around the artboard.
  artworkContainer: {
    flex: 1,
    alignSelf: 'stretch',
    marginHorizontal: -24,
    minHeight: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // The hero sits slightly above the center of its area.
  heroOffset: { transform: [{ translateY: -24 }] },
  footer: { paddingHorizontal: 16, paddingTop: 8 },
  buttonContainer: { width: '100%' },
  button: { backgroundColor: VBA_SPLASH_THEME.buttonBackground },
  buttonText: { color: VBA_SPLASH_THEME.buttonText },
  notNowText: { color: VBA_SPLASH_THEME.secondaryText },
});

const GRADIENT_COLORS = [
  VBA_SPLASH_THEME.backgroundTop,
  VBA_SPLASH_THEME.backgroundBottom,
];
const GRADIENT_START = { x: 0.5, y: 0 };
const GRADIENT_END = { x: 0.5, y: 1 };
// The spinner defaults to the dark icon color, which disappears on the dark
// pill, so it takes the button text color.
const SPINNER_PROPS = {
  spinnerIconProps: {
    className: `text-[${VBA_SPLASH_THEME.buttonText}]`,
    testID: VbaSplashSelectorsIDs.CTA_SPINNER,
  },
};

/**
 * Fade and rise for one step of the stagger. `scale` also grows the title
 * lines slightly as they land.
 */
const useRiseStyle = (
  progress: SharedValue<number>,
  scale = false,
): ReturnType<typeof useAnimatedStyle> =>
  useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [
      { translateY: interpolate(progress.value, [0, 1], [TEXT_RISE_PX, 0]) },
      ...(scale
        ? [{ scale: interpolate(progress.value, [0, 1], [0.95, 1]) }]
        : []),
    ],
  }));

interface VbaSplashProps {
  /** Starts onboarding. The screen decides where that goes. */
  onGetStarted: () => void;
  /** Leaves without starting. */
  onNotNow: () => void;
  /** Shows a spinner on Get started while onboarding status resolves. */
  isLoading?: boolean;
}

/**
 * First-time splash for Virtual Bank Account onboarding: the bank-and-coins
 * `Intro` animation under the "Bank transfers are here" copy. Presentational.
 * `VbaOnboardingLoading` renders it while status resolves, and the `VbaSplash`
 * route renders it when onboarding opens without that loading screen.
 *
 * Layout, colors and motion follow the design preview (#41160). The two title
 * lines, the description, the buttons and the artwork come in one after the
 * other. With Reduce Motion on, everything is shown at once.
 */
const VbaSplash = ({
  onGetStarted,
  onNotNow,
  isLoading = false,
}: VbaSplashProps): React.JSX.Element => {
  const insets = useSafeAreaInsets();
  const { height: screenHeight } = useWindowDimensions();
  const reduceMotion = useReduceMotionState();
  const [artworkArea, setArtworkArea] = useState({ width: 0, height: 0 });

  const titleLines: string[] = strings(
    'virtual_bank_account.splash.title',
  ).split('\n');
  const titleSize = screenHeight < 750 ? 40 : 45;

  const titleLineOneIn = useSharedValue(0);
  const titleLineTwoIn = useSharedValue(0);
  const descriptionIn = useSharedValue(0);
  const buttonsIn = useSharedValue(0);
  const artworkIn = useSharedValue(0);

  useEffect(() => {
    // Hidden until Reduce Motion is known, so a user who has it on never sees
    // the stagger start, and one who does not never sees it skipped.
    if (reduceMotion === null) {
      return undefined;
    }
    if (reduceMotion) {
      titleLineOneIn.value = 1;
      titleLineTwoIn.value = 1;
      descriptionIn.value = 1;
      buttonsIn.value = 1;
      artworkIn.value = 1;
      return undefined;
    }
    const text = (delay: number): number =>
      withDelay(
        delay,
        withTiming(1, { duration: TEXT_DURATION_MS, easing: TEXT_EASING }),
      );
    titleLineOneIn.value = text(TITLE_LINE_ONE_DELAY_MS);
    titleLineTwoIn.value = text(TITLE_LINE_TWO_DELAY_MS);
    descriptionIn.value = text(DESCRIPTION_DELAY_MS);
    buttonsIn.value = text(BUTTONS_DELAY_MS);
    artworkIn.value = withDelay(
      ARTWORK_DELAY_MS,
      withTiming(1, {
        duration: ARTWORK_DURATION_MS,
        easing: ARTWORK_EASING,
      }),
    );
    return (): void => {
      cancelAnimation(titleLineOneIn);
      cancelAnimation(titleLineTwoIn);
      cancelAnimation(descriptionIn);
      cancelAnimation(buttonsIn);
      cancelAnimation(artworkIn);
    };
  }, [
    artworkIn,
    buttonsIn,
    descriptionIn,
    reduceMotion,
    titleLineOneIn,
    titleLineTwoIn,
  ]);

  const titleLineOneStyle = useRiseStyle(titleLineOneIn, true);
  const titleLineTwoStyle = useRiseStyle(titleLineTwoIn, true);
  const descriptionStyle = useRiseStyle(descriptionIn);
  const buttonsStyle = useRiseStyle(buttonsIn);
  const artworkStyle = useAnimatedStyle(() => ({
    opacity: artworkIn.value,
    transform: [
      {
        translateY: interpolate(artworkIn.value, [0, 1], [ARTWORK_RISE_PX, 0]),
      },
    ],
  }));

  return (
    <LinearGradient
      colors={GRADIENT_COLORS}
      start={GRADIENT_START}
      end={GRADIENT_END}
      style={styles.root}
      testID={VbaSplashSelectorsIDs.CONTAINER}
    >
      <StatusBar barStyle="light-content" />
      <Box style={[styles.content, { paddingTop: insets.top + 56 }]}>
        {/* Each title line animates on its own, one after the other. */}
        <View
          accessible
          accessibilityRole="header"
          accessibilityLabel={titleLines.join(' ')}
          testID={VbaSplashSelectorsIDs.TITLE}
        >
          {titleLines.map((line, index) => (
            <Animated.View
              key={line}
              style={[
                styles.textContainer,
                index === 0 ? titleLineOneStyle : titleLineTwoStyle,
              ]}
            >
              <MarketingMomentTitle
                variant={TextVariant.HeadingLg}
                accessibilityRole="text"
                style={[
                  styles.title,
                  index > 0 && styles.titleNextLine,
                  {
                    color: VBA_SPLASH_THEME.title,
                    fontSize: titleSize,
                    lineHeight: titleSize,
                  },
                ]}
              >
                {line}
              </MarketingMomentTitle>
            </Animated.View>
          ))}
        </View>
        <Animated.View style={[styles.textContainer, descriptionStyle]}>
          <Text
            variant={TextVariant.BodyMd}
            fontWeight={FontWeight.Medium}
            style={[styles.description, { color: VBA_SPLASH_THEME.body }]}
            testID={VbaSplashSelectorsIDs.DESCRIPTION}
          >
            {strings('virtual_bank_account.splash.description')}
          </Text>
        </Animated.View>
        <Animated.View
          style={[styles.artworkContainer, artworkStyle]}
          onLayout={(event) =>
            setArtworkArea({
              width: event.nativeEvent.layout.width,
              height: event.nativeEvent.layout.height,
            })
          }
        >
          {artworkArea.width > 0 && (
            <Box style={styles.heroOffset}>
              <VbaModuleAnimation
                mode="splash"
                width={artworkArea.width}
                height={artworkArea.height}
                fallback={moneyVbaGetStartedArt}
                fallbackSize={FALLBACK_SIZE}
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
            size={ButtonBaseSize.Lg}
            isFullWidth
            isLoading={isLoading}
            style={styles.button}
            textProps={{
              variant: TextVariant.BodyMd,
              fontWeight: FontWeight.Medium,
              style: styles.buttonText,
            }}
            spinnerProps={SPINNER_PROPS}
            // The loading state toggles whether Fabric flattens the button's
            // content row. If that lands in the same commit that removes the
            // screen (tapping Get started triggers navigation), Android crashes
            // re-parenting the label ("addViewAt: ... View already has a parent").
            contentWrapperProps={{ collapsable: false }}
            android_ripple={getAndroidVbaButtonRipple()}
            onPress={onGetStarted}
            testID={VbaSplashSelectorsIDs.CTA_BUTTON}
          >
            {strings('virtual_bank_account.splash.cta')}
          </ButtonBase>
          <Button
            variant={ButtonVariant.Tertiary}
            size={ButtonSize.Md}
            isFullWidth
            className="mt-2"
            textProps={{ style: styles.notNowText }}
            onPress={onNotNow}
            testID={VbaSplashSelectorsIDs.DISMISS_BUTTON}
          >
            {strings('virtual_bank_account.splash.dismiss')}
          </Button>
        </Animated.View>
      </Box>
    </LinearGradient>
  );
};

export default VbaSplash;
