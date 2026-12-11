import type { PerpsProviderType } from '@metamask/perps-controller';

import hyperliquidLogo from './assets/hyperliquid.png';
import lighterLogo from './assets/lighter.png';

/** Shared mark for each trade venue in market UI. */
export const VENUE_DISPLAY = {
  hyperliquid: {
    logo: hyperliquidLogo as number,
  },
  lighter: {
    logo: lighterLogo as number,
  },
} as const satisfies Record<PerpsProviderType, { logo: number }>;
