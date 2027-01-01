import type {
  HardwareTier,
  NetworkTier,
} from '../../../../util/deviceCapability/types';

export interface PerpsPrewarmPolicy {
  /** Subscribe to every market's price before a screen asks for one. */
  canPrewarmPrices: boolean;
  /** Run the controller's 5-minute market and user data preload. */
  canPreloadMarketData: boolean;
}

/**
 * Applies the device-capability matrix to the Perps prewarm. An unknown
 * (`null`) tier keeps the default behaviour.
 */
export const getPerpsPrewarmPolicy = ({
  networkTier,
  hardwareTier,
}: {
  networkTier: NetworkTier | null;
  hardwareTier: HardwareTier | null;
}): PerpsPrewarmPolicy => {
  const canPrefetch = networkTier !== 'NONE' && networkTier !== 'SLOW_CELLULAR';
  return {
    canPrewarmPrices: canPrefetch && hardwareTier !== 'LOW',
    canPreloadMarketData: canPrefetch,
  };
};
