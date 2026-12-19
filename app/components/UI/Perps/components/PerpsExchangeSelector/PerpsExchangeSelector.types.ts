import type { PerpsProviderType } from '@metamask/perps-controller';

export interface PerpsExchangeOption {
  providerId: PerpsProviderType;
  count: number;
}

export interface PerpsExchangeSelectorProps {
  /** Exchanges that have rows in the sheet, with the count each one shows. */
  options: PerpsExchangeOption[];
  /** Exchange currently selected. */
  value: PerpsProviderType;
  /** Called with the exchange the user selects. */
  onChange: (providerId: PerpsProviderType) => void;
  testID?: string;
}
