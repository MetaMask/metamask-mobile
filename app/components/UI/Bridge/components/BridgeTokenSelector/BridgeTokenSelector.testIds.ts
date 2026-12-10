import type { CaipChainId } from '@metamask/utils';

export const BridgeTokenSelectorSelectorsIDs = {
  BACK_BUTTON: 'bridge-token-selector-back-button',
  MORE_NETWORKS: 'network-pills-more-button',
  CLOSE_NETWORKS: 'bridge-network-list-close-button',
} as const;

export function getBridgeNetworkPillTestId(chainId: CaipChainId): string {
  return `bridge-network-pill-${chainId}`;
}

export function getBridgeNetworkOptionTestId(chainId: CaipChainId): string {
  return `network-option-${chainId}`;
}
