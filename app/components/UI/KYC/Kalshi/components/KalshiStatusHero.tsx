import React from 'react';
import { Image } from 'react-native';
import { Box, BoxAlignItems } from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import MoneyVbaHomeCardHeroAnimation from '../../../Money/components/MoneyVbaHomeCard/MoneyVbaHomeCardHeroAnimation';
import { MONEY_VBA_HOME_CARD_CONFIG } from '../../../Money/components/MoneyVbaHomeCard/MoneyVbaHomeCardConfig';
import cantVerifyArt from '../assets/cant-verify-x.png';
import type { KalshiStatusHeroArt } from '../kalshiStatusScreenContent';

/**
 * Matches KycPendingV2's scanner hero height (104pt) so retry and rejected
 * screens share the same visual rhythm as the verifying screen.
 */
export const KALSHI_STATUS_HERO_HEIGHT = 104;

const ID_SCAN_HERO = MONEY_VBA_HOME_CARD_CONFIG.kyc_pending;
const ID_SCAN_HERO_ART = {
  ...ID_SCAN_HERO.heroArt,
  width: Math.round(
    (ID_SCAN_HERO.heroArt.width / ID_SCAN_HERO.heroArt.height) *
      KALSHI_STATUS_HERO_HEIGHT,
  ),
  height: KALSHI_STATUS_HERO_HEIGHT,
};

interface KalshiStatusHeroProps {
  art: KalshiStatusHeroArt;
  testID?: string;
}

/**
 * Hero artwork for Kalshi retry and rejected screens: the scanner animation
 * (with static fallback) for retries, and the red X for final rejection.
 */
const KalshiStatusHero = ({ art, testID }: KalshiStatusHeroProps) => {
  const tw = useTailwind();

  return (
    <Box
      alignItems={BoxAlignItems.Center}
      className="mb-5 w-full"
      testID={testID}
    >
      {art === 'cantVerify' ? (
        <Image
          source={cantVerifyArt}
          style={tw.style({
            width: KALSHI_STATUS_HERO_HEIGHT,
            height: KALSHI_STATUS_HERO_HEIGHT,
          })}
          resizeMode="contain"
          accessible={false}
        />
      ) : ID_SCAN_HERO.heroAnimation ? (
        <Box
          style={tw.style('overflow-hidden', {
            width: ID_SCAN_HERO_ART.width,
            height: ID_SCAN_HERO_ART.height,
          })}
        >
          <MoneyVbaHomeCardHeroAnimation
            animation={ID_SCAN_HERO.heroAnimation}
            fallback={ID_SCAN_HERO_ART}
          />
        </Box>
      ) : (
        <Image
          source={ID_SCAN_HERO_ART.source}
          style={tw.style({
            width: ID_SCAN_HERO_ART.width,
            height: ID_SCAN_HERO_ART.height,
          })}
          resizeMode="contain"
          accessible={false}
        />
      )}
    </Box>
  );
};

export default KalshiStatusHero;
