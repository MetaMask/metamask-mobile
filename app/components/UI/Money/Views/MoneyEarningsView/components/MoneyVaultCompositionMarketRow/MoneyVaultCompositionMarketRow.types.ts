import type { VaultCompositionComponent } from '../../../../types/moneyVaultComposition';

export interface MoneyVaultCompositionMarketRowProps {
  component?: VaultCompositionComponent;
  isLoading?: boolean;
  animationsEnabled?: boolean;
  networkLabel: string;
}
