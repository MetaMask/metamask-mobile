import type { VaultCompositionResponse } from '@metamask/money-account-api-data-service';
import type { ComponentKey } from '../MoneyVaultCompositionChart/MoneyVaultCompositionChart.types';

export interface MoneyVaultCompositionHeroProps {
  components: VaultCompositionResponse['components'];
  activeComponentKey?: ComponentKey | null;
  positionCount: number;
  isLoading?: boolean;
  animationsEnabled?: boolean;
}
