import type { PerpsProviderType } from '@metamask/perps-controller';

export interface PerpsOtherExchangePositionBannerProps {
  symbol: string;
  providerId: PerpsProviderType;
  onViewPosition: () => void;
  onDismiss: () => void;
  testID?: string;
}
