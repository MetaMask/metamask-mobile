// PROTOTYPE-DO-NOT-MERGE
import React from 'react';
import { Image } from 'react-native';
import { Box, BoxAlignItems } from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import MoneyVbaHomeCardHeroAnimation from '../../../Money/components/MoneyVbaHomeCard/MoneyVbaHomeCardHeroAnimation';
import { MONEY_VBA_HOME_CARD_CONFIG } from '../../../Money/components/MoneyVbaHomeCard/MoneyVbaHomeCardConfig';
// The VBA can't-verify X, cropped to its artwork (the final row's card art).
import cantVerifyArt from './kalshi-proto-cant-verify-x.png';
import type { PrototypeErrorArt } from './prototypeErrorScenarios';

/**
 * The hero height KycPending gives the same scanner Rive (104pt), so the
 * error screen's art sits like VBA's verifying screen.
 */
export const PROTOTYPE_ERROR_HERO_HEIGHT = 104;

const ID_SCAN_HERO = MONEY_VBA_HOME_CARD_CONFIG.kyc_pending;
const ID_SCAN_HERO_ART = {
  ...ID_SCAN_HERO.heroArt,
  width: Math.round(
    (ID_SCAN_HERO.heroArt.width / ID_SCAN_HERO.heroArt.height) *
      PROTOTYPE_ERROR_HERO_HEIGHT,
  ),
  height: PROTOTYPE_ERROR_HERO_HEIGHT,
};

interface KalshiPrototypeErrorHeroProps {
  /** The same art as the card that opened the screen. */
  art: PrototypeErrorArt;
  testID?: string;
}

/**
 * The error screen's hero: the card's art at KycPending's hero size, centred.
 * The ID scan is the scanner Rive with its static fallback, as on the card;
 * the final row shows the red X.
 *
 * @param props - Which art, and a test ID.
 * @returns The hero.
 */
const KalshiPrototypeErrorHero = ({
  art,
  testID,
}: KalshiPrototypeErrorHeroProps) => {
  const tw = useTailwind();
  return (
    <Box
      alignItems={BoxAlignItems.Center}
      twClassName="mb-5 w-full"
      testID={testID}
    >
      {art === 'cantVerify' ? (
        <Image
          source={cantVerifyArt}
          style={tw.style({
            width: PROTOTYPE_ERROR_HERO_HEIGHT,
            height: PROTOTYPE_ERROR_HERO_HEIGHT,
          })}
          resizeMode="contain"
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
        />
      )}
    </Box>
  );
};

export default KalshiPrototypeErrorHero;
