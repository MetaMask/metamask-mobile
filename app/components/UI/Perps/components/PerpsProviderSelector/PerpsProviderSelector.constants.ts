import type { PerpsActiveProviderMode } from '@metamask/perps-controller';
import type { ProviderDisplayInfo } from './PerpsProviderSelector.types';

/**
 * Provider display configuration
 */
export const PROVIDER_DISPLAY_INFO: Record<
  PerpsActiveProviderMode,
  ProviderDisplayInfo
> = {
  hyperliquid: {
    id: 'hyperliquid',
    name: 'HyperLiquid',
    description: 'High-performance L1 perps',
  },
  lighter: {
    id: 'lighter',
    name: 'Lighter',
    description: 'Lighter perps',
  },
  aggregated: {
    id: 'aggregated',
    name: 'All Providers',
    description: 'Aggregated multi-provider view',
  },
};
