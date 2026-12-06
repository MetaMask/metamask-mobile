import type { VaultCompositionResponse } from '@metamask/money-account-api-data-service';

export interface MoneyVaultCompositionMarketsTableProps {
  allocationLabel: string;
  components: VaultCompositionResponse['components'];
  apyLabel: string;
  isLoading?: boolean;
  animationsEnabled?: boolean;
  marketLabel: string;
  networkLabel: string;
}
