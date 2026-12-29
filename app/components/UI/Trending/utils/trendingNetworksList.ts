import { BtcScope, TrxScope } from '@metamask/keyring-api';
import type { CaipChainId } from '@metamask/utils';
import { ProcessedNetwork } from '../../../hooks/useNetworksByNamespace/useNetworksByNamespace';
import { getNetworkImageSource } from '../../../../util/networks';
import { NetworkToCaipChainId } from '../../NetworkMultiSelector/NetworkMultiSelector.constants';

/**
 * Static list of popular networks for trending features.
 * Returns ProcessedNetwork objects similar to usePopularNetworks hook.
 * This is a static constant that doesn't depend on Redux state.
 */
// Before adding a network, you MUST make sure it is supported on both `searchAPI` and `trendingAPI`
export const TRENDING_NETWORKS_LIST: ProcessedNetwork[] = [
  {
    id: NetworkToCaipChainId.ETHEREUM,
    name: 'Ethereum',
    caipChainId: NetworkToCaipChainId.ETHEREUM,
    isSelected: false,
    imageSource: getNetworkImageSource({
      chainId: NetworkToCaipChainId.ETHEREUM,
    }),
  },
  {
    id: NetworkToCaipChainId.SOLANA,
    name: 'Solana',
    caipChainId: NetworkToCaipChainId.SOLANA,
    isSelected: false,
    imageSource: getNetworkImageSource({
      chainId: NetworkToCaipChainId.SOLANA,
    }),
  },
  {
    id: NetworkToCaipChainId.BNB,
    name: 'BNB Chain',
    caipChainId: NetworkToCaipChainId.BNB,
    isSelected: false,
    imageSource: getNetworkImageSource({ chainId: NetworkToCaipChainId.BNB }),
  },
  {
    id: NetworkToCaipChainId.BASE,
    name: 'Base',
    caipChainId: NetworkToCaipChainId.BASE,
    isSelected: false,
    imageSource: getNetworkImageSource({
      chainId: NetworkToCaipChainId.BASE,
    }),
  },
  {
    id: TrxScope.Mainnet,
    name: 'Tron',
    caipChainId: TrxScope.Mainnet,
    isSelected: false,
    imageSource: getNetworkImageSource({ chainId: TrxScope.Mainnet }),
  },
  {
    id: NetworkToCaipChainId.ARBITRUM,
    name: 'Arbitrum',
    caipChainId: NetworkToCaipChainId.ARBITRUM,
    isSelected: false,
    imageSource: getNetworkImageSource({
      chainId: NetworkToCaipChainId.ARBITRUM,
    }),
  },
  {
    id: NetworkToCaipChainId.AVALANCHE,
    name: 'Avalanche',
    caipChainId: NetworkToCaipChainId.AVALANCHE,
    isSelected: false,
    imageSource: getNetworkImageSource({
      chainId: NetworkToCaipChainId.AVALANCHE,
    }),
  },
  {
    id: NetworkToCaipChainId.POLYGON,
    name: 'Polygon',
    caipChainId: NetworkToCaipChainId.POLYGON,
    isSelected: false,
    imageSource: getNetworkImageSource({
      chainId: NetworkToCaipChainId.POLYGON,
    }),
  },
  {
    id: NetworkToCaipChainId.MONAD,
    name: 'Monad',
    caipChainId: NetworkToCaipChainId.MONAD,
    isSelected: false,
    imageSource: getNetworkImageSource({
      chainId: NetworkToCaipChainId.MONAD,
    }),
  },
  {
    id: NetworkToCaipChainId.LINEA,
    name: 'Linea',
    caipChainId: NetworkToCaipChainId.LINEA,
    isSelected: false,
    imageSource: getNetworkImageSource({
      chainId: NetworkToCaipChainId.LINEA,
    }),
  },
  {
    id: NetworkToCaipChainId.OPTIMISM,
    name: 'OP',
    caipChainId: NetworkToCaipChainId.OPTIMISM,
    isSelected: false,
    imageSource: getNetworkImageSource({
      chainId: NetworkToCaipChainId.OPTIMISM,
    }),
  },
  {
    id: NetworkToCaipChainId.SEI,
    name: 'Sei',
    caipChainId: NetworkToCaipChainId.SEI,
    isSelected: false,
    imageSource: getNetworkImageSource({
      chainId: NetworkToCaipChainId.SEI,
    }),
  },
  {
    id: NetworkToCaipChainId.ZKSYNC_ERA,
    name: 'zkSync Era',
    caipChainId: NetworkToCaipChainId.ZKSYNC_ERA,
    isSelected: false,
    imageSource: getNetworkImageSource({
      chainId: NetworkToCaipChainId.ZKSYNC_ERA,
    }),
  },
  {
    id: NetworkToCaipChainId.STELLAR,
    name: 'Stellar',
    caipChainId: NetworkToCaipChainId.STELLAR,
    isSelected: false,
    imageSource: getNetworkImageSource({
      chainId: NetworkToCaipChainId.STELLAR,
    }),
  },
  {
    id: NetworkToCaipChainId.ROBINHOOD,
    name: 'Robinhood Chain',
    caipChainId: NetworkToCaipChainId.ROBINHOOD,
    isSelected: false,
    imageSource: getNetworkImageSource({
      chainId: NetworkToCaipChainId.ROBINHOOD,
    }),
  },
  {
    id: NetworkToCaipChainId.ARC,
    name: 'Arc',
    caipChainId: NetworkToCaipChainId.ARC,
    isSelected: false,
    imageSource: getNetworkImageSource({
      chainId: NetworkToCaipChainId.ARC,
    }),
  },
  {
    id: BtcScope.Mainnet,
    name: 'Bitcoin',
    caipChainId: BtcScope.Mainnet,
    isSelected: false,
    imageSource: getNetworkImageSource({ chainId: BtcScope.Mainnet }),
  },
];

/**
 * Networks supported for RWA (Real World Asset) tokens.
 */
export const RWA_NETWORKS_LIST: ProcessedNetwork[] =
  TRENDING_NETWORKS_LIST.filter((n) =>
    [
      NetworkToCaipChainId.ETHEREUM,
      NetworkToCaipChainId.BNB,
      NetworkToCaipChainId.ROBINHOOD,
    ].includes(n.caipChainId as NetworkToCaipChainId),
  );

export const RWA_CHAIN_IDS: CaipChainId[] = RWA_NETWORKS_LIST.map(
  (n) => n.caipChainId,
);
