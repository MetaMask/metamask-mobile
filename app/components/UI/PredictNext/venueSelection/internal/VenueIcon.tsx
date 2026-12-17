import React from 'react';
import { View } from 'react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import Svg, { Path } from 'react-native-svg';
import type { PredictConfiguredVenue } from '../../implementation';

// eslint-disable-next-line @metamask/design-tokens/color-no-hex -- third-party venue brand color
const POLYMARKET_BLUE = '#2E5CFF';
// eslint-disable-next-line @metamask/design-tokens/color-no-hex -- third-party venue brand color
const KALSHI_GREEN = '#21C891';

/** Official Kalshi "K" lettermark path from `app/components/UI/KYC/Kalshi/assets/kalshi-logo.svg`. */
const KALSHI_K_PATH =
  'M0.416887 0.0221237H4.73849V8.99348L12.818 0.0221237H18.0582L10.6468 8.24586L18.5384 20H13.3608L7.59868 11.5686L4.73849 14.7459V20H0.416887V0.0221237Z';

export interface VenueIconProps {
  venue: PredictConfiguredVenue;
  /** Outer circular badge diameter in px. @default 32 */
  size?: number;
  testID?: string;
}

/**
 * Circular venue brand mark for Polymarket and Kalshi, styled to sit cleanly
 * inside both `CapsuleGlass` header buttons (32px, matching `HeaderHubAvatar`)
 * and venue selector popover rows.
 */
export const VenueIcon = ({
  venue,
  size = 32,
  testID,
}: VenueIconProps): React.JSX.Element => {
  const tw = useTailwind();
  const markSize = Math.round(size * 0.56);

  return (
    <View
      testID={testID}
      style={[
        tw.style(
          'items-center justify-center overflow-hidden rounded-full border border-muted bg-default',
        ),
        {
          width: size,
          height: size,
        },
      ]}
    >
      {venue === 'kalshi' ? (
        <Svg width={markSize} height={markSize} viewBox="0 0 19 20" fill="none">
          <Path d={KALSHI_K_PATH} fill={KALSHI_GREEN} />
        </Svg>
      ) : (
        <Svg width={markSize} height={markSize} viewBox="0 0 24 24" fill="none">
          <Path
            d="M19 4.5L5 8V16L19 19.5V4.5Z"
            stroke={POLYMARKET_BLUE}
            strokeWidth={2}
            strokeLinejoin="round"
          />
          <Path
            d="M5 8L19 12L5 16"
            stroke={POLYMARKET_BLUE}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      )}
    </View>
  );
};
