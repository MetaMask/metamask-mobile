import type { VaultCompositionComponent } from '../../../../types/moneyVaultComposition';
import type { ComponentKey } from '../MoneyVaultCompositionChart/MoneyVaultCompositionChart.types';

export interface MoneyVaultCompositionHeroProps {
  components: VaultCompositionComponent[];
  activeComponentKey?: ComponentKey | null;
  positionCount: number;
  isLoading?: boolean;
  animationsEnabled?: boolean;
}
