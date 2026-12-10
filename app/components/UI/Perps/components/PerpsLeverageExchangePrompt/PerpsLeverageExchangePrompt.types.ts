import type { PerpsProviderType } from '@metamask/perps-controller';

export interface PerpsLeverageExchangePromptProps {
  currentMaxLeverage: number;
  otherProviderId: PerpsProviderType;
  otherMaxLeverage: number;
  onSwitch: () => void;
  onDismiss: () => void;
  testID?: string;
}
