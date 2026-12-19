import type { VaultCompositionResponse } from '@metamask/money-account-api-data-service';

export interface MoneyVaultCompositionMarketRowProps {
  component?: VaultCompositionResponse['components'][number];
  isLoading?: boolean;
  animationsEnabled?: boolean;
  networkLabel: string;
}
