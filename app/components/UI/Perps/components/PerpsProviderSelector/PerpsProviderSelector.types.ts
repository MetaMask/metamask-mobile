import type { PerpsActiveProviderMode } from '@metamask/perps-controller';

/**
 * Provider display info for UI
 */
export interface ProviderDisplayInfo {
  id: PerpsActiveProviderMode;
  name: string;
  description: string;
  iconName?: string;
}
