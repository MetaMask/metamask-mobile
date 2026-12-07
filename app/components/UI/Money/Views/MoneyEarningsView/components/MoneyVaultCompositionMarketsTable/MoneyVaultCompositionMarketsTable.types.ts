import type { VaultCompositionResponse } from '../../../../types/moneyVaultComposition';

export interface MoneyVaultCompositionMarketsTableProps {
  allocationLabel: string;
  components: VaultCompositionResponse['components'];
  apyLabel: string;
  isLoading?: boolean;
  animationsEnabled?: boolean;
  marketLabel: string;
  networkLabel: string;
}
