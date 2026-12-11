import { MetaMetricsSwapsEventSource } from '@metamask/bridge-controller';
import type { NetworkFeeAsset } from '../../utils/getNetworkFeeAsset';

export interface QuoteDetailsCardProps {
  hasInsufficientBalance: boolean;
  location: MetaMetricsSwapsEventSource;
  networkFeeAsset?: NetworkFeeAsset;
  /** Shows a skeleton in place of the network fee row. */
  isNetworkFeeLoading?: boolean;
}
