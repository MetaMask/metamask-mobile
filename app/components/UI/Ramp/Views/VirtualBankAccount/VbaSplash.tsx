import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';
import { brandColor } from '@metamask/design-tokens';
import {
  Box,
  BoxAlignItems,
  BoxJustifyContent,
  ButtonBase,
  ButtonBaseSize,
  FontWeight,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../../locales/i18n';
import MarketingMomentTitle from '../../../MarketingMomentTitle';
import VbaModuleAnimation from '../../../Money/components/VbaModuleAnimation';
import moneyVbaGetStartedArt from '../../../../../images/money-vba-get-started-art.png';
import { useReduceMotion } from '../../../Money/hooks/useReduceMotion';
import { VbaSplashSelectorsIDs } from './VbaSplash.testIds';

/** Vertical gradient, matched to the design video with the nearest brand tokens. */
const SPLASH_GRADIENT_COLORS = [
  brandColor.orange800,
  brandColor.orange500,
  brandColor.orange300,
];
const SPLASH_GRADIENT_LOCATIONS = [0, 0.5, 1];
const SPLASH_TITLE_COLOR = brandColor.orange200;
const SPLASH_CTA_BACKGROUND = brandColor.orange800;
const SPLASH_DISMISS_COLOR = brandColor.orange800;
const FADE_IN_DURATION_MS = 400;

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  title: {
    color: SPLASH_TITLE_COLOR,
    textAlign: 'center',
  },
  description: {
    color: SPLASH_TITLE_COLOR,
    textAlign: 'center',
  },
  cta: {
    backgroundColor: SPLASH_CTA_BACKGROUND,
  },
  dismiss: {
    color: SPLASH_DISMISS_COLOR,
  },
});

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
 */
const VbaSplash = ({
  onGetStarted,
  onNotNow,
  isLoading = false,
}: VbaSplashProps) => {
  const tw = useTailwind();
  const reduceMotion = useReduceMotion();
  const opacity = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;

  useEffect(() => {
    if (reduceMotion) {
      opacity.setValue(1);
      return;
    }
    Animated.timing(opacity, {
      toValue: 1,
      duration: FADE_IN_DURATION_MS,
      useNativeDriver: true,
    }).start();
  }, [opacity, reduceMotion]);

  return (
    <LinearGradient
      colors={SPLASH_GRADIENT_COLORS}
      locations={SPLASH_GRADIENT_LOCATIONS}
      style={styles.fill}
      testID={VbaSplashSelectorsIDs.CONTAINER}
    >
      <SafeAreaView style={styles.fill}>
        <Animated.View style={[styles.fill, { opacity }]}>
          <Box className="gap-3 px-4 pt-12" alignItems={BoxAlignItems.Center}>
            <MarketingMomentTitle
              variant={TextVariant.DisplayLg}
              style={styles.title}
              testID={VbaSplashSelectorsIDs.TITLE}
            >
              {strings('virtual_bank_account.splash.title')}
            </MarketingMomentTitle>
            <Text
              variant={TextVariant.BodyMd}
              fontWeight={FontWeight.Medium}
              style={styles.description}
              testID={VbaSplashSelectorsIDs.DESCRIPTION}
            >
              {strings('virtual_bank_account.splash.description')}
            </Text>
          </Box>
          <Box
            className="flex-1 px-4"
            alignItems={BoxAlignItems.Center}
            justifyContent={BoxJustifyContent.Center}
          >
            <VbaModuleAnimation
              mode="splash"
              fallback={moneyVbaGetStartedArt}
            />
          </Box>
          <Box className="gap-4 px-4 pb-4" alignItems={BoxAlignItems.Center}>
            <ButtonBase
              size={ButtonBaseSize.Lg}
              isFullWidth
              isLoading={isLoading}
              style={styles.cta}
              textProps={{ style: styles.title }}
              onPress={onGetStarted}
              testID={VbaSplashSelectorsIDs.CTA_BUTTON}
            >
              {strings('virtual_bank_account.splash.cta')}
            </ButtonBase>
            <Pressable
              accessibilityRole="button"
              onPress={onNotNow}
              hitSlop={12}
              style={tw.style('py-2')}
              testID={VbaSplashSelectorsIDs.DISMISS_BUTTON}
            >
              <Text
                variant={TextVariant.BodyMd}
                fontWeight={FontWeight.Medium}
                style={styles.dismiss}
              >
                {strings('virtual_bank_account.splash.dismiss')}
              </Text>
            </Pressable>
          </Box>
        </Animated.View>
      </SafeAreaView>
    </LinearGradient>
  );
};

export default VbaSplash;
